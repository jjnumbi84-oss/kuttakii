import express from 'express';
import http from 'http';
import path from 'path';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import { initSchema } from './server/db.ts';
import { UPLOAD_DIR } from './server/security.ts';
import { createAuthRouter } from './server/auth.ts';
import { RealtimeHub } from './server/realtime.ts';
import { createProfileAndSocialRouter } from './server/routes/profileAndSocial.ts';
import { createCommunitiesAndMessagesRouter } from './server/routes/communitiesAndMessages.ts';
import { createExtrasRouter } from './server/routes/storiesCallsCommunityExtras.ts';
import { createAdminRouter } from './server/routes/admin.ts';

dotenv.config();

async function startServer() {
  initSchema();

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  const server = http.createServer(app);
  const hub = new RealtimeHub(server);

  // Serve uploaded media securely with nosniff
  app.use('/uploads', (_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  }, express.static(UPLOAD_DIR));

  // API Routes
  app.use('/api/auth', createAuthRouter((sessionIds) => hub.disconnectSessions(sessionIds)));
  app.use('/api', createProfileAndSocialRouter(hub));
  app.use('/api', createCommunitiesAndMessagesRouter(hub));
  app.use('/api', createExtrasRouter(hub));
  app.use('/api/admin', createAdminRouter(hub));

  // API 404 fallback
  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const PORT = 3000;
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`AURORA//NEXUS server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start AURORA//NEXUS server:', err);
  process.exit(1);
});
