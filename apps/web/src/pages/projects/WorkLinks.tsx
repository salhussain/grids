import { useMutation, useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import type { WorkDetailDto, WorkLinkedTask } from '@grids/schema';
import { Button, Dialog, Input, Listbox, cx, useToast } from '@grids/ui';
import { Plus, Search, X } from 'lucide-react';
import { useState } from 'react';
import { api } from '../../api';
import { RELATION_ICON } from '../support/relationIcons';
import { PriorityIcon, StageDot } from '../support/shared';
import { useProject } from './context';

type Kind = 'blocks' | 'blocked_by';
const KINDS = [
  { value: 'blocked_by' as const, label: 'Blocked by', description: 'That task has to be done first', icon: RELATION_ICON.blocked_by },
  { value: 'blocks' as const, label: 'Blocking', description: 'This task has to be done first', icon: RELATION_ICON.blocks },
];

/** Finds another task of the project and links it. */
function LinkDialog({ w, onClose, onChange }: { w: WorkDetailDto; onClose(): void; onChange(d: WorkDetailDto): void }) {
  const { tenantId, project } = useProject();
  const toast = useToast();
  const [kind, setKind] = useState<Kind>('blocked_by');
  const [q, setQ] = useState('');
  const found = useQuery({ queryKey: ['work-pick', tenantId, project.key, q], queryFn: () => api.work(tenantId, project.key, { pageSize: 20, ...(q.trim() && { q: q.trim() }) } as never) });
  const linked = new Set([w.id, ...w.links.blocks.map((x) => x.id), ...w.links.blockedBy.map((x) => x.id)]);
  const shown = (found.data?.items ?? []).filter((x) => !linked.has(x.id));
  const add = useMutation({
    mutationFn: (taskId: string) => api.linkWork(tenantId, project.key, w.id, { kind, taskId }),
    onSuccess: (d) => (onChange(d), onClose()),
    onError: (e) => toast(e instanceof Error ? e.message : 'The tasks could not be linked'),
  });
  return (
    <Dialog
      open
      onClose={onClose}
      title="Link a task"
      description="Say how the other task relates to this one, then pick it."
      footer={
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
      }
    >
      <div className="space-y-3">
        <Listbox label="The other task is" value={kind} onChange={(k) => setKind(k as Kind)} options={KINDS} />
        <Input icon={Search} autoFocus aria-label="Find a task" placeholder="Find by number or title" value={q} onChange={(e) => setQ(e.target.value)} />
        <ul className="max-h-72 overflow-y-auto">
          {shown.map((x) => (
            <li key={x.id}>
              <button type="button" disabled={add.isPending} onClick={() => add.mutate(x.id)} className="flex w-full items-center gap-2 px-2 py-1.5 text-start text-sm hover:bg-zinc-100">
                <StageDot kind={x.state.kind} stageKey={x.state.key} />
                <span className="shrink-0 font-mono text-xs text-zinc-500">{x.ref}</span>
                <span className="truncate">{x.title}</span>
              </button>
            </li>
          ))}
          {found.data && !shown.length && <li className="px-2 py-6 text-center text-sm text-zinc-500">No tasks to link.</li>}
        </ul>
      </div>
    </Dialog>
  );
}

/** A linked task as one line: its status, number and title; opens it. */
function Line({ t, onRemove, onOpen }: { t: WorkLinkedTask; onRemove?(): void; onOpen?(id: string): void }) {
  const { base } = useProject();
  const navigate = useNavigate();
  return (
    <li className="group flex items-center gap-2 px-1 py-1.5 text-sm hover:bg-zinc-100">
      <StageDot kind={t.state.kind} stageKey={t.state.key} />
      <button type="button" onClick={() => (onOpen ? onOpen(t.id) : void navigate({ to: `${base}/work`, search: { item: t.id } as never, replace: true }))} className="flex min-w-0 flex-1 items-center gap-2 text-start">
        <span className="shrink-0 font-mono text-xs text-zinc-500">{t.ref}</span>
        <span className={cx('truncate', t.state.kind === 'done' && 'text-zinc-500 line-through')}>{t.title}</span>
      </button>
      <PriorityIcon priority={t.priority} />
      {onRemove && <button type="button" aria-label={`Remove link to ${t.ref}`} onClick={onRemove} className="p-0.5 text-zinc-400 opacity-0 group-hover:opacity-100 hover:text-red-700 focus-visible:opacity-100">
        <X className="size-3.5" />
      </button>}
    </li>
  );
}

/** Tasks that hold this one up, and tasks it holds up. Locked, they are only shown (and open in place, with onOpen). */
export function WorkRelations({ w, onChange, locked, onOpen }: { w: WorkDetailDto; onChange(d: WorkDetailDto): void; locked?: boolean; onOpen?(id: string): void }) {
  const { tenantId, project } = useProject();
  const toast = useToast();
  const [adding, setAdding] = useState(false);
  const un = useMutation({
    mutationFn: (linkId: string) => api.unlinkWork(tenantId, project.key, w.id, linkId),
    onSuccess: onChange,
    onError: (e) => toast(e instanceof Error ? e.message : 'The link could not be removed'),
  });
  const groups = [
    { title: 'Blocked by', icon: RELATION_ICON.blocked_by, items: w.links.blockedBy },
    { title: 'Blocking', icon: RELATION_ICON.blocks, items: w.links.blocks },
  ].filter((g) => g.items.length);
  if (locked && !groups.length) return null;
  return (
    <section>
      <div className="mb-1 flex items-center px-1">
        <h3 className="text-sm font-medium text-zinc-500">Relations</h3>
        {!locked && (
          <button type="button" aria-label="Link a task" title="Link a task" onClick={() => setAdding(true)} className="ms-auto p-1 text-zinc-500 hover:bg-zinc-100 hover:text-ink">
            <Plus className="size-4" />
          </button>
        )}
      </div>
      {groups.map((g) => (
        <div key={g.title} className="mb-2">
          <div className="flex items-center gap-1.5 px-1 text-xs text-zinc-400">
            <g.icon className="size-3.5" /> {g.title}
          </div>
          <ul>
            {g.items.map((x) => (
              <Line key={x.linkId} t={x} onOpen={onOpen} onRemove={locked ? undefined : () => un.mutate(x.linkId)} />
            ))}
          </ul>
        </div>
      ))}
      {!groups.length && (
        <button type="button" onClick={() => setAdding(true)} className="px-1 text-sm text-zinc-400 hover:text-ink">
          Add a task this one waits on, or holds up
        </button>
      )}
      {adding && <LinkDialog w={w} onClose={() => setAdding(false)} onChange={onChange} />}
    </section>
  );
}
