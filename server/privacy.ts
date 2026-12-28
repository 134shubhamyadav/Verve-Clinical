import crypto from 'node:crypto';

let cachedEphemeralSecret: string | null = null;

export function getPseudonymSecret(): { secret: string; fromEnv: boolean } {
  const envSecret = process.env.PSEUDONYM_SECRET?.trim();
  if (envSecret && envSecret.length > 0) {
    return { secret: envSecret, fromEnv: true };
  }
  if (!cachedEphemeralSecret) {
    cachedEphemeralSecret = crypto.randomBytes(32).toString('hex');
  }
  return { secret: cachedEphemeralSecret, fromEnv: false };
}

export function isPseudonymSecretFromEnv(): boolean {
  return Boolean(process.env.PSEUDONYM_SECRET?.trim());
}

/**
 * Generates a stable, deterministic pseudonymous patient ID using HMAC-SHA256
 * keyed by a server-side secret environment variable.
 *
 * Note: Pseudonymization is NOT full anonymization and does not by itself
 * guarantee HIPAA/GDPR compliance. Re-identification risk must be evaluated
 * together with quasi-identifier generalization and access controls.
 */
export function pseudonymizeId(rawId: string, overrideSecret?: string): string {
  const normalized = rawId.trim().toUpperCase().replace(/\s+/g, '');
  const secret = overrideSecret ?? getPseudonymSecret().secret;
  const digest = crypto.createHmac('sha256', secret).update(normalized).digest('hex');
  return `PT-${digest.slice(0, 12).toUpperCase()}`;
}

export const DIRECT_IDENTIFIER_PATTERNS = [
  'full_name',
  'first_name',
  'last_name',
  'patient_name',
  'name',
  'email',
  'email_address',
  'phone',
  'phone_number',
  'mobile',
  'telephone',
  'ssn',
  'social_security',
  'national_id',
  'address',
  'street',
  'street_address',
  'clinician_note',
  'notes',
  'comment',
  'comments',
];

export const PATIENT_ID_ALIAS_PATTERNS = [
  'patient_id',
  'pat_id',
  'subject_id',
  'patient_ref',
  'mrn',
  'mrn_id',
  'pid',
  'member_id',
  'person_id',
];

export const DOB_PATTERNS = ['date_of_birth', 'dob', 'birth_date', 'birthdate'];

export function classifyColumnName(
  col: string
): 'join_key' | 'direct_identifier' | 'quasi_identifier' | 'free_text' | 'clinical' {
  const lower = col.trim().toLowerCase();
  if (PATIENT_ID_ALIAS_PATTERNS.includes(lower)) return 'join_key';
  if (lower.includes('note') || lower.includes('comment') || lower.includes('narrative')) {
    return 'free_text';
  }
  if (
    DIRECT_IDENTIFIER_PATTERNS.includes(lower) ||
    lower.includes('email') ||
    lower.includes('phone') ||
    lower.includes('ssn') ||
    lower.includes('full_name') ||
    lower.includes('first_name') ||
    lower.includes('last_name')
  ) {
    return 'direct_identifier';
  }
  if (
    DOB_PATTERNS.includes(lower) ||
    lower === 'postal_code' ||
    lower === 'zip' ||
    lower === 'zip_code' ||
    lower === 'city' ||
    lower === 'sex' ||
    lower === 'gender'
  ) {
    return 'quasi_identifier';
  }
  return 'clinical';
}

export function maskIdentifierForAudit(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '[missing]';
  const digest = crypto.createHash('sha256').update(trimmed).digest('hex').slice(0, 6).toUpperCase();
  return `[ID-REF-${digest}]`;
}

export function computeAgeFromDob(isoDob: string, referenceDate = '2026-12-27'): number | null {
  const dobDate = new Date(`${isoDob}T00:00:00Z`);
  const refDate = new Date(`${referenceDate}T00:00:00Z`);
  if (Number.isNaN(dobDate.getTime()) || Number.isNaN(refDate.getTime())) return null;
  let age = refDate.getUTCFullYear() - dobDate.getUTCFullYear();
  const monthDiff = refDate.getUTCMonth() - dobDate.getUTCMonth();
  if (monthDiff < 0 || (monthDiff === 0 && refDate.getUTCDate() < dobDate.getUTCDate())) {
    age -= 1;
  }
  if (age < 0 || age > 125) return null;
  return age;
}

export function generalizeAgeGroup(age: number | null): string {
  if (age === null) return 'Unknown';
  if (age < 18) return '0–17';
  if (age < 35) return '18–34';
  if (age < 50) return '35–49';
  if (age < 65) return '50–64';
  if (age < 80) return '65–79';
  return '80+';
}

export function generalizeAgeBand5y(age: number | null): string {
  if (age === null) return 'Unknown';
  if (age >= 89) return '89+';
  const lower = Math.floor(age / 5) * 5;
  return `${lower}–${lower + 4}`;
}

export function generalizePostalRegion(postalCode: string | null | undefined): string {
  if (!postalCode) return 'Unknown';
  const digits = postalCode.replace(/\D/g, '');
  if (digits.length >= 3) {
    return `${digits.slice(0, 3)}xx`;
  }
  return 'Unknown';
}

/**
 * Verifies that none of the raw direct identifiers from the server-side vault
 * appear anywhere in the serialized researcher-facing dataset string.
 */
export function verifyZeroIdentifierLeakage(
  serializedOutput: string,
  forbiddenRawValues: string[]
): { passed: boolean; checkedCount: number; leakedCount: number } {
  const uniqueTokens = Array.from(
    new Set(
      forbiddenRawValues
        .map((val) => val.trim())
        .filter((val) => val.length >= 4)
    )
  );
  const haystack = serializedOutput.toLowerCase();
  let leakedCount = 0;
  for (const token of uniqueTokens) {
    if (haystack.includes(token.toLowerCase())) {
      leakedCount += 1;
    }
  }
  return {
    passed: leakedCount === 0,
    checkedCount: uniqueTokens.length,
    leakedCount,
  };
}
