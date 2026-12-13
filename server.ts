import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { getRequestListener } from '@hono/node-server';
import { createServer as createViteServer } from 'vite';
import app from './src/server/app.ts';
import { logger } from './src/server/lib/logger.ts';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  const expressApp = express();
  const honoListener = getRequestListener(app.fetch);

  // Route all /api/* traffic to the exact same Hono app deployed on Vercel Functions
  expressApp.use('/api', (req, res) => {
    // Restore /api prefix for Hono's .basePath('/api')
    req.url = `/api${req.url}`;
    honoListener(req, res);
  });

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    expressApp.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    expressApp.use(express.static(distDir));
    expressApp.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  expressApp.listen(PORT, '0.0.0.0', () => {
    logger.info('dev_server_started', {
      port: PORT,
      mode: isProduction ? 'production' : 'development',
    });
  });
}

startServer().catch((err) => {
  logger.error('server_boot_failed', {
    message: err instanceof Error ? err.message : 'Unknown error',
  });
  process.exit(1);
});
