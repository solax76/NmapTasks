import net from 'node:net';
import { ValidationError } from '../errors.js';

export { ValidationError };

const HOSTNAME =
  /^(?=.{1,253}$)[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;
const OCTET_RANGE = /^(\d{1,3})(?:-(\d{1,3}))?$/;
const MAX_TARGET_TOKENS = 256;

export type TargetField = 'targets' | 'exclude';

export function splitList(s: string): string[] {
  return s
    .split(/[\s,;]+/)
    .map((t) => t.trim())
    .filter(Boolean);
}

/** Number of IPv4 addresses described by a token, or null if it is not IPv4 */
function ipv4Count(token: string, minPrefix: number, field: string): number | null {
  const [addr, prefix, ...rest] = token.split('/');
  if (rest.length) throw new ValidationError('v.targetInvalid', { field, token });
  const parts = addr.split('.');
  if (parts.length !== 4) return null;
  let count = 1;
  for (const p of parts) {
    const m = OCTET_RANGE.exec(p);
    if (!m) return null;
    const a = Number(m[1]);
    const b = m[2] !== undefined ? Number(m[2]) : a;
    if (a > 255 || b > 255 || a > b) throw new ValidationError('v.ipRangeInvalid', { token });
    count *= b - a + 1;
  }
  if (prefix !== undefined) {
    if (count !== 1) throw new ValidationError('v.rangeCidrMix', { token });
    if (!/^\d{1,2}$/.test(prefix) || Number(prefix) > 32) throw new ValidationError('v.cidrInvalid', { token });
    if (Number(prefix) < minPrefix) throw new ValidationError('v.networkTooLarge', { token, min: minPrefix });
    count = 2 ** (32 - Number(prefix));
  }
  return count;
}

/** Validates a list of nmap targets and returns the normalized tokens. */
export function validateTargets(input: string, minPrefix: number, fieldName: TargetField = 'targets'): string[] {
  const field = `@field.${fieldName}`;
  const tokens = splitList(input);
  if (!tokens.length) throw new ValidationError('v.targetsEmpty', { field });
  if (tokens.length > MAX_TARGET_TOKENS) throw new ValidationError('v.targetsTooMany', { field, max: MAX_TARGET_TOKENS });
  const maxHosts = 2 ** (32 - minPrefix);
  let total = 0;
  for (const t of tokens) {
    if (t.startsWith('-')) throw new ValidationError('v.targetInvalid', { field, token: t });
    const v4 = ipv4Count(t, minPrefix, field);
    if (v4 !== null) {
      total += v4;
      continue;
    }
    const [addr, prefix, ...rest] = t.split('/');
    if (!rest.length && net.isIPv6(addr)) {
      if (prefix !== undefined) {
        if (!/^\d{1,3}$/.test(prefix) || Number(prefix) > 128) throw new ValidationError('v.ipv6PrefixInvalid', { token: t });
        const p = Number(prefix);
        if (128 - p > 32 - minPrefix) throw new ValidationError('v.ipv6TooLarge', { token: t });
        total += 2 ** (128 - p);
      } else total += 1;
      continue;
    }
    if (prefix === undefined && HOSTNAME.test(t) && !/^[\d.]+$/.test(t)) {
      total += 1;
      continue;
    }
    throw new ValidationError('v.targetInvalid', { field, token: t });
  }
  if (total > maxHosts * 4) throw new ValidationError('v.targetsTotalTooMany', { field, total, max: maxHosts * 4 });
  return tokens;
}

/** Validates an nmap port specification, e.g. "22,80,443,1000-2000,U:53,T:80" or "-" (all). */
export function validatePorts(input: string): string {
  const spec = input.replace(/\s+/g, '');
  if (spec === '-' || spec.toLowerCase() === 'all') return '1-65535';
  if (!spec) throw new ValidationError('v.portsEmpty');
  for (const item of spec.split(',')) {
    const m = /^(?:[TUS]:)?(\d{1,5})(?:-(\d{1,5}))?$/.exec(item);
    if (!m) throw new ValidationError('v.portsItemInvalid', { item });
    const a = Number(m[1]);
    const b = m[2] !== undefined ? Number(m[2]) : a;
    if (a > 65535 || b > 65535 || a > b) throw new ValidationError('v.portsRangeInvalid', { item });
  }
  return spec;
}

export function hasUdpPorts(spec: string): boolean {
  return /(^|,)U:/.test(spec);
}

/** Removes UDP/SCTP ports from the specification (used when -sU is not enabled). */
export function tcpOnlyPorts(spec: string): string {
  const out: string[] = [];
  let proto = 'T';
  for (const item of spec.split(',')) {
    const m = /^([TUS]):(.*)$/.exec(item);
    if (m) proto = m[1];
    const body = m ? m[2] : item;
    if (proto === 'T') out.push(body);
  }
  return out.join(',');
}

const SCRIPT_ARG_KEY = /^[A-Za-z0-9_.\-]{1,100}$/;
const SCRIPT_ARG_VALUE = /^[A-Za-z0-9_.:/@%+\-]{0,200}$/;

export function validateScriptArg(key: string, value: string): void {
  if (!SCRIPT_ARG_KEY.test(key)) throw new ValidationError('v.scriptArgKey', { key });
  if (!SCRIPT_ARG_VALUE.test(value)) throw new ValidationError('v.scriptArgValue', { key });
}
