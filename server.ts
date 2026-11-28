import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import {
  applySecurityHeaders,
  handleApiChat,
  handleApiHealth,
  handleApiParsePdf,
  handleApiPreflightAndOrigin,
  sendJson,
} from './serverHandlers.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);

async function startServer() {
  const app = express();
  app.disable('x-powered-by');

  app.use((_req, res, next) => {
    applySecurityHeaders(res);
    next();
  });

  app.use('/api', (req, res, next) => {
    if (!handleApiPreflightAndOrigin(req, res)) return;
    return next();
  });

  app.use(express.json({ limit: '18mb' }));
  app.use((err: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
    const status =
      typeof err === 'object' && err !== null && 'status' in err
        ? Number((err as { status?: number }).status)
        : undefined;
    const errType =
      typeof err === 'object' && err !== null && 'type' in err
        ? String((err as { type?: string }).type)
        : '';

    if (errType === 'entity.too.large' || status === 413) {
      return sendJson(res, 413, {
        success: false,
        error: 'Request payload is too large. Please reduce attachment or document size.',
      });
    }
    if ((err instanceof SyntaxError && status === 400) || errType === 'entity.parse.failed') {
      return sendJson(res, 400, {
        success: false,
        error: 'Invalid JSON request payload.',
      });
    }
    if (req.path.startsWith('/api')) {
      return sendJson(res, status && status >= 400 && status < 600 ? status : 400, {
        success: false,
        error: 'Unable to process API request payload.',
      });
    }
    return next(err);
  });

  app.get('/api/health', (req, res, next) => {
    handleApiHealth(req, res).catch(next);
  });

  app.post('/api/parse-pdf', (req, res, next) => {
    handleApiParsePdf(req, res).catch(next);
  });

  app.post('/api/chat', (req, res, next) => {
    handleApiChat(req, res).catch(next);
  });

  app.use('/api', (_req, res) => {
    sendJson(res, 404, { success: false, error: 'API endpoint not found.' });
  });

  app.use('/api', (err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('Unhandled /api error:', err instanceof Error ? err.message : String(err));
    if (res.headersSent) return;
    sendJson(res, 500, {
      success: false,
      error: 'An unexpected server error occurred while processing the API request.',
    });
  });

  // Vite Dev Middleware or Static Production Build
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api')) {
        return sendJson(res, 404, { success: false, error: 'API endpoint not found.' });
      }
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        return res.sendFile(indexFile);
      }
      return res.status(404).send('Build output not found. Run npm run build first.');
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`College Query Assistant server listening on http://localhost:${PORT}`);
  });
}

startServer();
