import { Link, useNavigate } from 'react-router-dom';
import { Badge, Button, ButtonGroup, Card, Form, Spinner, Table } from 'react-bootstrap';
import { IconPencil, IconPlayerPlay, IconPlus, IconTrash } from '@tabler/icons-react';
import { useProfiles, useTaskActions, useTasks, notifyOk } from '../api/hooks';
import type { Task } from '../api/types';
import { FindingCounts, RunProgress, fmtDate } from '../components/common';
import { describeCron } from '../components/SchedulePicker';
import { useT, type TFunction } from '../i18n';
import { confirmDialog } from '../ui/confirm';

function scheduleLabel(task: Task, t: TFunction) {
  if (task.scheduleType === 'manual') return t('sched.manual');
  if (task.scheduleType === 'once') return t('sched.onceAt', { date: fmtDate(task.runAt) });
  return describeCron(task.cronExpr ?? '', t);
}

export function TasksPage() {
  const { data, isLoading } = useTasks();
  const profiles = useProfiles();
  const { run, toggle, remove } = useTaskActions();
  const navigate = useNavigate();
  const { t } = useT();

  const confirmDelete = (task: Task) =>
    confirmDialog({
      title: t('tasks.deleteTitle'),
      body: t('tasks.deleteBody', { name: task.name }),
      confirmLabel: t('common.delete'),
      cancelLabel: t('common.cancel'),
      onConfirm: () => remove.mutate(task.id),
    });

  return (
    <>
      <div className="d-flex justify-content-between align-items-center mb-3">
        <h2 className="mb-0">{t('tasks.title')}</h2>
        <Link to="/tasks/new" className="btn btn-primary d-flex align-items-center gap-1">
          <IconPlus size={16} /> {t('tasks.new')}
        </Link>
      </div>
      {isLoading ? <Spinner animation="border" variant="primary" /> : !data?.length ? (
        <Card body>
          <span className="text-body-secondary">{t('tasks.empty')}</span> <Link to="/tasks/new">{t('tasks.createFirst')}</Link>.
        </Card>
      ) : (
        <Card>
          <Table striped hover responsive className="mb-0">
            <thead>
              <tr>
                <th>{t('tasks.colName')}</th>
                <th>{t('tasks.colTargets')}</th>
                <th>{t('tasks.colScan')}</th>
                <th>{t('tasks.colSchedule')}</th>
                <th>{t('tasks.colLastRun')}</th>
                <th>{t('tasks.colVulns')}</th>
                <th>{t('tasks.colEnabled')}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data.map((task) => (
                <tr key={task.id}>
                  <td>
                    <Link to={`/tasks/${task.id}`} className="fw-bold">{task.name}</Link>
                    {task.description && <div className="small-muted text-truncate" style={{ maxWidth: 220 }}>{task.description}</div>}
                  </td>
                  <td><span className="font-monospace small d-inline-block text-truncate" style={{ maxWidth: 220 }}>{task.targets}</span></td>
                  <td>
                    {task.mode === 'simple'
                      ? <Badge bg="info">{profiles.data?.find((p) => p.level === task.level)?.name ?? t('tasks.level', { n: task.level ?? '' })}</Badge>
                      : <Badge bg="dark">{t('tasks.advanced')}</Badge>}
                  </td>
                  <td>
                    <div className="small">{scheduleLabel(task, t)}</div>
                    {task.nextRun && <div className="small-muted">{t('tasks.next', { date: fmtDate(task.nextRun) })}</div>}
                  </td>
                  <td>
                    {task.lastRun ? (
                      <div className="d-flex align-items-center gap-2">
                        <Link to={`/runs/${task.lastRun.id}`} className="small">{fmtDate(task.lastRun.startedAt)}</Link>
                        <RunProgress run={task.lastRun} />
                      </div>
                    ) : <span className="text-body-secondary small">{t('common.never')}</span>}
                  </td>
                  <td><FindingCounts findings={task.lastRun?.summary?.findings} /></td>
                  <td>
                    <Form.Check
                      type="switch"
                      checked={task.enabled}
                      disabled={task.scheduleType === 'manual'}
                      onChange={(e) => toggle.mutate({ id: task.id, enabled: e.currentTarget.checked })}
                      aria-label={t('tasks.toggleSchedule')}
                    />
                  </td>
                  <td className="text-end">
                    <ButtonGroup size="sm">
                      <Button
                        variant="success"
                        title={t('tasks.runNow')}
                        disabled={run.isPending && run.variables === task.id}
                        onClick={() => run.mutate(task.id, {
                          onSuccess: (r) => {
                            notifyOk(t('tasks.started', { name: task.name }));
                            navigate(`/runs/${r.runId}`);
                          },
                        })}
                      ><IconPlayerPlay size={16} /></Button>
                      <Button variant="primary" title={t('tasks.edit')} onClick={() => navigate(`/tasks/${task.id}`)}><IconPencil size={16} /></Button>
                      <Button variant="danger" title={t('tasks.delete')} onClick={() => confirmDelete(task)}><IconTrash size={16} /></Button>
                    </ButtonGroup>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      )}
    </>
  );
}
