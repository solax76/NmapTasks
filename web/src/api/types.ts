export type OptionValue = boolean | number | string;
export type Severity = 'critical' | 'high' | 'medium' | 'low' | 'info';
export type RunStatus = 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
export type ScheduleType = 'manual' | 'once' | 'cron';

export interface ScriptArg { key: string; value: string }

export interface ScanConfig {
  targets: string;
  exclude: string | null;
  ports: string | null;
  mode: 'simple' | 'advanced';
  level: number | null;
  options: Record<string, OptionValue>;
  scripts: string[];
  scriptArgs: ScriptArg[];
}

export interface TaskInput extends ScanConfig {
  name: string;
  description: string;
  scheduleType: ScheduleType;
  cronExpr: string | null;
  runAt: string | null;
  enabled: boolean;
}

export interface RunSummary {
  hostsUp: number;
  hostsTotal: number;
  openPorts: number;
  elapsed: number | null;
  findings: Record<Severity, number>;
}

export interface Task extends TaskInput {
  id: number;
  createdAt: string;
  updatedAt: string;
  nextRun: string | null;
  lastRun?: {
    id: number; status: RunStatus; startedAt: string | null; finishedAt: string | null;
    progress: number; phase: string | null; summary: RunSummary | null;
  } | null;
}

export interface Run {
  id: number;
  taskId: number | null;
  taskName: string;
  trigger: 'manual' | 'schedule';
  status: RunStatus;
  command: string;
  nmapVersion: string | null;
  queuedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  progress: number;
  phase: string | null;
  exitCode: number | null;
  error: string | null;
  hasXml: boolean;
  summary: RunSummary | null;
}

export interface PortRow {
  id: number; protocol: string; port: number; state: string; reason: string | null; service: string | null;
  product: string | null; version: string | null; extrainfo: string | null; cpe: string | null;
}
export interface ScriptRow { id: number; port_id: number | null; script_id: string; output: string }
export interface HostRow {
  id: number; address: string; hostname: string | null; status: string; os_name: string | null;
  os_accuracy: number | null; mac: string | null; vendor: string | null; ports: PortRow[]; scripts: ScriptRow[];
}
export interface Finding {
  id: number; host_id: number; port_id: number | null; source_script: string; cve: string | null; cvss: number | null;
  severity: Severity; title: string; exploit: number; address: string; hostname: string | null;
  port: number | null; protocol: string | null; service: string | null;
}
export interface RunDetail extends Run { hosts: HostRow[]; findings: Finding[] }

export interface Profile { level: number; name: string; description: string; duration: string; command: string; warnings: string[] }

export interface OptionMeta {
  id: string; flag: string; label: string; description: string; group: string;
  type: 'boolean' | 'number' | 'text' | 'select'; requiresRoot: boolean; available: boolean;
  exclusive: string | null; requires: string[]; min?: number; max?: number; patternHint?: string;
  choices?: { value: string; label: string }[];
}
export interface OptionsMeta { groups: Record<string, string>; options: OptionMeta[] }

export interface ScriptMeta { name: string; categories: string[]; summary: string }
export interface ScriptsMeta { dangerousCategories: string[]; categories: { name: string; count: number }[]; scripts: ScriptMeta[] }

export interface Capabilities {
  path: string; version: string | null; versionText: string; privileged: boolean; privilegeError: string | null;
  unavailableOptions: string[]; scriptCount: number; detectedAt: string;
}

export interface Dashboard {
  tasks: { total: number; enabled: number | null };
  activeRuns: number;
  hostsUp: number;
  findings: Record<Severity, number>;
  topHosts: { address: string; hostname: string | null; findings: number; critical: number; high: number; medium: number; low: number; maxCvss: number | null }[];
  recentRuns: Run[];
}
