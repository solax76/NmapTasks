import { describe, expect, it } from 'vitest';
import { buildArgs, type BuildContext } from '../src/nmap/builder.js';
import { OPTION_CATALOG } from '../src/nmap/options.js';
import { PROFILES } from '../src/nmap/profiles.js';
import { ValidationError } from '../src/nmap/validate.js';

const ctx = (privileged = true): BuildContext => ({
  privileged,
  availableOptions: new Set(OPTION_CATALOG.map((o) => o.id)),
  scriptNames: new Set(['http-title', 'ssl-cert', 'vulners']),
  scriptCategories: new Set(['vuln', 'safe', 'default']),
  minCidrPrefix: 16,
});

describe('simple mode', () => {
  it.each(PROFILES.map((p) => p.level))('level %i builds a valid command', (level) => {
    const { args } = buildArgs({ targets: '10.0.0.1', mode: 'simple', level }, ctx());
    expect(args.at(-1)).toBe('10.0.0.1');
    expect(args.some((a) => a.startsWith('-o'))).toBe(false);
  });

  it('level 1', () => {
    expect(buildArgs({ targets: '10.0.0.1', mode: 'simple', level: 1 }, ctx()).args).toEqual([
      '-sS', '-T4', '--top-ports', '100', '10.0.0.1',
    ]);
  });

  it('level 4 uses the vulnerability scripts', () => {
    const { args } = buildArgs({ targets: '10.0.0.1', mode: 'simple', level: 4 }, ctx());
    expect(args).toContain('--script=vuln and safe');
    expect(args).toContain('-p1-65535');
  });

  it('task ports override the profile ports', () => {
    const { args } = buildArgs({ targets: '10.0.0.1', mode: 'simple', level: 2, ports: '22,80' }, ctx());
    expect(args).toContain('-p22,80');
    expect(args).not.toContain('--top-ports');
  });

  it('without privileges falls back to -sT and removes -O and -sU', () => {
    const { args, warnings } = buildArgs({ targets: '10.0.0.1', mode: 'simple', level: 5 }, ctx(false));
    expect(args).toContain('-sT');
    expect(args).not.toContain('-sS');
    expect(args).not.toContain('-O');
    expect(args).not.toContain('-sU');
    expect(args).toContain('-p1-65535');
    expect(warnings.map((w) => w.key)).toEqual(['b.synFallback', 'b.rootRemoved', 'b.rootRemoved']);
  });
});

describe('advanced mode', () => {
  it('combines options, scripts and arguments', () => {
    const { args } = buildArgs(
      {
        targets: '10.0.0.0/24',
        exclude: '10.0.0.1',
        ports: '80,443',
        mode: 'advanced',
        options: { sS: true, sV: true, versionIntensity: 7, timing: '3', Pn: true, hostTimeout: '30m', open: false },
        scripts: ['http-title', 'ssl-cert'],
        scriptArgs: [{ key: 'http.useragent', value: 'Scanner/1.0' }],
      },
      ctx(),
    );
    expect(args).toEqual([
      '-sS', '-Pn', '-sV', '--version-intensity', '7', '-T3', '--host-timeout', '30m',
      '-p80,443', '--script=http-title,ssl-cert', '--script-args=http.useragent=Scanner/1.0',
      '--exclude', '10.0.0.1', '10.0.0.0/24',
    ]);
  });

  it.each([
    [{ options: { sS: true, sT: true } }, 'cannot be used together'],
    [{ options: { versionIntensity: 5 } }, 'requires'],
    [{ options: { evil: true } }, 'Unknown option'],
    [{ options: { timing: '9' } }, 'invalid choice'],
    [{ options: { hostTimeout: '1h; id' } }, 'invalid format'],
    [{ scripts: ['../../tmp/evil.nse'] }, 'Unknown NSE'],
    [{ scripts: ['vuln'], scriptArgs: [{ key: 'a', value: 'x,y=z' }] }, 'Invalid value'],
  ])('rejects %j', (extra, msg) => {
    expect(() => buildArgs({ targets: '10.0.0.1', mode: 'advanced', ...extra }, ctx())).toThrow(msg);
  });

  it('rejects privileged options without privileges', () => {
    expect(() => buildArgs({ targets: '10.0.0.1', mode: 'advanced', options: { O: true } }, ctx(false))).toThrow(ValidationError);
  });

  it('-A satisfies the -sV requirement', () => {
    const { args } = buildArgs({ targets: '10.0.0.1', mode: 'advanced', options: { A: true, versionIntensity: 9 } }, ctx());
    expect(args).toEqual(['--version-intensity', '9', '-A', '10.0.0.1']);
  });
});
