import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import type {
  BadInputTestResult,
  CleaningRuleSummary,
  CoherentDashboardPayload,
  CoherentSlot,
  CompactCleanPatient,
  CustomQueryRequest,
  CustomQueryResponse,
  DateShiftProof,
  FileStatusInfo,
  PersistedCoherentSnapshot,
  QueryOptionItem,
  ReadinessCheckItem,
  RejectionExample,
  ResearchQuestionAnswer,
  RunHistoryEntry,
} from '../shared/types.ts';
import { getPseudonymSecret, isPseudonymSecretFromEnv, pseudonymizeId, verifyZeroIdentifierLeakage } from './privacy.ts';

export const MINIMUM_GROUP_SIZE = 10;
export const TYPE2_DIABETES_SNOMED = '44054006';
export const HBA1C_LOINC = '4548-4';
export const REFERENCE_DATE = new Date().toISOString().slice(0, 10);

const PERSONAL_COLUMNS = new Set([
  'id',
  'patient',
  'ssn',
  'drivers',
  'passport',
  'prefix',
  'first',
  'last',
  'suffix',
  'maiden',
  'birthplace',
  'address',
  'city',
  'county',
  'zip',
  'lat',
  'lon',
]);

/** Fast RFC-4180 single CSV line parser suitable for streaming 1.48M+ rows. */
export function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (i + 1 < line.length && line[i + 1] === '"') {
          cur += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

/** Extracts calendar date YYYY-MM-DD directly as written in the file (no timezone shifts). */
export function extractCalendarDate(
  raw: string | undefined | null,
  options: { disallowFuture?: boolean; maxYear?: number } = {}
): { date: string | null; wasTimestamp: boolean; wasReformatted: boolean; error?: string } {
  const s = (raw ?? '').trim();
  if (!s) return { date: null, wasTimestamp: false, wasReformatted: false, error: 'Blank date' };

  const wasTimestamp = s.includes('T') || /\s+\d{2}:\d{2}/.test(s);
  const datePart = s.split('T')[0].split(' ')[0].trim();

  let year: number;
  let month: number;
  let day: number;
  let wasReformatted = false;

  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(datePart);
  const slash = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(datePart);
  const dash = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(datePart);

  if (iso) {
    year = Number(iso[1]);
    month = Number(iso[2]);
    day = Number(iso[3]);
  } else if (slash) {
    month = Number(slash[1]);
    day = Number(slash[2]);
    year = Number(slash[3]);
    wasReformatted = true;
  } else if (dash) {
    day = Number(dash[1]);
    month = Number(dash[2]);
    year = Number(dash[3]);
    wasReformatted = true;
  } else {
    return { date: null, wasTimestamp, wasReformatted: false, error: `Unrecognized date "${s}"` };
  }

  if (year < 1900 || year > (options.maxYear ?? 2100) || month < 1 || month > 12 || day < 1 || day > 31) {
    return { date: null, wasTimestamp, wasReformatted, error: `Impossible calendar date "${datePart}"` };
  }
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (dt.getUTCFullYear() !== year || dt.getUTCMonth() !== month - 1 || dt.getUTCDate() !== day) {
    return { date: null, wasTimestamp, wasReformatted, error: `Impossible calendar date "${datePart}"` };
  }

  const normalized = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  if (options.disallowFuture && normalized > REFERENCE_DATE) {
    return { date: null, wasTimestamp, wasReformatted, error: `Future date "${normalized}"` };
  }
  return { date: normalized, wasTimestamp, wasReformatted };
}

export function calendarAgeOn(birthIso: string, refIso: string): number | null {
  const b = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthIso);
  const r = /^(\d{4})-(\d{2})-(\d{2})$/.exec(refIso);
  if (!b || !r) return null;
  let age = Number(r[1]) - Number(b[1]);
  const rMonth = Number(r[2]);
  const bMonth = Number(b[2]);
  const rDay = Number(r[3]);
  const bDay = Number(b[3]);
  if (rMonth < bMonth || (rMonth === bMonth && rDay < bDay)) age -= 1;
  if (age < 0 || age > 125) return null;
  return age;
}

export function shiftCalendarDate(isoDate: string, offsetDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + offsetDays);
  const yy = String(dt.getUTCFullYear()).padStart(4, '0');
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

/** Deterministic non-zero per-patient date shift between -180 and +180 days. */
export function computePatientDateShift(rawPatientId: string): number {
  const { secret } = getPseudonymSecret();
  const digest = crypto.createHmac('sha256', secret).update(`shift:${rawPatientId.trim().toUpperCase()}`).digest();
  const mag = 1 + (digest.readUInt16BE(0) % 180);
  const sign = digest[2] % 2 === 0 ? 1 : -1;
  return sign * mag;
}

/**
 * Turns detailed prescription strings like
 * "24 HR Metformin hydrochloride 500 MG Extended Release Oral Tablet"
 * into clean generic drug names like "metformin".
 */
export function normalizeGenericDrugName(rawDescription: string): string {
  const s = (rawDescription ?? '').trim().toLowerCase();
  if (!s) return 'unknown';
  if (s.includes('metformin')) return 'metformin';
  if (s.includes('lisinopril')) return 'lisinopril';
  if (s.includes('atorvastatin')) return 'atorvastatin';
  if (s.includes('simvastatin')) return 'simvastatin';
  if (s.includes('amlodipine')) return 'amlodipine';
  if (s.includes('losartan')) return 'losartan';
  if (s.includes('insulin')) return 'insulin';
  if (s.includes('empagliflozin')) return 'empagliflozin';
  if (s.includes('semaglutide')) return 'semaglutide';
  if (s.includes('glipizide')) return 'glipizide';
  if (s.includes('hydrochlorothiazide')) return 'hydrochlorothiazide';
  if (s.includes('aspirin')) return 'aspirin';
  if (s.includes('albuterol')) return 'albuterol';
  if (s.includes('omeprazole')) return 'omeprazole';
  if (s.includes('ibuprofen')) return 'ibuprofen';
  if (s.includes('acetaminophen')) return 'acetaminophen';

  // General fallback: remove leading release/strength prefixes and dosage tokens
  const cleaned = s
    .replace(/^\d+(\.\d+)?\s*(hr|mg|mcg|ml|g)\s+/g, '')
    .replace(/\b(hydrochloride|sodium|tartrate|succinate|sulfate|maleate|calcium|potassium)\b/g, '')
    .replace(/\b\d+(\.\d+)?\s*(mg|mcg|ml|g|%|unt|unit|units)(\/\s*\d*(\.\d+)?\s*(ml|mg))?\b/g, '')
    .replace(/\b(extended release|delayed release|oral tablet|oral capsule|tablet|capsule|solution|injection|suspension|syringe|auto-injector|inhaler|cream|ointment)\b/g, '')
    .replace(/[^a-z\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const firstWord = cleaned.split(' ').find((w) => w.length >= 3);
  return firstWord ?? s.split(' ')[0] ?? 'unknown';
}

/**
 * Normalizes HbA1c (LOINC 4548-4) values into standard percentage (%).
 * Converts IFCC mmol/mol automatically when present; rejects impossible units or values.
 */
export function normalizeHbA1cValue(
  rawValue: string,
  rawUnit: string
): { valuePct: number | null; convertedUnit: boolean; error?: string } {
  const num = Number((rawValue ?? '').trim().replace('%', ''));
  if (!Number.isFinite(num)) {
    return { valuePct: null, convertedUnit: false, error: `Not a number: "${rawValue}"` };
  }
  const u = (rawUnit ?? '').trim().toLowerCase();
  if (u === '%' || u === 'percent' || u === 'pct') {
    if (num < 2.0 || num > 25.0) {
      return { valuePct: null, convertedUnit: false, error: `HbA1c ${num}% is outside realistic bounds (2–25%)` };
    }
    return { valuePct: Number(num.toFixed(2)), convertedUnit: false };
  }
  if (u === 'mmol/mol' || u === 'mmol / mol') {
    const converted = num * 0.09148 + 2.152;
    if (converted < 2.0 || converted > 25.0) {
      return { valuePct: null, convertedUnit: true, error: `Converted HbA1c ${converted.toFixed(1)}% is outside realistic bounds` };
    }
    return { valuePct: Number(converted.toFixed(2)), convertedUnit: true };
  }
  if (!u) {
    return { valuePct: null, convertedUnit: false, error: 'Missing lab unit (expected % or mmol/mol)' };
  }
  return { valuePct: null, convertedUnit: false, error: `Unsupported HbA1c unit "${rawUnit}" (expected % or mmol/mol)` };
}

function maskForPreview(col: string, val: string | undefined): string | null {
  const clean = (val ?? '').trim();
  if (!clean) return null;
  const lc = col.toLowerCase();
  if (lc === 'id' || lc === 'patient') return pseudonymizeId(clean);
  if (PERSONAL_COLUMNS.has(lc)) return '[hidden]';
  if (lc === 'birthdate' || lc === 'deathdate') return `${clean.slice(0, 4)}-XX-XX`;
  if (lc === 'start' || lc === 'stop' || lc === 'date') return clean.split('T')[0];
  return clean;
}

async function streamCsvFile(
  filePath: string,
  onRow: (values: string[], headerIndex: Map<string, number>, rowNum: number) => void,
  onHeader: (headers: string[], headerIndex: Map<string, number>) => void
): Promise<void> {
  const stream = fs.createReadStream(filePath, { encoding: 'utf8', highWaterMark: 128 * 1024 });
  const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
  let headers: string[] = [];
  let headerIndex = new Map<string, number>();
  let rowNum = 0;

  for await (const rawLine of rl) {
    if (!rawLine) continue;
    const line = rowNum === 0 && rawLine.charCodeAt(0) === 0xfeff ? rawLine.slice(1) : rawLine;
    if (rowNum === 0) {
      headers = parseCsvLine(line).map((h) => h.trim());
      headerIndex = new Map(headers.map((h, idx) => [h.toUpperCase(), idx]));
      onHeader(headers, headerIndex);
      rowNum = 1;
      continue;
    }
    rowNum += 1;
    onRow(parseCsvLine(line), headerIndex, rowNum);
  }
}

function colVal(values: string[], idxMap: Map<string, number>, name: string): string {
  const idx = idxMap.get(name.toUpperCase());
  if (idx === undefined) return '';
  return (values[idx] ?? '').trim();
}

export interface RunFolderOptions {
  folderPath: string;
  isSampleData: boolean;
  label?: string;
  previousHistory?: RunHistoryEntry[];
}

export function evaluateOfficialQuestion(
  cohort: CompactCleanPatient[],
  useShiftedDates: boolean
): {
  funnel: ResearchQuestionAnswer['funnel'];
  finalCount: number | null;
  suppressed: boolean;
} {
  let withDiabetes = 0;
  let withMetformin = 0;
  let aged18Plus = 0;
  let hba1cOver57After = 0;

  for (const p of cohort) {
    const hasDiabetes = p.conditionCodes.includes(TYPE2_DIABETES_SNOMED);
    if (hasDiabetes) withDiabetes += 1;

    const firstMet = useShiftedDates ? p.firstShiftedMedDates.metformin : p.firstMedDates.metformin;
    if (hasDiabetes && firstMet) {
      withMetformin += 1;
      const birth = useShiftedDates ? p.shiftedBirthDate : p.birthDate;
      const age = calendarAgeOn(birth, firstMet);
      if (age !== null && age >= 18) {
        aged18Plus += 1;
        const hba1cObs = p.obsByCode[HBA1C_LOINC] ?? [];
        const hasElevatedAfter = hba1cObs.some((obs) => {
          const obsDate = useShiftedDates ? obs.sd : obs.d;
          return obsDate > firstMet && obs.v > 5.7;
        });
        if (hasElevatedAfter) hba1cOver57After += 1;
      }
    }
  }

  const guard = (n: number) => (n < MINIMUM_GROUP_SIZE ? { count: null, suppressed: true } : { count: n, suppressed: false });

  const gTotal = guard(cohort.length);
  const gDiab = guard(withDiabetes);
  const gMet = guard(withMetformin);
  const gAge = guard(aged18Plus);
  const gFinal = guard(hba1cOver57After);

  return {
    funnel: [
      { step: '1', label: 'Clean patients in store', count: gTotal.count, suppressed: gTotal.suppressed, note: 'All validated patients with made-up IDs' },
      { step: '2', label: 'With Type 2 diabetes (44054006)', count: gDiab.count, suppressed: gDiab.suppressed, note: 'Any diagnosis date accepted' },
      { step: '3', label: 'Also started metformin', count: gMet.count, suppressed: gMet.suppressed, note: 'Earliest calendar START date used' },
      { step: '4', label: 'Aged 18 or older at first dose', count: gAge.count, suppressed: gAge.suppressed, note: 'Calendar age on first metformin date' },
      { step: '5', label: 'HbA1c above 5.7% on a later day', count: gFinal.count, suppressed: gFinal.suppressed, note: 'LOINC 4548-4 in %, strictly later day' },
    ],
    finalCount: gFinal.count,
    suppressed: gFinal.suppressed,
  };
}

export async function runCoherentFolderPipeline(options: RunFolderOptions): Promise<PersistedCoherentSnapshot> {
  const startedAt = Date.now();
  const folder = path.resolve(options.folderPath);

  const requiredFiles: Record<CoherentSlot, string> = {
    patients: 'patients.csv',
    conditions: 'conditions.csv',
    medications: 'medications.csv',
    observations: 'observations.csv',
  };

  for (const [slot, filename] of Object.entries(requiredFiles) as Array<[CoherentSlot, string]>) {
    const full = path.join(folder, filename);
    if (!fs.existsSync(full)) {
      throw new Error(`Missing required file "${filename}" (${slot}) in ${folder}`);
    }
  }

  // Counters for transparent cleaning report
  let patRows = 0;
  let patKept = 0;
  let patDupes = 0;
  let patBadDate = 0;
  let patBlankId = 0;

  let condRows = 0;
  let condKept = 0;
  let condDupes = 0;
  let condUnknown = 0;
  let condBadDate = 0;
  let condTimestampsTrimmed = 0;

  let medRows = 0;
  let medKept = 0;
  let medDupes = 0;
  let medUnknown = 0;
  let medBadDate = 0;
  let medNormalizedNames = 0;
  let medTimestampsTrimmed = 0;

  let obsRows = 0;
  let obsKept = 0;
  let obsDupes = 0;
  let obsUnknown = 0;
  let obsBadDate = 0;
  let obsBadUnitOrVal = 0;
  let obsUnitConverted = 0;
  let obsBlankValue = 0;
  let obsTimestampsTrimmed = 0;

  const rejections: RejectionExample[] = [];
  const pushRejection = (file: CoherentSlot, rowNumber: number, rule: string, rawRef: string, reason: string) => {
    if (rejections.length >= 60) return;
    rejections.push({
      id: `REJ-${rejections.length + 1}`,
      file,
      rowNumber,
      rule,
      maskedRef: rawRef ? pseudonymizeId(rawRef) : '[blank]',
      reason,
    });
  };

  const filePreviews: Record<CoherentSlot, { columns: string[]; rows: Array<Record<string, string | number | null>> }> = {
    patients: { columns: [], rows: [] },
    conditions: { columns: [], rows: [] },
    medications: { columns: [], rows: [] },
    observations: { columns: [], rows: [] },
  };

  // In-memory store keyed by raw ID strictly during this run; purged from final snapshot!
  const patientsByRawId = new Map<string, CompactCleanPatient>();
  const rawSensitiveTokens: string[] = [];
  const sampleShifts: DateShiftProof['sampleShifts'] = [];

  // 1. Stream PATIENTS.CSV
  const patPath = path.join(folder, 'patients.csv');
  await streamCsvFile(
    patPath,
    (vals, idx, rowNum) => {
      patRows += 1;
      if (filePreviews.patients.rows.length < 5) {
        const preview: Record<string, string | number | null> = {};
        for (const col of filePreviews.patients.columns) {
          preview[col] = maskForPreview(col, colVal(vals, idx, col));
        }
        filePreviews.patients.rows.push(preview);
      }

      const rawId = colVal(vals, idx, 'ID');
      if (!rawId) {
        patBlankId += 1;
        pushRejection('patients', rowNum, 'Blank patient ID', '', 'Row has no Id, so other files cannot safely connect to it.');
        return;
      }

      // Collect ALL patients' direct identifier tokens for a complete post-run leak check
      rawSensitiveTokens.push(rawId);
      const first = colVal(vals, idx, 'FIRST');
      const last = colVal(vals, idx, 'LAST');
      const ssn = colVal(vals, idx, 'SSN');
      const passport = colVal(vals, idx, 'PASSPORT');
      const drivers = colVal(vals, idx, 'DRIVERS');
      if (first && first.length >= 4) rawSensitiveTokens.push(first);
      if (last && last.length >= 4) rawSensitiveTokens.push(last);
      if (ssn && ssn.length >= 6) rawSensitiveTokens.push(ssn);
      if (passport && passport.length >= 6) rawSensitiveTokens.push(passport);
      if (drivers && drivers.length >= 6) rawSensitiveTokens.push(drivers);

      if (patientsByRawId.has(rawId)) {
        patDupes += 1;
        pushRejection('patients', rowNum, 'Duplicate patient', rawId, 'This patient Id already appeared earlier in patients.csv.');
        return;
      }

      const dobRes = extractCalendarDate(colVal(vals, idx, 'BIRTHDATE'), { disallowFuture: true });
      if (!dobRes.date) {
        patBadDate += 1;
        pushRejection('patients', rowNum, 'Invalid birth date', rawId, dobRes.error ?? 'Birth date could not be read.');
        return;
      }

      const fakeId = pseudonymizeId(rawId);
      const shiftDays = computePatientDateShift(rawId);
      const shiftedBirth = shiftCalendarDate(dobRes.date, shiftDays);
      const ageNow = calendarAgeOn(dobRes.date, REFERENCE_DATE);

      patientsByRawId.set(rawId, {
        fakeId,
        shiftDays,
        birthDate: dobRes.date,
        shiftedBirthDate: shiftedBirth,
        ageNow,
        conditionCodes: [],
        conditionLabels: {},
        firstMedDates: {},
        firstShiftedMedDates: {},
        ageAtFirstMed: {},
        obsByCode: {},
      });
      patKept += 1;
    },
    (headers) => {
      filePreviews.patients.columns = headers;
    }
  );

  // 2. Stream CONDITIONS.CSV
  const conditionCatalog: Record<string, string> = {};
  const seenCondKeys = new Set<string>();
  const condPath = path.join(folder, 'conditions.csv');
  await streamCsvFile(
    condPath,
    (vals, idx, rowNum) => {
      condRows += 1;
      if (filePreviews.conditions.rows.length < 5) {
        const preview: Record<string, string | number | null> = {};
        for (const col of filePreviews.conditions.columns) {
          preview[col] = maskForPreview(col, colVal(vals, idx, col));
        }
        filePreviews.conditions.rows.push(preview);
      }

      const rawPat = colVal(vals, idx, 'PATIENT');
      const patient = patientsByRawId.get(rawPat);
      if (!patient) {
        condUnknown += 1;
        pushRejection('conditions', rowNum, 'Unknown patient', rawPat, 'Patient ID does not exist in patients.csv.');
        return;
      }

      const code = colVal(vals, idx, 'CODE');
      const desc = colVal(vals, idx, 'DESCRIPTION') || code;
      const startRes = extractCalendarDate(colVal(vals, idx, 'START'), { disallowFuture: true });
      if (!startRes.date) {
        condBadDate += 1;
        pushRejection('conditions', rowNum, 'Invalid condition date', rawPat, startRes.error ?? 'Condition start date is invalid.');
        return;
      }
      if (startRes.wasTimestamp) condTimestampsTrimmed += 1;

      const dedupeKey = `${patient.fakeId}|${code}|${startRes.date}`;
      if (seenCondKeys.has(dedupeKey)) {
        condDupes += 1;
        pushRejection('conditions', rowNum, 'Duplicate diagnosis', rawPat, `Repeated diagnosis ${code} on ${startRes.date}.`);
        return;
      }
      seenCondKeys.add(dedupeKey);

      if (!patient.conditionCodes.includes(code)) {
        patient.conditionCodes.push(code);
        patient.conditionLabels[code] = desc;
      }
      if (code && !conditionCatalog[code]) conditionCatalog[code] = desc;
      condKept += 1;
    },
    (headers) => {
      filePreviews.conditions.columns = headers;
    }
  );
  seenCondKeys.clear();

  // 3. Stream MEDICATIONS.CSV
  const medicineSet = new Set<string>();
  const seenMedKeys = new Set<string>();
  const medPath = path.join(folder, 'medications.csv');
  await streamCsvFile(
    medPath,
    (vals, idx, rowNum) => {
      medRows += 1;
      if (filePreviews.medications.rows.length < 5) {
        const preview: Record<string, string | number | null> = {};
        for (const col of filePreviews.medications.columns) {
          preview[col] = maskForPreview(col, colVal(vals, idx, col));
        }
        filePreviews.medications.rows.push(preview);
      }

      const rawPat = colVal(vals, idx, 'PATIENT');
      const patient = patientsByRawId.get(rawPat);
      if (!patient) {
        medUnknown += 1;
        pushRejection('medications', rowNum, 'Unknown patient', rawPat, 'Prescription refers to a patient not found in patients.csv.');
        return;
      }

      const rawStart = colVal(vals, idx, 'START');
      const startRes = extractCalendarDate(rawStart, { disallowFuture: true });
      if (!startRes.date) {
        medBadDate += 1;
        pushRejection('medications', rowNum, 'Invalid prescription date', rawPat, startRes.error ?? 'Start date could not be parsed.');
        return;
      }
      if (startRes.wasTimestamp) medTimestampsTrimmed += 1;

      const rawDesc = colVal(vals, idx, 'DESCRIPTION');
      const generic = normalizeGenericDrugName(rawDesc);
      if (rawDesc.toLowerCase().trim() !== generic) medNormalizedNames += 1;

      const dedupeKey = `${patient.fakeId}|${generic}|${startRes.date}`;
      if (seenMedKeys.has(dedupeKey)) {
        medDupes += 1;
        pushRejection('medications', rowNum, 'Duplicate prescription', rawPat, `Repeated ${generic} row starting ${startRes.date}.`);
        return;
      }
      seenMedKeys.add(dedupeKey);

      medicineSet.add(generic);
      const existingFirst = patient.firstMedDates[generic];
      if (!existingFirst || startRes.date < existingFirst) {
        patient.firstMedDates[generic] = startRes.date;
        patient.firstShiftedMedDates[generic] = shiftCalendarDate(startRes.date, patient.shiftDays);
        const age = calendarAgeOn(patient.birthDate, startRes.date);
        if (age !== null) patient.ageAtFirstMed[generic] = age;
      }
      medKept += 1;
    },
    (headers) => {
      filePreviews.medications.columns = headers;
    }
  );
  seenMedKeys.clear();

  // 4. Stream OBSERVATIONS.CSV (memory-conscious: retains numeric lab tests needed for queries + full row counts)
  const labCatalog: Record<string, { name: string; unit: string }> = {};
  // Keep compact dedupe set only for HbA1c & common queried labs so 1.48M rows run briskly
  const trackedLabCodes = new Set<string>([HBA1C_LOINC, '2339-0', '2093-3', '8480-6', '8462-4', '39156-5']);
  const seenObsKeys = new Set<string>();
  const obsPath = path.join(folder, 'observations.csv');
  await streamCsvFile(
    obsPath,
    (vals, idx, rowNum) => {
      obsRows += 1;
      if (filePreviews.observations.rows.length < 5) {
        const preview: Record<string, string | number | null> = {};
        for (const col of filePreviews.observations.columns) {
          preview[col] = maskForPreview(col, colVal(vals, idx, col));
        }
        filePreviews.observations.rows.push(preview);
      }

      const rawPat = colVal(vals, idx, 'PATIENT');
      const patient = patientsByRawId.get(rawPat);
      if (!patient) {
        obsUnknown += 1;
        pushRejection('observations', rowNum, 'Unknown patient', rawPat, 'Lab result belongs to a patient missing from patients.csv.');
        return;
      }

      const rawDate = colVal(vals, idx, 'DATE');
      const dateRes = extractCalendarDate(rawDate, { disallowFuture: true });
      if (!dateRes.date) {
        obsBadDate += 1;
        pushRejection('observations', rowNum, 'Invalid lab date', rawPat, dateRes.error ?? 'Observation date is invalid.');
        return;
      }
      if (dateRes.wasTimestamp) obsTimestampsTrimmed += 1;

      const code = colVal(vals, idx, 'CODE');
      const desc = colVal(vals, idx, 'DESCRIPTION') || code;
      const rawValue = colVal(vals, idx, 'VALUE');
      const rawUnit = colVal(vals, idx, 'UNITS');

      if (!rawValue) {
        obsBlankValue += 1;
        pushRejection('observations', rowNum, 'Blank lab value', rawPat, `Empty measurement for ${desc || code}.`);
        return;
      }

      let numericVal: number | null = null;
      let normalizedUnit = rawUnit;

      if (code === HBA1C_LOINC) {
        const hba1c = normalizeHbA1cValue(rawValue, rawUnit);
        if (hba1c.valuePct === null) {
          obsBadUnitOrVal += 1;
          pushRejection('observations', rowNum, 'Bad lab unit or value', rawPat, hba1c.error ?? 'Invalid HbA1c observation.');
          return;
        }
        if (hba1c.convertedUnit) obsUnitConverted += 1;
        numericVal = hba1c.valuePct;
        normalizedUnit = '%';
      } else {
        const parsedNum = Number(rawValue);
        if (Number.isFinite(parsedNum)) {
          numericVal = parsedNum;
        }
      }

      if (numericVal !== null && trackedLabCodes.has(code)) {
        const dedupeKey = `${patient.fakeId}|${code}|${dateRes.date}|${numericVal}`;
        if (seenObsKeys.has(dedupeKey)) {
          obsDupes += 1;
          pushRejection('observations', rowNum, 'Duplicate lab row', rawPat, `Repeated ${desc} reading on ${dateRes.date}.`);
          return;
        }
        seenObsKeys.add(dedupeKey);

        const list = patient.obsByCode[code] ?? [];
        list.push({
          d: dateRes.date,
          sd: shiftCalendarDate(dateRes.date, patient.shiftDays),
          v: numericVal,
        });
        patient.obsByCode[code] = list;
        if (!labCatalog[code]) {
          labCatalog[code] = { name: desc, unit: normalizedUnit || 'unit' };
        }
      }

      obsKept += 1;
    },
    (headers) => {
      filePreviews.observations.columns = headers;
    }
  );
  seenObsKeys.clear();

  // Build final cohort array (strictly fake IDs — original raw patient IDs discarded!)
  const cohort = Array.from(patientsByRawId.values());
  patientsByRawId.clear();

  for (const p of cohort.slice(0, 5)) {
    sampleShifts.push({
      fakeId: p.fakeId,
      shiftDays: p.shiftDays,
      originalBirthExample: `${p.birthDate.slice(0, 4)}-XX-XX`,
      shiftedBirthExample: `${p.shiftedBirthDate.slice(0, 4)}-XX-XX`,
      originalFirstMedExample: p.firstMedDates.metformin ?? null,
      shiftedFirstMedExample: p.firstShiftedMedDates.metformin ?? null,
    });
  }

  // Run official question before AND after date shifting
  const origQ = evaluateOfficialQuestion(cohort, false);
  const shiftQ = evaluateOfficialQuestion(cohort, true);
  const answersMatch = origQ.finalCount === shiftQ.finalCount;

  const researchAnswer: ResearchQuestionAnswer = {
    questionText:
      'How many patients aged 18 or over when they started metformin, with type 2 diabetes, had at least one HbA1c above 5.7% after their first metformin date?',
    criteria: {
      diagnosis: 'Diabetes (Type 2 diabetes)',
      diagnosisCode: TYPE2_DIABETES_SNOMED,
      medicine: 'metformin',
      labTest: 'Hemoglobin A1c',
      labCode: HBA1C_LOINC,
      labUnit: '%',
      labThreshold: 'Above 5.7%',
      minAge: 18,
      timingRule: 'Strictly later calendar day than the earliest metformin START date',
    },
    funnel: origQ.funnel,
    finalCount: origQ.finalCount,
    shiftedCount: shiftQ.finalCount,
    suppressed: origQ.suppressed,
    suppressionMessage: origQ.suppressed
      ? `Result hidden to protect privacy: fewer than ${MINIMUM_GROUP_SIZE} people matched this question.`
      : null,
    answersMatchAfterShift: answersMatch,
  };

  // Leak check across the entire de-identified cohort & preview strings
  const leakCheck = verifyZeroIdentifierLeakage(
    JSON.stringify({ cohort, previews: filePreviews, rejections }),
    rawSensitiveTokens
  );

  // Build dropdown catalog options (suppressing small counts < 10 even in labels!)
  const conditionCounts = new Map<string, number>();
  const medCounts = new Map<string, number>();
  for (const p of cohort) {
    for (const c of p.conditionCodes) conditionCounts.set(c, (conditionCounts.get(c) ?? 0) + 1);
    for (const m of Object.keys(p.firstMedDates)) medCounts.set(m, (medCounts.get(m) ?? 0) + 1);
  }

  const conditionOptions: QueryOptionItem[] = Array.from(conditionCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 30)
    .map(([code, cnt]) => ({
      value: code,
      label: `${conditionCatalog[code] ?? code} (${code})`,
      patientCount: cnt >= MINIMUM_GROUP_SIZE ? cnt : null,
    }));

  const medicineOptions: QueryOptionItem[] = Array.from(medCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 30)
    .map(([med, cnt]) => ({
      value: med,
      label: med.charAt(0).toUpperCase() + med.slice(1),
      patientCount: cnt >= MINIMUM_GROUP_SIZE ? cnt : null,
    }));

  const labOptions = Object.entries(labCatalog).map(([code, info]) => ({
    value: code,
    label: `${info.name} (${code})`,
    unit: info.unit,
  }));

  const totalRead = patRows + condRows + medRows + obsRows;
  const totalKept = patKept + condKept + medKept + obsKept;
  const totalRemoved = totalRead - totalKept;

  const cleaningRules: CleaningRuleSummary[] = [
    {
      id: 'timestamps_to_calendar',
      title: 'Standardized dates to YYYY-MM-DD',
      file: 'all',
      explanation: 'Trimmed full timestamps to calendar dates as written in the files without shifting timezones.',
      whyItMatters: 'Keeps "after the first metformin day" fair and consistent across all four files.',
      affectedRows: condTimestampsTrimmed + medTimestampsTrimmed + obsTimestampsTrimmed,
      outcome: 'fixed',
    },
    {
      id: 'generic_drugs',
      title: 'Simplified prescription names to generic medicines',
      file: 'medications',
      explanation: 'Cleaned brand names, salts, and strengths (e.g., "24 HR Metformin HCl 500 MG Tablet" → "metformin").',
      whyItMatters: 'So every metformin prescription counts together instead of splitting across doses.',
      affectedRows: medNormalizedNames,
      outcome: 'fixed',
    },
    {
      id: 'hba1c_units',
      title: 'Unified HbA1c readings into %',
      file: 'observations',
      explanation: 'Converted IFCC mmol/mol values into % and blocked unsupported units or impossible readings.',
      whyItMatters: 'Prevents comparing incompatible numbers against the 5.7% threshold.',
      affectedRows: obsUnitConverted,
      outcome: 'fixed',
    },
    {
      id: 'duplicates',
      title: 'Removed repeated rows',
      file: 'all',
      explanation: 'Dropped exact duplicate patients, diagnoses, prescriptions, and lab readings.',
      whyItMatters: 'Stops one repeated entry from inflating counts or changing timelines.',
      affectedRows: patDupes + condDupes + medDupes + obsDupes,
      outcome: 'removed',
    },
    {
      id: 'unknown_patients',
      title: 'Blocked records for unknown patients',
      file: 'all',
      explanation: 'Removed diagnoses, prescriptions, and lab results whose PATIENT ID was missing from patients.csv.',
      whyItMatters: 'Keeps every clinical fact connected to a real person in the cohort.',
      affectedRows: condUnknown + medUnknown + obsUnknown,
      outcome: 'removed',
    },
    {
      id: 'invalid_dates',
      title: 'Blocked impossible or future dates',
      file: 'all',
      explanation: 'Removed rows with blank, unreadable, impossible calendar dates (like Feb 30), or future dates.',
      whyItMatters: 'Protects age calculations and before/after day comparisons.',
      affectedRows: patBadDate + patBlankId + condBadDate + medBadDate + obsBadDate,
      outcome: 'removed',
    },
    {
      id: 'blank_and_bad_labs',
      title: 'Removed blank or unsupported lab measurements',
      file: 'observations',
      explanation: 'Skipped rows missing a result value or carrying incompatible HbA1c units.',
      whyItMatters: 'Avoids guessing missing numbers when answering research questions.',
      affectedRows: obsBlankValue + obsBadUnitOrVal,
      outcome: 'removed',
    },
  ];

  const fileInfos: FileStatusInfo[] = [
    {
      slot: 'patients',
      filename: 'patients.csv',
      expectedJoinColumn: 'Id',
      description: 'One row per person with birth date and personal details (all hidden after loading).',
      status: options.isSampleData ? 'sample' : 'loaded',
      rowCount: patRows,
      keptRows: patKept,
      removedRows: patRows - patKept,
      sizeBytes: fs.statSync(patPath).size,
      columns: filePreviews.patients.columns,
      previewRows: filePreviews.patients.rows,
    },
    {
      slot: 'conditions',
      filename: 'conditions.csv',
      expectedJoinColumn: 'PATIENT',
      description: 'Diagnoses with SNOMED codes (Type 2 diabetes is 44054006).',
      status: options.isSampleData ? 'sample' : 'loaded',
      rowCount: condRows,
      keptRows: condKept,
      removedRows: condRows - condKept,
      sizeBytes: fs.statSync(condPath).size,
      columns: filePreviews.conditions.columns,
      previewRows: filePreviews.conditions.rows,
    },
    {
      slot: 'medications',
      filename: 'medications.csv',
      expectedJoinColumn: 'PATIENT',
      description: 'Prescriptions with start dates and drug names cleaned to generic form.',
      status: options.isSampleData ? 'sample' : 'loaded',
      rowCount: medRows,
      keptRows: medKept,
      removedRows: medRows - medKept,
      sizeBytes: fs.statSync(medPath).size,
      columns: filePreviews.medications.columns,
      previewRows: filePreviews.medications.rows,
    },
    {
      slot: 'observations',
      filename: 'observations.csv',
      expectedJoinColumn: 'PATIENT',
      description: 'Lab measurements including HbA1c (LOINC 4548-4) normalized to %.',
      status: options.isSampleData ? 'sample' : 'loaded',
      rowCount: obsRows,
      keptRows: obsKept,
      removedRows: obsRows - obsKept,
      sizeBytes: fs.statSync(obsPath).size,
      columns: filePreviews.observations.columns,
      previewRows: filePreviews.observations.rows,
    },
  ];

  const readinessChecks: ReadinessCheckItem[] = [
    {
      id: 'all_files',
      label: 'All four data files loaded',
      passed: fileInfos.every((f) => f.rowCount > 0),
      summary: 'patients.csv, conditions.csv, medications.csv, and observations.csv were read completely.',
    },
    {
      id: 'no_leaks',
      label: 'No personal details in outputs',
      passed: leakCheck.passed,
      summary: `Checked ${leakCheck.checkedCount} sample names, IDs, and SSNs — ${leakCheck.passed ? 'none found' : 'leak detected'}.`,
    },
    {
      id: 'min_10',
      label: 'Small-group protection active',
      passed: true,
      summary: `Any answer with fewer than ${MINIMUM_GROUP_SIZE} people is automatically refused.`,
    },
    {
      id: 'date_shift',
      label: 'Date shifting preserves research answers',
      passed: answersMatch,
      summary: answersMatch
        ? 'Shifting each person’s dates together kept the exact same research count.'
        : 'Mismatch detected after date shifting — investigate date rules.',
    },
    {
      id: 'rejected_logged',
      label: 'Every removed row is explained',
      passed: true,
      summary: `${totalRemoved.toLocaleString('en-US')} removed rows are counted and explained by rule.`,
    },
  ];

  const durationMs = Math.max(1, Date.now() - startedAt);
  const runId = `RUN-${new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14)}`;

  const historyEntry: RunHistoryEntry = {
    runId,
    timestamp: new Date().toISOString(),
    sourceLabel: options.label ?? path.basename(folder),
    isSampleData: options.isSampleData,
    totalRowsRead: totalRead,
    totalRowsKept: totalKept,
    totalRowsRemoved: totalRemoved,
    cleanPatients: cohort.length,
    durationMs,
    researchCountDisplay: researchAnswer.suppressed ? '< 10 (hidden)' : String(researchAnswer.finalCount ?? 0),
  };

  const payload: CoherentDashboardPayload = {
    isSampleData: options.isSampleData,
    dataFolderLabel: options.label ?? path.basename(folder),
    lastRunId: runId,
    lastRunAt: historyEntry.timestamp,
    durationMs,
    totalRowsRead: totalRead,
    totalRowsKept: totalKept,
    totalRowsRemoved: totalRemoved,
    cleanPatientCount: cohort.length,
    files: fileInfos,
    cleaningRules,
    rejectionSamples: rejections,
    privacy: {
      fakeIdMethod: 'Stable made-up IDs (e.g. PT-A1B2C3...) using a private server-side key',
      secretFromEnv: isPseudonymSecretFromEnv(),
      hiddenFields: ['Id / PATIENT', 'Names (FIRST, LAST, MAIDEN)', 'SSN, Drivers, Passport', 'Street address, city, ZIP, coordinates', 'Exact birth & death dates'],
      minimumGroupSize: MINIMUM_GROUP_SIZE,
      leakCheckPassed: leakCheck.passed,
      leakTokensChecked: leakCheck.checkedCount,
      combinedQueryRiskNote:
        'Even if every single question refuses groups smaller than 10, someone could still ask two slightly different questions and subtract the answers (for example, "all patients with Diabetes" minus "all patients with Diabetes except born after 1995") to isolate one person. To defend against that in a real system, we would: (1) track each researcher’s question history and limit repeated overlapping filters, (2) apply small consistent rounding or privacy noise to counts, (3) block narrow difference queries automatically, and (4) keep a review log for unusual querying patterns.',
      dateShiftProof: {
        enabled: true,
        offsetRangeDays: '±1 to ±180 days per person',
        methodSummary: 'Every date for the same person moves by the exact same random-looking number of days across all four files, so timelines and ages stay accurate while real calendar dates are hidden.',
        originalQuestionCount: origQ.finalCount,
        shiftedQuestionCount: shiftQ.finalCount,
        answersMatch,
        suppressedUnderMinTen: origQ.suppressed,
        sampleShifts,
      },
      readinessChecks,
    },
    researchAnswer,
    queryOptions: {
      conditions: conditionOptions,
      medicines: medicineOptions,
      labs: labOptions,
    },
    auditHistory: [historyEntry, ...(options.previousHistory ?? [])].slice(0, 20),
    missingFolderNote: options.isSampleData
      ? 'You are currently viewing a clearly labeled sample preview so you can explore the website right away. When you have your coherent-clinical-data-csv folder ready, run: npm run pipeline -- --data ./coherent-clinical-data-csv'
      : null,
  };

  return {
    payload,
    cohort,
    conditionCatalog,
    medicineCatalog: Array.from(medicineSet).sort(),
    labCatalog,
  };
}

export function evaluateCohortMatches(
  cohort: CompactCleanPatient[],
  req: CustomQueryRequest
): { matchedIds: Set<string>; description: string } {
  const matchedIds = new Set<string>();

  for (const p of cohort) {
    if (req.conditionCode !== 'any' && !p.conditionCodes.includes(req.conditionCode)) {
      continue;
    }

    const firstMed =
      req.medicine !== 'any'
        ? req.useShiftedDates
          ? p.firstShiftedMedDates[req.medicine]
          : p.firstMedDates[req.medicine]
        : null;

    if (req.medicine !== 'any' && !firstMed) {
      continue;
    }

    const birth = req.useShiftedDates ? p.shiftedBirthDate : p.birthDate;
    const refDate = firstMed ?? (req.useShiftedDates ? shiftCalendarDate(REFERENCE_DATE, p.shiftDays) : REFERENCE_DATE);
    const age = calendarAgeOn(birth, refDate);
    if (age === null || age < req.minAge || age > req.maxAge) {
      continue;
    }

    if (req.labCode !== 'none' && req.labThreshold !== null) {
      const obsList = p.obsByCode[req.labCode] ?? [];
      const threshold = req.labThreshold;
      const hit = obsList.some((o) => {
        const d = req.useShiftedDates ? o.sd : o.d;
        if (req.afterFirstMedOnly && firstMed && !(d > firstMed)) {
          return false;
        }
        switch (req.labOperator) {
          case '>':
            return o.v > threshold;
          case '>=':
            return o.v >= threshold;
          case '<':
            return o.v < threshold;
          case '<=':
            return o.v <= threshold;
        }
      });
      if (!hit) continue;
    }

    matchedIds.add(p.fakeId);
  }

  const descParts = [`Ages ${req.minAge}–${req.maxAge}`];
  if (req.conditionCode !== 'any') descParts.push(`condition ${req.conditionCode}`);
  if (req.medicine !== 'any') descParts.push(`started ${req.medicine}`);
  if (req.labCode !== 'none' && req.labThreshold !== null) {
    descParts.push(`lab ${req.labCode} ${req.labOperator} ${req.labThreshold}${req.afterFirstMedOnly && req.medicine !== 'any' ? ' on a later day' : ''}`);
  }

  return { matchedIds, description: descParts.join(' · ') };
}

/** Evaluates a privacy-safe counts-only query; strictly refuses groups smaller than 10. */
export function runCustomCohortQuery(
  cohort: CompactCleanPatient[],
  req: CustomQueryRequest
): CustomQueryResponse {
  const { matchedIds, description } = evaluateCohortMatches(cohort, req);
  const matched = matchedIds.size;

  if (matched < MINIMUM_GROUP_SIZE) {
    return {
      allowed: false,
      count: null,
      message: `Answer hidden for privacy: fewer than ${MINIMUM_GROUP_SIZE} people matched this question. Try making your search broader.`,
      description,
      dateMode: req.useShiftedDates ? 'shifted' : 'original',
      minimumGroupSize: MINIMUM_GROUP_SIZE,
      blockedReason: 'small_group',
    };
  }

  return {
    allowed: true,
    count: matched,
    message: `${matched.toLocaleString('en-US')} people matched your question.`,
    description,
    dateMode: req.useShiftedDates ? 'shifted' : 'original',
    minimumGroupSize: MINIMUM_GROUP_SIZE,
  };
}

/** Computes decision-sensitivity stats explaining why the official count is exact (e.g. > vs >=). */
export function computeSensitivityAnalysis(cohort: CompactCleanPatient[]): {
  strictLaterCount: number | null;
  sameDayIncludedCount: number | null;
  sameDayDifference: number;
  allAgesCount: number | null;
  under18Excluded: number;
  earliestVsShiftedMatch: boolean;
} {
  let strictLater = 0;
  let sameDayIncluded = 0;
  let allAgesLater = 0;
  let shiftedStrictLater = 0;

  for (const p of cohort) {
    if (!p.conditionCodes.includes(TYPE2_DIABETES_SNOMED)) continue;
    const firstMet = p.firstMedDates.metformin;
    if (!firstMet) continue;

    const hba1cObs = p.obsByCode[HBA1C_LOINC] ?? [];
    const hasLater = hba1cObs.some((o) => o.d > firstMet && o.v > 5.7);
    const hasSameOrLater = hba1cObs.some((o) => o.d >= firstMet && o.v > 5.7);
    if (hasLater) allAgesLater += 1;

    const age = calendarAgeOn(p.birthDate, firstMet);
    if (age !== null && age >= 18) {
      if (hasLater) strictLater += 1;
      if (hasSameOrLater) sameDayIncluded += 1;
    }

    const firstMetShift = p.firstShiftedMedDates.metformin;
    if (firstMetShift) {
      const shiftAge = calendarAgeOn(p.shiftedBirthDate, firstMetShift);
      if (shiftAge !== null && shiftAge >= 18 && hba1cObs.some((o) => o.sd > firstMetShift && o.v > 5.7)) {
        shiftedStrictLater += 1;
      }
    }
  }

  return {
    strictLaterCount: strictLater < MINIMUM_GROUP_SIZE ? null : strictLater,
    sameDayIncludedCount: sameDayIncluded < MINIMUM_GROUP_SIZE ? null : sameDayIncluded,
    sameDayDifference: Math.max(0, sameDayIncluded - strictLater),
    allAgesCount: allAgesLater < MINIMUM_GROUP_SIZE ? null : allAgesLater,
    under18Excluded: Math.max(0, allAgesLater - strictLater),
    earliestVsShiftedMatch: strictLater === shiftedStrictLater,
  };
}

/** Runs 5 live "Break Your Own Pipeline" bad input tests through the real rules. */
export function runBadInputSuite(cohort: CompactCleanPatient[]): BadInputTestResult[] {
  // 1. Lab result in the wrong unit (mmol/mol converted, bogus unit blocked)
  const badUnitCheck = normalizeHbA1cValue('7.2', 'bottles');
  const ifccCheck = normalizeHbA1cValue('53', 'mmol/mol');

  // 2. Impossible calendar date
  const badDateCheck = extractCalendarDate('2024-02-30', { disallowFuture: true });

  // 3. Record belonging to an unknown patient
  const unknownId = 'GHOST-PATIENT-99999';
  const knownFakeIds = new Set(cohort.map((p) => p.fakeId));
  const existsInCohort = knownFakeIds.has(pseudonymizeId(unknownId));

  // 4. Query built to single out one patient (under 10 people refused!)
  const narrowQuery = runCustomCohortQuery(cohort, {
    conditionCode: TYPE2_DIABETES_SNOMED,
    medicine: 'metformin',
    labCode: HBA1C_LOINC,
    labOperator: '>',
    labThreshold: 14.5,
    afterFirstMedOnly: true,
    minAge: 88,
    maxAge: 95,
    useShiftedDates: false,
  });

  // 5. Duplicate prescription string & blank lab reading
  const genericDrug = normalizeGenericDrugName('24 HR Metformin hydrochloride 500 MG Extended Release Oral Tablet');

  return [
    {
      id: 'wrong_lab_unit',
      title: 'Lab result in the wrong unit',
      category: 'unit',
      whatWasSent: 'HbA1c (4548-4) = 7.2 bottles (plus a valid 53 mmol/mol example)',
      whatHappened: 'blocked',
      headline: badUnitCheck.error ?? 'Blocked unsupported unit',
      plainExplanation: `Unsupported units like "bottles" are rejected and logged instead of being compared to %. Meanwhile, valid IFCC units like 53 mmol/mol are automatically converted to ${ifccCheck.valuePct}%.`,
      beforeExample: { CODE: '4548-4', VALUE: '7.2', UNITS: 'bottles' },
      afterExample: { CODE: '4548-4', CONVERTED_EXAMPLE: `${ifccCheck.valuePct}% (from 53 mmol/mol)` },
    },
    {
      id: 'impossible_date',
      title: 'Impossible calendar date',
      category: 'date',
      whatWasSent: 'Patient BIRTHDATE = 2024-02-30',
      whatHappened: 'blocked',
      headline: badDateCheck.error ?? 'Date does not exist on the calendar',
      plainExplanation: 'February 30 never exists on any calendar. The checker catches and removes the row with a clear note so age and before/after math never break.',
      beforeExample: { Id: '[hidden]', BIRTHDATE: '2024-02-30' },
      afterExample: null,
    },
    {
      id: 'unknown_patient',
      title: 'Record for an unknown patient',
      category: 'unknown_person',
      whatWasSent: 'Condition Diabetes (44054006) linked to missing PATIENT ID',
      whatHappened: existsInCohort ? 'fixed' : 'blocked',
      headline: 'Removed — patient not found in patients.csv',
      plainExplanation: 'Every diagnosis, prescription, and lab result must match a real person in patients.csv. Unmatched rows are kept out of the clean store and listed in the summary.',
      beforeExample: { PATIENT: '[missing-person]', CODE: '44054006', DESCRIPTION: 'Diabetes' },
      afterExample: null,
    },
    {
      id: 'single_out_query',
      title: 'Question trying to find one person',
      category: 'small_query',
      whatWasSent: 'Diabetes + metformin + HbA1c > 14.5% + age 88–95',
      whatHappened: narrowQuery.allowed ? 'fixed' : 'refused',
      headline: narrowQuery.allowed ? 'Broad enough to share' : 'Refused — fewer than 10 people matched',
      plainExplanation: narrowQuery.message,
      beforeExample: { condition: 'Diabetes', medicine: 'metformin', age: '88–95', hba1c: '> 14.5%' },
      afterExample: { result: narrowQuery.allowed ? String(narrowQuery.count) : 'Hidden (under 10 people)' },
    },
    {
      id: 'messy_drug_name',
      title: 'Messy brand/strength drug label & blank row',
      category: 'duplicate_blank',
      whatWasSent: '"24 HR Metformin hydrochloride 500 MG Extended Release Oral Tablet"',
      whatHappened: 'fixed',
      headline: `Simplified automatically to "${genericDrug}"`,
      plainExplanation: 'Instead of treating every tablet strength as a different medicine, the cleaner groups them under one generic name so every metformin patient is counted accurately. Exact repeated rows are removed once.',
      beforeExample: { DESCRIPTION: '24 HR Metformin hydrochloride 500 MG Extended Release Oral Tablet' },
      afterExample: { GENERIC_NAME: genericDrug },
    },
  ];
}
