import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { runCoherentFolderPipeline } from '../server/coherent.ts';

function parseDataArg(argv: string[]): string | null {
  for (let i = 0; i < argv.length; i++) {
    if ((argv[i] === '--data' || argv[i] === '-d') && argv[i + 1]) {
      return argv[i + 1];
    }
    if (argv[i].startsWith('--data=')) {
      return argv[i].slice('--data='.length);
    }
  }
  return null;
}

async function main() {
  const rawArg = parseDataArg(process.argv.slice(2)) ?? process.env.DATA_FOLDER ?? './coherent-clinical-data-csv';
  const targetFolder = path.resolve(process.cwd(), rawArg);

  if (!fs.existsSync(targetFolder)) {
    console.error(`Data folder not found: ${targetFolder}`);
    console.error('Usage: npm run pipeline -- --data ./coherent-clinical-data-csv');
    process.exit(1);
  }

  console.log(`Reading four clinical CSV files from: ${targetFolder}`);
  const snapshot = await runCoherentFolderPipeline({
    folderPath: targetFolder,
    isSampleData: false,
    label: path.basename(targetFolder),
  });

  const outDir = path.resolve(process.cwd(), 'runtime_data');
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, 'coherent_snapshot.json');
  fs.writeFileSync(outPath, JSON.stringify(snapshot), 'utf8');

  const p = snapshot.payload;
  console.log('\nPipeline complete!');
  console.log(`  Rows read:       ${p.totalRowsRead.toLocaleString('en-US')}`);
  console.log(`  Rows kept:       ${p.totalRowsKept.toLocaleString('en-US')}`);
  console.log(`  Rows removed:    ${p.totalRowsRemoved.toLocaleString('en-US')}`);
  console.log(`  Clean patients:  ${p.cleanPatientCount.toLocaleString('en-US')}`);
  console.log(`  Duration:        ${p.durationMs} ms`);
  console.log(
    `  Research answer: ${p.researchAnswer.suppressed ? 'Hidden (< 10 people)' : p.researchAnswer.finalCount}`
  );
  console.log(
    `  After date shift:${p.researchAnswer.suppressed ? ' Hidden (< 10 people)' : ` ${p.researchAnswer.shiftedCount}`} (match: ${p.researchAnswer.answersMatchAfterShift ? 'yes' : 'no'})`
  );
  console.log(`  Saved snapshot:  ${outPath}`);
}

main().catch((err) => {
  console.error('Pipeline failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
