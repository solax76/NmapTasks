import { OPTION_BY_ID, OPTION_CATALOG, type OptionValue } from './options.js';
import { PROFILE_BY_LEVEL } from './profiles.js';
import type { Msg } from '../i18n/index.js';
import {
  ValidationError,
  hasUdpPorts,
  tcpOnlyPorts,
  validatePorts,
  validateScriptArg,
  validateTargets,
} from './validate.js';

export interface ScriptArg { key: string; value: string }

export interface ScanConfig {
  targets: string;
  exclude?: string | null;
  ports?: string | null;
  mode: 'simple' | 'advanced';
  level?: number | null;
  options?: Record<string, OptionValue>;
  scripts?: string[];
  scriptArgs?: ScriptArg[];
}

export interface BuildContext {
  privileged: boolean;
  /** ids of the options supported by the installed nmap version */
  availableOptions: Set<string>;
  scriptNames: Set<string>;
  scriptCategories: Set<string>;
  minCidrPrefix: number;
}

export interface BuildResult { args: string[]; warnings: Msg[] }

function checkValue(id: string, raw: OptionValue): OptionValue | undefined {
  const def = OPTION_BY_ID.get(id);
  if (!def) throw new ValidationError('b.unknownOption', { id });
  const flag = def.flag;
  switch (def.type) {
    case 'boolean':
      if (typeof raw !== 'boolean') throw new ValidationError('b.invalidValue', { flag });
      return raw ? true : undefined;
    case 'number': {
      if (raw === '' || raw === null || raw === undefined) return undefined;
      const n = typeof raw === 'number' ? raw : Number(raw);
      if (!Number.isInteger(n) || (def.min !== undefined && n < def.min) || (def.max !== undefined && n > def.max)) {
        throw new ValidationError('b.numberRange', { flag, min: def.min ?? 0, max: def.max ?? 0 });
      }
      return n;
    }
    case 'text': {
      if (typeof raw !== 'string') throw new ValidationError('b.invalidValue', { flag });
      const s = raw.trim();
      if (!s) return undefined;
      if (def.pattern && !def.pattern.test(s)) throw new ValidationError('b.invalidFormat', { flag, hint: `@opt.${id}.hint` });
      return s;
    }
    case 'select': {
      if (raw === '' || raw === null || raw === undefined) return undefined;
      const s = String(raw);
      if (!def.choices?.some((c) => c.value === s)) throw new ValidationError('b.invalidChoice', { flag });
      return s;
    }
  }
}

/**
 * Builds the nmap arguments (without output options) from the configuration.
 * This is the only place where arguments are generated: no user input gets through unvalidated.
 */
export function buildArgs(cfg: ScanConfig, ctx: BuildContext): BuildResult {
  const warnings: Msg[] = [];
  const targets = validateTargets(cfg.targets, ctx.minCidrPrefix);
  const exclude = cfg.exclude?.trim() ? validateTargets(cfg.exclude, ctx.minCidrPrefix, 'exclude') : [];
  let ports = cfg.ports?.trim() ? validatePorts(cfg.ports) : null;

  let rawOptions: Record<string, OptionValue>;
  let scriptExpr: string | null = null;
  let defaultPorts: { top: number } | { spec: string } | null = null;
  const simple = cfg.mode === 'simple';

  if (simple) {
    const profile = PROFILE_BY_LEVEL.get(cfg.level ?? 0);
    if (!profile) throw new ValidationError('b.invalidLevel');
    rawOptions = { ...profile.options };
    scriptExpr = profile.scriptExpr ?? null;
    defaultPorts = ctx.privileged ? profile.ports : (profile.unprivilegedPorts ?? profile.ports);
  } else {
    rawOptions = cfg.options ?? {};
  }

  // Value validation and normalization
  const opts = new Map<string, OptionValue>();
  for (const [id, raw] of Object.entries(rawOptions)) {
    const v = checkValue(id, raw);
    if (v !== undefined) opts.set(id, v);
  }

  // Fallback / errors for unavailable options or options requiring privileges
  for (const id of [...opts.keys()]) {
    const def = OPTION_BY_ID.get(id)!;
    if (!ctx.availableOptions.has(id)) {
      if (simple) {
        opts.delete(id);
        warnings.push({ key: 'b.optUnsupportedIgnored', params: { flag: def.flag } });
        continue;
      }
      throw new ValidationError('b.optUnsupported', { flag: def.flag });
    }
    if (def.requiresRoot && !ctx.privileged) {
      if (!simple) {
        throw new ValidationError('b.requiresRoot', { flag: def.flag });
      }
      opts.delete(id);
      if (id === 'sS') {
        opts.set('sT', true);
        warnings.push({ key: 'b.synFallback' });
      } else {
        warnings.push({ key: 'b.rootRemoved', params: { flag: def.flag } });
      }
    }
  }

  // Exclusivity and dependencies
  const exclusiveSeen = new Map<string, string>();
  for (const id of opts.keys()) {
    const def = OPTION_BY_ID.get(id)!;
    if (def.exclusive) {
      const other = exclusiveSeen.get(def.exclusive);
      if (other) {
        throw new ValidationError('b.exclusive', { a: OPTION_BY_ID.get(other)!.flag, b: def.flag });
      }
      exclusiveSeen.set(def.exclusive, id);
    }
    for (const req of def.requires ?? []) {
      // -A already includes -sV and -O
      const satisfied = opts.has(req) || (opts.has('A') && (req === 'sV' || req === 'O'));
      if (!satisfied) {
        throw new ValidationError('b.requires', { flag: def.flag, req: OPTION_BY_ID.get(req)!.flag });
      }
    }
  }
  const pingOnly = opts.has('sn');
  if (pingOnly && opts.has('sU')) throw new ValidationError('b.snUdp');

  // NSE scripts (advanced mode: only existing names/categories)
  const scriptArgs: string[] = [];
  if (!simple) {
    const scripts = [...new Set((cfg.scripts ?? []).map((s) => s.trim()).filter(Boolean))];
    for (const s of scripts) {
      if (!ctx.scriptNames.has(s) && !ctx.scriptCategories.has(s)) {
        throw new ValidationError('b.unknownScript', { name: s });
      }
    }
    if (scripts.length) scriptExpr = scripts.join(',');
    for (const { key, value } of cfg.scriptArgs ?? []) {
      if (!key.trim()) continue;
      validateScriptArg(key.trim(), value.trim());
      scriptArgs.push(`${key.trim()}=${value.trim()}`);
    }
    if (scriptArgs.length && !scriptExpr && !opts.has('sC') && !opts.has('A')) {
      warnings.push({ key: 'b.argsNoScripts' });
    }
  }

  // Argument composition, in catalog order
  const args: string[] = [];
  for (const def of OPTION_CATALOG) {
    if (!opts.has(def.id)) continue;
    if (def.id === 'topPorts' && ports) {
      warnings.push({ key: 'b.topPortsIgnored' });
      continue;
    }
    args.push(...def.emit(opts.get(def.id)!));
  }

  if (!pingOnly) {
    if (!ports && defaultPorts) {
      if ('top' in defaultPorts) args.push('--top-ports', String(defaultPorts.top));
      else ports = defaultPorts.spec;
    }
    if (ports) {
      if (hasUdpPorts(ports) && !opts.has('sU')) {
        const tcp = tcpOnlyPorts(ports);
        if (!tcp) throw new ValidationError('b.udpOnly');
        warnings.push({ key: 'b.udpIgnored' });
        ports = tcp;
      }
      args.push(`-p${ports}`);
    }
  } else if (ports) {
    warnings.push({ key: 'b.portsIgnoredSn' });
  }

  if (scriptExpr) args.push(`--script=${scriptExpr}`);
  if (scriptArgs.length) args.push(`--script-args=${scriptArgs.join(',')}`);
  if (exclude.length) args.push('--exclude', exclude.join(','));
  args.push(...targets);

  return { args, warnings };
}

/** Human-readable command line (display only). */
export function formatCommand(bin: string, args: string[]): string {
  return [bin, ...args].map((a) => (/^[\w@%+=:,./\-]+$/.test(a) ? a : `'${a.replace(/'/g, `'\\''`)}'`)).join(' ');
}
