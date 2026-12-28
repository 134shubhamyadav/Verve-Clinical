export type CoherentSlot = 'patients' | 'conditions' | 'medications' | 'observations';

export interface FileStatusInfo {
  slot: CoherentSlot;
  filename: string;
  expectedJoinColumn: string;
  description: string;
  status: 'loaded' | 'missing' | 'sample';
  rowCount: number;
  keptRows: number;
  removedRows: number;
  sizeBytes: number | null;
  columns: string[];
  previewRows: Array<Record<string, string | number | null>>;
}

export interface CleaningRuleSummary {
  id: string;
  title: string;
  file: CoherentSlot | 'all';
  explanation: string;
  whyItMatters: string;
  affectedRows: number;
  outcome: 'fixed' | 'removed' | 'checked';
}

export interface RejectionExample {
  id: string;
  file: CoherentSlot;
  rowNumber: number;
  rule: string;
  maskedRef: string;
  reason: string;
}

export interface DateShiftProof {
  enabled: boolean;
  offsetRangeDays: string;
  methodSummary: string;
  originalQuestionCount: number | null;
  shiftedQuestionCount: number | null;
  answersMatch: boolean;
  suppressedUnderMinTen: boolean;
  sampleShifts: Array<{
    fakeId: string;
    shiftDays: number;
    originalBirthExample: string;
    shiftedBirthExample: string;
    originalFirstMedExample: string | null;
    shiftedFirstMedExample: string | null;
  }>;
}

export interface ReadinessCheckItem {
  id: string;
  label: string;
  passed: boolean;
  summary: string;
}

export interface ResearchQuestionAnswer {
  questionText: string;
  criteria: {
    diagnosis: string;
    diagnosisCode: string;
    medicine: string;
    labTest: string;
    labCode: string;
    labUnit: string;
    labThreshold: string;
    minAge: number;
    timingRule: string;
  };
  funnel: Array<{
    step: string;
    label: string;
    count: number | null;
    suppressed: boolean;
    note: string;
  }>;
  finalCount: number | null;
  shiftedCount: number | null;
  suppressed: boolean;
  suppressionMessage: string | null;
  answersMatchAfterShift: boolean;
}

export interface CustomQueryRequest {
  conditionCode: string; // 'any' or SNOMED code like '44054006'
  medicine: string; // 'any' or generic lowercase like 'metformin'
  labCode: string; // 'none' or '4548-4'
  labOperator: '>' | '>=' | '<' | '<=';
  labThreshold: number | null;
  afterFirstMedOnly: boolean;
  minAge: number;
  maxAge: number;
  useShiftedDates: boolean;
}

export interface CustomQueryResponse {
  allowed: boolean;
  count: number | null;
  message: string;
  description: string;
  dateMode: 'original' | 'shifted';
  minimumGroupSize: number;
  blockedReason?: 'small_group' | 'differencing_risk';
  sessionQueryCount?: number;
}

export interface SensitivityAnalysis {
  strictLaterCount: number | null;
  sameDayIncludedCount: number | null;
  sameDayDifference: number;
  allAgesCount: number | null;
  under18Excluded: number;
  earliestVsShiftedMatch: boolean;
}

export interface LiveInputTestRequest {
  kind: 'date' | 'hba1c' | 'drug';
  value: string;
  unit?: string;
}

export interface LiveInputTestResponse {
  kind: 'date' | 'hba1c' | 'drug';
  accepted: boolean;
  status: 'fixed' | 'accepted' | 'blocked';
  headline: string;
  normalizedValue: string | null;
  explanation: string;
}

export interface ChatQueryResponse {
  question: string;
  reply: string;
  allowed: boolean;
  count: number | null;
  understoodTags: string[];
  parsedQuery: CustomQueryRequest;
  blockedReason?: 'small_group' | 'differencing_risk' | 'pii_request' | 'unrecognized';
  sessionQueryCount?: number;
}

export interface QueryOptionItem {
  value: string;
  label: string;
  patientCount: number | null; // null if under 10 so even dropdown labels never leak small counts
}

export interface BadInputTestResult {
  id: string;
  title: string;
  category: 'unit' | 'date' | 'unknown_person' | 'small_query' | 'duplicate_blank';
  whatWasSent: string;
  whatHappened: 'fixed' | 'blocked' | 'refused';
  headline: string;
  plainExplanation: string;
  beforeExample: Record<string, string | number | null>;
  afterExample: Record<string, string | number | null> | null;
}

export interface PrivacySummaryInfo {
  fakeIdMethod: string;
  secretFromEnv: boolean;
  hiddenFields: string[];
  minimumGroupSize: number;
  leakCheckPassed: boolean;
  leakTokensChecked: number;
  combinedQueryRiskNote: string;
  dateShiftProof: DateShiftProof;
  readinessChecks: ReadinessCheckItem[];
}

export interface RunHistoryEntry {
  runId: string;
  timestamp: string;
  sourceLabel: string;
  isSampleData: boolean;
  totalRowsRead: number;
  totalRowsKept: number;
  totalRowsRemoved: number;
  cleanPatients: number;
  durationMs: number;
  researchCountDisplay: string;
}

export interface CoherentDashboardPayload {
  isSampleData: boolean;
  dataFolderLabel: string;
  lastRunId: string;
  lastRunAt: string;
  durationMs: number;
  totalRowsRead: number;
  totalRowsKept: number;
  totalRowsRemoved: number;
  cleanPatientCount: number;
  files: FileStatusInfo[];
  cleaningRules: CleaningRuleSummary[];
  rejectionSamples: RejectionExample[];
  privacy: PrivacySummaryInfo;
  researchAnswer: ResearchQuestionAnswer;
  queryOptions: {
    conditions: QueryOptionItem[];
    medicines: QueryOptionItem[];
    labs: Array<{ value: string; label: string; unit: string }>;
  };
  auditHistory: RunHistoryEntry[];
  missingFolderNote: string | null;
}

/** Internal compact per-patient record stored strictly server-side with fake IDs only. */
export interface CompactCleanPatient {
  fakeId: string;
  shiftDays: number;
  birthDate: string; // original YYYY-MM-DD (used only for calendar-age math server-side)
  shiftedBirthDate: string;
  ageNow: number | null;
  conditionCodes: string[]; // unique SNOMED codes
  conditionLabels: Record<string, string>;
  firstMedDates: Record<string, string>; // generic drug -> earliest START YYYY-MM-DD
  firstShiftedMedDates: Record<string, string>;
  ageAtFirstMed: Record<string, number>;
  obsByCode: Record<string, Array<{ d: string; sd: string; v: number }>>;
}

export interface PersistedCoherentSnapshot {
  payload: CoherentDashboardPayload;
  /** Compact de-identified cohort (fake IDs only) powering the live Query API & Bad Input tests. */
  cohort: CompactCleanPatient[];
  /** Catalog of discovered conditions & generic medicines for query dropdowns. */
  conditionCatalog: Record<string, string>;
  medicineCatalog: string[];
  labCatalog: Record<string, { name: string; unit: string }>;
}
