import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type JobDto, type RunDto, type RunStatus } from '@grids/schema';
import { Button, Dialog, Empty, ErrorNotice, Pagination, Panel, RefreshControl, Select, Table, Td, cx, dateTime, relTime, useLiveInterval, usePagination, useToast, SectionHead, Loading } from '@grids/ui';
import { CircleCheck, CircleX, Clock, Loader, Pencil, Play, Plus, RotateCcw, Workflow, XCircle } from 'lucide-react';
import { useState } from 'react';
import { api } from '../../api';
import { FreshnessBadge } from '@grids/viz';
import { EVENT_INFO, JobEditor } from './JobEditor';
import { STEP_INFO } from './JobSteps';
import { useProject } from './context';
import { describeSchedule } from './schedule';

const STATUS: Record<RunStatus, { icon: typeof Clock; cls: string; label: string }> = {
  queued: { icon: Clock, cls: 'text-zinc-500', label: 'Queued' },
  running: { icon: Loader, cls: 'text-accent-700 [&>svg]:animate-spin', label: 'Running' },
  succeeded: { icon: CircleCheck, cls: 'text-emerald-700', label: 'Succeeded' },
  failed: { icon: CircleX, cls: 'text-red-700', label: 'Failed' },
  cancelled: { icon: XCircle, cls: 'text-zinc-500', label: 'Cancelled' },
};
export function RunStatusBadge({ status }: { status: RunStatus }) {
  const s = STATUS[status];
  return (
    <span className={cx('inline-flex items-center gap-1.5 text-sm font-medium', s.cls)}>
      <s.icon className="size-4" /> {s.label}
    </span>
  );
}

const duration = (ms: number | null) => (ms === null ? '—' : ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`);

export function JobsTab() {
  const { tenantId, project, can } = useProject();
  const qc = useQueryClient();
  const toast = useToast();
  const interval = useLiveInterval();
  const jobs = useQuery({ queryKey: ['jobs', tenantId, project.key], queryFn: () => api.jobs(tenantId, project.key), refetchInterval: interval });
  const [openRun, setOpenRun] = useState<string | null>(null);
  const [editing, setEditing] = useState<JobDto | 'new' | null>(null);
  const run = useMutation({
    mutationFn: (key: string) => api.runJob(tenantId, project.key, key),
    onSuccess: (r) => {
      toast(`${r.jobName} queued`);
      void qc.invalidateQueries({ queryKey: ['runs', tenantId, project.key] });
      void qc.invalidateQueries({ queryKey: ['jobs', tenantId, project.key] });
    },
  });

  return (
    <div className="space-y-6">
      <SectionHead
        title="Automations"
        description="Bring data in, prepare it and save it, on a schedule or when something happens."
        actions={
          <>
            <RefreshControl queryKeys={[['jobs', tenantId, project.key], ['runs', tenantId, project.key]]} />
            {can('manager') && (
              <Button icon={Plus} onClick={() => setEditing('new')}>
                New automation
              </Button>
            )}
          </>
        }
      />
      <ErrorNotice error={jobs.error ?? run.error} />
      {jobs.isPending ? (
        <Loading />
      ) : (
        <Panel flush>
          <Table head={['Automation', 'Runs', 'Last run', 'Data', '']} empty={<Empty icon={Workflow} title="No automations yet">An automation fetches from an API or a file, prepares the rows, and saves entities, indicator readings or a dataset.</Empty>}>
            {jobs.data?.map((j) => (
              <tr key={j.key} className="border-t border-zinc-100">
                <Td className="!py-2">
                  <div className="font-medium" title={j.description || undefined}>{j.name}</div>
                  <div className="max-w-md truncate text-xs text-zinc-500">{j.steps.map((s) => s.label || STEP_INFO[s.type].label).join(' → ')}</div>
                </Td>
                <Td className="!py-2">
                  <div>{!j.enabled ? 'Paused' : j.schedule ? describeSchedule(j.schedule) : triggersOf(j).length ? 'On a trigger' : 'By hand'}</div>
                  <div className={cx('text-xs', j.sensorState?.lastError ? 'text-red-700' : 'text-zinc-500')} title={j.sensorState?.lastError ?? undefined}>
                    {[...triggersOf(j), j.enabled && j.nextRunAt ? `next ${relTime(j.nextRunAt)}` : ''].filter(Boolean).join(' · ')}
                  </div>
                </Td>
                <Td className="!py-2 whitespace-nowrap">
                  {j.lastRun ? (
                    <button type="button" className="text-start hover:underline" onClick={() => setOpenRun(j.lastRun!.id)}>
                      <RunStatusBadge status={j.lastRun.status} />
                      <div className="text-xs text-zinc-500">
                        {[relTime(j.lastRun.queuedAt), j.successRate === null ? '' : `${Math.round(j.successRate * 100)}% this week`].filter(Boolean).join(' · ')}
                      </div>
                    </button>
                  ) : (
                    <span className="text-zinc-400">Never</span>
                  )}
                </Td>
                <Td className="!py-2">
                  <FreshnessBadge value={j.freshness} compact />
                </Td>
                <Td className="!py-2 text-end whitespace-nowrap">
                  {can('manager') && (
                    <>
                      <Button size="sm" variant="secondary" icon={Play} onClick={() => run.mutate(j.key)} loading={run.isPending && run.variables === j.key}>
                        Run
                      </Button>
                      <button type="button" aria-label={`Edit ${j.name}`} title="Edit" onClick={() => setEditing(j)} className="ms-2 p-1.5 align-middle text-zinc-500 hover:bg-zinc-100 hover:text-ink">
                        <Pencil className="size-4" />
                      </button>
                    </>
                  )}
                </Td>
              </tr>
            ))}
          </Table>
        </Panel>
      )}
      {openRun && <RunDialog runId={openRun} onClose={() => setOpenRun(null)} onOpen={setOpenRun} />}
      {editing && <JobEditor job={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

/** What starts a job besides its schedule, in a few words each. */
const triggersOf = (j: JobDto) => [
  ...j.triggers.events.map((e) => EVENT_INFO[e.event].label),
  ...(j.triggers.webhook ? ['Webhook'] : []),
  ...(j.sensor ? [j.sensorState?.lastError ? 'Watch is failing' : `Watches every ${j.sensor.everyMinutes} min`] : []),
  ...(j.runOnUpload ? ['On upload'] : []),
];

/** Every run of the project's automations, newest first. */
export function RunsTab() {
  const { tenantId, project } = useProject();
  const interval = useLiveInterval();
  const [status, setStatus] = useState<string>('');
  const [pg, setPg] = usePagination([status], 25);
  const [openRun, setOpenRun] = useState<string | null>(null);
  const runs = useQuery({
    queryKey: ['runs', tenantId, project.key, status, pg],
    queryFn: () => api.runs(tenantId, project.key, { ...pg, status: status || undefined }),
    placeholderData: keepPreviousData,
    refetchInterval: interval,
  });
  return (
    <div className="space-y-6">
      <SectionHead
        title="Run history"
        description="Each time an automation ran, and what came of it."
        actions={
          <>
            <RefreshControl queryKeys={[['runs', tenantId, project.key]]} />
            <Select aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value)} className="w-40">
              <option value="">All statuses</option>
              {Object.entries(STATUS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </Select>
          </>
        }
      />
      <ErrorNotice error={runs.error} />
      {runs.isPending ? (
        <Loading />
      ) : (
        <Panel flush>
          <Table head={['Automation', 'Status', 'Started', 'Result']} empty={runs.data ? <Empty icon={Clock} title="No runs yet">Each time an automation runs, it shows here with its result.</Empty> : undefined}>
            {runs.data?.items.map((r) => (
              <tr key={r.id} className="cursor-pointer border-t border-zinc-100 hover:bg-zinc-50" onClick={() => setOpenRun(r.id)}>
                <Td className="!py-2">
                  <button type="button" className="text-start font-medium">{r.jobName}</button>
                  <div className="text-xs text-zinc-500">{[r.trigger, r.attempt > 1 ? `attempt ${r.attempt}` : ''].filter(Boolean).join(' · ')}</div>
                </Td>
                <Td className="!py-2">
                  <RunStatusBadge status={r.status} />
                </Td>
                <Td className="!py-2 whitespace-nowrap">
                  <div className="text-xs">{dateTime(r.queuedAt)}</div>
                  <div className="num text-xs text-zinc-500">{duration(r.durationMs)}</div>
                </Td>
                <Td className={cx('!py-2 max-w-sm truncate text-xs', r.error ? 'text-red-700' : 'text-zinc-500')}>{r.error ?? summary(r)}</Td>
              </tr>
            ))}
          </Table>
          {!!runs.data?.total && <Pagination {...pg} total={runs.data.total} onChange={setPg} />}
        </Panel>
      )}
      {openRun && <RunDialog runId={openRun} onClose={() => setOpenRun(null)} onOpen={setOpenRun} />}
    </div>
  );
}

const summary = (r: RunDto) =>
  Object.entries(r.stats)
    .filter(([k, v]) => k !== 'duration_ms' && v)
    .map(([k, v]) => `${v.toLocaleString()} ${k.replace(/_/g, ' ')}`)
    .join(' · ');

function RunDialog({ runId, onClose, onOpen }: { runId: string; onClose(): void; onOpen(id: string): void }) {
  const { tenantId, project, can } = useProject();
  const qc = useQueryClient();
  const r = useQuery({
    queryKey: ['run', tenantId, project.key, runId],
    queryFn: () => api.run(tenantId, project.key, runId),
    refetchInterval: (q) => (q.state.data && ['queued', 'running'].includes(q.state.data.status) ? 2000 : false),
  });
  const cancel = useMutation({
    mutationFn: () => api.cancelRun(tenantId, project.key, runId),
    onSuccess: (d) => {
      qc.setQueryData(['run', tenantId, project.key, runId], d);
      void qc.invalidateQueries({ queryKey: ['runs', tenantId, project.key] });
    },
  });
  const rerun = useMutation({
    mutationFn: () => api.rerun(tenantId, project.key, runId),
    onSuccess: (next) => {
      void qc.invalidateQueries({ queryKey: ['runs', tenantId, project.key] });
      void qc.invalidateQueries({ queryKey: ['jobs', tenantId, project.key] });
      onOpen(next.id);
    },
  });
  const d = r.data;
  const active = d && ['queued', 'running'].includes(d.status);
  return (
    <Dialog
      open
      wide
      onClose={onClose}
      title={d ? `${d.jobName} · run` : 'Run'}
      footer={
        d && can('manager') ? (
          active ? (
            <Button variant="danger" onClick={() => cancel.mutate()} loading={cancel.isPending}>Cancel run</Button>
          ) : (
            <Button variant="secondary" icon={RotateCcw} onClick={() => rerun.mutate()} loading={rerun.isPending}>Re-run</Button>
          )
        ) : undefined
      }
    >
      <ErrorNotice error={r.error ?? cancel.error ?? rerun.error} />
      {d && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <RunStatusBadge status={d.status} />
            <span className="text-zinc-600">
              {[d.trigger, d.attempt > 1 ? `attempt ${d.attempt}` : '', d.startedAt ? `started ${dateTime(d.startedAt)}` : '', d.durationMs === null ? '' : duration(d.durationMs)].filter(Boolean).join(' · ')}
            </span>
          </div>
          {!!summary(d) && <p className="border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm">{summary(d)}</p>}
          {d.error && <p className="border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{d.error}</p>}
          <div className="max-h-[50vh] overflow-auto border border-zinc-200 bg-zinc-50 font-mono text-xs" role="log" aria-label="Run log">
            {d.logs.map((l, i) => (
              <div key={i} className={cx('flex gap-3 border-b border-zinc-100 px-3 py-1.5', l.level === 'error' && 'bg-red-50 text-red-800', l.level === 'warn' && 'text-amber-800')}>
                <span className="shrink-0 text-zinc-400">{new Date(l.at).toLocaleTimeString()}</span>
                <span className="w-24 shrink-0 truncate text-zinc-500">{l.step ?? 'run'}</span>
                <span className="whitespace-pre-wrap">{l.message}</span>
              </div>
            ))}
            {!d.logs.length && <p className="px-3 py-4 text-zinc-500">Waiting for a worker…</p>}
          </div>
        </div>
      )}
    </Dialog>
  );
}
