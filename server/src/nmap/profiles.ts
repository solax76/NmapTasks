import type { OptionValue } from './options.js';

/** Simple-mode levels. Names/descriptions are in the i18n dictionaries (profile.<level>.*). */

export interface Profile {
  level: number;
  options: Record<string, OptionValue>;
  /** --script expression (defined by us, not by the user) */
  scriptExpr?: string;
  ports: { top: number } | { spec: string };
  /** Ports to use when privileges are missing (e.g. no UDP) */
  unprivilegedPorts?: { top: number } | { spec: string };
}

const UDP_COMMON = '53,67-69,123,135,137-139,161-162,500,514,520,623,1434,1900,4500,5353,11211';

export const PROFILES: Profile[] = [
  {
    level: 1,
    options: { sS: true, timing: '4' },
    ports: { top: 100 },
  },
  {
    level: 2,
    options: { sS: true, sV: true, timing: '4' },
    ports: { top: 1000 },
  },
  {
    level: 3,
    options: { sS: true, sV: true, sC: true, O: true, timing: '4' },
    ports: { spec: '1-65535' },
  },
  {
    level: 4,
    options: { sS: true, sV: true, O: true, timing: '4' },
    scriptExpr: 'vuln and safe',
    ports: { spec: '1-65535' },
  },
  {
    level: 5,
    options: { sS: true, sU: true, sV: true, O: true, timing: '4' },
    scriptExpr: 'vuln and not dos',
    ports: { spec: `T:1-65535,U:${UDP_COMMON}` },
    unprivilegedPorts: { spec: '1-65535' },
  },
];

export const PROFILE_BY_LEVEL = new Map(PROFILES.map((p) => [p.level, p]));
