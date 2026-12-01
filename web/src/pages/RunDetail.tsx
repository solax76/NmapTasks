import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Accordion, Alert, Badge, Button, ButtonGroup, Card, Col, Form, InputGroup, Row, Spinner, Tab, Table, Tabs,
} from 'react-bootstrap';
import { IconDownload, IconPlayerStop, IconSearch, IconTrash } from '@tabler/icons-react';
import { useRun, useRunActions } from '../api/hooks';
import type { Finding, HostRow } from '../api/types';
import { RunProgress, SEVERITIES, SeverityBadge, StatusBadge, fmtDate, fmtDuration } from '../components/common';
import { useT } from '../i18n';
import { confirmDialog } from '../ui/confirm';

/** Port key used by the port filter: "443/tcp", or "host" for host-level findings */
const portKey = (f: Finding) => (f.port ? `${f.port}/${f.protocol}` : 'host');

function cveLink(cve: string | null) {
  if (!cve) return '—';
  return <a href={`https://nvd.nist.gov/vuln/detail/${cve}`} target="_blank" rel="noreferrer" className="font-monospace small">{cve}</a>;
}

const PORT_STATE_BG: Record<string, string> = { open: 'success', closed: 'secondary' };

function HostPanel({ host }: { host: HostRow }) {
  const { t } = useT();
  const hostScripts = host.scripts.filter((s) => s.port_id === null);
  return (
    <>
      <div className="d-flex flex-wrap gap-4 mb-3 small">
        <span><strong>{t('host.state')}</strong> {host.status}</span>
        {host.os_name && <span><strong>{t('host.os')}</strong> {host.os_name} ({host.os_accuracy}%)</span>}
        {host.mac && <span><strong>{t('host.mac')}</strong> {host.mac} {host.vendor && `(${host.vendor})`}</span>}
      </div>
      {host.ports.length > 0 && (
        <Table bordered striped responsive size="sm">
          <thead>
            <tr><th>{t('host.colPort')}</th><th>{t('host.colState')}</th><th>{t('host.colService')}</th><th>{t('host.colProduct')}</th></tr>
          </thead>
          <tbody>
            {host.ports.map((p) => {
              const scripts = host.scripts.filter((s) => s.port_id === p.id);
              return (
                <tr key={p.id} style={{ verticalAlign: 'top' }}>
                  <td className="font-monospace">{p.port}/{p.protocol}</td>
                  <td><Badge bg={PORT_STATE_BG[p.state] ?? 'warning'} text={p.state === 'closed' ? 'dark' : undefined}>{p.state}</Badge></td>
                  <td>{p.service ?? '—'}</td>
                  <td>
                    <div>{[p.product, p.version, p.extrainfo && `(${p.extrainfo})`].filter(Boolean).join(' ') || '—'}</div>
                    {p.cpe && <div className="small-muted font-monospace">{p.cpe}</div>}
                    {scripts.map((s) => (
                      <details key={s.id} className="mt-1">
                        <summary className="font-monospace small text-primary">{s.script_id}</summary>
                        <pre className="code-block bg-body-tertiary border rounded p-2 mt-1">{s.output.trim()}</pre>
                      </details>
                    ))}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      )}
      {hostScripts.length > 0 && (
        <>
          <h6>{t('host.scripts')}</h6>
          {hostScripts.map((s) => (
            <div key={s.id} className="mb-2">
              <div className="font-monospace small text-primary">{s.script_id}</div>
              <pre className="code-block bg-body-tertiary border rounded p-2">{s.output.trim()}</pre>
            </div>
          ))}
        </>
      )}
    </>
  );
}

function InfoCard({ label, value }: { label: string; value: string | number }) {
  return (
    <Card className="h-100">
      <Card.Body className="py-2">
        <div className="small-muted">{label}</div>
        <div className="fw-bold">{value}</div>
      </Card.Body>
    </Card>
  );
}

export function RunDetailPage() {
  const id = Number(useParams().id);
  const { data: run, isLoading, isError } = useRun(id);
  const { cancel, remove } = useRunActions();
  const navigate = useNavigate();
  const [sev, setSev] = useState<string>('all');
  const [hostF, setHostF] = useState('all');
  const [portF, setPortF] = useState('all');
  const [sourceF, setSourceF] = useState('all');
  const [q, setQ] = useState('');
  const { t } = useT();

  const all = run?.findings ?? [];

  // Filter options derived from the findings (ports restricted to the selected host)
  const hostOptions = useMemo(() => {
    const m = new Map<string, string | null>();
    for (const f of all) if (!m.has(f.address)) m.set(f.address, f.hostname);
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }));
  }, [all]);
  const portOptions = useMemo(() => {
    const m = new Map<string, { port: number; label: string }>();
    for (const f of all) {
      if (hostF !== 'all' && f.address !== hostF) continue;
      const k = portKey(f);
      if (!m.has(k)) m.set(k, { port: f.port ?? -1, label: f.port ? `${k}${f.service ? ` (${f.service})` : ''}` : t('run.hostLevel') });
    }
    return [...m.entries()].sort(([, a], [, b]) => a.port - b.port);
  }, [all, hostF, t]);
  const sourceOptions = useMemo(() => [...new Set(all.map((f) => f.source_script))].sort(), [all]);

  // All filters except severity (used for the per-severity counters as well)
  const baseFiltered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return all.filter(
      (f) =>
        (hostF === 'all' || f.address === hostF) &&
        (portF === 'all' || portKey(f) === portF) &&
        (sourceF === 'all' || f.source_script === sourceF) &&
        (!needle || [f.cve, f.title].some((x) => x?.toLowerCase().includes(needle))),
    );
  }, [all, hostF, portF, sourceF, q]);
  const findings = useMemo(() => baseFiltered.filter((f) => sev === 'all' || f.severity === sev), [baseFiltered, sev]);

  if (isLoading) return <Spinner animation="border" variant="primary" />;
  if (isError || !run) return <Alert variant="danger">{t('run.notFound')}</Alert>;
  const active = run.status === 'running' || run.status === 'queued';
  const upHosts = run.hosts.filter((h) => h.status === 'up');

  return (
    <>
      <div className="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-3">
        <div>
          <h2 className="mb-1">{t('run.title', { id: run.id, name: run.taskName })}</h2>
          <div className="d-flex align-items-center gap-2">
            <StatusBadge status={run.status} />
            {run.trigger === 'schedule' && <Badge bg="info">{t('common.scheduled')}</Badge>}
            {run.taskId && <Link to={`/tasks/${run.taskId}`} className="small">{t('run.openTask')}</Link>}
          </div>
        </div>
        <div className="d-flex gap-2">
          {active && (
            <Button variant="warning" className="d-flex align-items-center gap-1" onClick={() => cancel.mutate(run.id)}>
              <IconPlayerStop size={16} /> {t('run.cancel')}
            </Button>
          )}
          {run.hasXml && (
            <a className="btn btn-outline-primary d-flex align-items-center gap-1" href={`/api/runs/${run.id}/xml`}>
              <IconDownload size={16} /> {t('run.xml')}
            </a>
          )}
          {!active && (
            <Button
              variant="danger"
              className="d-flex align-items-center gap-1"
              onClick={() =>
                confirmDialog({
                  title: t('run.deleteTitle'),
                  body: t('run.deleteBody'),
                  confirmLabel: t('common.delete'),
                  cancelLabel: t('common.cancel'),
                  onConfirm: () => remove.mutate(run.id, { onSuccess: () => navigate('/runs') }),
                })
              }
            >
              <IconTrash size={16} /> {t('run.delete')}
            </Button>
          )}
        </div>
      </div>

      {run.status === 'running' && <Card body className="mb-3"><RunProgress run={run} /></Card>}
      {run.error && (
        <Alert variant={run.status === 'cancelled' ? 'secondary' : 'danger'}>
          <Alert.Heading as="h6">{t('run.error')}</Alert.Heading>
          <pre className="code-block mb-0">{run.error}</pre>
        </Alert>
      )}

      <Row className="g-3 mb-3" xs={2} md={4}>
        <Col><InfoCard label={t('run.start')} value={fmtDate(run.startedAt ?? run.queuedAt)} /></Col>
        <Col><InfoCard label={t('run.duration')} value={fmtDuration(run.startedAt, run.finishedAt)} /></Col>
        <Col><InfoCard label={t('run.hostsUp')} value={run.summary ? `${run.summary.hostsUp} / ${run.summary.hostsTotal}` : '—'} /></Col>
        <Col><InfoCard label={t('run.openPorts')} value={run.summary?.openPorts ?? '—'} /></Col>
      </Row>

      <Tabs defaultActiveKey={run.findings.length ? 'findings' : 'hosts'} className="mb-3">
        <Tab eventKey="findings" title={t('run.tabFindings', { n: run.findings.length })}>
          <div className="d-flex flex-wrap gap-2 mb-3">
            <ButtonGroup size="sm">
              <Button variant={sev === 'all' ? 'primary' : 'outline-primary'} onClick={() => setSev('all')}>{t('run.all')}</Button>
              {SEVERITIES.map((s) => (
                <Button key={s} variant={sev === s ? 'primary' : 'outline-primary'} onClick={() => setSev(s)}>
                  {t(`sev.${s}`)} ({baseFiltered.filter((f) => f.severity === s).length})
                </Button>
              ))}
            </ButtonGroup>
          </div>
          <Row className="g-2 mb-3">
            <Col sm={6} lg={3}>
              <Form.Select size="sm" aria-label={t('run.colHost')} value={hostF}
                onChange={(e) => { setHostF(e.currentTarget.value); setPortF('all'); }}>
                <option value="all">{t('run.allHosts')}</option>
                {hostOptions.map(([addr, name]) => <option key={addr} value={addr}>{addr}{name ? ` (${name})` : ''}</option>)}
              </Form.Select>
            </Col>
            <Col sm={6} lg={2}>
              <Form.Select size="sm" aria-label={t('run.colPort')} value={portF} onChange={(e) => setPortF(e.currentTarget.value)}>
                <option value="all">{t('run.allPorts')}</option>
                {portOptions.map(([k, o]) => <option key={k} value={k}>{o.label}</option>)}
              </Form.Select>
            </Col>
            <Col sm={6} lg={3}>
              <Form.Select size="sm" aria-label={t('run.colSource')} value={sourceF} onChange={(e) => setSourceF(e.currentTarget.value)}>
                <option value="all">{t('run.allSources')}</option>
                {sourceOptions.map((s) => <option key={s} value={s}>{s}</option>)}
              </Form.Select>
            </Col>
            <Col sm={6} lg={4}>
              <InputGroup size="sm">
                <InputGroup.Text><IconSearch size={14} /></InputGroup.Text>
                <Form.Control placeholder={t('run.search')} value={q} onChange={(e) => setQ(e.currentTarget.value)} />
              </InputGroup>
            </Col>
          </Row>
          {findings.length === 0 ? (
            <p className="text-body-secondary">{run.findings.length ? t('run.noFindingsFiltered') : t('run.noFindings')}</p>
          ) : (
            <Card>
              <Table striped hover responsive size="sm" className="mb-0">
                <thead>
                  <tr>
                    <th>{t('run.colSeverity')}</th><th>{t('run.colCvss')}</th><th>{t('run.colCve')}</th><th>{t('run.colDescription')}</th>
                    <th>{t('run.colHost')}</th><th>{t('run.colPort')}</th><th>{t('run.colSource')}</th>
                  </tr>
                </thead>
                <tbody>
                  {findings.slice(0, 1000).map((f) => (
                    <tr key={f.id}>
                      <td><SeverityBadge severity={f.severity} /></td>
                      <td>{f.cvss ?? '—'}</td>
                      <td>{cveLink(f.cve)}</td>
                      <td>
                        {f.title}
                        {!!f.exploit && <Badge bg="danger" className="ms-2">{t('run.publicExploit')}</Badge>}
                      </td>
                      <td className="font-monospace small">{f.address}</td>
                      <td className="small">{f.port ? `${f.port}/${f.protocol} ${f.service ?? ''}` : t('run.hostLevel')}</td>
                      <td className="font-monospace small">{f.source_script}</td>
                    </tr>
                  ))}
                </tbody>
              </Table>
              {findings.length > 1000 && <Card.Footer className="small text-body-secondary">{t('run.firstN', { n: findings.length })}</Card.Footer>}
            </Card>
          )}
        </Tab>

        <Tab eventKey="hosts" title={t('run.tabHosts', { n: upHosts.length })}>
          {upHosts.length === 0 ? <p className="text-body-secondary">{t('run.noHosts')}</p> : (
            <Accordion alwaysOpen defaultActiveKey={upHosts.length === 1 ? [String(upHosts[0].id)] : []}>
              {upHosts.map((h) => {
                const open = h.ports.filter((p) => p.state === 'open').length;
                const nf = run.findings.filter((f) => f.host_id === h.id && f.severity !== 'info').length;
                return (
                  <Accordion.Item key={h.id} eventKey={String(h.id)}>
                    <Accordion.Header>
                      <div className="d-flex flex-wrap align-items-center gap-2">
                        <span className="font-monospace fw-bold">{h.address}</span>
                        {h.hostname && <span className="text-body-secondary small">{h.hostname}</span>}
                        <Badge bg="primary">{t('run.openPortsBadge', { n: open })}</Badge>
                        {nf > 0 && <Badge bg="danger">{t('run.vulnsBadge', { n: nf })}</Badge>}
                        {h.os_name && <span className="small-muted">{h.os_name}</span>}
                      </div>
                    </Accordion.Header>
                    <Accordion.Body><HostPanel host={h} /></Accordion.Body>
                  </Accordion.Item>
                );
              })}
            </Accordion>
          )}
        </Tab>

        <Tab eventKey="command" title={t('run.tabCommand')}>
          <pre className="code-block bg-body-tertiary border rounded p-3">{run.command || '—'}</pre>
          <p className="small text-body-secondary">{t('run.versionInfo', { v: run.nmapVersion ?? '—', c: run.exitCode ?? '—' })}</p>
        </Tab>
      </Tabs>
    </>
  );
}
