import { Badge, Card, Col, Form, OverlayTrigger, Row, Tooltip } from 'react-bootstrap';
import { useOptionsMeta } from '../api/hooks';
import type { OptionMeta, OptionValue } from '../api/types';
import { useT } from '../i18n';

interface Props {
  value: Record<string, OptionValue>;
  onChange: (v: Record<string, OptionValue>) => void;
}

function Label({ o }: { o: OptionMeta }) {
  return (
    <span className="d-inline-flex flex-wrap align-items-center gap-1">
      <span>{o.label}</span>
      <span className="option-flag">{o.flag}</span>
      {o.requiresRoot && <Badge bg={o.available ? 'secondary' : 'danger'} text={o.available ? 'dark' : undefined}>root</Badge>}
    </span>
  );
}

export function ScanOptionsAdvanced({ value, onChange }: Props) {
  const { data } = useOptionsMeta();
  const { t } = useT();
  if (!data) return null;

  const set = (o: OptionMeta, v: OptionValue | undefined) => {
    const next = { ...value };
    if (v === undefined || v === '' || v === false) delete next[o.id];
    else {
      next[o.id] = v;
      // options in the same exclusive group are mutually exclusive
      if (o.exclusive) {
        for (const other of data.options) if (other.id !== o.id && other.exclusive === o.exclusive) delete next[other.id];
      }
    }
    onChange(next);
  };

  const missingDeps = (o: OptionMeta) => o.requires.filter((r) => !value[r] && !(value.A && (r === 'sV' || r === 'O')));

  const render = (o: OptionMeta) => {
    const disabled = !o.available;
    const deps = missingDeps(o);
    const err = value[o.id] !== undefined && deps.length
      ? t('adv.requires', { flags: deps.map((d) => data.options.find((x) => x.id === d)?.flag ?? d).join(', ') })
      : undefined;
    const help = (
      <>
        <Form.Text className="d-block">{o.description}</Form.Text>
        {err && <div className="small text-danger">{err}</div>}
      </>
    );
    let control: React.ReactNode;
    switch (o.type) {
      case 'boolean':
        control = (
          <Form.Check id={`opt-${o.id}`}>
            <Form.Check.Input
              type="checkbox"
              checked={!!value[o.id]}
              disabled={disabled && !value[o.id]}
              isInvalid={!!err}
              onChange={(e) => set(o, e.currentTarget.checked)}
            />
            <Form.Check.Label className={disabled ? 'text-body-secondary' : ''}><Label o={o} /></Form.Check.Label>
            {help}
          </Form.Check>
        );
        break;
      case 'number':
        control = (
          <Form.Group controlId={`opt-${o.id}`}>
            <Form.Label className="mb-1"><Label o={o} /></Form.Label>
            <Form.Control
              size="sm"
              type="number"
              min={o.min}
              max={o.max}
              step={1}
              disabled={disabled}
              isInvalid={!!err}
              placeholder={t('common.default')}
              value={typeof value[o.id] === 'number' ? String(value[o.id]) : ''}
              onChange={(e) => set(o, e.currentTarget.value === '' ? undefined : Number(e.currentTarget.value))}
            />
            {help}
          </Form.Group>
        );
        break;
      case 'text':
        control = (
          <Form.Group controlId={`opt-${o.id}`}>
            <Form.Label className="mb-1"><Label o={o} /></Form.Label>
            <Form.Control
              size="sm"
              className="font-monospace"
              placeholder={o.patternHint}
              disabled={disabled}
              value={(value[o.id] as string) ?? ''}
              onChange={(e) => set(o, e.currentTarget.value)}
            />
            {help}
          </Form.Group>
        );
        break;
      case 'select':
        control = (
          <Form.Group controlId={`opt-${o.id}`}>
            <Form.Label className="mb-1"><Label o={o} /></Form.Label>
            <Form.Select
              size="sm"
              disabled={disabled}
              value={value[o.id] !== undefined ? String(value[o.id]) : ''}
              onChange={(e) => set(o, e.currentTarget.value || undefined)}
            >
              <option value="">{t('common.default')}</option>
              {(o.choices ?? []).map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </Form.Select>
            {help}
          </Form.Group>
        );
        break;
    }
    return (
      <Col key={o.id}>
        {disabled ? (
          <OverlayTrigger placement="top" overlay={<Tooltip>{t('adv.rootTooltip')}</Tooltip>}>
            <div>{control}</div>
          </OverlayTrigger>
        ) : control}
      </Col>
    );
  };

  return (
    <>
      {Object.entries(data.groups).map(([g, label]) => {
        const opts = data.options.filter((o) => o.group === g);
        if (!opts.length) return null;
        return (
          <Card key={g} className="mb-3">
            <Card.Header as="h6" className="mb-0">{label}</Card.Header>
            <Card.Body>
              {g === 'scan' && <p className="small text-body-secondary">{t('adv.scanNote')}</p>}
              <Row xs={1} md={2} xl={3} className="g-3">{opts.map(render)}</Row>
            </Card.Body>
          </Card>
        );
      })}
    </>
  );
}
