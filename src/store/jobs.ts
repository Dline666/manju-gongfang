import { useSyncExternalStore } from 'react';

// 内存态任务表：不持久化，刷新即清空。
export type JobKind = 'script' | 'director' | 'assets' | 'image' | 'video' | 'speech' | 'storyboard' | 'export';
export type JobStatus = 'queued' | 'running' | 'done' | 'failed' | 'canceled' | 'not_submitted';

export interface Job {
  id: string;
  kind: JobKind;
  label: string;
  status: JobStatus;
  startedAt: number;
  finishedAt?: number;
  errorCode?: string;
  detail?: string;
  cancel?: () => void;
}

export interface JobState {
  jobs: Job[];
}

const listeners = new Set<() => void>();
let state: JobState = { jobs: [] };
let sequence = 0;

function emit() { listeners.forEach(listener => listener()); }
function subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }

export function getJobs() { return state; }
export function useJobs() { return useSyncExternalStore(subscribe, getJobs); }

export function startJob(input: { kind: JobKind; label: string; status?: JobStatus; cancel?: () => void }): string {
  sequence += 1;
  const job: Job = { id: `job-${sequence}`, kind: input.kind, label: input.label, status: input.status ?? 'running', startedAt: Date.now(), cancel: input.cancel };
  state = { ...state, jobs: [...state.jobs, job] };
  emit();
  return job.id;
}

export function updateJob(id: string, patch: Partial<Pick<Job, 'label' | 'status' | 'detail' | 'errorCode' | 'cancel'>>) {
  if (!state.jobs.some(job => job.id === id)) return;
  state = { ...state, jobs: state.jobs.map(job => job.id === id ? { ...job, ...patch } : job) };
  emit();
}

export function finishJob(id: string, status: Exclude<JobStatus, 'queued' | 'running'> = 'done', errorCode?: string) {
  const job = state.jobs.find(item => item.id === id);
  if (!job) return;
  const finishedAt = Date.now();
  state = { ...state, jobs: state.jobs.map(item => item.id === id ? { ...item, status, errorCode, finishedAt, cancel: undefined } : item) };
  emit();
}

export function removeJob(id: string) {
  const job = state.jobs.find(item => item.id === id);
  if (!job) return;
  if ((job.status === 'running' || job.status === 'queued') && job.cancel) job.cancel();
  state = { ...state, jobs: state.jobs.filter(item => item.id !== id) };
  emit();
}

export function clearFinishedJobs() {
  state = { ...state, jobs: state.jobs.filter(job => job.status === 'running' || job.status === 'queued') };
  emit();
}
