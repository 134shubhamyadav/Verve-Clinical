import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import { z } from 'zod';
import type { CoherentSlot } from '../shared/types.ts';
import { CoherentPlatformStore } from './store.ts';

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

const LIVE_INPUT_SCHEMA = z.object({
  kind: z.enum(['date', 'hba1c', 'drug']),
  value: z.string().max(200),
  unit: z.string().max(40).optional(),
});

const CHAT_QUERY_SCHEMA = z.object({
  question: z.string().trim().min(3).max(500),
});

export function createApiApp(): { app: express.Express; store: CoherentPlatformStore } {
  const store = new CoherentPlatformStore();
  const app = express();

  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  // Baseline security headers
  app.use((_req: Request, res: Response, next) => {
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

  app.get('/api/sensitivity', async (_req: Request, res: Response) => {
    try {
      const sensitivity = await store.getSensitivityAnalysis();
      res.json(sensitivity);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to compute sensitivity analysis.';
      res.status(500).json({ error: message });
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
    const rawSession = req.header('x-session-id');
    const sessionId = rawSession && /^[a-zA-Z0-9_-]{1,64}$/.test(rawSession) ? rawSession : 'default';
    try {
      const result = await store.runQuery(parsed.data, sessionId);
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to answer your question.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/query/reset-history', (req: Request, res: Response) => {
    const rawSession = req.header('x-session-id');
    const sessionId = rawSession && /^[a-zA-Z0-9_-]{1,64}$/.test(rawSession) ? rawSession : 'default';
    store.clearQuerySession(sessionId);
    res.json({ cleared: true });
  });

  app.post('/api/chat-query', async (req: Request, res: Response) => {
    const parsed = CHAT_QUERY_SCHEMA.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please type a short question (at least 3 characters).' });
      return;
    }
    const rawSession = req.header('x-session-id');
    const sessionId = rawSession && /^[a-zA-Z0-9_-]{1,64}$/.test(rawSession) ? rawSession : 'default';
    try {
      const result = await store.runChatQuery(parsed.data.question, sessionId);
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to answer your question right now.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/test/live-input', (req: Request, res: Response) => {
    const parsed = LIVE_INPUT_SCHEMA.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please provide a valid test input.' });
      return;
    }
    const result = store.testLiveInput(parsed.data);
    res.json(result);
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
    const slot: CoherentSlot = slotResult.data;
    const filePath = store.getSampleFilePath(slot);
    const safeName = `${slot}-sample.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    fs.createReadStream(filePath).pipe(res);
  });

  app.use((_err: Error, _req: Request, res: Response, _next: express.NextFunction) => {
    res.status(500).json({ error: 'Something went wrong on the server.' });
  });

  return { app, store };
}
