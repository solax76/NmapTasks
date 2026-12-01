import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { db } from '../db/db.js';
import { tasksRepo, taskToScanConfig, type TaskInput } from '../db/tasks.js';
import { buildArgs } from '../nmap/builder.js';
import { buildContext } from '../nmap/nmapInfo.js';
import { scanManager } from '../nmap/runner.js';
import { NotFoundError } from '../errors.js';
import { nextRun, previewCron, schedule, unschedule } from '../scheduler/scheduler.js';
import { ValidationError } from '../nmap/validate.js';

const optionValue = z.union([z.boolean(), z.number(), z.string()]);

export const scanConfigSchema = z.object({
  targets: z.string().min(1, 'v.targetsRequired').max(10_000),
  exclude: z.string().max(10_000).nullish(),
  ports: z.string().max(2_000).nullish(),
  mode: z.enum(['simple', 'advanced']),
  level: z.number().int().min(1).max(5).nullish(),
  options: z.record(optionValue).default({}),
  scripts: z.array(z.string().max(100)).max(200).default([]),
  scriptArgs: z.array(z.object({ key: z.string().max(100), value: z.string().max(200) })).max(50).default([]),
});

const taskSchema = scanConfigSchema.extend({
  name: z.string().trim().min(1, 'v.nameRequired').max(100),
  description: z.string().max(2000).default(''),
  scheduleType: z.enum(['manual', 'once', 'cron']),
  cronExpr: z.string().max(100).nullish(),
  runAt: z.string().datetime({ offset: true }).nullish(),
  enabled: z.boolean().default(true),
});

function parseTask(body: unknown): TaskInput {
  const t = taskSchema.parse(body);
  if (t.mode === 'simple' && !t.level) throw new ValidationError('v.levelRequired');
  if (t.scheduleType === 'cron') {
    if (!t.cronExpr?.trim()) throw new ValidationError('v.cronRequired');
    try {
      previewCron(t.cronExpr.trim(), 1);
    } catch (e) {
      throw new ValidationError('v.cronInvalid', { error: (e as Error).message });
    }
  }
  if (t.scheduleType === 'once') {
    if (!t.runAt) throw new ValidationError('v.runAtRequired');
  }
  const input: TaskInput = {
    ...t,
    level: t.level ?? null,
    exclude: t.exclude ?? null,
    ports: t.ports ?? null,
    cronExpr: t.cronExpr?.trim() ?? null,
    runAt: t.runAt ?? null,
  };
  // Check that a valid nmap command can be generated from the configuration
  buildArgs(taskToScanConfig(input), buildContext());
  return input;
}

interface LastRun {
  task_id: number; id: number; status: string; finished_at: string | null; started_at: string | null;
  summary_json: string | null; progress: number; phase: string | null;
}

export async function taskRoutes(app: FastifyInstance) {
  app.get('/tasks', async () => {
    const last = db
      .prepare(
        `SELECT r.task_id, r.id, r.status, r.started_at, r.finished_at, r.summary_json, r.progress, r.phase FROM scan_runs r
         JOIN (SELECT task_id, MAX(id) AS id FROM scan_runs WHERE task_id IS NOT NULL GROUP BY task_id) m ON m.id = r.id`,
      )
      .all() as LastRun[];
    const byTask = new Map(last.map((r) => [r.task_id, r]));
    return tasksRepo.list().map((t) => {
      const r = byTask.get(t.id);
      return {
        ...t,
        nextRun: nextRun(t.id),
        lastRun: r
          ? {
              id: r.id,
              status: r.status,
              startedAt: r.started_at,
              finishedAt: r.finished_at,
              progress: r.progress,
              phase: r.phase,
              summary: r.summary_json ? JSON.parse(r.summary_json) : null,
            }
          : null,
      };
    });
  });

  app.get<{ Params: { id: string } }>('/tasks/:id', async (req) => {
    const t = tasksRepo.get(Number(req.params.id));
    if (!t) throw new NotFoundError('task.notFound');
    return { ...t, nextRun: nextRun(t.id) };
  });

  app.post('/tasks', async (req, reply) => {
    const t = tasksRepo.create(parseTask(req.body));
    schedule(t);
    return reply.code(201).send(t);
  });

  app.put<{ Params: { id: string } }>('/tasks/:id', async (req) => {
    const id = Number(req.params.id);
    if (!tasksRepo.get(id)) throw new NotFoundError('task.notFound');
    const t = tasksRepo.update(id, parseTask(req.body))!;
    schedule(t);
    return t;
  });

  app.patch<{ Params: { id: string } }>('/tasks/:id/enabled', async (req) => {
    const id = Number(req.params.id);
    const { enabled } = z.object({ enabled: z.boolean() }).parse(req.body);
    if (!tasksRepo.get(id)) throw new NotFoundError('task.notFound');
    tasksRepo.setEnabled(id, enabled);
    schedule(tasksRepo.get(id)!);
    return { ok: true };
  });

  app.delete<{ Params: { id: string } }>('/tasks/:id', async (req) => {
    const id = Number(req.params.id);
    unschedule(id);
    if (!tasksRepo.delete(id)) throw new NotFoundError('task.notFound');
    return { ok: true };
  });

  app.post<{ Params: { id: string } }>('/tasks/:id/run', async (req) => {
    const t = tasksRepo.get(Number(req.params.id));
    if (!t) throw new NotFoundError('task.notFound');
    return { runId: scanManager.enqueue(t, 'manual') };
  });

  app.post('/schedule/preview', async (req) => {
    const { cronExpr } = z.object({ cronExpr: z.string().min(1).max(100) }).parse(req.body);
    try {
      return { nextRuns: previewCron(cronExpr.trim(), 5) };
    } catch (e) {
      throw new ValidationError('v.cronInvalid', { error: (e as Error).message });
    }
  });
}
