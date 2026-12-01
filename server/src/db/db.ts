import Database from 'better-sqlite3';
import { config } from '../config.js';
import { storeMsg } from '../i18n/index.js';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  targets TEXT NOT NULL,
  exclude TEXT,
  ports TEXT,
  mode TEXT NOT NULL CHECK (mode IN ('simple','advanced')),
  level INTEGER,
  options_json TEXT NOT NULL DEFAULT '{}',
  schedule_type TEXT NOT NULL CHECK (schedule_type IN ('manual','once','cron')),
  cron_expr TEXT,
  run_at TEXT,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS scan_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id INTEGER REFERENCES tasks(id) ON DELETE SET NULL,
  task_name TEXT NOT NULL,
  trigger TEXT NOT NULL DEFAULT 'manual',
  status TEXT NOT NULL CHECK (status IN ('queued','running','completed','failed','cancelled')),
  command TEXT NOT NULL,
  nmap_version TEXT,
  queued_at TEXT NOT NULL DEFAULT (datetime('now')),
  started_at TEXT,
  finished_at TEXT,
  progress REAL NOT NULL DEFAULT 0,
  phase TEXT,
  exit_code INTEGER,
  error TEXT,
  xml_path TEXT,
  summary_json TEXT
);
CREATE INDEX IF NOT EXISTS idx_runs_task ON scan_runs(task_id);

CREATE TABLE IF NOT EXISTS hosts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id INTEGER NOT NULL REFERENCES scan_runs(id) ON DELETE CASCADE,
  address TEXT NOT NULL,
  hostname TEXT,
  status TEXT,
  os_name TEXT,
  os_accuracy INTEGER,
  mac TEXT,
  vendor TEXT
);
CREATE INDEX IF NOT EXISTS idx_hosts_run ON hosts(run_id);

CREATE TABLE IF NOT EXISTS ports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  host_id INTEGER NOT NULL REFERENCES hosts(id) ON DELETE CASCADE,
  protocol TEXT NOT NULL,
  port INTEGER NOT NULL,
  state TEXT,
  reason TEXT,
  service TEXT,
  product TEXT,
  version TEXT,
  extrainfo TEXT,
  cpe TEXT
);
CREATE INDEX IF NOT EXISTS idx_ports_host ON ports(host_id);

CREATE TABLE IF NOT EXISTS script_results (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  host_id INTEGER NOT NULL REFERENCES hosts(id) ON DELETE CASCADE,
  port_id INTEGER REFERENCES ports(id) ON DELETE CASCADE,
  script_id TEXT NOT NULL,
  output TEXT
);
CREATE INDEX IF NOT EXISTS idx_scripts_host ON script_results(host_id);

CREATE TABLE IF NOT EXISTS findings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id INTEGER NOT NULL REFERENCES scan_runs(id) ON DELETE CASCADE,
  host_id INTEGER NOT NULL REFERENCES hosts(id) ON DELETE CASCADE,
  port_id INTEGER REFERENCES ports(id) ON DELETE CASCADE,
  source_script TEXT NOT NULL,
  cve TEXT,
  cvss REAL,
  severity TEXT NOT NULL,
  title TEXT NOT NULL,
  exploit INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_findings_run ON findings(run_id);
`;

export const db = new Database(config.dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.exec(SCHEMA);

// Runs left "hanging" by a previous restart
db.prepare(
  `UPDATE scan_runs SET status='failed', error=?, finished_at=datetime('now')
   WHERE status IN ('queued','running')`,
).run(storeMsg('run.interrupted'));
