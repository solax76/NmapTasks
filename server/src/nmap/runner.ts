import * as pty from 'node-pty';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.js';
import { db } from '../db/db.js';
import { taskToScanConfig, type Task } from '../db/tasks.js';
import { buildArgs, formatCommand } from './builder.js';
import { buildContext, getNmapInfo } from './nmapInfo.js';
import { parseNmapXml, type ParsedScan, type Severity } from './parser.js';
import { AlreadyRunningError } from '../errors.js';
import { storeMsg } from '../i18n/index.js';

export { AlreadyRunningError };

export type RunStatus = 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';

export interface RunUpdate {
  id: number;
  taskId: number | null;
  status: RunStatus;
  progress: number;
  phase: string | null;
}

interface Pending { runId: number; args: string[] }

/** Handle of a running nmap process */
interface NmapProcess {
  kill(signal: NodeJS.Signals): void;
  readonly exited: boolean;
}

/**
 * Starts nmap inside a pseudo-terminal (no shell involved: executable + argument array).
 * nmap only honours --stats-every when it has a terminal; with plain pipes it never reports progress.
 */
function spawnNmap(bin: string, args: string[], onLine: (line: string) => void, onExit: (code: number | null) => void): NmapProcess {
  const p = pty.spawn(bin, args, {
    name: 'dumb',
    cols: 250,
    rows: 50,
    cwd: config.dataDir,
    env: { ...process.env, TERM: 'dumb' } as Record<string, string>,
  });
  let exited = false;
  let buf = '';
  p.onData((chunk) => {
    buf += chunk;
    const lines = buf.split('\n');
    buf = lines.pop() ?? '';
    lines.forEach(onLine);
  });
  p.onExit(({ exitCode, signal }) => {
    exited = true;
    if (buf) onLine(buf);
    onExit(signal ? null : exitCode);
  });
  return {
    kill: (signal) => {
      if (!exited) p.kill(signal);
    },
    get exited() {
      return exited;
    },
  };
}

const SEVERITIES: Severity[] = ['critical', 'high', 'medium', 'low', 'info'];

/** Saves the scan results in the database (single transaction). */
export function persistResults(runId: number, scan: ParsedScan) {
  const insHost = db.prepare(
    `INSERT INTO hosts (run_id, address, hostname, status, os_name, os_accuracy, mac, vendor)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const insPort = db.prepare(
    `INSERT INTO ports (host_id, protocol, port, state, reason, service, product, version, extrainfo, cpe)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const insScript = db.prepare('INSERT INTO script_results (host_id, port_id, script_id, output) VALUES (?, ?, ?, ?)');
  const insFinding = db.prepare(
    `INSERT INTO findings (run_id, host_id, port_id, source_script, cve, cvss, severity, title, exploit)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const counts: Record<Severity, number> = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  let openPorts = 0;

  db.transaction(() => {
    for (const h of scan.hosts) {
      const hostId = Number(
        insHost.run(runId, h.address, h.hostname, h.status, h.osName, h.osAccuracy, h.mac, h.vendor).lastInsertRowid,
      );
      const saveScripts = (scripts: typeof h.hostScripts, portId: number | null) => {
        for (const s of scripts) {
          insScript.run(hostId, portId, s.id, s.output);
          for (const f of s.findings) {
            insFinding.run(runId, hostId, portId, f.sourceScript, f.cve, f.cvss, f.severity, f.title, f.exploit ? 1 : 0);
            counts[f.severity]++;
          }
        }
      };
      for (const p of h.ports) {
        if (p.state === 'open') openPorts++;
        const portId = Number(
          insPort.run(hostId, p.protocol, p.port, p.state, p.reason, p.service, p.product, p.version, p.extrainfo, p.cpe)
            .lastInsertRowid,
        );
        saveScripts(p.scripts, portId);
      }
      saveScripts(h.hostScripts, null);
    }
  })();

  return {
    hostsUp: scan.hostsUp,
    hostsTotal: scan.hostsTotal,
    openPorts,
    elapsed: scan.elapsed,
    findings: Object.fromEntries(SEVERITIES.map((s) => [s, counts[s]])),
  };
}

class ScanManager extends EventEmitter {
  private queue: Pending[] = [];
  private running = new Map<number, NmapProcess>();
  private cancelled = new Set<number>();

  /** Queues a task run. Throws if the configuration is not valid. */
  enqueue(task: Task, trigger: 'manual' | 'schedule'): number {
    const active = db
      .prepare(`SELECT id FROM scan_runs WHERE task_id = ? AND status IN ('queued','running') LIMIT 1`)
      .get(task.id) as { id: number } | undefined;
    if (active) throw new AlreadyRunningError({ name: task.name, id: active.id });

    const { args } = buildArgs(taskToScanConfig(task), buildContext());
    const info = getNmapInfo();
    const runId = Number(
      db
        .prepare(
          `INSERT INTO scan_runs (task_id, task_name, trigger, status, command, nmap_version)
           VALUES (?, ?, ?, 'queued', ?, ?)`,
        )
        .run(task.id, task.name, trigger, formatCommand('nmap', args), info.version).lastInsertRowid,
    );
    this.queue.push({ runId, args });
    this.emitUpdate(runId);
    this.pump();
    return runId;
  }

  cancel(runId: number): boolean {
    const idx = this.queue.findIndex((p) => p.runId === runId);
    if (idx >= 0) {
      this.queue.splice(idx, 1);
      this.finish(runId, 'cancelled', null, storeMsg('run.cancelled'));
      return true;
    }
    const proc = this.running.get(runId);
    if (proc) {
      this.cancelled.add(runId);
      proc.kill('SIGTERM');
      setTimeout(() => !proc.exited && proc.kill('SIGKILL'), 10_000).unref();
      return true;
    }
    return false;
  }

  isActive(runId: number): boolean {
    return this.running.has(runId) || this.queue.some((p) => p.runId === runId);
  }

  private pump() {
    while (this.running.size < config.maxConcurrentScans && this.queue.length) {
      const next = this.queue.shift()!;
      this.start(next);
    }
  }

  private start({ runId, args }: Pending) {
    const info = getNmapInfo();
    const xmlPath = path.join(config.scansDir, `run-${runId}.xml`);
    const fullArgs = [
      ...(info.privileged ? ['--privileged'] : []),
      // nmap prints --stats-every progress only when attached to a terminal: see spawnNmap()
      '--stats-every',
      '2s',
      '-oX',
      xmlPath,
      ...args,
    ];
    db.prepare(`UPDATE scan_runs SET status='running', started_at=datetime('now'), xml_path=? WHERE id=?`).run(xmlPath, runId);

    let lastEmit = 0;
    const tail: string[] = [];
    const onLine = (raw: string) => {
      const line = raw.replace(/\r/g, '');
      const m = /^(.+?) Timing: About ([\d.]+)% done/.exec(line);
      if (m) {
        db.prepare('UPDATE scan_runs SET progress=?, phase=? WHERE id=?').run(Number(m[2]), m[1].trim(), runId);
        if (Date.now() - lastEmit > 1000) {
          lastEmit = Date.now();
          this.emitUpdate(runId);
        }
      } else if (line.trim() && !/^Stats: /.test(line)) {
        tail.push(line);
        if (tail.length > 40) tail.shift();
      }
    };

    const onExit = (code: number | null) => {
      if (!this.running.has(runId)) return;
      this.running.delete(runId);
      if (this.cancelled.delete(runId)) {
        this.finish(runId, 'cancelled', code, storeMsg('run.cancelled'));
      } else if (code !== 0) {
        this.finish(runId, 'failed', code, tail.join('\n') || storeMsg('run.exitCode', { code: String(code) }));
      } else {
        try {
          const scan = parseNmapXml(fs.readFileSync(xmlPath, 'utf8'));
          const summary = persistResults(runId, scan);
          db.prepare('UPDATE scan_runs SET summary_json=? WHERE id=?').run(JSON.stringify(summary), runId);
          this.finish(runId, 'completed', code, null);
        } catch (e) {
          this.finish(runId, 'failed', code, storeMsg('run.parseFailed', { error: (e as Error).message }));
        }
      }
      this.pump();
    };

    try {
      const proc = spawnNmap(info.path, fullArgs, onLine, onExit);
      this.running.set(runId, proc);
      this.emitUpdate(runId);
    } catch (err) {
      this.finish(runId, 'failed', null, storeMsg('run.spawnFailed', { error: (err as Error).message }));
      this.pump();
    }
  }

  private finish(runId: number, status: RunStatus, code: number | null, error: string | null) {
    db.prepare(
      `UPDATE scan_runs SET status=?, exit_code=?, error=?, finished_at=datetime('now'),
         progress=CASE WHEN ?='completed' THEN 100 ELSE progress END WHERE id=?`,
    ).run(status, code, error, status, runId);
    this.emitUpdate(runId);
  }

  private emitUpdate(runId: number) {
    const r = db.prepare('SELECT id, task_id, status, progress, phase FROM scan_runs WHERE id=?').get(runId) as
      | { id: number; task_id: number | null; status: RunStatus; progress: number; phase: string | null }
      | undefined;
    if (r) this.emit('update', { id: r.id, taskId: r.task_id, status: r.status, progress: r.progress, phase: r.phase } satisfies RunUpdate);
  }

  /** Terminates all running processes (server shutdown). */
  shutdown() {
    for (const [id, p] of this.running) {
      this.cancelled.add(id);
      p.kill('SIGTERM');
    }
  }
}

export const scanManager = new ScanManager();
scanManager.setMaxListeners(100);
