import { useEffect, useState } from 'react';
import { Button, ButtonGroup, Col, Form, Row, ToggleButton } from 'react-bootstrap';
import dayjs from 'dayjs';
import { previewCron } from '../api/hooks';
import type { ScheduleType } from '../api/types';
import { useT, type TFunction } from '../i18n';
import { useDebounced } from '../ui/hooks';

type Preset = 'hourly' | 'daily' | 'weekly' | 'monthly' | 'custom';
/** Cron day-of-week values, Monday first */
const DAY_VALUES = ['1', '2', '3', '4', '5', '6', '0'];
/** Localized weekday name (current dayjs locale); cron accepts 7 = Sunday as well */
const dayName = (d: string, fmt: 'ddd' | 'dddd') => dayjs().day(Number(d) % 7).format(fmt);

interface Parsed { preset: Preset; minute: number; hour: number; days: string[]; dom: number }

function parseCron(expr: string): Parsed {
  const def: Parsed = { preset: 'custom', minute: 0, hour: 2, days: ['1'], dom: 1 };
  const f = expr.trim().split(/\s+/);
  if (f.length !== 5 || !/^\d+$/.test(f[0])) return def;
  const minute = Number(f[0]);
  const [, h, dom, mon, dow] = f;
  if (h === '*' && dom === '*' && mon === '*' && dow === '*') return { ...def, preset: 'hourly', minute };
  if (!/^\d+$/.test(h) || mon !== '*') return def;
  const hour = Number(h);
  if (dom === '*' && dow === '*') return { ...def, preset: 'daily', minute, hour };
  if (dom === '*' && /^[0-7](,[0-7])*$/.test(dow)) return { ...def, preset: 'weekly', minute, hour, days: dow.split(',') };
  if (/^\d+$/.test(dom) && dow === '*') return { ...def, preset: 'monthly', minute, hour, dom: Number(dom) };
  return def;
}

function buildCron(p: Parsed): string {
  switch (p.preset) {
    case 'hourly': return `${p.minute} * * * *`;
    case 'daily': return `${p.minute} ${p.hour} * * *`;
    case 'weekly': return `${p.minute} ${p.hour} * * ${(p.days.length ? p.days : ['1']).slice().sort().join(',')}`;
    case 'monthly': return `${p.minute} ${p.hour} ${p.dom} * *`;
    default: return '';
  }
}

const hhmm = (p: Parsed) => `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;

export function describeCron(expr: string, t: TFunction): string {
  const p = parseCron(expr);
  switch (p.preset) {
    case 'hourly': return t('cron.hourly', { m: p.minute });
    case 'daily': return t('cron.daily', { time: hhmm(p) });
    case 'weekly': return t('cron.weekly', { days: p.days.map((d) => dayName(d, 'dddd')).join(', '), time: hhmm(p) });
    case 'monthly': return t('cron.monthly', { d: p.dom, time: hhmm(p) });
    default: return t('cron.custom', { expr });
  }
}

export interface ScheduleValue { scheduleType: ScheduleType; cronExpr: string | null; runAt: string | null }

export function SchedulePicker({ value, onChange }: { value: ScheduleValue; onChange: (v: ScheduleValue) => void }) {
  const { t } = useT();
  const [parsed, setParsed] = useState<Parsed>(() => {
    const p = parseCron(value.cronExpr ?? '');
    return value.cronExpr ? p : { ...p, preset: 'daily' };
  });
  const [custom, setCustom] = useState(value.cronExpr ?? '0 2 * * *');
  const debounced = useDebounced(value.cronExpr, 400);
  const [next, setNext] = useState<{ runs?: string[]; error?: string }>({});

  const update = (p: Parsed) => {
    setParsed(p);
    onChange({ ...value, cronExpr: p.preset === 'custom' ? custom : buildCron(p) });
  };

  useEffect(() => {
    if (value.scheduleType !== 'cron' || !debounced) return setNext({});
    previewCron(debounced).then((r) => setNext({ runs: r.nextRuns }), (e) => setNext({ error: e.message }));
  }, [debounced, value.scheduleType]);

  const setType = (st: ScheduleType) =>
    onChange({
      scheduleType: st,
      cronExpr: st === 'cron' ? (value.cronExpr ?? buildCron(parsed)) : value.cronExpr,
      runAt: st === 'once' ? (value.runAt ?? dayjs().add(1, 'hour').startOf('hour').toISOString()) : value.runAt,
    });

  const types: { v: ScheduleType; label: string }[] = [
    { v: 'manual', label: t('sched.manualOnly') },
    { v: 'once', label: t('sched.once') },
    { v: 'cron', label: t('sched.recurring') },
  ];

  return (
    <>
      <ButtonGroup className="w-100 mb-3">
        {types.map((x) => (
          <Button key={x.v} variant={value.scheduleType === x.v ? 'primary' : 'outline-primary'} onClick={() => setType(x.v)}>
            {x.label}
          </Button>
        ))}
      </ButtonGroup>

      {value.scheduleType === 'manual' && <p className="text-body-secondary small mb-0">{t('sched.manualHint')}</p>}

      {value.scheduleType === 'once' && (
        <Form.Group controlId="run-at" style={{ maxWidth: 280 }}>
          <Form.Label>{t('sched.runAt')}</Form.Label>
          <Form.Control
            type="datetime-local"
            min={dayjs().format('YYYY-MM-DDTHH:mm')}
            value={value.runAt ? dayjs(value.runAt).format('YYYY-MM-DDTHH:mm') : ''}
            onChange={(e) => onChange({ ...value, runAt: e.currentTarget.value ? dayjs(e.currentTarget.value).toISOString() : null })}
          />
        </Form.Group>
      )}

      {value.scheduleType === 'cron' && (
        <>
          <Row className="g-2 align-items-end mb-2">
            <Col xs="auto">
              <Form.Label htmlFor="freq">{t('sched.frequency')}</Form.Label>
              <Form.Select id="freq" value={parsed.preset} onChange={(e) => update({ ...parsed, preset: e.currentTarget.value as Preset })}>
                <option value="hourly">{t('sched.freq.hourly')}</option>
                <option value="daily">{t('sched.freq.daily')}</option>
                <option value="weekly">{t('sched.freq.weekly')}</option>
                <option value="monthly">{t('sched.freq.monthly')}</option>
                <option value="custom">{t('sched.freq.custom')}</option>
              </Form.Select>
            </Col>
            {parsed.preset === 'hourly' && (
              <Col xs="auto">
                <Form.Label htmlFor="minute">{t('sched.atMinute')}</Form.Label>
                <Form.Control id="minute" type="number" min={0} max={59} style={{ width: 100 }} value={parsed.minute}
                  onChange={(e) => update({ ...parsed, minute: Math.min(59, Math.max(0, Number(e.currentTarget.value) || 0)) })} />
              </Col>
            )}
            {parsed.preset === 'monthly' && (
              <Col xs="auto">
                <Form.Label htmlFor="dom">{t('sched.dayOfMonth')}</Form.Label>
                <Form.Control id="dom" type="number" min={1} max={28} style={{ width: 100 }} value={parsed.dom}
                  onChange={(e) => update({ ...parsed, dom: Math.min(28, Math.max(1, Number(e.currentTarget.value) || 1)) })} />
              </Col>
            )}
            {['daily', 'weekly', 'monthly'].includes(parsed.preset) && (
              <Col xs="auto">
                <Form.Label htmlFor="time">{t('sched.time')}</Form.Label>
                <Form.Control id="time" type="time" style={{ width: 130 }} value={hhmm(parsed)}
                  onChange={(e) => {
                    const [h, m] = e.currentTarget.value.split(':').map(Number);
                    if (Number.isFinite(h) && Number.isFinite(m)) update({ ...parsed, hour: h, minute: m });
                  }} />
              </Col>
            )}
            {parsed.preset === 'custom' && (
              <Col>
                <Form.Label htmlFor="cron">{t('sched.cronExpr')}</Form.Label>
                <Form.Control id="cron" className="font-monospace" placeholder="0 2 * * 1-5" value={custom}
                  onChange={(e) => {
                    setCustom(e.currentTarget.value);
                    onChange({ ...value, cronExpr: e.currentTarget.value });
                  }} />
                <Form.Text>{t('sched.cronHelp')}</Form.Text>
              </Col>
            )}
          </Row>
          {parsed.preset === 'weekly' && (
            <div className="d-flex flex-wrap gap-1 mb-2">
              {DAY_VALUES.map((d) => {
                const on = parsed.days.includes(d);
                return (
                  <ToggleButton
                    key={d}
                    id={`day-${d}`}
                    type="checkbox"
                    size="sm"
                    variant={on ? 'primary' : 'outline-primary'}
                    value={d}
                    checked={on}
                    onChange={() => {
                      const days = on ? parsed.days.filter((x) => x !== d) : [...parsed.days, d];
                      update({ ...parsed, days: days.length ? days : parsed.days });
                    }}
                  >
                    {dayName(d, 'ddd')}
                  </ToggleButton>
                );
              })}
            </div>
          )}
          {next.error ? (
            <div className="small text-danger">{next.error}</div>
          ) : next.runs ? (
            <div className="small text-body-secondary">
              {t('sched.nextRuns', { list: next.runs.slice(0, 3).map((r) => dayjs(r).format('ddd L LT')).join(' · ') })}
            </div>
          ) : null}
        </>
      )}
    </>
  );
}
