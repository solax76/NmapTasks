import { useEffect, useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { showToast } from '../ui/toast';
import { api } from './client';
import type {
  Capabilities, Dashboard, OptionsMeta, Profile, Run, RunDetail, ScanConfig, ScriptsMeta, Task, TaskInput,
} from './types';

export const notifyError = (e: unknown) => showToast('danger', e instanceof Error ? e.message : String(e));
export const notifyOk = (message: string) => showToast('success', message);

export const useMe = () =>
  useQuery({ queryKey: ['me'], queryFn: () => api<{ username: string }>('/auth/me'), retry: false, staleTime: Infinity });

export const useTasks = () => useQuery({ queryKey: ['tasks'], queryFn: () => api<Task[]>('/tasks') });
export const useTask = (id?: number) =>
  useQuery({ queryKey: ['task', id], queryFn: () => api<Task>(`/tasks/${id}`), enabled: !!id });

export const useRuns = (params: { taskId?: number; status?: string; limit: number; offset: number }) => {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => v !== undefined && v !== '' && qs.set(k, String(v)));
  return useQuery({
    queryKey: ['runs', params],
    queryFn: () => api<{ total: number; items: Run[] }>(`/runs?${qs}`),
  });
};
export const useRun = (id: number) => useQuery({ queryKey: ['run', id], queryFn: () => api<RunDetail>(`/runs/${id}`) });
export const useDashboard = () => useQuery({ queryKey: ['dashboard'], queryFn: () => api<Dashboard>('/dashboard') });

export const useProfiles = () => useQuery({ queryKey: ['profiles'], queryFn: () => api<Profile[]>('/meta/profiles'), staleTime: Infinity });
export const useOptionsMeta = () => useQuery({ queryKey: ['options'], queryFn: () => api<OptionsMeta>('/meta/options'), staleTime: Infinity });
export const useScriptsMeta = () => useQuery({ queryKey: ['scripts'], queryFn: () => api<ScriptsMeta>('/meta/scripts'), staleTime: Infinity });
export const useCapabilities = () => useQuery({ queryKey: ['capabilities'], queryFn: () => api<Capabilities>('/meta/capabilities'), staleTime: 60_000 });

export function useTaskActions() {
  const qc = useQueryClient();
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['tasks'] });
    qc.invalidateQueries({ queryKey: ['runs'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
  };
  return {
    save: useMutation({
      mutationFn: ({ id, task }: { id?: number; task: TaskInput }) =>
        api<Task>(id ? `/tasks/${id}` : '/tasks', { method: id ? 'PUT' : 'POST', body: task }),
      onSuccess: (t) => {
        refresh();
        qc.invalidateQueries({ queryKey: ['task', t.id] });
      },
    }),
    run: useMutation({
      mutationFn: (id: number) => api<{ runId: number }>(`/tasks/${id}/run`, { body: {} }),
      onSuccess: refresh,
      onError: notifyError,
    }),
    toggle: useMutation({
      mutationFn: ({ id, enabled }: { id: number; enabled: boolean }) =>
        api(`/tasks/${id}/enabled`, { method: 'PATCH', body: { enabled } }),
      onSuccess: refresh,
      onError: notifyError,
    }),
    remove: useMutation({
      mutationFn: (id: number) => api(`/tasks/${id}`, { method: 'DELETE' }),
      onSuccess: refresh,
      onError: notifyError,
    }),
  };
}

export function useRunActions() {
  const qc = useQueryClient();
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['runs'] });
    qc.invalidateQueries({ queryKey: ['run'] });
    qc.invalidateQueries({ queryKey: ['tasks'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
  };
  return {
    cancel: useMutation({ mutationFn: (id: number) => api(`/runs/${id}/cancel`, { body: {} }), onSuccess: refresh, onError: notifyError }),
    remove: useMutation({ mutationFn: (id: number) => api(`/runs/${id}`, { method: 'DELETE' }), onSuccess: refresh, onError: notifyError }),
  };
}

export const previewCommand = (cfg: ScanConfig) =>
  api<{ command: string; warnings: string[] }>('/meta/preview', { body: cfg });
export const previewCron = (cronExpr: string) =>
  api<{ nextRuns: string[] }>('/schedule/preview', { body: { cronExpr } });

/** Listens to the server's SSE events and updates the affected queries. */
export function useRunEvents(enabled: boolean) {
  const qc = useQueryClient();
  const pending = useRef<number | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const es = new EventSource('/api/events');
    es.addEventListener('run', (ev) => {
      const u = JSON.parse((ev as MessageEvent).data) as { id: number; status: string; progress: number; phase: string | null };
      // immediate progress update in the open views
      qc.setQueryData<RunDetail>(['run', u.id], (old) => (old ? { ...old, progress: u.progress, phase: u.phase } : old));
      if (pending.current) return;
      pending.current = window.setTimeout(() => {
        pending.current = null;
        qc.invalidateQueries({ queryKey: ['runs'] });
        qc.invalidateQueries({ queryKey: ['tasks'] });
        qc.invalidateQueries({ queryKey: ['dashboard'] });
        qc.invalidateQueries({ queryKey: ['run'] });
      }, 1000);
    });
    return () => es.close();
  }, [enabled, qc]);
}
