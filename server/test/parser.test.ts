import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseNmapXml, severityFromCvss } from '../src/nmap/parser.js';

const xml = fs.readFileSync(path.join(import.meta.dirname, 'fixtures/vuln-scan.xml'), 'utf8');

describe('parseNmapXml', () => {
  const scan = parseNmapXml(xml);

  it('reads hosts, OS, MAC and statistics', () => {
    expect(scan.hostsUp).toBe(1);
    expect(scan.hostsTotal).toBe(2);
    expect(scan.elapsed).toBe(12.5);
    const h = scan.hosts[0];
    expect(h).toMatchObject({ address: '10.0.0.5', hostname: 'web01.lan', mac: '00:11:22:33:44:55', vendor: 'Acme', osName: 'Linux 4.15 - 5.19', osAccuracy: 98 });
    expect(h.ports).toHaveLength(3);
    expect(h.ports[0]).toMatchObject({ port: 22, product: 'OpenSSH', version: '7.4', cpe: 'cpe:/a:openbsd:openssh:7.4' });
  });

  it('extracts vulners vulnerabilities', () => {
    const f = scan.hosts[0].ports[0].scripts[0].findings;
    expect(f).toHaveLength(3);
    expect(f[0]).toMatchObject({ cve: 'CVE-2023-38408', cvss: 9.8, severity: 'critical' });
    expect(f[2]).toMatchObject({ cve: null, exploit: true, severity: 'medium' });
  });

  it('extracts vuln script vulnerabilities (structured and text)', () => {
    const hb = scan.hosts[0].ports[1].scripts.find((s) => s.id === 'ssl-heartbleed')!;
    expect(hb.findings).toEqual([
      expect.objectContaining({ cve: 'CVE-2014-0160', cvss: 5, severity: 'medium' }),
    ]);
    expect(scan.hosts[0].ports[1].scripts.find((s) => s.id === 'http-csrf')!.findings).toHaveLength(0);
    const ms17 = scan.hosts[0].hostScripts[0];
    expect(ms17.findings).toEqual([expect.objectContaining({ cve: 'CVE-2017-0143', severity: 'high' })]);
  });

  it('maps CVSS to severity', () => {
    expect([0, 2, 4, 7, 9.1, null].map(severityFromCvss)).toEqual(['info', 'low', 'medium', 'high', 'critical', 'info']);
  });
});

describe('script-help from the real nmap', () => {
  it('reads all installed scripts (if nmap is present)', async () => {
    const { execFileSync } = await import('node:child_process');
    const { parseScriptHelpXml } = await import('../src/nmap/nmapInfo.js');
    let out = '';
    try {
      out = execFileSync('nmap', ['--script-help', 'all', '-oX', '-'], { maxBuffer: 64 << 20 }).toString();
    } catch {
      return; // nmap not installed in the test environment
    }
    const scripts = parseScriptHelpXml(out.slice(out.indexOf('<nse-scripts')));
    expect(scripts.length).toBeGreaterThan(100);
    expect(scripts.find((s) => s.name === 'http-title')?.categories).toContain('default');
    expect(scripts.find((s) => s.name === 'http-title')?.description).toContain('\n');
  });
});

it('decodes entities in script output', () => {
  const s = parseNmapXml(xml).hosts[0].hostScripts[0];
  expect(s.output).toContain('\n  VULNERABLE:\n');
  expect(s.findings[0].title).toBe('Remote Code Execution vulnerability in Microsoft SMBv1 servers (ms17-010)');
});
