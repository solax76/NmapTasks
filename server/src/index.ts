import fs from 'node:fs';
import path from 'node:path';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import jwt from '@fastify/jwt';
import fastifyStatic from '@fastify/static';
import { ZodError } from 'zod';
import { config } from './config.js';
import './db/db.js';
import { authRoutes, COOKIE_NAME, ensureAdminUser, requireAuth } from './auth/auth.js';
import { detectNmap } from './nmap/nmapInfo.js';
import { AppError } from './errors.js';
import { isMsgKey, t } from './i18n/index.js';
import { registerLanguage } from './i18n/fastify.js';
import { scanManager } from './nmap/runner.js';
import { startScheduler, stopScheduler } from './scheduler/scheduler.js';
import { taskRoutes } from './routes/tasks.js';
import { runRoutes } from './routes/runs.js';
import { metaRoutes } from './routes/meta.js';
import { eventRoutes } from './routes/events.js';

const requestLogLevel = process.env.LOG_REQUESTS === 'true' ? 'info' : 'warn';

const app = Fastify({
  logger: { level: process.env.LOG_LEVEL ?? 'info' },
  trustProxy: process.env.TRUST_PROXY === 'true',
});

registerLanguage(app);

app.setErrorHandler((err, req, reply) => {
  const lang = req.lang ?? 'en';
  if (err instanceof ZodError) {
    const msg = err.issues
      .map((i) => (isMsgKey(i.message) ? t(lang, i.message) : `${i.path.join('.') || t(lang, 'err.request')}: ${i.message}`))
      .join('; ');
    return reply.code(400).send({ error: msg });
  }
  if (err instanceof AppError) return reply.code(err.status).send({ error: t(lang, err.key, err.params) });
  const status = (err as { statusCode?: number }).statusCode ?? 500;
  if (status >= 500) app.log.error(err);
  return reply.code(status).send({ error: status >= 500 ? t(lang, 'err.internal') : (err as Error).message });
});

await app.register(cookie);
await app.register(jwt, { secret: config.jwtSecret, cookie: { cookieName: COOKIE_NAME, signed: false } });

await app.register(
  async (api) => {
    api.get('/health', async () => ({ ok: true }));
    await api.register(authRoutes);
    await api.register(async (priv) => {
      priv.addHook('onRequest', requireAuth);
      await priv.register(taskRoutes);
      await priv.register(runRoutes);
      await priv.register(metaRoutes);
      await priv.register(eventRoutes);
    });
  },
  { prefix: '/api', logLevel: requestLogLevel },
);

// Compiled React GUI (production); per-request HTTP logs only with LOG_REQUESTS=true
if (fs.existsSync(path.join(config.webDist, 'index.html'))) {
  await app.register(
    async (gui) => {
      await gui.register(fastifyStatic, { root: config.webDist });
      gui.setNotFoundHandler((req, reply) => {
        if (req.method === 'GET' && !req.url.startsWith('/api/')) return reply.sendFile('index.html');
        return reply.code(404).send({ error: t(req.lang, 'err.notFound') });
      });
    },
    { logLevel: requestLogLevel },
  );
} else {
  app.log.warn(`GUI not found in ${config.webDist}: in development use the Vite dev server`);
}

const info = await detectNmap();
app.log.info(
  `nmap ${info.version ?? '?'} (${info.path}), ${info.scripts.length} NSE scripts, raw socket privileges: ${info.privileged ? 'yes' : 'NO'}`,
);
if (!info.privileged && info.privilegeError) {
  app.log.warn(`Privileged scans not available: ${t('en', info.privilegeError.key, info.privilegeError.params)}`);
}
if (info.unavailableOptions.length) app.log.warn(`Options not supported by this version: ${info.unavailableOptions.join(', ')}`);

await ensureAdminUser(app.log);
startScheduler(app.log);

const shutdown = async () => {
  stopScheduler();
  scanManager.shutdown();
  await app.close();
  process.exit(0);
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

await app.listen({ port: config.port, host: config.host });
