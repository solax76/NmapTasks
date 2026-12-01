import { XMLParser } from 'fast-xml-parser';

export type Severity = 'info' | 'low' | 'medium' | 'high' | 'critical';

export interface ParsedFinding {
  sourceScript: string;
  cve: string | null;
  cvss: number | null;
  severity: Severity;
  title: string;
  exploit: boolean;
}

export interface ParsedScript { id: string; output: string; findings: ParsedFinding[] }

export interface ParsedPort {
  protocol: string;
  port: number;
  state: string;
  reason: string | null;
  service: string | null;
  product: string | null;
  version: string | null;
  extrainfo: string | null;
  cpe: string | null;
  scripts: ParsedScript[];
}

export interface ParsedHost {
  address: string;
  hostname: string | null;
  status: string;
  osName: string | null;
  osAccuracy: number | null;
  mac: string | null;
  vendor: string | null;
  ports: ParsedPort[];
  hostScripts: ParsedScript[];
}

export interface ParsedScan {
  version: string | null;
  args: string | null;
  hosts: ParsedHost[];
  hostsUp: number;
  hostsTotal: number;
  elapsed: number | null;
}

const ARRAYS = new Set(['host', 'port', 'script', 'table', 'elem', 'hostname', 'address', 'osmatch', 'cpe']);

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '',
  textNodeName: '#text',
  parseAttributeValue: false,
  parseTagValue: false,
  isArray: (name) => ARRAYS.has(name),
  // nmap output contains many entities (&#xa;) but no DTD: raise the anti entity-bomb limits
  processEntities: { enabled: true, maxTotalExpansions: 1e9, maxExpandedLength: 1e9 },
  htmlEntities: true,
});

/* eslint-disable @typescript-eslint/no-explicit-any */
type Node = any;

export function severityFromCvss(cvss: number | null): Severity {
  if (cvss === null || Number.isNaN(cvss)) return 'info';
  if (cvss >= 9) return 'critical';
  if (cvss >= 7) return 'high';
  if (cvss >= 4) return 'medium';
  if (cvss > 0) return 'low';
  return 'info';
}

function text(n: Node): string {
  if (n === undefined || n === null) return '';
  if (typeof n === 'object') return String(n['#text'] ?? '');
  return String(n);
}

function elems(table: Node): Map<string, string> {
  const m = new Map<string, string>();
  for (const e of table?.elem ?? []) if (typeof e === 'object' && e.key) m.set(e.key, text(e));
  return m;
}

function unkeyedElems(table: Node): string[] {
  return (table?.elem ?? []).filter((e: Node) => typeof e !== 'object' || !e.key).map(text);
}

function parseNum(s: string | undefined): number | null {
  if (!s) return null;
  const n = Number.parseFloat(s);
  return Number.isFinite(n) ? n : null;
}

/** "vulners" script: one table per CPE listing vulnerabilities (id, cvss, type, is_exploit). */
function vulnersFindings(script: Node): ParsedFinding[] {
  const out: ParsedFinding[] = [];
  for (const cpeTable of script.table ?? []) {
    const cpe = cpeTable.key ?? '';
    for (const v of cpeTable.table ?? []) {
      const e = elems(v);
      const id = e.get('id');
      if (!id) continue;
      const cvss = parseNum(e.get('cvss'));
      const isCve = /^CVE-\d{4}-\d+$/i.test(id);
      out.push({
        sourceScript: 'vulners',
        cve: isCve ? id.toUpperCase() : null,
        cvss,
        severity: severityFromCvss(cvss),
        title: `${id}${e.get('type') && !isCve ? ` [${e.get('type')}]` : ''}${cpe ? ` — ${cpe}` : ''}`,
        exploit: e.get('is_exploit') === 'true',
      });
    }
  }
  return out;
}

/** Scripts using the NSE "vulns" library: tables with elem state = VULNERABLE. */
function vulnsLibFindings(scriptId: string, script: Node): ParsedFinding[] {
  const out: ParsedFinding[] = [];
  const visit = (table: Node) => {
    const e = elems(table);
    const state = e.get('state');
    if (state && /VULNERABLE/i.test(state) && !/NOT VULNERABLE/i.test(state)) {
      const subTables: Node[] = table.table ?? [];
      const ids = unkeyedElems(subTables.find((t) => t.key === 'ids'));
      const scores = elems(subTables.find((t) => t.key === 'scores'));
      const cvss = parseNum(scores.get('CVSSv3') ?? scores.get('CVSS') ?? scores.get('CVSSv2'));
      const cveIds = ids.map((i) => /CVE-\d{4}-\d+/i.exec(i)?.[0]?.toUpperCase()).filter(Boolean) as string[];
      let severity = severityFromCvss(cvss);
      if (cvss === null) severity = /LIKELY/i.test(state) ? 'medium' : 'high';
      const title = `${e.get('title') ?? table.key ?? scriptId}${/LIKELY/i.test(state) ? ' (likely)' : ''}`;
      if (cveIds.length) {
        for (const cve of cveIds) {
          out.push({ sourceScript: scriptId, cve, cvss, severity, title, exploit: /Exploitable/i.test(state) });
        }
      } else {
        out.push({ sourceScript: scriptId, cve: null, cvss, severity, title, exploit: /Exploitable/i.test(state) });
      }
      return;
    }
    for (const t of table.table ?? []) visit(t);
  };
  for (const t of script.table ?? []) visit(t);

  // Text fallback for scripts that do not produce structured output
  if (!out.length && /\bVULNERABLE\b/.test(script.output ?? '') && !/NOT VULNERABLE/.test(script.output ?? '')) {
    const output: string = script.output;
    const cves = [...new Set((output.match(/CVE-\d{4}-\d+/gi) ?? []).map((c) => c.toUpperCase()))];
    const titleLine = output.split('\n').map((l) => l.trim()).find((l, i, arr) => i > 0 && /VULNERABLE/.test(arr[i - 1] ?? ''));
    const title = titleLine || scriptId;
    if (cves.length) for (const cve of cves) out.push({ sourceScript: scriptId, cve, cvss: null, severity: 'high', title, exploit: false });
    else out.push({ sourceScript: scriptId, cve: null, cvss: null, severity: 'high', title, exploit: false });
  }
  return out;
}

function parseScripts(list: Node[] | undefined): ParsedScript[] {
  return (list ?? []).map((s) => {
    const id = String(s.id);
    const findings = id === 'vulners' ? vulnersFindings(s) : vulnsLibFindings(id, s);
    return { id, output: String(s.output ?? ''), findings };
  });
}

export function parseNmapXml(xml: string): ParsedScan {
  const doc = parser.parse(xml);
  const run = doc.nmaprun;
  if (!run) throw new Error('Invalid nmap XML output');

  const hosts: ParsedHost[] = (run.host ?? []).map((h: Node): ParsedHost => {
    const addrs: Node[] = h.address ?? [];
    const ip = addrs.find((a) => a.addrtype === 'ipv4' || a.addrtype === 'ipv6');
    const mac = addrs.find((a) => a.addrtype === 'mac');
    const hostnames: Node[] = h.hostnames?.hostname ?? [];
    const os: Node | undefined = h.os?.osmatch?.[0];
    const ports: ParsedPort[] = (h.ports?.port ?? []).map((p: Node): ParsedPort => {
      const svc = p.service ?? {};
      return {
        protocol: p.protocol,
        port: Number(p.portid),
        state: p.state?.state ?? 'unknown',
        reason: p.state?.reason ?? null,
        service: svc.name ?? null,
        product: svc.product ?? null,
        version: svc.version ?? null,
        extrainfo: svc.extrainfo ?? null,
        cpe: (svc.cpe ?? []).map(text).join(' ') || null,
        scripts: parseScripts(p.script),
      };
    });
    return {
      address: ip?.addr ?? mac?.addr ?? 'unknown',
      hostname: hostnames[0]?.name ?? null,
      status: h.status?.state ?? 'unknown',
      osName: os?.name ?? null,
      osAccuracy: os?.accuracy ? Number(os.accuracy) : null,
      mac: mac?.addr ?? null,
      vendor: mac?.vendor ?? null,
      ports,
      hostScripts: parseScripts(h.hostscript?.script),
    };
  });

  const rs = run.runstats ?? {};
  return {
    version: run.version ?? null,
    args: run.args ?? null,
    hosts,
    hostsUp: Number(rs.hosts?.up ?? hosts.filter((h) => h.status === 'up').length),
    hostsTotal: Number(rs.hosts?.total ?? hosts.length),
    elapsed: parseNum(rs.finished?.elapsed),
  };
}
