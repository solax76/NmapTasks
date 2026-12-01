import crypto from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { db } from '../db/db.js';
import { config } from '../config.js';
import { hashPassword, verifyPassword } from './password.js';
import { t } from '../i18n/index.js';

export const COOKIE_NAME = 'nmap_tasks_session';

interface UserRow { id: number; username: string; password_hash: string }

export async function ensureAdminUser(log: FastifyInstance['log']): Promise<void> {
  const count = (db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n;
  if (count > 0) return;
  let password = config.adminPassword;
  if (!password) {
    password = crypto.randomBytes(12).toString('base64url');
    log.warn(`Created user "${config.adminUsername}" with generated password: ${password} (change it from Settings)`);
  }
  db.prepare('INSERT INTO users (username, password_hash) VALUES (?, ?)').run(
    config.adminUsername,
    await hashPassword(password),
  );
}

export async function requireAuth(req: FastifyRequest, reply: FastifyReply): Promise<void> {
  try {
    await req.jwtVerify({ onlyCookie: true });
  } catch {
    await reply.code(401).send({ error: t(req.lang, 'auth.notAuthenticated') });
  }
}

const loginSchema = z.object({ username: z.string().min(1), password: z.string().min(1) });
const pwSchema = z.object({ currentPassword: z.string().min(1), newPassword: z.string().min(8) });

// Simple per-IP login attempt limiting
const attempts = new Map<string, { count: number; until: number }>();

export async function authRoutes(app: FastifyInstance): Promise<void> {
  app.post('/auth/login', async (req, reply) => {
    const ip = req.ip;
    const a = attempts.get(ip);
    if (a && a.count >= 10 && a.until > Date.now()) {
      return reply.code(429).send({ error: t(req.lang, 'auth.tooManyAttempts') });
    }
    const body = loginSchema.parse(req.body);
    const user = db.prepare('SELECT * FROM users WHERE username = ?').get(body.username) as UserRow | undefined;
    if (!user || !(await verifyPassword(body.password, user.password_hash))) {
      const cur = a && a.until > Date.now() ? a : { count: 0, until: 0 };
      attempts.set(ip, { count: cur.count + 1, until: Date.now() + 10 * 60_000 });
      return reply.code(401).send({ error: t(req.lang, 'auth.invalidCredentials') });
    }
    attempts.delete(ip);
    const token = await reply.jwtSign({ sub: String(user.id), username: user.username }, { expiresIn: '12h' });
    reply.setCookie(COOKIE_NAME, token, {
      path: '/',
      httpOnly: true,
      sameSite: 'strict',
      secure: config.secureCookie,
      maxAge: 12 * 3600,
    });
    return { username: user.username };
  });

  app.post('/auth/logout', async (_req, reply) => {
    reply.clearCookie(COOKIE_NAME, { path: '/' });
    return { ok: true };
  });

  app.get('/auth/me', { preHandler: requireAuth }, async (req) => {
    const u = req.user as { username: string };
    return { username: u.username };
  });

  app.post('/auth/password', { preHandler: requireAuth }, async (req, reply) => {
    const body = pwSchema.parse(req.body);
    const id = Number((req.user as { sub: string }).sub);
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow | undefined;
    if (!user || !(await verifyPassword(body.currentPassword, user.password_hash))) {
      return reply.code(400).send({ error: t(req.lang, 'auth.wrongPassword') });
    }
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(await hashPassword(body.newPassword), id);
    return { ok: true };
  });
}
