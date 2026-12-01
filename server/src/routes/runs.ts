import fs from 'node:fs';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { db } from '../db/db.js';
import { scanManager } from '../nmap/runner.js';
import { AppError, NotFoundError } from '../errors.js';
import { readStored, type Lang } from '../i18n/index.js';

interface RunRow {
  id: number; task_id: number | null; task_name: string; trigger: string; status: string; command: string;
  nmap_version: string | null; queued_at: string; started_at: string | null; finished_at: string | null;
  progress: number; phase: string | null; exit_code: number | null; error: string | null; xml_path: string | null;
  summary_json: string | null;
}

function toRun(r: RunRow, lang: Lang) {
  return {
    id: r.id,
    taskId: r.task_id,
    taskName: r.task_name,
    trigger: r.trigger,
    status: r.status,
    command: r.command,
    nmapVersion: r.nmap_version,
    queuedAt: r.queued_at,
    startedAt: r.started_at,
    finishedAt: r.finished_at,
    progress: r.progress,
    phase: r.phase,
    exitCode: r.exit_code,
    error: readStored(lang, r.error),
    hasXml: !!r.xml_path && r.status === 'completed',
    summary: r.summary_json ? JSON.parse(r.summary_json) : null,
  };
}

export async function runRoutes(app: FastifyInstance) {
  app.get('/runs', async (req) => {
    const q = z
      .object({
        taskId: z.coerce.number().int().optional(),
        status: z.string().optional(),
        limit: z.coerce.number().int().min(1).max(500).default(50),
        offset: z.coerce.number().int().min(0).default(0),
      })
      .parse(req.query);
    const where: string[] = [];
    const params: unknown[] = [];
    if (q.taskId) { where.push('task_id = ?'); params.push(q.taskId); }
    if (q.status) { where.push('status = ?'); params.push(q.status); }
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const total = (db.prepare(`SELECT COUNT(*) AS n FROM scan_runs ${w}`).get(...params) as { n: number }).n;
    const rows = db.prepare(`SELECT * FROM scan_runs ${w} ORDER BY id DESC LIMIT ? OFFSET ?`).all(...params, q.limit, q.offset) as RunRow[];
    return { total, items: rows.map((r) => toRun(r, req.lang)) };
  });

  app.get<{ Params: { id: string } }>('/runs/:id', async (req) => {
    const id = Number(req.params.id);
    const r = db.prepare('SELECT * FROM scan_runs WHERE id = ?').get(id) as RunRow | undefined;
    if (!r) throw new NotFoundError('run.notFound');
    const hosts = db.prepare('SELECT * FROM hosts WHERE run_id = ? ORDER BY id').all(id) as Array<Record<string, unknown> & { id: number }>;
    const ports = db
      .prepare('SELECT p.* FROM ports p JOIN hosts h ON h.id = p.host_id WHERE h.run_id = ? ORDER BY p.protocol, p.port')
      .all(id) as Array<Record<string, unknown> & { host_id: number }>;
    const scripts = db
      .prepare('SELECT s.* FROM script_results s JOIN hosts h ON h.id = s.host_id WHERE h.run_id = ? ORDER BY s.id')
      .all(id) as Array<Record<string, unknown> & { host_id: number }>;
    const findings = db
      .prepare(
        `SELECT f.*, h.address, h.hostname, p.port, p.protocol, p.service FROM findings f
         JOIN hosts h ON h.id = f.host_id LEFT JOIN ports p ON p.id = f.port_id
         WHERE f.run_id = ?
         ORDER BY CASE f.severity WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 WHEN 'low' THEN 3 ELSE 4 END,
                  f.cvss DESC`,
      )
      .all(id);
    return {
      ...toRun(r, req.lang),
      hosts: hosts.map((h) => ({
        ...h,
        ports: ports.filter((p) => p.host_id === h.id),
        scripts: scripts.filter((s) => s.host_id === h.id),
      })),
      findings,
    };
  });

  app.post<{ Params: { id: string } }>('/runs/:id/cancel', async (req) => {
    if (!scanManager.cancel(Number(req.params.id))) throw new AppError(409, 'run.notActive');
    return { ok: true };
  });

  app.delete<{ Params: { id: string } }>('/runs/:id', async (req) => {
    const id = Number(req.params.id);
    if (scanManager.isActive(id)) throw new AppError(409, 'run.cancelFirst');
    const r = db.prepare('SELECT xml_path FROM scan_runs WHERE id = ?').get(id) as { xml_path: string | null } | undefined;
    if (!r) throw new NotFoundError('run.notFound');
    db.prepare('DELETE FROM scan_runs WHERE id = ?').run(id);
    if (r.xml_path) fs.rm(r.xml_path, { force: true }, () => undefined);
    return { ok: true };
  });

  app.get<{ Params: { id: string } }>('/runs/:id/xml', async (req, reply) => {
    const id = Number(req.params.id);
    const r = db.prepare('SELECT xml_path FROM scan_runs WHERE id = ?').get(id) as { xml_path: string | null } | undefined;
    if (!r?.xml_path || !fs.existsSync(r.xml_path)) throw new NotFoundError('run.xmlUnavailable');
    reply.header('Content-Type', 'application/xml');
    reply.header('Content-Disposition', `attachment; filename="nmap-run-${id}.xml"`);
    return reply.send(fs.createReadStream(r.xml_path));
  });

  app.get('/dashboard', async (req) => {
    const latest = `SELECT MAX(id) FROM scan_runs WHERE status='completed' AND task_id IS NOT NULL GROUP BY task_id`;
    const tasks = db.prepare('SELECT COUNT(*) AS total, SUM(enabled) AS enabled FROM tasks').get();
    const severities = db
      .prepare(`SELECT severity, COUNT(*) AS n FROM findings WHERE run_id IN (${latest}) GROUP BY severity`)
      .all() as Array<{ severity: string; n: number }>;
    const hosts = db
      .prepare(
        `SELECT COUNT(DISTINCT address) AS up FROM hosts WHERE status='up' AND run_id IN (${latest})`,
      )
      .get() as { up: number };
    const topHosts = db
      .prepare(
        `SELECT h.address, MAX(h.hostname) AS hostname, COUNT(*) AS findings,
                SUM(f.severity='critical') AS critical, SUM(f.severity='high') AS high,
                SUM(f.severity='medium') AS medium, SUM(f.severity='low') AS low, MAX(f.cvss) AS maxCvss
         FROM findings f JOIN hosts h ON h.id = f.host_id
         WHERE f.run_id IN (${latest}) AND f.severity <> 'info'
         GROUP BY h.address ORDER BY critical DESC, high DESC, medium DESC, findings DESC LIMIT 10`,
      )
      .all();
    const recent = (db.prepare('SELECT * FROM scan_runs ORDER BY id DESC LIMIT 10').all() as RunRow[]).map((r) => toRun(r, req.lang));
    const active = (db.prepare(`SELECT COUNT(*) AS n FROM scan_runs WHERE status IN ('queued','running')`).get() as { n: number }).n;
    return {
      tasks,
      activeRuns: active,
      hostsUp: hosts.up,
      findings: Object.fromEntries(['critical', 'high', 'medium', 'low', 'info'].map((s) => [s, severities.find((x) => x.severity === s)?.n ?? 0])),
      topHosts,
      recentRuns: recent,
    };
  });
}
