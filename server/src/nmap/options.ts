/**
 * Catalog of nmap options selectable in advanced mode (allowlist).
 * Only the options listed here can end up on the command line.
 * Actual availability is checked at startup against `nmap --help`.
 * Labels/descriptions are in the i18n dictionaries (keys opt.<id>.label / .desc / .hint).
 */
export type OptionValue = boolean | number | string;

export interface OptionChoice { value: string; label: string }

export interface OptionDef {
  id: string;
  group: 'scan' | 'discovery' | 'detection' | 'ports' | 'timing' | 'output';
  type: 'boolean' | 'number' | 'text' | 'select';
  /** Flag shown in the GUI */
  flag: string;
  requiresRoot?: boolean;
  /** Options in the same exclusive group cannot be enabled together */
  exclusive?: string;
  /** Options that must be enabled for this one to make sense */
  requires?: string[];
  min?: number;
  max?: number;
  pattern?: RegExp;
  /** Has a format hint (i18n key opt.<id>.hint) */
  hasHint?: boolean;
  /** Values for type 'select'; label = i18n key or literal text */
  choices?: OptionChoice[];
  /** Regex used to check the option is present in `nmap --help` */
  helpRe: RegExp;
  /** Generates the nmap arguments from the (already validated) value */
  emit: (v: OptionValue) => string[];
}

const PORTLIST = /^\d{1,5}(-\d{1,5})?(,\d{1,5}(-\d{1,5})?)*$/;
const TIME = /^\d{1,6}(ms|s|m|h)?$/;

const flagHelp = (name: string) =>
  new RegExp(`(?:^|[\\s/;])-{0,2}${name.replace(/[-]/g, '\\-')}(?![\\w-])`, 'm');

const bool = (id: string, flag: string, group: OptionDef['group'], extra: Partial<OptionDef> = {}): OptionDef => ({
  id,
  flag,
  group,
  type: 'boolean',
  helpRe: flagHelp(flag.replace(/^-+/, '')),
  emit: (v) => (v ? [flag] : []),
  ...extra,
});

export const OPTION_CATALOG: OptionDef[] = [
  // --- Scan techniques ---
  bool('sS', '-sS', 'scan', { requiresRoot: true, exclusive: 'tcp' }),
  bool('sT', '-sT', 'scan', { exclusive: 'tcp' }),
  bool('sA', '-sA', 'scan', { requiresRoot: true, exclusive: 'tcp' }),
  bool('sW', '-sW', 'scan', { requiresRoot: true, exclusive: 'tcp' }),
  bool('sM', '-sM', 'scan', { requiresRoot: true, exclusive: 'tcp' }),
  bool('sN', '-sN', 'scan', { requiresRoot: true, exclusive: 'tcp' }),
  bool('sF', '-sF', 'scan', { requiresRoot: true, exclusive: 'tcp' }),
  bool('sX', '-sX', 'scan', { requiresRoot: true, exclusive: 'tcp' }),
  bool('sU', '-sU', 'scan', { requiresRoot: true }),
  bool('sn', '-sn', 'scan', { exclusive: 'tcp' }),

  // --- Host discovery ---
  bool('Pn', '-Pn', 'discovery'),
  bool('PE', '-PE', 'discovery', { requiresRoot: true }),
  {
    id: 'PS', flag: '-PS',
    group: 'discovery', type: 'text', pattern: PORTLIST, hasHint: true,
    helpRe: /-PS\//, emit: (v) => [`-PS${v}`],
  },
  {
    id: 'PA', flag: '-PA',
    group: 'discovery', type: 'text', pattern: PORTLIST, hasHint: true, requiresRoot: true,
    helpRe: /\/PA\//, emit: (v) => [`-PA${v}`],
  },
  {
    id: 'dns', flag: '-n / -R',
    group: 'discovery', type: 'select',
    choices: [ { value: 'n', label: 'opt.dns.n' }, { value: 'R', label: 'opt.dns.R' } ],
    helpRe: /-n\/-R/, emit: (v) => [`-${v}`],
  },
  bool('traceroute', '--traceroute', 'discovery', { requiresRoot: true }),

  // --- Detection ---
  bool('sV', '-sV', 'detection'),
  {
    id: 'versionIntensity', flag: '--version-intensity',
    group: 'detection', type: 'number', min: 0, max: 9, requires: ['sV'],
    helpRe: flagHelp('version-intensity'), emit: (v) => ['--version-intensity', String(v)],
  },
  bool('sC', '-sC', 'detection'),
  bool('O', '-O', 'detection', { requiresRoot: true }),
  bool('osscanGuess', '--osscan-guess', 'detection', { requiresRoot: true, requires: ['O'] }),
  bool('A', '-A', 'detection', { requiresRoot: true }),

  // --- Ports ---
  {
    id: 'topPorts', flag: '--top-ports',
    group: 'ports', type: 'number', min: 1, max: 65535,
    helpRe: flagHelp('top-ports'), emit: (v) => ['--top-ports', String(v)],
  },
  bool('F', '-F', 'ports'),
  bool('r', '-r', 'ports'),

  // --- Timing ---
  {
    id: 'timing', flag: '-T<0-5>',
    group: 'timing', type: 'select',
    choices: [
      { value: '0', label: 'T0 - Paranoid' },
      { value: '1', label: 'T1 - Sneaky' },
      { value: '2', label: 'T2 - Polite' },
      { value: '3', label: 'T3 - Normal' },
      { value: '4', label: 'T4 - Aggressive' },
      { value: '5', label: 'T5 - Insane' },
    ],
    helpRe: /-T<0-5>/, emit: (v) => [`-T${v}`],
  },
  {
    id: 'maxRetries', flag: '--max-retries',
    group: 'timing', type: 'number', min: 0, max: 50,
    helpRe: flagHelp('max-retries'), emit: (v) => ['--max-retries', String(v)],
  },
  {
    id: 'hostTimeout', flag: '--host-timeout',
    group: 'timing', type: 'text', pattern: TIME, hasHint: true,
    helpRe: flagHelp('host-timeout'), emit: (v) => ['--host-timeout', String(v)],
  },
  {
    id: 'minRate', flag: '--min-rate',
    group: 'timing', type: 'number', min: 1, max: 100000,
    helpRe: flagHelp('min-rate'), emit: (v) => ['--min-rate', String(v)],
  },
  {
    id: 'maxRate', flag: '--max-rate',
    group: 'timing', type: 'number', min: 1, max: 100000,
    helpRe: flagHelp('max-rate'), emit: (v) => ['--max-rate', String(v)],
  },

  // --- Output / misc ---
  bool('reason', '--reason', 'output'),
  bool('open', '--open', 'output'),
  bool('ipv6', '-6', 'output'),
];

export const OPTION_BY_ID = new Map(OPTION_CATALOG.map((o) => [o.id, o]));

export const OPTION_GROUPS: OptionDef['group'][] = ['scan', 'discovery', 'detection', 'ports', 'timing', 'output'];

/** NSE categories potentially dangerous for the scanned systems */
export const DANGEROUS_CATEGORIES = ['dos', 'exploit', 'brute', 'intrusive', 'malware'];
