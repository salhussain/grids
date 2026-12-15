import type { WorkMineDto } from '@grids/schema';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { Empty, ErrorNotice, Loading, PageHeader } from '@grids/ui';
import { CheckCircle2, MapPin } from 'lucide-react';
import type { ComponentType, ReactNode } from 'react';
import { api } from '../api';
import { useWorkspace } from '../session';
import { iconOf, ProjectProvider, projectCtx } from './projects/context';
import { contrastOn } from '../theme';
import { Due, PriorityMark, WorkSheet } from './projects/WorkTab';
import { StagePill } from './support/shared';

/** One line of the list: a task from one of the projects. */
interface Row {
  /** A task opens here, over the list: its project's key. */
  project?: string;
  id: string;
  to: string;
  search?: Record<string, string>;
  icon: ComponentType<{ className?: string }>;
  color?: string;
  ref: string;
  title: string;
  from: ReactNode;
  priority: WorkMineDto[number]['priority'];
  place?: string;
  dueAt: string | null;
  overdue: boolean;
  state: WorkMineDto[number]['state'] | null;
}

const taskRow = (tenantId: string, w: WorkMineDto[number]): Row => ({
  id: w.id,
  project: w.project.key,
  to: `/o/${tenantId}/p/${w.project.key}/work`,
  search: { item: w.id },
  icon: iconOf(w.type.icon),
  color: w.type.color,
  ref: w.ref,
  title: w.title,
  from: (
    <>
      <i className="size-2 rounded-full" style={{ background: w.project.color }} /> {w.project.name}
    </>
  ),
  priority: w.priority,
  place: w.entity?.name,
  dueAt: w.dueAt,
  overdue: w.overdue,
  state: w.state,
});

/** Everything given to the person: tasks from every project, by when they are due. */
export function MyWorkPage() {
  const ws = useWorkspace();
  const id = ws.tenant.id;
  const [open, setOpen] = useState<{ id: string; project: string } | null>(null);
  const work = useQuery({ queryKey: ['my-work', id], queryFn: () => api.myWork(id), refetchInterval: 60_000 });
  const loading = work.isPending;
  // Soonest first; what has no date keeps the order it came in (latest activity first).
  const rows = [...(work.data ?? []).map((w) => taskRow(id, w))].sort((a, b) =>
    a.dueAt && b.dueAt ? Date.parse(a.dueAt) - Date.parse(b.dueAt) : Number(!a.dueAt) - Number(!b.dueAt),
  );
  const week = Date.now() + 7 * 86_400_000;
  const soon = (r: Row) => !!r.dueAt && Date.parse(r.dueAt) < week;
  const groups = [
    { title: 'Overdue', tone: 'text-red-700', rows: rows.filter((r) => r.overdue) },
    { title: 'Due in the next week', tone: '', rows: rows.filter((r) => !r.overdue && soon(r)) },
    { title: 'Later', tone: '', rows: rows.filter((r) => !r.overdue && r.dueAt && !soon(r)) },
    { title: 'No due date', tone: '', rows: rows.filter((r) => !r.dueAt) },
  ].filter((g) => g.rows.length);
  const error = work.error;
  return (
    <div>
      <PageHeader
        eyebrow="Tasks"
        title="My tasks"
        meta="Tasks assigned to you, across every project."
      />
      <ErrorNotice error={error} />
      {loading ? (
        <Loading />
      ) : !rows.length ? (
        !error && (
          <div className="border border-zinc-200 bg-snow">
            <Empty icon={CheckCircle2} title="You are all caught up">
              Tasks assigned to you appear here.
            </Empty>
          </div>
        )
      ) : (
        <div className="space-y-6">
          {groups.map((g) => (
            <section key={g.title}>
              <h2 className={`mb-2 text-xs font-semibold tracking-[0.1em] uppercase ${g.tone || 'text-zinc-500'}`}>
                {g.title} · {g.rows.length}
              </h2>
              <ul className="divide-y divide-zinc-100 border border-zinc-200 bg-snow">
                {g.rows.map((r) => (
                  <li key={r.id}>
                    <Link
                      to={r.to}
                      search={(r.search ?? {}) as never}
                      onClick={(e) => {
                        // A task opens over the list (a new tab still goes to the project).
                        if (!r.project || e.metaKey || e.ctrlKey || e.shiftKey) return;
                        e.preventDefault();
                        setOpen({ id: r.id, project: r.project });
                      }}
                      className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-4 px-4 py-3 hover:bg-zinc-50"
                    >
                      <span className={`flex size-8 items-center justify-center ${r.color ? 'text-white' : 'bg-zinc-100 text-zinc-700'}`} style={{ background: r.color }}>
                        <r.icon className="size-4" />
                      </span>
                      <span className="min-w-0">
                        <span className="flex items-center gap-2">
                          <span className="shrink-0 font-mono text-xs text-zinc-500">{r.ref}</span>
                          <span className="truncate font-medium">{r.title}</span>
                        </span>
                        <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-zinc-500">
                          <span className="inline-flex items-center gap-1.5">{r.from}</span>
                          <PriorityMark priority={r.priority} />
                          {r.place && (
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="size-3.5" /> {r.place}
                            </span>
                          )}
                          <Due at={r.dueAt} late={r.overdue} />
                        </span>
                      </span>
                      <StagePill stage={r.state} />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
      {open && <MyTask tenantId={id} {...open} onOpen={(task) => setOpen({ ...open, id: task })} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** A task of mine, in its own window over My tasks, in its project's colour; how it is set up is locked here. */
function MyTask({ tenantId, project, id, onOpen, onClose }: { tenantId: string; project: string; id: string; onOpen(id: string): void; onClose(): void }) {
  const p = useQuery({ queryKey: ['project', tenantId, project], queryFn: () => api.project(tenantId, project) });
  const types = useQuery({ queryKey: ['work-types', tenantId, project], queryFn: () => api.workTypes(tenantId, project) });
  if (!p.data || !types.data) return null;
  const brand = { '--brand-600': p.data.color, '--brand-contrast': contrastOn(p.data.color) } as React.CSSProperties;
  return (
    <ProjectProvider value={projectCtx(p.data, tenantId)}>
      <WorkSheet key={id} id={id} types={types.data} brand={brand} locked onOpen={onOpen} onClose={onClose} />
    </ProjectProvider>
  );
}
