import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { handleApiRequest } from './server/handler.ts';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '4mb' }));

  // Unified API route handler for auth, public storefront, and protected admin endpoints
  app.all('/api/*', async (req, res) => {
    try {
      const headers: Record<string, string | undefined> = {};
      for (const [k, v] of Object.entries(req.headers)) {
        headers[k] = Array.isArray(v) ? v[0] : v;
      }
      const forwardedProto = headers['x-forwarded-proto'];
      const isHttps = req.secure || forwardedProto === 'https';

      const result = await handleApiRequest({
        method: req.method,
        pathname: req.originalUrl || req.path,
        headers,
        body: req.body,
        clientIp: req.ip || req.socket.remoteAddress || 'unknown',
        isHttps,
      });

      if (result.headers) {
        for (const [k, v] of Object.entries(result.headers)) {
          res.setHeader(k, v);
        }
      }
      res.setHeader('Cache-Control', 'no-store');
      res.status(result.status).json(result.body);
    } catch {
      res.status(500).json({ error: 'Sunucu hatası oluştu.' });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { index: false }));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build bulunamadı.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Butik360 server running on port ${PORT}`);
  });
}

startServer();
