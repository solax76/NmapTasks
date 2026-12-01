import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { XMLParser } from 'fast-xml-parser';
import { OPTION_CATALOG } from './options.js';
import type { BuildContext } from './builder.js';
import { config } from '../config.js';
import type { Msg } from '../i18n/index.js';

const exec = promisify(execFile);

export interface ScriptInfo { name: string; categories: string[]; description: string }

export interface NmapInfo {
  path: string;
  version: string | null;
  versionText: string;
  privileged: boolean;
  privilegeError: Msg | null;
  availableOptions: Set<string>;
  unavailableOptions: string[];
  scripts: ScriptInfo[];
  categories: Map<string, number>;
  detectedAt: string;
}

let info: NmapInfo | null = null;

async function run(bin: string, args: string[], timeout = 30_000) {
  try {
    const { stdout, stderr } = await exec(bin, args, { timeout, maxBuffer: 64 * 1024 * 1024 });
    return { ok: true, stdout, stderr, code: null as string | null };
  } catch (e) {
    const err = e as { stdout?: string; stderr?: string; message: string; code?: string | number };
    return { ok: false, stdout: err.stdout ?? '', stderr: err.stderr || err.message, code: typeof err.code === 'string' ? err.code : null };
  }
}

export function parseScriptHelpXml(xml: string): ScriptInfo[] {
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '',
    isArray: (name) => name === 'script' || name === 'category',
    // nmap output contains many entities (&#xa;) but no DTD: raise the anti entity-bomb limits
    processEntities: { enabled: true, maxTotalExpansions: 1e9, maxExpandedLength: 1e9 },
    htmlEntities: true,
  });
  const doc = parser.parse(xml);
  const scripts = (doc['nse-scripts']?.script ?? []) as Array<{
    filename: string;
    categories?: { category?: string[] };
    description?: string;
  }>;
  return scripts
    .map((s) => ({
      name: s.filename.replace(/^.*\//, '').replace(/\.nse$/, ''),
      categories: (s.categories?.category ?? []).map(String),
      description: String(s.description ?? '').trim(),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Detects version, supported options, available scripts and privileges of the installed nmap. */
export async function detectNmap(): Promise<NmapInfo> {
  let bin = config.nmapPath;
  let ver = await run(bin, ['--version']);
  let execError: string | null = null;
  // A binary with file capabilities cannot start if the container lacks those capabilities (EPERM):
  // in that case fall back to the copy without capabilities, with reduced functionality.
  if (!ver.ok && !ver.stdout && config.nmapFallbackPath) {
    execError = `${bin}: ${ver.code ?? ver.stderr}`;
    bin = config.nmapFallbackPath;
    ver = await run(bin, ['--version']);
  }
  if (!ver.ok && !ver.stdout) {
    throw new Error(`Unable to run nmap (${bin}): ${ver.stderr}`);
  }
  const version = /Nmap version (\S+)/.exec(ver.stdout)?.[1] ?? null;

  const help = await run(bin, ['--help']);
  const availableOptions = new Set<string>();
  const unavailableOptions: string[] = [];
  for (const o of OPTION_CATALOG) {
    if (o.helpRe.test(help.stdout)) availableOptions.add(o.id);
    else unavailableOptions.push(o.id);
  }

  const sh = await run(bin, ['--script-help', 'all', '-oX', '-']);
  const xmlStart = sh.stdout.indexOf('<nse-scripts');
  const scripts = xmlStart >= 0 ? parseScriptHelpXml(sh.stdout.slice(xmlStart)) : [];
  const categories = new Map<string, number>();
  for (const s of scripts) for (const c of s.categories) categories.set(c, (categories.get(c) ?? 0) + 1);

  // Real check of raw socket privileges
  const probe = await run(bin, ['--privileged', '-sS', '-Pn', '-n', '-p', '1', '--max-retries', '0', '-oX', '-', '127.0.0.1'], 20_000);
  const privileged = probe.ok && /<runstats>/.test(probe.stdout) && !/raw socket|QUITTING/i.test(probe.stderr + probe.stdout);
  const probeOutput = (probe.stderr || probe.stdout)
    .split('\n')
    .filter((l) => /socket|privileg|permitted|QUITTING/i.test(l))
    .join(' ');
  const privilegeError: Msg | null = privileged
    ? null
    : execError
      ? { key: 'priv.capsMissing', params: { error: execError } }
      : probeOutput
        ? { key: 'priv.probeFailed', params: { output: probeOutput } }
        : { key: 'priv.unavailable' };

  info = {
    path: bin,
    version,
    versionText: ver.stdout.trim(),
    privileged,
    privilegeError,
    availableOptions,
    unavailableOptions,
    scripts,
    categories,
    detectedAt: new Date().toISOString(),
  };
  return info;
}

export function getNmapInfo(): NmapInfo {
  if (!info) throw new Error('nmap information not detected yet');
  return info;
}

export function buildContext(): BuildContext {
  const i = getNmapInfo();
  return {
    privileged: i.privileged,
    availableOptions: i.availableOptions,
    scriptNames: new Set(i.scripts.map((s) => s.name)),
    scriptCategories: new Set(i.categories.keys()),
    minCidrPrefix: config.minCidrPrefix,
  };
}
