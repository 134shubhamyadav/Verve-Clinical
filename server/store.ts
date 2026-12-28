import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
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
  MINIMUM_GROUP_SIZE,
  computeSensitivityAnalysis,
  evaluateCohortMatches,
  extractCalendarDate,
  normalizeGenericDrugName,
  normalizeHbA1cValue,
  runBadInputSuite,
  runCoherentFolderPipeline,
} from './coherent.ts';
import { parseNaturalLanguageQuestion } from './nlQuery.ts';
import type {
  ChatQueryResponse,
  LiveInputTestRequest,
  LiveInputTestResponse,
  SensitivityAnalysis,
} from '../shared/types.ts';
import { ensureSampleCoherentFolder } from './sample_coherent.ts';

const ROOT_DIR = process.cwd();
const WRITABLE_BASE_DIR = process.env.VERCEL ? path.join(os.tmpdir(), 'verve-clinical-runtime') : path.resolve(ROOT_DIR, 'runtime_data');
const RUNTIME_DIR = WRITABLE_BASE_DIR;
const SNAPSHOT_PATH = path.resolve(RUNTIME_DIR, 'coherent_snapshot.json');
const BUNDLED_GZ_SNAPSHOT_PATH = path.resolve(ROOT_DIR, 'data', 'coherent_snapshot.json.gz');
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
  private pipelineLock: Promise<unknown> = Promise.resolve();
  private queryHistoryBySession = new Map<string, Array<{ description: string; ids: Set<string> }>>();

  private runSerialized<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.pipelineLock.then(fn, fn);
    this.pipelineLock = next.then(() => undefined, () => undefined);
    return next;
  }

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

    // 1. Prefer an existing precomputed CLI snapshot (e.g. from npm run pipeline -- --data .)
    if (fs.existsSync(SNAPSHOT_PATH)) {
      try {
        const raw = fs.readFileSync(SNAPSHOT_PATH, 'utf8');
        const parsed = JSON.parse(raw) as PersistedCoherentSnapshot;
        if (parsed?.payload?.files?.length === 4 && Array.isArray(parsed.cohort)) {
          this.snapshot = parsed;
          this.auditHistory = parsed.payload.auditHistory ?? [];
          if (hasAllFourCsvs(DEFAULT_REAL_DIR) && !parsed.payload.isSampleData) {
            this.activeFolder = DEFAULT_REAL_DIR;
          } else if (hasAllFourCsvs(ROOT_DIR) && !parsed.payload.isSampleData) {
            this.activeFolder = ROOT_DIR;
          } else if (hasAllFourCsvs(UPLOADED_DIR) && !parsed.payload.isSampleData) {
            this.activeFolder = UPLOADED_DIR;
          } else {
            ensureSampleCoherentFolder(SAMPLE_DIR);
            this.activeFolder = SAMPLE_DIR;
          }
          return;
        }
      } catch {
        // Fall through to bundled gzipped snapshot
      }
    }

    // 1b. Load bundled de-identified real dataset snapshot (used on Vercel / fresh clones)
    if (fs.existsSync(BUNDLED_GZ_SNAPSHOT_PATH)) {
      try {
        const gzBuf = fs.readFileSync(BUNDLED_GZ_SNAPSHOT_PATH);
        const raw = zlib.gunzipSync(gzBuf).toString('utf8');
        const parsed = JSON.parse(raw) as PersistedCoherentSnapshot;
        if (parsed?.payload?.files?.length === 4 && Array.isArray(parsed.cohort)) {
          this.snapshot = parsed;
          this.auditHistory = parsed.payload.auditHistory ?? [];
          ensureSampleCoherentFolder(SAMPLE_DIR);
          this.activeFolder = SAMPLE_DIR;
          return;
        }
      } catch {
        // Fall through to folder detection / sample generation
      }
    }

    // 2. If the real coherent-clinical-data-csv folder is already dropped in the project root, use it
    if (hasAllFourCsvs(DEFAULT_REAL_DIR)) {
      this.activeFolder = DEFAULT_REAL_DIR;
      await this.runFromFolder(DEFAULT_REAL_DIR, false, 'coherent-clinical-data-csv');
      return;
    }

    // 3. If all four real CSV files are placed directly in the project root, use them automatically
    if (hasAllFourCsvs(ROOT_DIR)) {
      this.activeFolder = ROOT_DIR;
      await this.runFromFolder(ROOT_DIR, false, 'Project CSV dataset (root folder)');
      return;
    }

    // 4. Otherwise generate a clearly labeled sample preview so the website works immediately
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
    const safeLabel = `Your uploaded ${REQUIRED_FILENAMES[slot]}`;
    const snap = await this.runFromFolder(UPLOADED_DIR, false, safeLabel);
    return snap.payload;
  }

  public async rerunActivePipeline(): Promise<CoherentDashboardPayload> {
    await this.ensureReady();
    return this.runSerialized(async () => {
      if (this.activeFolder === UPLOADED_DIR && hasAllFourCsvs(UPLOADED_DIR)) {
        const snap = await this.runFromFolder(UPLOADED_DIR, false, 'Uploaded data folder');
        return snap.payload;
      }
      if (hasAllFourCsvs(DEFAULT_REAL_DIR)) {
        this.activeFolder = DEFAULT_REAL_DIR;
        const snap = await this.runFromFolder(DEFAULT_REAL_DIR, false, 'coherent-clinical-data-csv');
        return snap.payload;
      }
      if (hasAllFourCsvs(ROOT_DIR)) {
        this.activeFolder = ROOT_DIR;
        const snap = await this.runFromFolder(ROOT_DIR, false, 'Project CSV dataset (root folder)');
        return snap.payload;
      }
      // On Vercel / bundled snapshot deployments without raw CSVs on disk, keep the bundled real snapshot
      if (this.snapshot && !this.snapshot.payload.isSampleData) {
        return this.snapshot.payload;
      }
      const isSample = this.activeFolder === SAMPLE_DIR;
      const label = isSample ? 'Sample preview (ready for your real data)' : 'Uploaded data folder';
      const snap = await this.runFromFolder(this.activeFolder, isSample, label);
      return snap.payload;
    });
  }

  public async resetToSample(): Promise<CoherentDashboardPayload> {
    return this.runSerialized(async () => {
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
    });
  }

  public async getOverview(): Promise<CoherentDashboardPayload> {
    await this.ensureReady();
    return (this.snapshot as PersistedCoherentSnapshot).payload;
  }

  public async runQuery(req: CustomQueryRequest, sessionId = 'default'): Promise<CustomQueryResponse> {
    await this.ensureReady();
    const cohort = (this.snapshot as PersistedCoherentSnapshot).cohort;
    const { matchedIds, description } = evaluateCohortMatches(cohort, req);
    const matched = matchedIds.size;

    const history = this.queryHistoryBySession.get(sessionId) ?? [];

    // 1. Refuse small groups (< 10)
    if (matched < MINIMUM_GROUP_SIZE) {
      return {
        allowed: false,
        count: null,
        message: `Answer hidden for privacy: fewer than ${MINIMUM_GROUP_SIZE} people matched this question. Try making your search broader.`,
        description,
        dateMode: req.useShiftedDates ? 'shifted' : 'original',
        minimumGroupSize: MINIMUM_GROUP_SIZE,
        blockedReason: 'small_group',
        sessionQueryCount: history.length,
      };
    }

    // 2. Live differencing-attack guard: block overlapping queries that isolate 1–9 people (0 < |A\B| < 10 or 0 < |B\A| < 10)
    for (const prev of history) {
      if (prev.description === description) continue; // exact repeat is safe
      let onlyInNew = 0;
      for (const id of matchedIds) {
        if (!prev.ids.has(id)) {
          onlyInNew += 1;
          if (onlyInNew >= MINIMUM_GROUP_SIZE) break;
        }
      }
      let onlyInPrev = 0;
      for (const id of prev.ids) {
        if (!matchedIds.has(id)) {
          onlyInPrev += 1;
          if (onlyInPrev >= MINIMUM_GROUP_SIZE) break;
        }
      }

      const isolatesSmallGroup =
        (onlyInNew > 0 && onlyInNew < MINIMUM_GROUP_SIZE) ||
        (onlyInPrev > 0 && onlyInPrev < MINIMUM_GROUP_SIZE);

      if (isolatesSmallGroup) {
        return {
          allowed: false,
          count: null,
          message: `Blocked to prevent a combined-query attack: comparing this question with your earlier search ("${prev.description}") would isolate fewer than ${MINIMUM_GROUP_SIZE} people.`,
          description,
          dateMode: req.useShiftedDates ? 'shifted' : 'original',
          minimumGroupSize: MINIMUM_GROUP_SIZE,
          blockedReason: 'differencing_risk',
          sessionQueryCount: history.length,
        };
      }
    }

    // Record query cohort server-side only (never sent to client)
    if (!history.some((h) => h.description === description)) {
      history.push({ description, ids: matchedIds });
      if (history.length > 15) history.shift();
      this.queryHistoryBySession.set(sessionId, history);
    }

    return {
      allowed: true,
      count: matched,
      message: `${matched.toLocaleString('en-US')} people matched your question.`,
      description,
      dateMode: req.useShiftedDates ? 'shifted' : 'original',
      minimumGroupSize: MINIMUM_GROUP_SIZE,
      sessionQueryCount: history.length,
    };
  }

  public clearQuerySession(sessionId = 'default'): void {
    this.queryHistoryBySession.delete(sessionId);
  }

  public async getSensitivityAnalysis(): Promise<SensitivityAnalysis> {
    await this.ensureReady();
    return computeSensitivityAnalysis((this.snapshot as PersistedCoherentSnapshot).cohort);
  }

  public async runChatQuery(question: string, sessionId = 'default'): Promise<ChatQueryResponse> {
    await this.ensureReady();
    const snap = this.snapshot as PersistedCoherentSnapshot;
    const parsed = parseNaturalLanguageQuestion(
      question,
      snap.conditionCatalog ?? {},
      snap.medicineCatalog ?? []
    );

    if (parsed.blockedForPii) {
      return {
        question,
        reply: parsed.piiMessage ?? 'I can only return safe group counts — never personal details.',
        allowed: false,
        count: null,
        understoodTags: [],
        parsedQuery: parsed.query,
        blockedReason: 'pii_request',
      };
    }

    if (!parsed.hasAnyFilter && !/\b(how many|total|all patients|count)\b/i.test(question)) {
      return {
        question,
        reply:
          'I could not recognize a medical condition, medicine, lab test, or age range in that sentence. Try asking something like: "How many patients aged 18 or over when they started metformin, with type 2 diabetes, had at least one HbA1c above 5.7% after their first metformin date?"',
        allowed: false,
        count: null,
        understoodTags: [],
        parsedQuery: parsed.query,
        blockedReason: 'unrecognized',
      };
    }

    const res = await this.runQuery(parsed.query, sessionId);
    const reply = res.allowed
      ? `There ${res.count === 1 ? 'is' : 'are'} ${res.count?.toLocaleString('en-US')} matching patients (using ${res.dateMode === 'shifted' ? 'shifted private dates' : 'calendar dates as written'}).`
      : res.message;

    return {
      question,
      reply,
      allowed: res.allowed,
      count: res.count,
      understoodTags: parsed.understoodTags,
      parsedQuery: parsed.query,
      blockedReason: res.blockedReason,
      sessionQueryCount: res.sessionQueryCount,
    };
  }

  public testLiveInput(req: LiveInputTestRequest): LiveInputTestResponse {
    if (req.kind === 'date') {
      const res = extractCalendarDate(req.value, { disallowFuture: true });
      if (!res.date) {
        return {
          kind: 'date',
          accepted: false,
          status: 'blocked',
          headline: res.error ?? 'Date rejected',
          normalizedValue: null,
          explanation: 'Invalid, impossible, or future dates are rejected before age and timeline math run.',
        };
      }
      const changed = res.wasTimestamp || res.wasReformatted;
      return {
        kind: 'date',
        accepted: true,
        status: changed ? 'fixed' : 'accepted',
        headline: changed ? `Normalized to ${res.date}` : `Accepted as ${res.date}`,
        normalizedValue: res.date,
        explanation: res.wasTimestamp
          ? 'Trimmed the timestamp straight to calendar YYYY-MM-DD with zero timezone shifting.'
          : res.wasReformatted
            ? 'Reformatted slash/dash date into standard YYYY-MM-DD.'
            : 'Already a valid calendar date in YYYY-MM-DD format.',
      };
    }

    if (req.kind === 'hba1c') {
      const unit = req.unit ?? '%';
      const res = normalizeHbA1cValue(req.value, unit);
      if (res.valuePct === null) {
        return {
          kind: 'hba1c',
          accepted: false,
          status: 'blocked',
          headline: res.error ?? 'HbA1c value rejected',
          normalizedValue: null,
          explanation: 'Only realistic HbA1c values in % (or convertible IFCC mmol/mol) are allowed into the clean store.',
        };
      }
      return {
        kind: 'hba1c',
        accepted: true,
        status: res.convertedUnit ? 'fixed' : 'accepted',
        headline: res.convertedUnit ? `Converted to ${res.valuePct}%` : `Accepted as ${res.valuePct}%`,
        normalizedValue: `${res.valuePct}%`,
        explanation: res.convertedUnit
          ? 'Automatically converted from IFCC mmol/mol into standard NGSP percentage (%).'
          : 'Valid HbA1c measurement within realistic clinical bounds (2–25%).',
      };
    }

    const generic = normalizeGenericDrugName(req.value);
    const blocked = !req.value.trim() || generic === 'unknown';
    return {
      kind: 'drug',
      accepted: !blocked,
      status: blocked ? 'blocked' : req.value.trim().toLowerCase() === generic ? 'accepted' : 'fixed',
      headline: blocked ? 'Blank or unreadable medicine label' : `Normalized to "${generic}"`,
      normalizedValue: blocked ? null : generic,
      explanation: blocked
        ? 'Empty drug labels cannot be grouped safely.'
        : 'Stripped strength, salt form, release type, and dosage form so every formulation counts together.',
    };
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
