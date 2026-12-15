import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BUILT_IN_WORK_TYPE, WORK_PRIORITIES, WORK_PRIORITY_LABEL, type WorkState, type WorkTypeDto } from '@grids/schema';
import { Button, Dialog, Empty, ErrorNotice, Input, Loading, Panel, SectionHead, Table, Td, Textarea, confirmDialog, cx } from '@grids/ui';
import { ArrowDown, ArrowUp, Clock, Eye, Pencil, Plus, Shapes, Trash2, Type, X } from 'lucide-react';
import { useState } from 'react';
import { api } from '../../api';
import { markColor, markOf, StageDot, STATUS_MARKS } from '../support/shared';
import { ColourPopover } from './ColourPopover';
import { IconPicker, SettingRow } from './fields';
import { iconOf, useProject } from './context';

type Kind = WorkState['kind'];
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').replace(/^(\d)/, 'k_$1').slice(0, 40);
const KINDS: Kind[] = ['open', 'active', 'done'];
const regroup = <S extends { kind: Kind }>(list: S[]) => KINDS.flatMap((k) => list.filter((s) => s.kind === k));
/** Works out what each status counts as from its place: tasks start at the first and are finished at the last. A type that has several to start or finish in (a template's "Completed" and "Closed") keeps them while they stay together at that end. */
function staged(list: Status[]): Status[] {
  const last = list.length - 1;
  const starts = list.findIndex((s) => s.kind !== 'open');
  const ends = list.findLastIndex((s) => s.kind !== 'done');
  return list.map((s, i) => ({ ...s, kind: i === 0 ? 'open' : i === last ? 'done' : starts < 0 || i < starts ? 'open' : i > ends ? 'done' : 'active' }));
}
const MAX_STATES = 10;
/** The letters before a task's number, from the type's name: "Vehicle service" gives VEH. Never another type's, so no two tasks share a number. */
function prefixFrom(name: string, taken: string[]): string {
  const letters = name.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^\d+/, '') || 'TSK';
  for (let n = 3; n <= Math.min(6, letters.length); n++) if (!taken.includes(letters.slice(0, n))) return letters.slice(0, n);
  const base = letters.slice(0, 3);
  for (let n = 2; ; n++) if (!taken.includes(`${base}${n}`)) return `${base}${n}`;
}

/** A status being edited. `id` only tells rows apart here; `key` is set once it has been saved. */
interface Status {
  id: number;
  key: string | null;
  label: string;
  kind: Kind;
  icon?: string;
  color?: string;
}
interface Draft {
  name: string;
  description: string;
  icon: string;
  color: string;
  /** The form its tasks ask for, by key. */
  states: Status[];
  respond: Record<string, string>;
  resolve: Record<string, string>;
}
const text = (m: Record<string, number | undefined>) => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, String(v)]));
const hours = (m: Record<string, string>) => Object.fromEntries(Object.entries(m).filter(([, v]) => Number(v) > 0).map(([k, v]) => [k, Number(v)]));
const hasLimits = (t: WorkTypeDto) => Object.keys(t.sla.respondHours).length + Object.keys(t.sla.resolveHours).length > 0;
/** What the dialog starts with: the type as it is, or a new one in the project's colour. */
const draftOf = (t: WorkTypeDto | null, projectColor: string): Draft => ({
  name: t?.name ?? '',
  description: t?.description ?? '',
  icon: t?.icon ?? 'list-checks',
  color: t?.color ?? projectColor,
  // A new type starts like the built-in one: enough for most, and easy to add to.
  states: regroup<WorkState>(t?.states ?? BUILT_IN_WORK_TYPE.states).map((s, id) => ({ ...s, id })),
  respond: t ? text(t.sla.respondHours) : {},
  resolve: t ? text(t.sla.resolveHours) : {},
});

/** Gives each new status a key from its name, different from the others'. Saved ones keep theirs: tasks point at them. */
function withKeys(states: Status[]): WorkState[] {
  const taken = new Set(states.flatMap((s) => s.key ?? []));
  return states.map(({ key, label, kind, icon, color }) => {
    if (key) return { key, label: label.trim(), kind, icon, color };
    const base = slug(label) || 'status';
    let k = base;
    for (let n = 2; taken.has(k); n++) k = `${base}_${n}`;
    taken.add(k);
    return { key: k, label: label.trim(), kind, icon, color };
  });
}

const markIn = (s: Status) => s.icon ?? markOf(s.kind, s.key);
/** The statuses in order, from where tasks start to where they are completed: an icon, its colour and a name each. */
function Statuses({ states, onChange, locked }: { states: Status[]; locked: boolean; onChange(s: Status[]): void }) {
  const [added, setAdded] = useState<number | null>(null);
  const change = (s: Status, p: Partial<Status>) => onChange(states.map((x) => (x === s ? { ...s, ...p } : x)));
  // A new one goes before the finished ones, as a step on the way.
  const add = () => {
    const id = Math.max(-1, ...states.map((s) => s.id)) + 1;
    setAdded(id);
    const end = states.findIndex((s) => s.kind === 'done');
    onChange(staged(states.toSpliced(end, 0, { id, key: null, label: '', kind: 'active' })));
  };
  const move = (i: number, by: 1 | -1) => {
    const next = [...states];
    [next[i], next[i + by]] = [next[i + by]!, next[i]!];
    onChange(staged(next));
  };
  const tool = 'p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-ink disabled:pointer-events-none disabled:opacity-25';
  return (
    <div className="divide-y divide-zinc-100 border border-zinc-300 bg-snow">
      {states.map((s, i) => (
        <div key={s.id} className="group flex h-10 items-center gap-2.5 ps-3 pe-1 focus-within:bg-accent-50/40">
          <div className="-ms-1 flex shrink-0">
            <ColourPopover
              label={`Icon and colour of ${s.label || 'this status'}`}
              value={s.color ?? markColor(markIn(s))}
              onChange={(color) => change(s, { color })}
              trigger={<StageDot kind={s.kind} stageKey={s.key ?? undefined} icon={s.icon} color={s.color} />}
            >
              <div role="group" aria-label="Icon" className="grid grid-cols-8 border-b border-zinc-100 pb-3">
                {STATUS_MARKS.map((m) => (
                  <button
                    key={m.value}
                    type="button"
                    aria-label={m.label}
                    title={m.label}
                    aria-pressed={markIn(s) === m.value}
                    onClick={() => change(s, { icon: m.value === markOf(s.kind, s.key) ? undefined : m.value })}
                    className={cx('flex aspect-square items-center justify-center border focus-visible:outline-2 focus-visible:outline-accent-600', markIn(s) === m.value ? 'border-accent-600 bg-accent-50' : 'border-transparent hover:bg-zinc-100')}
                  >
                    <StageDot kind={s.kind} icon={m.value} color={s.color} />
                  </button>
                ))}
              </div>
            </ColourPopover>
          </div>
          <input
            autoFocus={s.id === added}
            aria-label="Status name"
            placeholder="Name this status"
            value={s.label}
            maxLength={40}
            onChange={(e) => change(s, { label: e.target.value })}
            className="h-full min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-zinc-400"
          />
          <span className="flex opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100">
            <button type="button" aria-label={`Move ${s.label} up`} title="Move up" disabled={i === 0} onClick={() => move(i, -1)} className={tool}>
              <ArrowUp className="size-3.5" />
            </button>
            <button type="button" aria-label={`Move ${s.label} down`} title="Move down" disabled={i === states.length - 1} onClick={() => move(i, 1)} className={tool}>
              <ArrowDown className="size-3.5" />
            </button>
            <button type="button" aria-label={`Remove ${s.label}`} title="Remove" disabled={states.length <= 2} onClick={() => onChange(staged(states.filter((x) => x !== s)))} className={tool}>
              <X className="size-3.5" />
            </button>
          </span>
        </div>
      ))}
      {!locked && states.length < MAX_STATES && (
        <button type="button" onClick={add} className="flex h-9 w-full items-center gap-2.5 ps-3 text-xs font-medium text-accent-700 hover:bg-zinc-50">
          <Plus className="size-4" /> Add a status
        </button>
      )}
    </div>
  );
}

/** Sets up one type of task. A name is enough; the rest has a sensible start. */
function TypeDialog({ existing, types, onClose }: { existing: WorkTypeDto | null; types: WorkTypeDto[]; onClose(): void }) {
  const { tenantId, project } = useProject();
  const qc = useQueryClient();
  const [d, setD] = useState<Draft>(() => draftOf(existing, project.color));
  const patch = (p: Partial<Draft>) => setD((cur) => ({ ...cur, ...p }));
  // Time limits only show on a type that came with them (from a project template), so they can still be changed or cleared.
  const limited = !!existing && hasLimits(existing);
  // The built-in type is there to be looked at, not changed.
  const locked = !!existing?.builtIn;
  // First replies only matter to types that already time them (requests from before tasks and support were told apart).
  const timesReplies = !!existing && Object.keys(existing.sla.respondHours).length > 0;
  const save = useMutation({
    mutationFn: () =>
      api.saveWorkType(
        tenantId,
        project.key,
        {
          key: existing?.key ?? (slug(d.name) || 'task'),
          name: d.name,
          description: d.description,
          icon: d.icon,
          color: d.color,
          prefix: existing?.prefix ?? prefixFrom(d.name, types.map((t) => t.prefix)),
          states: withKeys(d.states),
          sla: { respondHours: hours(d.respond), resolveHours: hours(d.resolve) },
        },
        existing?.key,
      ),
    onSuccess: (list) => {
      qc.setQueryData(['work-types', tenantId, project.key], list);
      for (const k of ['work', 'work-item']) void qc.invalidateQueries({ queryKey: [k, tenantId, project.key] });
      onClose();
    },
  });
  const columns = timesReplies ? 'grid-cols-[6rem_1fr_1fr]' : 'grid-cols-[6rem_1fr]';
  return (
    <Dialog
      open
      wide
      onClose={onClose}
      title={locked ? existing!.name : existing ? `Edit ${existing.name}` : 'New task type'}
      description={locked ? 'Every project has this type. It cannot be changed.' : 'A kind of task with its own look and statuses.'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {locked ? 'Close' : 'Cancel'}
          </Button>
          {!locked && (
            <Button loading={save.isPending} disabled={!d.name.trim() || d.states.some((s) => !s.label.trim())} onClick={() => save.mutate()}>
              {existing ? 'Save' : 'Create'}
            </Button>
          )}
        </>
      }
    >
      {/* A disabled set of fields switches off every box and button inside it. */}
      <fieldset disabled={locked} className="@container min-w-0 space-y-5">
        <ErrorNotice error={save.error} />
        <SettingRow title="Name" required help="What people pick when they add a task">
          <Input icon={Type} autoFocus aria-label="Name" value={d.name} maxLength={60} placeholder="e.g. Site visit" onChange={(e) => patch({ name: e.target.value })} />
        </SettingRow>
        <SettingRow title="Description" help="When to use it. Optional">
          <Textarea rows={3} aria-label="Description" value={d.description} maxLength={300} placeholder="e.g. A visit to a site to check its condition and record what was found" onChange={(e) => patch({ description: e.target.value })} />
        </SettingRow>
        <SettingRow title="Icon and colour" help="How it looks on lists">
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <IconPicker hideLabel label="Icon" value={d.icon} onChange={(icon) => patch({ icon })} color={d.color} />
            </div>
            <ColourPopover value={d.color} onChange={(color) => patch({ color })} />
          </div>
        </SettingRow>
        <SettingRow title="Statuses" help={locked ? 'Tasks start at the first and are completed at the last' : 'Tasks start at the first and are completed at the last. Click an icon to change it'}>
          <Statuses locked={locked} states={d.states} onChange={(states) => patch({ states })} />
        </SettingRow>
        {limited && (
          <SettingRow title="Time limits" help="Tasks that take longer are flagged. Clear them all to stop">
            <div className="border border-zinc-200">
              <div className={cx('grid gap-3 bg-zinc-50 px-3 py-2 text-xs font-medium text-zinc-500', columns)}>
                <span>Priority</span>
                {timesReplies && <span>First reply (hours)</span>}
                <span>Finish (hours)</span>
              </div>
              {[...WORK_PRIORITIES].reverse().map((p) => (
                <div key={p} className={cx('grid items-center gap-3 border-t border-zinc-100 px-3 py-1.5', columns)}>
                  <span className="text-sm">{WORK_PRIORITY_LABEL[p]}</span>
                  {timesReplies && <Input type="number" min={0} step="any" placeholder="No limit" aria-label={`${WORK_PRIORITY_LABEL[p]}: first reply within, in hours`} value={d.respond[p] ?? ''} onChange={(e) => patch({ respond: { ...d.respond, [p]: e.target.value } })} />}
                  <Input type="number" min={0} step="any" placeholder="No limit" aria-label={`${WORK_PRIORITY_LABEL[p]}: finish within, in hours`} value={d.resolve[p] ?? ''} onChange={(e) => patch({ resolve: { ...d.resolve, [p]: e.target.value } })} />
                </div>
              ))}
            </div>
          </SettingRow>
        )}
      </fieldset>
    </Dialog>
  );
}

/** The types of task a project has: visits, checks, repairs. */
export function WorkTypesTab() {
  const { tenantId, project, can } = useProject();
  const manage = can('manager');
  const qc = useQueryClient();
  const types = useQuery({ queryKey: ['work-types', tenantId, project.key], queryFn: () => api.workTypes(tenantId, project.key) });
  const [editing, setEditing] = useState<WorkTypeDto | 'new' | null>(null);
  const remove = useMutation({
    mutationFn: (key: string) => api.deleteWorkType(tenantId, project.key, key),
    onSuccess: (list) => qc.setQueryData(['work-types', tenantId, project.key], list),
  });
  if (types.isPending) return <Loading />;
  return (
    <div className="space-y-4">
      <SectionHead
        title="Task types"
        description="Kinds of task with their own statuses and look."
        actions={
          manage && (
            <Button icon={Plus} onClick={() => setEditing('new')}>
              New type
            </Button>
          )
        }
      />
      <ErrorNotice error={types.error ?? remove.error} />
      <Panel flush>
        <Table
          head={['Type', 'Statuses', <span key="u" title="Tasks still to do, with every round still to come of the repeating ones (to their end date, or for the next 12 months)">Upcoming</span>, <span key="c" title="Completed or cancelled">Closed</span>, '']}
          empty={
            types.data ? (
              <Empty icon={Shapes} title="No task types yet">
                You can add tasks without one. Make a type for tasks that need their own statuses, like a site visit or a repair.
              </Empty>
            ) : undefined
          }
        >
          {types.data?.map((t) => {
            const I = iconOf(t.icon);
            return (
              <tr key={t.id}>
                <Td>
                  <span className="flex items-center gap-3">
                    <span className="flex size-8 shrink-0 items-center justify-center text-white" style={{ background: t.color }}>
                      <I className="size-4" />
                    </span>
                    <span className="min-w-0">
                      <span className="flex items-center gap-1.5 font-medium">
                        {t.name}
                        {hasLimits(t) && (
                          <span title="Has time limits" className="text-zinc-400">
                            <Clock className="size-3.5" aria-label="Has time limits" />
                          </span>
                        )}
                      </span>
                      {t.description && (
                        <span className="block max-w-xs truncate text-xs text-zinc-500" title={t.description}>
                          {t.description}
                        </span>
                      )}
                    </span>
                  </span>
                </Td>
                <Td>
                  <span className="flex flex-wrap gap-1.5">
                    {t.states.map((s) => (
                      <span key={s.key} title={s.label} className="flex">
                        <StageDot kind={s.kind} stageKey={s.key} icon={s.icon} color={s.color} />
                        <span className="sr-only">{s.label}</span>
                      </span>
                    ))}
                  </span>
                </Td>
                <Td className="num">{t.upcomingCount.toLocaleString()}</Td>
                <Td className="num">{t.closedCount.toLocaleString()}</Td>
                <Td>
                  {manage && (
                    <span className="flex items-center gap-1">
                      <button type="button" aria-label={`${t.builtIn ? 'View' : 'Edit'} ${t.name}`} title={t.builtIn ? 'View' : 'Edit'} className="p-1 text-zinc-500 hover:text-ink" onClick={() => setEditing(t)}>
                        {t.builtIn ? <Eye className="size-4" /> : <Pencil className="size-4" />}
                      </button>
                      {/* The built-in type stays, so tasks can always be added. */}
                      {!t.builtIn && (
                        <button
                          type="button"
                          aria-label={`Delete ${t.name}`}
                          title="Delete"
                          disabled={remove.isPending}
                          className="p-1 text-zinc-500 hover:text-red-700 disabled:opacity-50"
                          onClick={async () => (await confirmDialog(`Delete the type "${t.name}"? This cannot be undone.`, { confirmLabel: 'Delete', danger: true })) && remove.mutate(t.key)}
                        >
                          <Trash2 className="size-4" />
                        </button>
                      )}
                    </span>
                  )}
                </Td>
              </tr>
            );
          })}
        </Table>
      </Panel>
      {editing && <TypeDialog existing={editing === 'new' ? null : editing} types={types.data ?? []} onClose={() => setEditing(null)} />}
    </div>
  );
}
