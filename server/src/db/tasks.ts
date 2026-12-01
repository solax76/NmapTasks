import { db } from './db.js';
import type { ScanConfig, ScriptArg } from '../nmap/builder.js';
import type { OptionValue } from '../nmap/options.js';

export interface TaskRow {
  id: number;
  name: string;
  description: string;
  targets: string;
  exclude: string | null;
  ports: string | null;
  mode: 'simple' | 'advanced';
  level: number | null;
  options_json: string;
  schedule_type: 'manual' | 'once' | 'cron';
  cron_expr: string | null;
  run_at: string | null;
  enabled: number;
  created_at: string;
  updated_at: string;
}

export interface Task {
  id: number;
  name: string;
  description: string;
  targets: string;
  exclude: string | null;
  ports: string | null;
  mode: 'simple' | 'advanced';
  level: number | null;
  options: Record<string, OptionValue>;
  scripts: string[];
  scriptArgs: ScriptArg[];
  scheduleType: 'manual' | 'once' | 'cron';
  cronExpr: string | null;
  runAt: string | null;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export type TaskInput = Omit<Task, 'id' | 'createdAt' | 'updatedAt'>;

export function rowToTask(r: TaskRow): Task {
  const o = JSON.parse(r.options_json || '{}') as { options?: Record<string, OptionValue>; scripts?: string[]; scriptArgs?: ScriptArg[] };
  return {
    id: r.id,
    name: r.name,
    description: r.description,
    targets: r.targets,
    exclude: r.exclude,
    ports: r.ports,
    mode: r.mode,
    level: r.level,
    options: o.options ?? {},
    scripts: o.scripts ?? [],
    scriptArgs: o.scriptArgs ?? [],
    scheduleType: r.schedule_type,
    cronExpr: r.cron_expr,
    runAt: r.run_at,
    enabled: !!r.enabled,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export function taskToScanConfig(t: Pick<Task, 'targets' | 'exclude' | 'ports' | 'mode' | 'level' | 'options' | 'scripts' | 'scriptArgs'>): ScanConfig {
  return {
    targets: t.targets,
    exclude: t.exclude,
    ports: t.ports,
    mode: t.mode,
    level: t.level,
    options: t.options,
    scripts: t.scripts,
    scriptArgs: t.scriptArgs,
  };
}

function params(t: TaskInput) {
  return {
    name: t.name,
    description: t.description ?? '',
    targets: t.targets,
    exclude: t.exclude || null,
    ports: t.ports || null,
    mode: t.mode,
    level: t.mode === 'simple' ? t.level : null,
    options_json: JSON.stringify(
      t.mode === 'advanced' ? { options: t.options, scripts: t.scripts, scriptArgs: t.scriptArgs } : {},
    ),
    schedule_type: t.scheduleType,
    cron_expr: t.scheduleType === 'cron' ? t.cronExpr : null,
    run_at: t.scheduleType === 'once' ? t.runAt : null,
    enabled: t.enabled ? 1 : 0,
  };
}

export const tasksRepo = {
  list(): Task[] {
    return (db.prepare('SELECT * FROM tasks ORDER BY name COLLATE NOCASE').all() as TaskRow[]).map(rowToTask);
  },
  get(id: number): Task | undefined {
    const r = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id) as TaskRow | undefined;
    return r ? rowToTask(r) : undefined;
  },
  create(t: TaskInput): Task {
    const info = db
      .prepare(
        `INSERT INTO tasks (name, description, targets, exclude, ports, mode, level, options_json, schedule_type, cron_expr, run_at, enabled)
         VALUES (@name, @description, @targets, @exclude, @ports, @mode, @level, @options_json, @schedule_type, @cron_expr, @run_at, @enabled)`,
      )
      .run(params(t));
    return this.get(Number(info.lastInsertRowid))!;
  },
  update(id: number, t: TaskInput): Task | undefined {
    db.prepare(
      `UPDATE tasks SET name=@name, description=@description, targets=@targets, exclude=@exclude, ports=@ports, mode=@mode,
         level=@level, options_json=@options_json, schedule_type=@schedule_type, cron_expr=@cron_expr, run_at=@run_at,
         enabled=@enabled, updated_at=datetime('now') WHERE id=@id`,
    ).run({ ...params(t), id });
    return this.get(id);
  },
  setEnabled(id: number, enabled: boolean): void {
    db.prepare(`UPDATE tasks SET enabled=?, updated_at=datetime('now') WHERE id=?`).run(enabled ? 1 : 0, id);
  },
  delete(id: number): boolean {
    return db.prepare('DELETE FROM tasks WHERE id = ?').run(id).changes > 0;
  },
};
