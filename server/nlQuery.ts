import type { CustomQueryRequest } from '../shared/types.ts';

export interface ParsedNaturalQuery {
  blockedForPii: boolean;
  piiMessage?: string;
  query: CustomQueryRequest;
  understoodTags: string[];
  hasAnyFilter: boolean;
}

const PII_INTENT_PATTERN =
  /\b(list|show|give|export|dump|print|who are|names?|ssn|social security|address(?:es)?|passport|driver'?s? license|phone|email|real id|patient id|individual records?|individual rows?)\b/i;

const CONDITION_ALIASES: Array<{ pattern: RegExp; code: string; label: string }> = [
  { pattern: /\b(type\s*2\s*diabetes|type\s*ii\s*diabetes|t2dm?|diabetes|diabetic)\b/i, code: '44054006', label: 'Type 2 diabetes (44054006)' },
  { pattern: /\b(prediabetes|pre-diabetes)\b/i, code: '15777000', label: 'Prediabetes (15777000)' },
  { pattern: /\b(hypertension|high\s+blood\s+pressure|hypertensive)\b/i, code: '59621000', label: 'Hypertension (59621000)' },
  { pattern: /\b(hyperlipidemia|high\s+cholesterol)\b/i, code: '55822004', label: 'Hyperlipidemia (55822004)' },
  { pattern: /\b(obesity|obese|bmi\s*30\+)\b/i, code: '162864005', label: 'Obesity (162864005)' },
];

const LAB_ALIASES: Array<{ pattern: RegExp; code: string; label: string; unit: string }> = [
  { pattern: /\b(hba1c|hb\s*a1c|a1c|hemoglobin\s*a1c|glycated\s+hemoglobin)\b/i, code: '4548-4', label: 'HbA1c', unit: '%' },
  { pattern: /\b(systolic(?:\s+bp|\s+blood\s+pressure)?|sbp)\b/i, code: '8480-6', label: 'Systolic BP', unit: 'mm[Hg]' },
  { pattern: /\b(diastolic(?:\s+bp|\s+blood\s+pressure)?|dbp)\b/i, code: '8462-4', label: 'Diastolic BP', unit: 'mm[Hg]' },
  { pattern: /\b(glucose|blood\s+sugar)\b/i, code: '2339-0', label: 'Glucose', unit: 'mg/dL' },
  { pattern: /\b(total\s+cholesterol|cholesterol)\b/i, code: '2093-3', label: 'Total Cholesterol', unit: 'mg/dL' },
  { pattern: /\b(bmi|body\s+mass\s+index)\b/i, code: '39156-5', label: 'BMI', unit: 'kg/m2' },
];

function extractLabFilter(text: string): {
  code: string;
  label: string;
  unit: string;
  op: CustomQueryRequest['labOperator'];
  threshold: number;
} | null {
  for (const lab of LAB_ALIASES) {
    const labMatch = lab.pattern.exec(text);
    if (!labMatch) continue;

    const tail = text.slice(labMatch.index + labMatch[0].length, labMatch.index + labMatch[0].length + 48);
    const opMatch =
      /(>=|<=|>|<|\babove\b|\bover\b|\bgreater\s+than\b|\bhigher\s+than\b|\bmore\s+than\b|\bat\s+least\b|\bbelow\b|\bunder\b|\bless\s+than\b|\blower\s+than\b|\bat\s+most\b|\bup\s+to\b)\s*(\d+(?:\.\d+)?)\s*%?/i.exec(
        tail
      );

    if (!opMatch) continue;
    const rawOp = opMatch[1].toLowerCase().replace(/\s+/g, ' ');
    const threshold = Number(opMatch[2]);
    if (!Number.isFinite(threshold)) continue;

    let op: CustomQueryRequest['labOperator'] = '>';
    if (rawOp === '>=' || rawOp === 'at least') op = '>=';
    else if (rawOp === '<=' || rawOp === 'at most' || rawOp === 'up to') op = '<=';
    else if (rawOp === '<' || rawOp === 'below' || rawOp === 'under' || rawOp === 'less than' || rawOp === 'lower than') op = '<';

    return { code: lab.code, label: lab.label, unit: lab.unit, op, threshold };
  }
  return null;
}

function extractAgeRange(text: string): { minAge: number; maxAge: number; matched: boolean } {
  // Between X and Y / aged X to Y / age X-Y
  const rangeMatch =
    /\b(?:ages?|aged|between)\s+(\d{1,3})\s*(?:to|-|–|and)\s*(\d{1,3})\b/i.exec(text);
  if (rangeMatch) {
    const a = Number(rangeMatch[1]);
    const b = Number(rangeMatch[2]);
    if (a <= 125 && b <= 125 && a <= b) {
      return { minAge: a, maxAge: b, matched: true };
    }
  }

  // Aged 18 or over / 18+ / older than 18 / at least 18
  const minMatch =
    /\b(?:aged?|age)\s*(\d{1,3})\s*(?:\+|or\s+over|or\s+older|and\s+over|and\s+older|\+)/i.exec(text) ||
    /\b(?:aged?|age)\s*(?:>=|>|over|above|older\s+than|at\s+least)\s*(\d{1,3})\b/i.exec(text) ||
    /\b(\d{1,3})\s*\+\s*(?:years?|yo|yrs?)?\b/i.exec(text);
  if (minMatch) {
    const min = Math.min(125, Math.max(0, Number(minMatch[1])));
    return { minAge: min, maxAge: 120, matched: true };
  }

  // Under 88 / younger than 18 / age 0 to 88
  const maxMatch =
    /\b(?:ages?|aged?)\s*(?:<=|<|under|below|younger\s+than|at\s+most|up\s+to)\s*(\d{1,3})\b/i.exec(text) ||
    /\b(?:under|younger\s+than)\s+age\s*(\d{1,3})\b/i.exec(text);
  if (maxMatch) {
    const max = Math.min(125, Math.max(0, Number(maxMatch[1])));
    return { minAge: 0, maxAge: max, matched: true };
  }

  if (/\badults?\b/i.test(text)) {
    return { minAge: 18, maxAge: 120, matched: true };
  }
  if (/\b(children|kids|pediatric|minors?)\b/i.test(text)) {
    return { minAge: 0, maxAge: 17, matched: true };
  }

  return { minAge: 0, maxAge: 120, matched: false };
}

export function parseNaturalLanguageQuestion(
  rawQuestion: string,
  conditionCatalog: Record<string, string>,
  medicineCatalog: string[]
): ParsedNaturalQuery {
  const text = rawQuestion.trim();
  const lower = text.toLowerCase();

  // Block explicit attempts to request names, SSNs, IDs, or individual rows
  if (PII_INTENT_PATTERN.test(text)) {
    return {
      blockedForPii: true,
      piiMessage:
        'I can only share safe group counts — never names, SSNs, addresses, real IDs, or individual patient rows. Try asking "How many patients..." instead.',
      query: {
        conditionCode: 'any',
        medicine: 'any',
        labCode: 'none',
        labOperator: '>',
        labThreshold: null,
        afterFirstMedOnly: false,
        minAge: 0,
        maxAge: 120,
        useShiftedDates: false,
      },
      understoodTags: [],
      hasAnyFilter: false,
    };
  }

  const understoodTags: string[] = [];
  let hasAnyFilter = false;

  // 1. Condition
  let conditionCode = 'any';
  for (const alias of CONDITION_ALIASES) {
    if (alias.pattern.test(text)) {
      conditionCode = alias.code;
      understoodTags.push(alias.label);
      hasAnyFilter = true;
      break;
    }
  }
  if (conditionCode === 'any') {
    for (const [code, desc] of Object.entries(conditionCatalog)) {
      const cleanDesc = desc.replace(/\([^)]*\)/g, '').trim().toLowerCase();
      if (cleanDesc.length >= 5 && lower.includes(cleanDesc)) {
        conditionCode = code;
        understoodTags.push(`${desc} (${code})`);
        hasAnyFilter = true;
        break;
      }
    }
  }

  // 2. Medicine
  let medicine = 'any';
  const sortedMeds = [...medicineCatalog].sort((a, b) => b.length - a.length);
  for (const med of sortedMeds) {
    if (med.length >= 4 && new RegExp(`\\b${med.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(lower)) {
      medicine = med;
      understoodTags.push(`Medicine: ${med}`);
      hasAnyFilter = true;
      break;
    }
  }

  // 3. Lab test & threshold
  const lab = extractLabFilter(text);
  let labCode = 'none';
  let labOperator: CustomQueryRequest['labOperator'] = '>';
  let labThreshold: number | null = null;
  if (lab) {
    labCode = lab.code;
    labOperator = lab.op;
    labThreshold = lab.threshold;
    understoodTags.push(`${lab.label} ${lab.op} ${lab.threshold}${lab.unit === '%' ? '%' : ` ${lab.unit}`}`);
    hasAnyFilter = true;
  }

  // 4. Age range
  const age = extractAgeRange(text);
  if (age.matched) {
    understoodTags.push(`Ages ${age.minAge}–${age.maxAge}`);
    hasAnyFilter = true;
  }

  // 5. Timing rule ("after their first metformin date", "later day")
  const afterFirstMedOnly =
    medicine !== 'any' &&
    /\b(after|later\s+day|following|since\s+starting|post)\b/i.test(text);
  if (afterFirstMedOnly) {
    understoodTags.push('Strictly later day than first dose');
  }

  // 6. Date shift mode
  const useShiftedDates = /\b(shifted|date\s+shift|private\s+dates?)\b/i.test(text);
  if (useShiftedDates) {
    understoodTags.push('Shifted private dates');
  }

  return {
    blockedForPii: false,
    query: {
      conditionCode,
      medicine,
      labCode,
      labOperator,
      labThreshold,
      afterFirstMedOnly,
      minAge: age.minAge,
      maxAge: age.maxAge,
      useShiftedDates,
    },
    understoodTags,
    hasAnyFilter,
  };
}
