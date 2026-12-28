import fs from 'node:fs';
import path from 'node:path';
import type {
  BadInputTestResult,
  CoherentDashboardPayload,
  CoherentSlot,
  CustomQueryRequest,
  CustomQueryResponse,
  PersistedCoherentSnapshot,
  RunHistoryEntry,
} from '../shared/types.ts';
import {
  runBadInputSuite,
  runCoherentFolderPipeline,
  runCustomCohortQuery,
} from './coherent.ts';
import { ensureSampleCoherentFolder } from './sample_coherent.ts';

const ROOT_DIR = process.cwd();
const RUNTIME_DIR = path.resolve(ROOT_DIR, 'runtime_data');
const SNAPSHOT_PATH = path.resolve(RUNTIME_DIR, 'coherent_snapshot.json');
const SAMPLE_DIR = path.resolve(RUNTIME_DIR, 'sample_coherent');
const UPLOADED_DIR = path.resolve(RUNTIME_DIR, 'uploaded_coherent');
const DEFAULT_REAL_DIR = path.resolve(ROOT_DIR, 'coherent-clinical-data-csv');

const REQUIRED_FILENAMES: Record<CoherentSlot, string> = {
  patients: 'patients.csv',
  conditions: 'conditions.csv',
  medications: 'medications.csv',
  observations: 'observations.csv',
};

function hasAllFourCsvs(dir: string): boolean {
  if (!fs.existsSync(dir)) return false;
  return (Object.values(REQUIRED_FILENAMES) as string[]).every((name) =>
    fs.existsSync(path.join(dir, name))
  );
}

function neutralizeCsvCell(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  let str = String(raw);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export class CoherentPlatformStore {
  private snapshot: PersistedCoherentSnapshot | null = null;
  private activeFolder: string = SAMPLE_DIR;
  private auditHistory: RunHistoryEntry[] = [];
  private initPromise: Promise<void> | null = null;

  public async ensureReady(): Promise<void> {
    if (this.snapshot) return;
    if (!this.initPromise) {
      this.initPromise = this.initialize().finally(() => {
        this.initPromise = null;
      });
    }
    await this.initPromise;
  }

  private async initialize(): Promise<void> {
    fs.mkdirSync(RUNTIME_DIR, { recursive: true });

    // 1. Prefer an existing precomputed CLI snapshot (e.g. from npm run pipeline -- --data ./coherent-clinical-data-csv)
    if (fs.existsSync(SNAPSHOT_PATH)) {
      try {
        const raw = fs.readFileSync(SNAPSHOT_PATH, 'utf8');
        const parsed = JSON.parse(raw) as PersistedCoherentSnapshot;
        if (parsed?.payload?.files?.length === 4 && Array.isArray(parsed.cohort)) {
          this.snapshot = parsed;
          this.auditHistory = parsed.payload.auditHistory ?? [];
          if (hasAllFourCsvs(DEFAULT_REAL_DIR) && !parsed.payload.isSampleData) {
            this.activeFolder = DEFAULT_REAL_DIR;
          } else if (hasAllFourCsvs(UPLOADED_DIR) && !parsed.payload.isSampleData) {
            this.activeFolder = UPLOADED_DIR;
          } else {
            ensureSampleCoherentFolder(SAMPLE_DIR);
            this.activeFolder = SAMPLE_DIR;
          }
          return;
        }
      } catch {
        // Fall through to fresh generation
      }
    }

    // 2. If the real coherent-clinical-data-csv folder is already dropped in the project root, use it
    if (hasAllFourCsvs(DEFAULT_REAL_DIR)) {
      this.activeFolder = DEFAULT_REAL_DIR;
      await this.runFromFolder(DEFAULT_REAL_DIR, false, 'coherent-clinical-data-csv');
      return;
    }

    // 3. Otherwise generate a clearly labeled sample preview so the website works immediately
    ensureSampleCoherentFolder(SAMPLE_DIR);
    this.activeFolder = SAMPLE_DIR;
    await this.runFromFolder(SAMPLE_DIR, true, 'Sample preview (ready for your real data)');
  }

  private saveSnapshot(snap: PersistedCoherentSnapshot): void {
    try {
      fs.mkdirSync(RUNTIME_DIR, { recursive: true });
      const tmp = `${SNAPSHOT_PATH}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(snap), 'utf8');
      fs.renameSync(tmp, SNAPSHOT_PATH);
    } catch {
      // Non-fatal in read-only environments; snapshot stays in memory
    }
  }

  private async runFromFolder(
    folderPath: string,
    isSampleData: boolean,
    label: string
  ): Promise<PersistedCoherentSnapshot> {
    const snap = await runCoherentFolderPipeline({
      folderPath,
      isSampleData,
      label,
      previousHistory: this.auditHistory,
    });
    this.snapshot = snap;
    this.auditHistory = snap.payload.auditHistory;
    this.saveSnapshot(snap);
    return snap;
  }

  public async replaceFileFromTempPath(
    slot: CoherentSlot,
    tempFilePath: string,
    originalFilename: string
  ): Promise<CoherentDashboardPayload> {
    await this.ensureReady();
    fs.mkdirSync(UPLOADED_DIR, { recursive: true });

    // Seed any missing companion CSVs from the current active folder so partial uploads still run smoothly
    const baseDir = hasAllFourCsvs(this.activeFolder) ? this.activeFolder : ensureSampleCoherentFolder(SAMPLE_DIR);
    for (const [s, filename] of Object.entries(REQUIRED_FILENAMES) as Array<[CoherentSlot, string]>) {
      if (s === slot) continue;
      const dest = path.join(UPLOADED_DIR, filename);
      if (!fs.existsSync(dest)) {
        const src = path.join(baseDir, filename);
        if (fs.existsSync(src)) {
          fs.copyFileSync(src, dest);
        }
      }
    }

    const targetPath = path.join(UPLOADED_DIR, REQUIRED_FILENAMES[slot]);
    fs.copyFileSync(tempFilePath, targetPath);

    // Quick header sanity check to reject empty or obviously malformed files
    const stat = fs.statSync(targetPath);
    if (stat.size === 0) {
      fs.unlinkSync(targetPath);
      throw new Error(`The uploaded file "${path.basename(originalFilename)}" is empty.`);
    }
    const fd = fs.openSync(targetPath, 'r');
    const buf = Buffer.alloc(Math.min(2048, stat.size));
    fs.readSync(fd, buf, 0, buf.length, 0);
    fs.closeSync(fd);
    const firstLine = buf.toString('utf8').split(/\r?\n/)[0]?.toUpperCase() ?? '';
    const expectedJoin = slot === 'patients' ? 'ID' : 'PATIENT';
    if (!firstLine.includes(expectedJoin)) {
      throw new Error(
        `This file is missing the required "${slot === 'patients' ? 'Id' : 'PATIENT'}" column header needed to connect records safely.`
      );
    }

    this.activeFolder = UPLOADED_DIR;
    const isUsingAnySample = !fs.existsSync(path.join(UPLOADED_DIR, '.all_custom'));
    const safeLabel = `Your uploaded ${REQUIRED_FILENAMES[slot]}${isUsingAnySample ? ' + companion files' : ''}`;
    const snap = await this.runFromFolder(UPLOADED_DIR, false, safeLabel);
    return snap.payload;
  }

  public async rerunActivePipeline(): Promise<CoherentDashboardPayload> {
    await this.ensureReady();
    if (hasAllFourCsvs(DEFAULT_REAL_DIR)) {
      this.activeFolder = DEFAULT_REAL_DIR;
      const snap = await this.runFromFolder(DEFAULT_REAL_DIR, false, 'coherent-clinical-data-csv');
      return snap.payload;
    }
    const isSample = this.activeFolder === SAMPLE_DIR;
    const label = isSample ? 'Sample preview (ready for your real data)' : 'Uploaded data folder';
    const snap = await this.runFromFolder(this.activeFolder, isSample, label);
    return snap.payload;
  }

  public async resetToSample(): Promise<CoherentDashboardPayload> {
    if (fs.existsSync(UPLOADED_DIR)) {
      try {
        fs.rmSync(UPLOADED_DIR, { recursive: true, force: true });
      } catch {
        // Ignore cleanup failures
      }
    }
    ensureSampleCoherentFolder(SAMPLE_DIR);
    this.activeFolder = SAMPLE_DIR;
    const snap = await this.runFromFolder(
      SAMPLE_DIR,
      true,
      'Sample preview (ready for your real data)'
    );
    return snap.payload;
  }

  public async getOverview(): Promise<CoherentDashboardPayload> {
    await this.ensureReady();
    return (this.snapshot as PersistedCoherentSnapshot).payload;
  }

  public async runQuery(req: CustomQueryRequest): Promise<CustomQueryResponse> {
    await this.ensureReady();
    return runCustomCohortQuery((this.snapshot as PersistedCoherentSnapshot).cohort, req);
  }

  public async getBadInputTests(): Promise<BadInputTestResult[]> {
    await this.ensureReady();
    return runBadInputSuite((this.snapshot as PersistedCoherentSnapshot).cohort);
  }

  /** Privacy-safe summary CSV export: aggregate cleaning rules & funnel counts ONLY (no patient rows). */
  public async getSummaryCsvExport(): Promise<string> {
    await this.ensureReady();
    const payload = (this.snapshot as PersistedCoherentSnapshot).payload;
    const lines: string[] = [
      'Section,Item,Count,Details',
      [
        'Overview',
        'Data source',
        neutralizeCsvCell(payload.cleanPatientCount),
        neutralizeCsvCell(`${payload.dataFolderLabel} (${payload.isSampleData ? 'Sample preview' : 'Uploaded data'})`),
      ].join(','),
      [
        'Overview',
        'Rows read across all 4 files',
        neutralizeCsvCell(payload.totalRowsRead),
        neutralizeCsvCell(`${payload.totalRowsKept} kept, ${payload.totalRowsRemoved} removed`),
      ].join(','),
    ];

    for (const file of payload.files) {
      lines.push(
        [
          'Files',
          neutralizeCsvCell(file.filename),
          neutralizeCsvCell(file.rowCount),
          neutralizeCsvCell(`${file.keptRows} kept, ${file.removedRows} removed`),
        ].join(',')
      );
    }

    for (const rule of payload.cleaningRules) {
      lines.push(
        [
          'Cleaning Rule',
          neutralizeCsvCell(rule.title),
          neutralizeCsvCell(rule.affectedRows),
          neutralizeCsvCell(`${rule.outcome.toUpperCase()} — ${rule.explanation}`),
        ].join(',')
      );
    }

    for (const step of payload.researchAnswer.funnel) {
      lines.push(
        [
          'Research Question Funnel',
          neutralizeCsvCell(`Step ${step.step}: ${step.label}`),
          neutralizeCsvCell(step.suppressed ? '<10 (hidden for privacy)' : step.count),
          neutralizeCsvCell(step.note),
        ].join(',')
      );
    }

    lines.push(
      [
        'Privacy Check',
        'Same answer after shifting dates',
        neutralizeCsvCell(payload.privacy.dateShiftProof.answersMatch ? 'YES' : 'NO'),
        neutralizeCsvCell(
          `Original: ${payload.researchAnswer.suppressed ? '<10 (hidden)' : payload.researchAnswer.finalCount}, Shifted: ${payload.researchAnswer.suppressed ? '<10 (hidden)' : payload.researchAnswer.shiftedCount}`
        ),
      ].join(',')
    );

    return lines.join('\n');
  }

  public getSampleFilePath(slot: CoherentSlot): string {
    ensureSampleCoherentFolder(SAMPLE_DIR);
    return path.join(SAMPLE_DIR, REQUIRED_FILENAMES[slot]);
  }
}
