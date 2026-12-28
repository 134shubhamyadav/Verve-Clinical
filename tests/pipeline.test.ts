import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import {
  MINIMUM_GROUP_SIZE,
  calendarAgeOn,
  computePatientDateShift,
  evaluateOfficialQuestion,
  extractCalendarDate,
  normalizeGenericDrugName,
  normalizeHbA1cValue,
  parseCsvLine,
  runBadInputSuite,
  runCoherentFolderPipeline,
  runCustomCohortQuery,
  shiftCalendarDate,
} from '../server/coherent.ts';
import { ensureSampleCoherentFolder } from '../server/sample_coherent.ts';
import { pseudonymizeId, verifyZeroIdentifierLeakage } from '../server/privacy.ts';

test('extractCalendarDate trims timestamps, normalizes formats, and rejects impossible dates', () => {
  const ts = extractCalendarDate('2023-07-14T19:45:00Z', { disallowFuture: true });
  assert.equal(ts.date, '2023-07-14');
  assert.equal(ts.wasTimestamp, true);

  const slash = extractCalendarDate('04/09/2022', { disallowFuture: true });
  assert.equal(slash.date, '2022-04-09');
  assert.equal(slash.wasReformatted, true);

  const impossible = extractCalendarDate('2024-02-30', { disallowFuture: true });
  assert.equal(impossible.date, null);

  const future = extractCalendarDate('2035-01-01', { disallowFuture: true });
  assert.equal(future.date, null);
});

test('normalizeGenericDrugName collapses strengths and salts to generic drug names', () => {
  assert.equal(
    normalizeGenericDrugName('24 HR Metformin hydrochloride 500 MG Extended Release Oral Tablet'),
    'metformin'
  );
  assert.equal(normalizeGenericDrugName('Lisinopril 10 MG Oral Tablet'), 'lisinopril');
  assert.equal(normalizeGenericDrugName(''), 'unknown');
});

test('normalizeHbA1cValue accepts %, converts mmol/mol, and rejects invalid units', () => {
  const pct = normalizeHbA1cValue('6.8', '%');
  assert.equal(pct.valuePct, 6.8);
  assert.equal(pct.convertedUnit, false);

  const ifcc = normalizeHbA1cValue('53', 'mmol/mol');
  assert.equal(ifcc.convertedUnit, true);
  assert.ok(ifcc.valuePct !== null && Math.abs(ifcc.valuePct - 7.0) < 0.05);

  const bogus = normalizeHbA1cValue('7.2', 'bottles');
  assert.equal(bogus.valuePct, null);

  const extreme = normalizeHbA1cValue('99', '%');
  assert.equal(extreme.valuePct, null);
});

test('calendarAgeOn handles birthdays before, on, and after reference date', () => {
  assert.equal(calendarAgeOn('2005-06-15', '2023-06-14'), 17);
  assert.equal(calendarAgeOn('2005-06-15', '2023-06-15'), 18);
  assert.equal(calendarAgeOn('2005-06-15', '2023-06-16'), 18);
});

test('pseudonymization, date shifting, and leak detection work deterministically', () => {
  const id1 = pseudonymizeId('patient-abc-123', 'test-secret');
  const id2 = pseudonymizeId('  PATIENT-ABC-123 ', 'test-secret');
  assert.equal(id1, id2);
  assert.ok(id1.startsWith('PT-'));

  const shift = computePatientDateShift('patient-abc-123');
  assert.ok(shift !== 0 && Math.abs(shift) <= 180);
  const shifted = shiftCalendarDate('2024-03-10', shift);
  assert.equal(shiftCalendarDate(shifted, -shift), '2024-03-10');

  assert.equal(verifyZeroIdentifierLeakage('safe output PT-1234', ['Alice', '999-12-3456']).passed, true);
  assert.equal(verifyZeroIdentifierLeakage('leaked Alice data', ['Alice']).passed, false);
});

test('parseCsvLine handles quoted commas, escaped quotes, and trailing empty fields', () => {
  assert.deepEqual(
    parseCsvLine('a,"b, c","d ""e"" f",'),
    ['a', 'b, c', 'd "e" f', '']
  );
  assert.deepEqual(parseCsvLine('1,2,3'), ['1', '2', '3']);
});

test('evaluateOfficialQuestion enforces strict > 5.7% and strictly later calendar day boundaries', () => {
  const mkPatient = (id: string, obsDate: string, obsVal: number) => ({
    fakeId: id,
    shiftDays: 12,
    birthDate: '1980-01-01',
    shiftedBirthDate: '1980-01-13',
    ageNow: 46,
    conditionCodes: ['44054006'],
    conditionLabels: { '44054006': 'Diabetes' },
    firstMedDates: { metformin: '2024-06-10' },
    firstShiftedMedDates: { metformin: '2024-06-22' },
    ageAtFirstMed: { metformin: 44 },
    obsByCode: {
      '4548-4': [{ d: obsDate, sd: shiftCalendarDate(obsDate, 12), v: obsVal }],
    },
  });

  const cohort = Array.from({ length: 10 }, (_, i) => mkPatient(`PT-MATCH-${i}`, '2024-06-11', 5.8));
  cohort.push(mkPatient('PT-SAME-DAY', '2024-06-10', 8.5));
  cohort.push(mkPatient('PT-EXACT-57', '2024-06-15', 5.7));

  const orig = evaluateOfficialQuestion(cohort, false);
  const shifted = evaluateOfficialQuestion(cohort, true);
  assert.equal(orig.finalCount, 10);
  assert.equal(shifted.finalCount, 10);
});

test('end-to-end sample Coherent pipeline cleans data, blocks leaks, shifts dates accurately, and enforces min-10 queries', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'verve-coherent-test-'));
  try {
    ensureSampleCoherentFolder(tmpDir);
    const snapshot = await runCoherentFolderPipeline({
      folderPath: tmpDir,
      isSampleData: true,
      label: 'Test Sample Folder',
    });

    const p = snapshot.payload;
    assert.equal(p.files.length, 4);
    assert.ok(p.totalRowsRead > p.totalRowsKept);
    assert.ok(p.totalRowsRemoved > 0);
    assert.equal(p.cleanPatientCount, 120);
    assert.equal(p.privacy.leakCheckPassed, true);
    assert.equal(p.privacy.dateShiftProof.answersMatch, true);
    assert.equal(p.researchAnswer.answersMatchAfterShift, true);
    assert.equal(p.privacy.readinessChecks.every((c) => c.passed), true);

    // Broad query succeeds with count >= 10
    const broad = runCustomCohortQuery(snapshot.cohort, {
      conditionCode: '44054006',
      medicine: 'metformin',
      labCode: '4548-4',
      labOperator: '>',
      labThreshold: 5.7,
      afterFirstMedOnly: true,
      minAge: 18,
      maxAge: 120,
      useShiftedDates: false,
    });
    assert.equal(broad.allowed, true);
    assert.ok((broad.count ?? 0) >= MINIMUM_GROUP_SIZE);

    // Narrow query targeting fewer than 10 people must be refused
    const narrow = runCustomCohortQuery(snapshot.cohort, {
      conditionCode: '44054006',
      medicine: 'metformin',
      labCode: '4548-4',
      labOperator: '>',
      labThreshold: 14.5,
      afterFirstMedOnly: true,
      minAge: 88,
      maxAge: 95,
      useShiftedDates: false,
    });
    assert.equal(narrow.allowed, false);
    assert.equal(narrow.count, null);

    // All 5 bad-input tests execute cleanly
    const suite = runBadInputSuite(snapshot.cohort);
    assert.equal(suite.length, 5);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
