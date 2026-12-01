import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Alert, Button, ButtonGroup, Card, Col, Form, Row, Spinner, Tab, Tabs } from 'react-bootstrap';
import { IconDeviceFloppy, IconPlayerPlay } from '@tabler/icons-react';
import { notifyError, notifyOk, useTask, useTaskActions } from '../api/hooks';
import type { TaskInput } from '../api/types';
import { CommandPreview } from '../components/CommandPreview';
import { ScanOptionsAdvanced } from '../components/ScanOptionsAdvanced';
import { ScanOptionsSimple } from '../components/ScanOptionsSimple';
import { SchedulePicker } from '../components/SchedulePicker';
import { ScriptPicker } from '../components/ScriptPicker';
import { useT } from '../i18n';

const EMPTY: TaskInput = {
  name: '',
  description: '',
  targets: '',
  exclude: null,
  ports: null,
  mode: 'simple',
  level: 2,
  options: { sS: true, sV: true, timing: '4' },
  scripts: [],
  scriptArgs: [],
  scheduleType: 'manual',
  cronExpr: null,
  runAt: null,
  enabled: true,
};

export function TaskEditorPage() {
  const params = useParams();
  const id = params.id ? Number(params.id) : undefined;
  const existing = useTask(id);
  const [form, setForm] = useState<TaskInput | null>(id ? null : EMPTY);
  const { save, run } = useTaskActions();
  const navigate = useNavigate();
  const { t } = useT();

  useEffect(() => {
    if (existing.data && !form) {
      const task = existing.data;
      setForm({ ...EMPTY, ...task, level: task.level ?? 2, options: task.mode === 'advanced' ? task.options : EMPTY.options });
    }
  }, [existing.data, form]);

  if (id && existing.isError) return <Alert variant="danger">{t('editor.notFound')}</Alert>;
  if (!form) return <Spinner animation="border" variant="primary" />;

  const set = <K extends keyof TaskInput>(k: K, v: TaskInput[K]) => setForm({ ...form, [k]: v });
  const busy = save.isPending || run.isPending;

  const submit = async (andRun = false) => {
    try {
      const saved = await save.mutateAsync({ id, task: { ...form, ports: form.ports?.trim() || null, exclude: form.exclude?.trim() || null } });
      notifyOk(t('editor.saved'));
      if (andRun) {
        const r = await run.mutateAsync(saved.id);
        navigate(`/runs/${r.runId}`);
      } else navigate('/tasks');
    } catch (e) {
      notifyError(e);
    }
  };

  const scanConfig = {
    targets: form.targets,
    exclude: form.exclude,
    ports: form.ports,
    mode: form.mode,
    level: form.level,
    options: form.options,
    scripts: form.scripts,
    scriptArgs: form.scriptArgs.filter((a) => a.key.trim()),
  };

  return (
    <Form onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
        <h2 className="mb-0">{id ? t('editor.edit', { name: existing.data?.name ?? '' }) : t('editor.new')}</h2>
        <div className="d-flex gap-2">
          <Button variant="secondary" onClick={() => navigate('/tasks')}>{t('common.cancel')}</Button>
          <Button variant="success" className="d-flex align-items-center gap-1" disabled={busy} onClick={() => submit(true)}>
            <IconPlayerPlay size={16} /> {t('editor.saveRun')}
          </Button>
          <Button type="submit" variant="primary" className="d-flex align-items-center gap-1" disabled={busy}>
            <IconDeviceFloppy size={16} /> {t('editor.save')}
          </Button>
        </div>
      </div>

      <Row className="g-3 mb-3">
        <Col lg={6}>
          <Card className="h-100">
            <Card.Header as="h5">{t('editor.general')}</Card.Header>
            <Card.Body>
              <Form.Group className="mb-3" controlId="name">
                <Form.Label>{t('editor.name')} <span className="text-danger">*</span></Form.Label>
                <Form.Control required value={form.name} onChange={(e) => set('name', e.currentTarget.value)} />
              </Form.Group>
              <Form.Group className="mb-3" controlId="description">
                <Form.Label>{t('editor.description')}</Form.Label>
                <Form.Control as="textarea" rows={1} value={form.description} onChange={(e) => set('description', e.currentTarget.value)} />
              </Form.Group>
              <Form.Group className="mb-3" controlId="targets">
                <Form.Label>{t('editor.targets')} <span className="text-danger">*</span></Form.Label>
                <Form.Control as="textarea" rows={2} required className="font-monospace" value={form.targets}
                  onChange={(e) => set('targets', e.currentTarget.value)} />
                <Form.Text>{t('editor.targetsHelp')}</Form.Text>
              </Form.Group>
              <Form.Group className="mb-3" controlId="exclude">
                <Form.Label>{t('editor.exclude')}</Form.Label>
                <Form.Control className="font-monospace" placeholder={t('editor.optional')} value={form.exclude ?? ''}
                  onChange={(e) => set('exclude', e.currentTarget.value)} />
              </Form.Group>
              <Form.Group controlId="ports">
                <Form.Label>{t('editor.ports')}</Form.Label>
                <Form.Control className="font-monospace" placeholder={t('common.default')} value={form.ports ?? ''}
                  onChange={(e) => set('ports', e.currentTarget.value)} />
                <Form.Text>{t('editor.portsHelp')}</Form.Text>
              </Form.Group>
            </Card.Body>
          </Card>
        </Col>
        <Col lg={6}>
          <Card className="h-100">
            <Card.Header className="d-flex justify-content-between align-items-center">
              <h5 className="mb-0">{t('editor.schedule')}</h5>
              {form.scheduleType !== 'manual' && (
                <Form.Check id="enabled" type="switch" label={t('editor.scheduleActive')} checked={form.enabled}
                  onChange={(e) => set('enabled', e.currentTarget.checked)} />
              )}
            </Card.Header>
            <Card.Body>
              <SchedulePicker
                value={{ scheduleType: form.scheduleType, cronExpr: form.cronExpr, runAt: form.runAt }}
                onChange={(v) => setForm({ ...form, ...v })}
              />
              <h5 className="mt-4">{t('editor.command')}</h5>
              <CommandPreview config={scanConfig} />
            </Card.Body>
          </Card>
        </Col>
      </Row>

      <Card>
        <Card.Header className="d-flex flex-wrap justify-content-between align-items-center gap-2">
          <h5 className="mb-0">{t('editor.scanOptions')}</h5>
          <ButtonGroup size="sm">
            <Button variant={form.mode === 'simple' ? 'primary' : 'outline-primary'} onClick={() => set('mode', 'simple')}>{t('editor.simple')}</Button>
            <Button variant={form.mode === 'advanced' ? 'primary' : 'outline-primary'} onClick={() => set('mode', 'advanced')}>{t('editor.advanced')}</Button>
          </ButtonGroup>
        </Card.Header>
        <Card.Body>
          {form.mode === 'simple' ? (
            <>
              <p className="text-body-secondary small">{t('editor.simpleHelp')}</p>
              <ScanOptionsSimple level={form.level} onChange={(l) => set('level', l)} />
            </>
          ) : (
            <Tabs defaultActiveKey="options" className="mb-3">
              <Tab eventKey="options" title={t('editor.tabOptions')}>
                <ScanOptionsAdvanced value={form.options} onChange={(o) => set('options', o)} />
              </Tab>
              <Tab eventKey="scripts" title={t('editor.tabScripts', { n: form.scripts.length })}>
                <ScriptPicker scripts={form.scripts} scriptArgs={form.scriptArgs} onChange={(s, a) => setForm({ ...form, scripts: s, scriptArgs: a })} />
              </Tab>
            </Tabs>
          )}
        </Card.Body>
      </Card>
    </Form>
  );
}
