import fs from 'node:fs';
import path from 'node:path';

function seededRand(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0xffffffff;
  };
}

function csvCell(val: string | number | null): string {
  if (val === null || val === undefined) return '';
  const s = String(val);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/**
 * Creates a clearly labeled SMALL sample dataset in the exact MITRE Coherent CSV layout
 * so the website works before the user drops in the real 340 MB `coherent-clinical-data-csv` folder.
 * Contains deliberate messy rows (duplicates, timestamps, blank values, mmol/mol units,
 * wrong units, impossible dates, and unknown patients) to demonstrate every cleaning rule live.
 */
export function ensureSampleCoherentFolder(targetDir: string): string {
  fs.mkdirSync(targetDir, { recursive: true });
  const rand = seededRand(20261227);

  const firstNames = ['Aarav', 'Maya', 'Rohan', 'Priya', 'Liam', 'Sophia', 'Noah', 'Ananya', 'Ethan', 'Zara', 'Kabir', 'Elena', 'Arjun', 'Hannah'];
  const lastNames = ['Patel', 'Sharma', 'Rivera', 'Nair', 'Chen', 'Gupta', 'Bennett', 'Iyer', 'Brooks', 'Khan', 'Mehta', 'Foster', 'Desai', 'Morgan'];

  const patLines = ['Id,BIRTHDATE,DEATHDATE,SSN,FIRST,LAST,ADDRESS,CITY,STATE,ZIP,GENDER'];
  const condLines = ['START,STOP,PATIENT,ENCOUNTER,CODE,DESCRIPTION'];
  const medLines = ['START,STOP,PATIENT,PAYER,ENCOUNTER,CODE,DESCRIPTION'];
  const obsLines = ['DATE,PATIENT,ENCOUNTER,CODE,DESCRIPTION,VALUE,UNITS,TYPE'];

  const totalPatients = 120;

  for (let i = 0; i < totalPatients; i++) {
    const id = `sample-pat-${String(i + 1).padStart(4, '0')}`;
    const fn = firstNames[i % firstNames.length];
    const ln = lastNames[(i * 3) % lastNames.length];
    const isUnder18 = i >= 106; // 14 younger patients so age >= 18 filter is meaningful
    const age = isUnder18 ? 11 + (i % 6) : 24 + ((i * 7) % 58);
    const birthYear = 2026 - age;
    const birthMonth = String(1 + (i % 12)).padStart(2, '0');
    const birthDay = String(1 + ((i * 5) % 27)).padStart(2, '0');
    const birthdate = `${birthYear}-${birthMonth}-${birthDay}`;
    const ssn = `999-${String(10 + (i % 89))}-${String(1000 + i * 13).slice(0, 4)}`;
    const gender = i % 2 === 0 ? 'F' : 'M';
    patLines.push([id, birthdate, '', ssn, fn, ln, `${100 + i} Sample Way`, 'Sample City', 'CA', `94${String(100 + (i % 899)).slice(0, 3)}`, gender].map(csvCell).join(','));

    const enc1 = `enc-${i}-1`;
    const enc2 = `enc-${i}-2`;

    // ~72 patients get Diabetes (SNOMED 44054006)
    const hasDiabetes = i < 72;
    if (hasDiabetes) {
      condLines.push(['2021-03-14', '', id, enc1, '44054006', 'Diabetes'].map(csvCell).join(','));
    } else if (i % 2 === 0) {
      condLines.push(['2022-05-10', '', id, enc1, '59621000', 'Hypertension'].map(csvCell).join(','));
    } else {
      condLines.push(['2023-02-01', '', id, enc1, '444814009', 'Viral sinusitis (disorder)'].map(csvCell).join(','));
    }

    // Add duplicate condition row on a few rows
    if (i % 18 === 0 && hasDiabetes) {
      condLines.push(['2021-03-14', '', id, enc1, '44054006', 'Diabetes'].map(csvCell).join(','));
    }

    // Add common secondary condition for richer queries
    if (i % 3 === 0) {
      condLines.push(['2022-08-20', '', id, enc1, '55822004', 'Hyperlipidemia'].map(csvCell).join(','));
    }

    // ~54 patients start metformin (some under 18, some over 18, full timestamps!)
    const startsMetformin = (i < 48) || (i >= 106 && i < 112);
    const metDate = `2023-0${1 + (i % 9)}-${String(5 + (i % 18)).padStart(2, '0')}`;
    if (startsMetformin) {
      const desc =
        i % 3 === 0
          ? '24 HR Metformin hydrochloride 500 MG Extended Release Oral Tablet'
          : 'Metformin hydrochloride 850 MG Oral Tablet';
      medLines.push([`${metDate}T09:15:00Z`, '', id, 'sample-payer', enc1, '860975', desc].map(csvCell).join(','));
      // Repeat prescription row for dedupe check
      if (i % 12 === 0) {
        medLines.push([`${metDate}T14:20:00Z`, '', id, 'sample-payer', enc1, '860975', desc].map(csvCell).join(','));
      }
      // Second later metformin row (must NOT overwrite earliest START date!)
      medLines.push([`2024-0${1 + (i % 8)}-18T11:00:00Z`, '', id, 'sample-payer', enc2, '860975', 'Metformin hydrochloride 1000 MG Oral Tablet'].map(csvCell).join(','));
    }

    // Additional medicines for realistic dropdown queries
    if (i % 2 === 0) {
      medLines.push(['2022-06-11T08:00:00Z', '', id, 'sample-payer', enc1, '314076', 'Lisinopril 10 MG Oral Tablet'].map(csvCell).join(','));
    }
    if (i % 4 === 0) {
      medLines.push(['2022-09-04T10:30:00Z', '', id, 'sample-payer', enc1, '617314', 'Atorvastatin 20 MG Oral Tablet'].map(csvCell).join(','));
    }

    // HbA1c observations (LOINC 4548-4): mix of before, same day, and strictly after first metformin!
    if (i % 10 === 0) {
      // Same-day test (must NOT count as "later day"!)
      obsLines.push([`${metDate}T22:00:00Z`, id, enc1, '4548-4', 'Hemoglobin A1c/Hemoglobin.total in Blood', '6.9', '%', 'numeric'].map(csvCell).join(','));
    }

    // Strictly later day HbA1c for most metformin starters (~36 patients over 5.7%)
    if (startsMetformin && i % 5 !== 4) {
      const laterDay = `2024-0${1 + (i % 9)}-${String(10 + (i % 15)).padStart(2, '0')}T08:45:00Z`;
      if (i % 7 === 0) {
        // IFCC mmol/mol unit that gets auto-converted cleanly to %
        const mmol = Math.round(44 + rand() * 34);
        obsLines.push([laterDay, id, enc2, '4548-4', 'Hemoglobin A1c/Hemoglobin.total in Blood', mmol, 'mmol/mol', 'numeric'].map(csvCell).join(','));
      } else {
        const val = (i % 6 === 0 ? 5.2 + rand() * 0.4 : 6.1 + rand() * 2.4).toFixed(1);
        obsLines.push([laterDay, id, enc2, '4548-4', 'Hemoglobin A1c/Hemoglobin.total in Blood', val, '%', 'numeric'].map(csvCell).join(','));
      }
    } else if (!startsMetformin && i % 3 === 0) {
      obsLines.push(['2024-04-12T08:30:00Z', id, enc2, '4548-4', 'Hemoglobin A1c/Hemoglobin.total in Blood', (5.1 + rand() * 1.1).toFixed(1), '%', 'numeric'].map(csvCell).join(','));
    }

    // Blood pressure & glucose for interactive query builder
    obsLines.push([`2024-05-01T10:00:00Z`, id, enc2, '2339-0', 'Glucose', String(Math.round(85 + (hasDiabetes ? 48 : 12) + rand() * 30)), 'mg/dL', 'numeric'].map(csvCell).join(','));
    obsLines.push([`2024-05-01T10:00:00Z`, id, enc2, '8480-6', 'Systolic Blood Pressure', String(Math.round(112 + rand() * 34)), 'mm[Hg]', 'numeric'].map(csvCell).join(','));
    obsLines.push([`2024-05-01T10:00:00Z`, id, enc2, '2093-3', 'Total Cholesterol', String(Math.round(160 + rand() * 85)), 'mg/dL', 'numeric'].map(csvCell).join(','));
  }

  // Deliberate messy rows demonstrating every cleaning rule
  patLines.push(['sample-pat-0001', '1970-01-01', '', '999-00-0000', 'DupFirstX', 'DupLastX', '1 St', 'City', 'CA', '94100', 'F'].join(','));
  patLines.push(['bad-date-pat', '1990-02-30', '', '999-00-0001', 'BadDobFirstX', 'BadDobLastX', '2 St', 'City', 'CA', '94100', 'M'].join(','));
  patLines.push(['', '1985-04-12', '', '999-00-0002', 'BlankIdFirstX', 'BlankIdLastX', '3 St', 'City', 'CA', '94100', 'F'].join(','));
  condLines.push(['2023-01-10', '', 'unknown-pat-777', 'enc-x', '44054006', 'Diabetes'].join(','));
  medLines.push(['2023-02-11T09:00:00Z', '', 'unknown-pat-888', 'p', 'enc-y', '860975', 'Metformin 500 MG'].join(','));
  obsLines.push(['2024-01-15T10:00:00Z', 'unknown-pat-999', 'enc-z', '4548-4', 'Hemoglobin A1c', '7.5', '%', 'numeric'].join(','));
  obsLines.push(['2024-01-16T10:00:00Z', 'sample-pat-0002', 'enc-2-2', '4548-4', 'Hemoglobin A1c', '7.5', 'bottles', 'numeric'].join(','));
  obsLines.push(['2024-01-17T10:00:00Z', 'sample-pat-0003', 'enc-3-2', '4548-4', 'Hemoglobin A1c', '', '%', 'numeric'].join(','));
  obsLines.push(['2024-02-30T10:00:00Z', 'sample-pat-0004', 'enc-4-2', '4548-4', 'Hemoglobin A1c', '6.8', '%', 'numeric'].join(','));

  fs.writeFileSync(path.join(targetDir, 'patients.csv'), patLines.join('\n'), 'utf8');
  fs.writeFileSync(path.join(targetDir, 'conditions.csv'), condLines.join('\n'), 'utf8');
  fs.writeFileSync(path.join(targetDir, 'medications.csv'), medLines.join('\n'), 'utf8');
  fs.writeFileSync(path.join(targetDir, 'observations.csv'), obsLines.join('\n'), 'utf8');

  return targetDir;
}
