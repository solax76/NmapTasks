import { useMemo, useState } from 'react';
import { Alert, Badge, Button, Card, Col, Form, InputGroup, ListGroup, Row, ToggleButton } from 'react-bootstrap';
import { IconAlertTriangle, IconPlus, IconSearch, IconTrash, IconX } from '@tabler/icons-react';
import { useScriptsMeta } from '../api/hooks';
import type { ScriptArg } from '../api/types';
import { useT } from '../i18n';

interface Props {
  scripts: string[];
  scriptArgs: ScriptArg[];
  onChange: (scripts: string[], scriptArgs: ScriptArg[]) => void;
}

const MAX_SHOWN = 150;

export function ScriptPicker({ scripts, scriptArgs, onChange }: Props) {
  const { data } = useScriptsMeta();
  const { t, lang } = useT();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [onlySelected, setOnlySelected] = useState(false);

  const categories = useMemo(() => new Set(data?.categories.map((c) => c.name)), [data]);
  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (data?.scripts ?? []).filter(
      (s) =>
        (!cat || s.categories.includes(cat)) &&
        (!onlySelected || scripts.includes(s.name)) &&
        (!needle || s.name.includes(needle) || s.summary.toLowerCase().includes(needle)),
    );
  }, [data, q, cat, onlySelected, scripts]);

  if (!data) return null;

  const toggle = (name: string, on: boolean) => onChange(on ? [...scripts, name] : scripts.filter((s) => s !== name), scriptArgs);
  const single = scripts.filter((s) => !categories.has(s));
  const dangerous = scripts.filter(
    (s) =>
      data.dangerousCategories.includes(s) ||
      data.scripts.find((x) => x.name === s)?.categories.some((c) => data.dangerousCategories.includes(c)),
  );
  const isDangerous = (c: string) => data.dangerousCategories.includes(c);

  return (
    <>
      <Card className="mb-3">
        <Card.Header as="h6" className="mb-0">{t('scripts.categories')}</Card.Header>
        <Card.Body className="d-flex flex-wrap gap-1">
          {data.categories.map((c) => {
            const on = scripts.includes(c.name);
            const color = isDangerous(c.name) ? 'danger' : 'primary';
            return (
              <ToggleButton
                key={c.name}
                id={`cat-${c.name}`}
                type="checkbox"
                size="sm"
                variant={on ? color : `outline-${color}`}
                value={c.name}
                checked={on}
                onChange={() => toggle(c.name, !on)}
              >
                {c.name} ({c.count})
              </ToggleButton>
            );
          })}
        </Card.Body>
      </Card>

      {dangerous.length > 0 && (
        <Alert variant="danger" className="d-flex gap-2">
          <IconAlertTriangle className="flex-shrink-0" />
          <div>
            <strong>{t('scripts.warningTitle')}</strong>
            <div>{t('scripts.warningBody', { list: dangerous.join(', ') })}</div>
          </div>
        </Alert>
      )}

      <Card className="mb-3">
        <Card.Header as="h6" className="mb-0">{t('scripts.single', { n: single.length })}</Card.Header>
        <Card.Body>
          {lang !== 'en' && <p className="small text-body-secondary">{t('scripts.descNote')}</p>}
          <Row className="g-2 align-items-center mb-2">
            <Col md>
              <InputGroup size="sm">
                <InputGroup.Text><IconSearch size={14} /></InputGroup.Text>
                <Form.Control placeholder={t('scripts.search')} value={q} onChange={(e) => setQ(e.currentTarget.value)} />
              </InputGroup>
            </Col>
            <Col md="auto">
              <Form.Select size="sm" value={cat} onChange={(e) => setCat(e.currentTarget.value)}>
                <option value="">{t('scripts.category')}</option>
                {data.categories.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
              </Form.Select>
            </Col>
            <Col md="auto">
              <Form.Check id="only-selected" type="switch" label={t('scripts.onlySelected')} checked={onlySelected} onChange={(e) => setOnlySelected(e.currentTarget.checked)} />
            </Col>
          </Row>
          {single.length > 0 && (
            <div className="d-flex flex-wrap gap-1 mb-2">
              {single.map((s) => (
                <Badge key={s} bg="primary" className="d-inline-flex align-items-center gap-1 font-monospace">
                  {s}
                  <IconX size={12} className="cursor-pointer" onClick={() => toggle(s, false)} aria-label="remove" />
                </Badge>
              ))}
            </div>
          )}
          <ListGroup className="script-list">
            {filtered.slice(0, MAX_SHOWN).map((s) => {
              const on = scripts.includes(s.name);
              return (
                <ListGroup.Item key={s.name} action active={false} onClick={() => toggle(s.name, !on)} className="d-flex gap-2">
                  <Form.Check type="checkbox" checked={on} readOnly tabIndex={-1} aria-label={s.name} />
                  <div className="flex-grow-1">
                    <div className="d-flex flex-wrap align-items-center gap-1">
                      <span className="font-monospace fw-bold small">{s.name}</span>
                      {s.categories.map((c) => (
                        <Badge key={c} bg={isDangerous(c) ? 'danger' : 'secondary'} text={isDangerous(c) ? undefined : 'dark'}>{c}</Badge>
                      ))}
                    </div>
                    <div className="small-muted">{s.summary}</div>
                  </div>
                </ListGroup.Item>
              );
            })}
          </ListGroup>
          {filtered.length > MAX_SHOWN && (
            <div className="small-muted text-center mt-2">{t('scripts.showing', { max: MAX_SHOWN, n: filtered.length })}</div>
          )}
        </Card.Body>
      </Card>

      <Card>
        <Card.Header as="h6" className="mb-0">{t('scripts.args')}</Card.Header>
        <Card.Body>
          {scriptArgs.map((a, i) => (
            <InputGroup size="sm" key={i} className="mb-2">
              <Form.Control className="font-monospace" placeholder={t('scripts.argKey')} value={a.key}
                onChange={(e) => onChange(scripts, scriptArgs.map((x, j) => (j === i ? { ...x, key: e.currentTarget.value } : x)))} />
              <InputGroup.Text>=</InputGroup.Text>
              <Form.Control className="font-monospace" placeholder={t('scripts.argValue')} value={a.value}
                onChange={(e) => onChange(scripts, scriptArgs.map((x, j) => (j === i ? { ...x, value: e.currentTarget.value } : x)))} />
              <Button variant="danger" onClick={() => onChange(scripts, scriptArgs.filter((_, j) => j !== i))}><IconTrash size={14} /></Button>
            </InputGroup>
          ))}
          <Button size="sm" variant="outline-primary" className="d-inline-flex align-items-center gap-1"
            onClick={() => onChange(scripts, [...scriptArgs, { key: '', value: '' }])}>
            <IconPlus size={14} /> {t('scripts.addArg')}
          </Button>
        </Card.Body>
      </Card>
    </>
  );
}
