import { Link } from 'react-router-dom';
import { Badge, Card, Col, Row, Spinner, Table } from 'react-bootstrap';
import { useDashboard } from '../api/hooks';
import { FindingCounts, RunProgress, SEVERITIES, fmtDate } from '../components/common';
import { useT } from '../i18n';

function Stat({ label, value, className }: { label: string; value: number | string; className?: string }) {
  return (
    <Card className="h-100">
      <Card.Body>
        <div className="stat-label">{label}</div>
        <div className={`stat-value ${className ?? ''}`}>{value}</div>
      </Card.Body>
    </Card>
  );
}

export function DashboardPage() {
  const { data, isLoading } = useDashboard();
  const { t } = useT();
  if (isLoading || !data) return <Spinner animation="border" variant="primary" />;
  return (
    <>
      <h2 className="mb-3">{t('dash.title')}</h2>
      <Row className="g-3 mb-3">
        <Col sm={4}><Stat label={t('dash.tasks')} value={`${data.tasks.total} (${data.tasks.enabled ?? 0})`} /></Col>
        <Col sm={4}><Stat label={t('dash.activeRuns')} value={data.activeRuns} className={data.activeRuns ? 'text-primary' : ''} /></Col>
        <Col sm={4}><Stat label={t('dash.hostsUp')} value={data.hostsUp} /></Col>
      </Row>
      <p className="text-body-secondary small mb-2">{t('dash.findingsNote')}</p>
      <Row className="g-3 mb-4" xs={2} md={5}>
        {SEVERITIES.map((s) => (
          <Col key={s}>
            <Stat label={t(`sev.${s}`)} value={data.findings[s]} className={data.findings[s] && s !== 'info' ? `text-sev-${s}` : ''} />
          </Col>
        ))}
      </Row>

      <Row className="g-3">
        <Col lg={6}>
          <Card className="h-100">
            <Card.Header as="h5">{t('dash.topHosts')}</Card.Header>
            <Card.Body>
              {data.topHosts.length === 0 ? (
                <p className="text-body-secondary mb-0">{t('dash.noFindings')}</p>
              ) : (
                <Table striped hover responsive size="sm" className="mb-0">
                  <thead>
                    <tr><th>{t('dash.host')}</th><th>{t('dash.vulns')}</th><th>{t('dash.maxCvss')}</th></tr>
                  </thead>
                  <tbody>
                    {data.topHosts.map((h) => (
                      <tr key={h.address}>
                        <td>
                          <span className="font-monospace">{h.address}</span>
                          {h.hostname && <div className="small-muted">{h.hostname}</div>}
                        </td>
                        <td><FindingCounts findings={{ critical: h.critical, high: h.high, medium: h.medium, low: h.low, info: 0 }} /></td>
                        <td>{h.maxCvss ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              )}
            </Card.Body>
          </Card>
        </Col>
        <Col lg={6}>
          <Card className="h-100">
            <Card.Header className="d-flex justify-content-between align-items-center">
              <h5 className="mb-0">{t('dash.recentRuns')}</h5>
              <Link to="/runs" className="small">{t('dash.all')}</Link>
            </Card.Header>
            <Card.Body>
              {data.recentRuns.length === 0 ? (
                <p className="text-body-secondary mb-0">{t('dash.noRuns')} <Link to="/tasks/new">{t('dash.createTask')}</Link>.</p>
              ) : (
                <Table hover responsive size="sm" className="mb-0">
                  <tbody>
                    {data.recentRuns.map((r) => (
                      <tr key={r.id}>
                        <td>
                          <Link to={`/runs/${r.id}`}>{r.taskName}</Link>
                          {r.trigger === 'schedule' && <Badge bg="info" className="ms-2">{t('common.scheduled')}</Badge>}
                        </td>
                        <td className="small">{fmtDate(r.startedAt ?? r.queuedAt)}</td>
                        <td><RunProgress run={r} /></td>
                        <td><FindingCounts findings={r.summary?.findings} /></td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              )}
            </Card.Body>
          </Card>
        </Col>
      </Row>
    </>
  );
}
