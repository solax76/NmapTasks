import { Cron } from 'croner';
import type { FastifyBaseLogger } from 'fastify';
import { tasksRepo, type Task } from '../db/tasks.js';
import { db } from '../db/db.js';
import { scanManager } from '../nmap/runner.js';
import { AlreadyRunningError, AppError } from '../errors.js';

const jobs = new Map<number, Cron>();
let log: FastifyBaseLogger | null = null;
const timezone = process.env.TZ || undefined;

/** Validates a cron expression and returns the next run times. */
export function previewCron(expr: string, count = 5): string[] {
  const job = new Cron(expr, { paused: true, timezone });
  const runs = job.nextRuns(count).map((d) => d.toISOString());
  job.stop();
  return runs;
}

function fire(taskId: number) {
  const task = tasksRepo.get(taskId);
  if (!task || !task.enabled) return;
  try {
    const runId = scanManager.enqueue(task, 'schedule');
    log?.info({ taskId, runId }, 'Scheduled run started');
  } catch (e) {
    if (e instanceof AlreadyRunningError) {
      log?.warn({ taskId }, `Run skipped: ${e.message}`);
    } else {
      // Record the error as a failed run so that it is visible in the GUI
      db.prepare(
        `INSERT INTO scan_runs (task_id, task_name, trigger, status, command, error, finished_at)
         VALUES (?, ?, 'schedule', 'failed', '', ?, datetime('now'))`,
      ).run(task.id, task.name, e instanceof AppError ? e.toStored() : (e as Error).message);
      log?.error({ taskId, err: e }, 'Scheduled run failed');
    }
  }
  if (task.scheduleType === 'once') {
    tasksRepo.setEnabled(task.id, false);
    unschedule(task.id);
  }
}

export function unschedule(taskId: number) {
  jobs.get(taskId)?.stop();
  jobs.delete(taskId);
}

export function schedule(task: Task) {
  unschedule(task.id);
  if (!task.enabled) return;
  try {
    if (task.scheduleType === 'cron' && task.cronExpr) {
      jobs.set(task.id, new Cron(task.cronExpr, { timezone, protect: true }, () => fire(task.id)));
    } else if (task.scheduleType === 'once' && task.runAt) {
      const at = new Date(task.runAt);
      if (at.getTime() > Date.now()) jobs.set(task.id, new Cron(at, () => fire(task.id)));
    }
  } catch (e) {
    log?.error({ taskId: task.id, err: e }, 'Invalid schedule');
  }
}

export function nextRun(taskId: number): string | null {
  return jobs.get(taskId)?.nextRun()?.toISOString() ?? null;
}

export function startScheduler(logger: FastifyBaseLogger) {
  log = logger;
  for (const t of tasksRepo.list()) schedule(t);
  logger.info(`Scheduler started: ${jobs.size} scheduled tasks`);
}

export function stopScheduler() {
  for (const id of [...jobs.keys()]) unschedule(id);
}
