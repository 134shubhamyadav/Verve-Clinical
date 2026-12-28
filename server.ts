import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import multer from 'multer';
import os from 'node:os';
import path from 'node:path';
import { z } from 'zod';
import type { CoherentSlot } from './shared/types.ts';
import { CoherentPlatformStore } from './server/store.ts';

const PORT = Number(process.env.PORT ?? 3000);
const isProduction = process.env.NODE_ENV === 'production';

const SLOT_SCHEMA = z.enum(['patients', 'conditions', 'medications', 'observations']);
const QUERY_SCHEMA = z.object({
  conditionCode: z.string().trim().min(1).max(40),
  medicine: z.string().trim().min(1).max(80),
  labCode: z.string().trim().min(1).max(40),
  labOperator: z.enum(['>', '>=', '<', '<=']),
  labThreshold: z.number().finite().min(-1000).max(10000).nullable(),
  afterFirstMedOnly: z.boolean(),
  minAge: z.number().int().min(0).max(125),
  maxAge: z.number().int().min(0).max(125),
  useShiftedDates: z.boolean(),
});

const uploadTempDir = path.join(os.tmpdir(), 'verve-clinical-uploads');
fs.mkdirSync(uploadTempDir, { recursive: true });

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadTempDir),
    filename: (_req, _file, cb) => cb(null, `upload-${Date.now()}-${Math.random().toString(36).slice(2, 10)}.csv`),
  }),
  limits: { fileSize: 60 * 1024 * 1024 },
});

const store = new CoherentPlatformStore();
const app = express();

app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

// Baseline security headers (omitting X-Frame-Options so the preview iframe works cleanly)
app.use((_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
});

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok' });
});

app.get('/api/overview', async (_req: Request, res: Response) => {
  try {
    const overview = await store.getOverview();
    res.json(overview);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to load platform overview.';
    res.status(500).json({ error: message });
  }
});

app.post('/api/files/:slot', upload.single('file'), async (req: Request, res: Response) => {
  const tempPath = req.file?.path;
  const cleanup = () => {
    if (tempPath && fs.existsSync(tempPath)) {
      try {
        fs.unlinkSync(tempPath);
      } catch {
        // Ignore cleanup failure
      }
    }
  };

  try {
    const slotResult = SLOT_SCHEMA.safeParse(req.params.slot);
    if (!slotResult.success) {
      cleanup();
      res.status(400).json({ error: 'Please choose patients, conditions, medications, or observations.' });
      return;
    }
    const slot: CoherentSlot = slotResult.data;

    if (!req.file || !tempPath) {
      res.status(400).json({ error: 'No file selected. Please upload a .csv file.' });
      return;
    }

    const ext = path.extname(req.file.originalname).toLowerCase();
    if (ext !== '.csv') {
      cleanup();
      res.status(400).json({
        error: `Unsupported file type "${ext || 'unknown'}". Please upload a .csv file.`,
      });
      return;
    }

    const overview = await store.replaceFileFromTempPath(slot, tempPath, req.file.originalname);
    cleanup();
    res.json(overview);
  } catch (err) {
    cleanup();
    const message = err instanceof Error ? err.message : 'The uploaded file could not be processed.';
    res.status(400).json({ error: message });
  }
});

app.post('/api/pipeline/run', async (_req: Request, res: Response) => {
  try {
    const overview = await store.rerunActivePipeline();
    res.json(overview);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to re-run data cleaning.';
    res.status(400).json({ error: message });
  }
});

app.post('/api/sample/reset', async (_req: Request, res: Response) => {
  try {
    const overview = await store.resetToSample();
    res.json(overview);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to restore sample preview.';
    res.status(500).json({ error: message });
  }
});

app.post('/api/query', async (req: Request, res: Response) => {
  const parsed = QUERY_SCHEMA.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please check your question settings and try again.' });
    return;
  }
  if (parsed.data.minAge > parsed.data.maxAge) {
    res.status(400).json({ error: 'Minimum age cannot be higher than maximum age.' });
    return;
  }
  try {
    const result = await store.runQuery(parsed.data);
    res.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to answer your question.';
    res.status(500).json({ error: message });
  }
});

app.get('/api/tests/bad-inputs', async (_req: Request, res: Response) => {
  try {
    const tests = await store.getBadInputTests();
    res.json({ tests });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to run safety tests.';
    res.status(500).json({ error: message });
  }
});

app.get('/api/export/summary-csv', async (_req: Request, res: Response) => {
  try {
    const csv = await store.getSummaryCsvExport();
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="verve-clinical-summary.csv"');
    res.send(csv);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to export summary CSV.';
    res.status(500).json({ error: message });
  }
});

app.get('/api/download-sample/:slot', (req: Request, res: Response) => {
  const slotResult = SLOT_SCHEMA.safeParse(req.params.slot);
  if (!slotResult.success) {
    res.status(400).json({ error: 'Invalid file slot.' });
    return;
  }
  const slot = slotResult.data;
  const filePath = store.getSampleFilePath(slot);
  const safeName = `${slot}-sample.csv`;
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
  fs.createReadStream(filePath).pipe(res);
});

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof multer.MulterError) {
    res.status(400).json({ error: `File upload issue: ${err.message}` });
    return;
  }
  res.status(500).json({ error: 'Something went wrong on the server.' });
});

async function startServer() {
  // Pre-warm the store so the very first visit loads immediately
  await store.ensureReady();

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.resolve(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Verve Clinical server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err instanceof Error ? err.message : err);
  process.exit(1);
});
