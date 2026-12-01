import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Button, Card, Form, Pagination, Spinner, Table } from 'react-bootstrap';
import { IconPlayerStop, IconTrash } from '@tabler/icons-react';
import { useRunActions, useRuns, useTasks } from '../api/hooks';
import { FindingCounts, RUN_STATUSES, RunProgress, fmtDate, fmtDuration } from '../components/common';
import { useT } from '../i18n';

const PAGE = 25;

export function RunsPage() {
  const [taskId, setTaskId] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const tasks = useTasks();
  const { data, isLoading } = useRuns({ taskId: taskId ? Number(taskId) : undefined, status: status || undefined, limit: PAGE, offset: (page - 1) * PAGE });
  const { cancel, remove } = useRunActions();
  const { t } = useT();
  const pages = data ? Math.ceil(data.total / PAGE) : 0;

  return (
    <>
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
        <h2 className="mb-0">{t('runs.title')}</h2>
        <div className="d-flex gap-2">
          <Form.Select size="sm" value={taskId} onChange={(e) => { setTaskId(e.currentTarget.value); setPage(1); }} style={{ width: 200 }}>
            <option value="">{t('runs.allTasks')}</option>
            {(tasks.data ?? []).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </Form.Select>
          <Form.Select size="sm" value={status} onChange={(e) => { setStatus(e.currentTarget.value); setPage(1); }} style={{ width: 170 }}>
            <option value="">{t('runs.allStatuses')}</option>
            {RUN_STATUSES.map((s) => <option key={s} value={s}>{t(`status.${s}`)}</option>)}
          </Form.Select>
        </div>
      </div>
      {isLoading || !data ? <Spinner animation="border" variant="primary" /> : (
        <Card>
          <Table striped hover responsive className="mb-0">
            <thead>
              <tr>
                <th>#</th>
                <th>{t('runs.colTask')}</th>
                <th>{t('runs.colStart')}</th>
                <th>{t('runs.colDuration')}</th>
                <th>{t('runs.colStatus')}</th>
                <th>{t('runs.colHosts')}</th>
                <th>{t('runs.colVulns')}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data.items.length === 0 && (
                <tr><td colSpan={8} className="text-center text-body-secondary py-4">{t('runs.empty')}</td></tr>
              )}
              {data.items.map((r) => {
                const active = r.status === 'running' || r.status === 'queued';
                return (
                  <tr key={r.id}>
                    <td><Link to={`/runs/${r.id}`}>{r.id}</Link></td>
                    <td>
                      <Link to={`/runs/${r.id}`}>{r.taskName}</Link>
                      {r.trigger === 'schedule' && <Badge bg="info" className="ms-2">{t('common.scheduled')}</Badge>}
                    </td>
                    <td className="small">{fmtDate(r.startedAt ?? r.queuedAt)}</td>
                    <td className="small">{fmtDuration(r.startedAt, r.finishedAt)}</td>
                    <td><RunProgress run={r} /></td>
                    <td className="small">{r.summary ? `${r.summary.hostsUp}/${r.summary.hostsTotal} · ${r.summary.openPorts}` : '—'}</td>
                    <td><FindingCounts findings={r.summary?.findings} /></td>
                    <td className="text-end">
                      {active ? (
                        <Button size="sm" variant="warning" title={t('runs.cancel')} onClick={() => cancel.mutate(r.id)}><IconPlayerStop size={16} /></Button>
                      ) : (
                        <Button size="sm" variant="danger" title={t('runs.delete')} onClick={() => remove.mutate(r.id)}><IconTrash size={16} /></Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
          {pages > 1 && (
            <Card.Footer className="d-flex justify-content-center">
              <Pagination size="sm" className="mb-0">
                <Pagination.Prev disabled={page === 1} onClick={() => setPage(page - 1)} />
                {Array.from({ length: pages }, (_, i) => i + 1)
                  .filter((p) => p === 1 || p === pages || Math.abs(p - page) <= 2)
                  .map((p, i, arr) => (
                    <span key={p} className="d-flex">
                      {i > 0 && p - arr[i - 1] > 1 && <Pagination.Ellipsis disabled />}
                      <Pagination.Item active={p === page} onClick={() => setPage(p)}>{p}</Pagination.Item>
                    </span>
                  ))}
                <Pagination.Next disabled={page === pages} onClick={() => setPage(page + 1)} />
              </Pagination>
            </Card.Footer>
          )}
        </Card>
      )}
    </>
  );
}
