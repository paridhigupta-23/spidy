import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { connectDatabase, getDatabaseMode } from './server/config/db.ts';
import authRouter from './server/routes/auth.ts';
import gameRouter from './server/routes/game.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const require = createRequire(import.meta.url);

// Load the protected, untouched original secret-message handler directly
const unlockMessageHandler = require('./api/unlock-message.js');

async function startServer() {
  const dbStatus = await connectDatabase();
  const app = express();
  const port = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '1mb' }));

  // Scoped CORS for separate Vercel frontend + Render backend deployments (never wildcard on auth routes)
  const allowedOrigins = (process.env.CLIENT_ORIGIN || '')
    .split(',')
    .map((o) => o.trim().replace(/\/$/, ''))
    .filter(Boolean);
  if (allowedOrigins.length > 0) {
    app.use('/api', (req, res, next) => {
      const origin = req.headers.origin?.replace(/\/$/, '');
      if (origin && allowedOrigins.includes(origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
      }
      if (req.method === 'OPTIONS') {
        return res.status(204).end();
      }
      return next();
    });
  }

  // Protected Secret Messages API — delegates directly to untouched api/unlock-message.js
  app.all('/api/unlock-message', (req, res) => {
    return unlockMessageHandler(req, res);
  });

  app.get('/api/health', (_req, res) => {
    return res.status(200).json({
      ok: true,
      database: getDatabaseMode(),
      secretConfigured: Boolean(process.env.SECRET_CODE),
    });
  });

  // Serve exact version-matched local MediaPipe WASM binaries (avoids CDN/version mismatch)
  const mediapipeWasmDir = path.resolve(__dirname, 'node_modules/@mediapipe/tasks-vision/wasm');
  app.use('/mediapipe-wasm', express.static(mediapipeWasmDir, { maxAge: '7d' }));

  // Same-origin cached proxy for the official MediaPipe Hand Landmarker model (avoids iframe CORS/network blocks)
  let cachedHandModel: Buffer | null = null;
  app.get('/mediapipe-models/hand_landmarker.task', async (_req, res) => {
    try {
      if (!cachedHandModel) {
        const upstream = await fetch(
          'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task'
        );
        if (!upstream.ok) {
          return res.status(502).json({ error: `Model upstream returned ${upstream.status}` });
        }
        const ab = await upstream.arrayBuffer();
        cachedHandModel = Buffer.from(ab);
      }
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      return res.status(200).send(cachedHandModel);
    } catch (err) {
      return res.status(502).json({ error: (err as Error).message || 'Failed to load hand model' });
    }
  });

  app.use('/api/auth', authRouter);
  app.use('/api', gameRouter);

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) return next();
      return res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Spidy server running on http://0.0.0.0:${port} (db: ${dbStatus.mode})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Spidy server:', err);
  process.exit(1);
});
