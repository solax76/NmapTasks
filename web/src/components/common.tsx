import { Badge, ProgressBar } from 'react-bootstrap';
import dayjs from 'dayjs';
import type { Run, RunStatus, Severity } from '../api/types';
import { useT } from '../i18n';

export const SEVERITIES: Severity[] = ['critical', 'high', 'medium', 'low', 'info'];
export const RUN_STATUSES: RunStatus[] = ['running', 'queued', 'completed', 'failed', 'cancelled'];

/** Bootstrap contextual colors for run states */
const STATUS_BG: Record<RunStatus, string> = {
  queued: 'secondary', running: 'primary', completed: 'success', failed: 'danger', cancelled: 'dark',
};

export function StatusBadge({ status }: { status: RunStatus }) {
  const { t } = useT();
  return <Badge bg={STATUS_BG[status]} text={status === 'queued' ? 'dark' : undefined}>{t(`status.${status}`)}</Badge>;
}

/** Severity badge (classes bg-sev-* defined in styles.scss) */
export function SeverityBadge({ severity, children }: { severity: Severity; children?: React.ReactNode }) {
  const { t } = useT();
  return <span className={`badge bg-sev-${severity}`} style={{ minWidth: 64 }}>{children ?? t(`sev.${severity}`)}</span>;
}

export function RunProgress({ run }: { run: Pick<Run, 'status' | 'progress' | 'phase'> }) {
  if (run.status !== 'running') return <StatusBadge status={run.status} />;
  return (
    <div className="progress-cell">
      <ProgressBar now={run.progress} animated striped style={{ height: 10 }} />
      <div className="small-muted">{run.phase ? `${run.phase}: ` : ''}{run.progress.toFixed(0)}%</div>
    </div>
  );
}

/** SQLite dates (UTC without offset) are converted to local time and formatted per the current locale */
export function fmtDate(s: string | null | undefined): string {
  if (!s) return '—';
  const iso = /[zZ]|[+-]\d\d:\d\d$/.test(s) ? s : `${s.replace(' ', 'T')}Z`;
  return dayjs(iso).format('L LT');
}

export function fmtDuration(a: string | null, b: string | null): string {
  if (!a || !b) return '—';
  const sec = Math.max(0, dayjs(`${b.replace(' ', 'T')}Z`).diff(dayjs(`${a.replace(' ', 'T')}Z`), 'second'));
  if (sec < 60) return `${sec}s`;
  if (sec < 3600) return `${Math.floor(sec / 60)}m ${sec % 60}s`;
  return `${Math.floor(sec / 3600)}h ${Math.floor((sec % 3600) / 60)}m`;
}

export function FindingCounts({ findings }: { findings?: Record<Severity, number> | null }) {
  const { t } = useT();
  if (!findings) return <span className="text-body-secondary">—</span>;
  const shown = SEVERITIES.filter((s) => s !== 'info' && findings[s] > 0);
  if (!shown.length) return <span className="text-body-secondary small">{t('common.none')}</span>;
  return (
    <span className="d-inline-flex gap-1">
      {shown.map((s) => (
        <span key={s} className={`badge bg-sev-${s}`} title={t(`sev.${s}`)}>{findings[s]}</span>
      ))}
    </span>
  );
}
