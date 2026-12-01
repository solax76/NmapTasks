import { Badge, Card, Col, Form, Row } from 'react-bootstrap';
import { useProfiles } from '../api/hooks';
import { useT } from '../i18n';

const LEVEL_BG = ['success', 'info', 'primary', 'warning', 'danger'];

export function ScanOptionsSimple({ level, onChange }: { level: number | null; onChange: (l: number) => void }) {
  const { data } = useProfiles();
  const { t } = useT();
  return (
    <Row className="g-3" xs={1} md={2} xl={3}>
      {data?.map((p) => {
        const active = level === p.level;
        return (
          <Col key={p.level}>
            <Card className={`level-card ${active ? 'active' : ''}`} onClick={() => onChange(p.level)}>
              <Card.Body>
                <div className="d-flex align-items-center gap-2 mb-2">
                  <Form.Check type="radio" name="level" checked={active} onChange={() => onChange(p.level)} aria-label={p.name} />
                  <Badge bg={LEVEL_BG[p.level - 1]}>{t('simple.level', { n: p.level })}</Badge>
                  <strong>{p.name}</strong>
                </div>
                <p className="small mb-1">{p.description}</p>
                <div className="small-muted mb-2">{t('simple.duration', { d: p.duration })}</div>
                <pre className="code-block bg-body-tertiary border rounded p-2 mb-0">{p.command}</pre>
              </Card.Body>
            </Card>
          </Col>
        );
      })}
    </Row>
  );
}
