import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { BUILT_IN_WORK_TYPE, WORK_PRIORITIES, WORK_PRIORITY_LABEL, type WorkDetailDto, type WorkItemDto, type WorkPriority, type WorkRepeat, type WorkTypeDto } from '@grids/schema';
import { Button, DatePicker, DateTimePicker, Dialog, Empty, ErrorNotice, FilterMenu, Input, Listbox, Loading, SectionHead, Tabs, Textarea, TimePicker, cx, dateTime, relTime, useToast, type FilterCategory, type FilterValue } from '@grids/ui';
import { CalendarX, Lock, SkipForward, AlertTriangle, ArrowDownUp, CalendarClock, Check, CheckCircle2, CircleDashed, CircleDot, CircleSlash, ClipboardList, Clock, Eye, Flag, ListChecks, MapPin, MessageSquare, PenLine, Plus, Repeat, RotateCcw, Search, Shapes, UserRound, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentType, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { api } from '../../api';
import { useMe } from '../../session';
import { projectBrand, SubmissionSheet } from '../forms/SubmissionSheet';
import { Avatar, dotIcon, personIcon, PriorityIcon, priorityIcon, StagePill, stageIcon } from '../support/shared';
import { iconOf, useProject } from './context';
import { bigTrigger, SettingRow } from './fields';
import { WorkActivity, WorkComposer } from './WorkActivity';
import { WorkRelations } from './WorkLinks';
import { freeKey, repeatDays, scheduleTitle, upcoming } from './recurring';
import { UpcomingDates } from './Upcoming';

/** A state's look: waiting to be picked up, being worked on, or finished. */
const KIND_STYLE = { open: 'bg-zinc-100 text-zinc-700', active: 'bg-sky-50 text-sky-800 ring-1 ring-sky-200', done: 'bg-emerald-100 text-emerald-900' } as const;
const PRIORITY_DOT: Record<WorkPriority, string> = { low: 'bg-zinc-300', normal: 'bg-sky-400', high: 'bg-orange-500', urgent: 'bg-red-600' };

export const StatePill = ({ state }: { state: WorkItemDto['state'] }) => <span className={cx('inline-flex h-[22px] items-center px-2 text-xs font-medium whitespace-nowrap', KIND_STYLE[state.kind])}>{state.label}</span>;
export const PriorityMark = ({ priority }: { priority: WorkPriority }) => (
  <span className="inline-flex items-center gap-1.5 text-xs text-zinc-600" title={`${WORK_PRIORITY_LABEL[priority]} priority`}>
    <span className={cx('size-2 rounded-full', PRIORITY_DOT[priority])} />
    {WORK_PRIORITY_LABEL[priority]}
  </span>
);
/** The words for a deadline: when, and whether it has passed. */
export function Due({ at, late }: { at: string | null; late?: boolean }) {
  if (!at) return <span className="text-xs text-zinc-400">No due date</span>;
  return (
    <span className={cx('inline-flex items-center gap-1 text-xs', late ? 'font-medium text-red-700' : 'text-zinc-600')} title={dateTime(at)}>
      <CalendarClock className="size-3.5" /> {late ? 'Overdue · ' : 'Due '}
      {relTime(at)}
    </span>
  );
}

/** Picks a place or thing by searching for it; with a type, only things of that kind (what a form is filled in for). */
function EntityPick({ value, onChange, type, plain }: { value: { id: string; name: string } | null; onChange(v: { id: string; name: string } | null): void; type?: string | null; /** The name alone, without the pin (a list of properties). */ plain?: boolean }) {
  const { tenantId, project } = useProject();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const hits = useQuery({ queryKey: ['work-places', tenantId, project.key, q, type ?? null], queryFn: () => api.searchPlaces(tenantId, project.key, q, type ?? undefined), enabled: open });
  // The list floats over everything (a window's scrolling body must not cut it off): below the field, or above it
  // when there is no room, and drawn in the window it was opened from so it stays on top.
  const root = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<CSSProperties | null>(null);
  useLayoutEffect(() => {
    if (!open) return setAt(null);
    const place = () => {
      const r = root.current?.getBoundingClientRect();
      if (!r) return;
      const below = window.innerHeight - r.bottom - 12;
      const up = below < 300 && r.top > below;
      setAt({ position: 'fixed', left: r.left, width: r.width, ...(up ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }) });
    };
    place();
    const away = (e: MouseEvent) => !root.current?.contains(e.target as Node) && !panel.current?.contains(e.target as Node) && setOpen(false);
    const moved = (e: Event) => !panel.current?.contains(e.target as Node) && place();
    document.addEventListener('mousedown', away);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', moved, true);
    return () => {
      document.removeEventListener('mousedown', away);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', moved, true);
    };
  }, [open]);
  return (
    <div ref={root} className="relative" onKeyDown={(e) => e.key === 'Escape' && open && (e.stopPropagation(), setOpen(false))}>
      <div className="flex gap-2">
        <button type="button" onClick={() => setOpen(!open)} className="flex h-9 min-w-0 flex-1 items-center gap-2 border border-zinc-300 bg-snow px-3 text-start text-sm hover:border-zinc-500">
          {!plain && <MapPin className="size-4 shrink-0 text-zinc-400" />}
          <span className={cx('min-w-0 flex-1 truncate', !value && 'text-zinc-400')}>{value?.name ?? 'Select entity'}</span>
        </button>
        {value && (
          <button type="button" aria-label="Clear" onClick={() => onChange(null)} className="flex size-9 items-center justify-center border border-zinc-300 bg-snow text-zinc-500 hover:border-zinc-500">
            <X className="size-4" />
          </button>
        )}
      </div>
      {open && at && createPortal(
        <div ref={panel} style={at} className="z-[100] border border-zinc-300 bg-snow shadow-lg" onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), setOpen(false))}>
          <div className="border-b border-zinc-200 p-2">
            <div className="relative">
              <Search className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-zinc-400" />
              <input autoFocus aria-label="Search" placeholder="Search by name or code" value={q} onChange={(e) => setQ(e.target.value)} className="!h-8 w-full !border !border-zinc-300 !bg-snow !ps-8 !pe-2 text-sm focus:!border-accent-600 focus:outline-none" />
            </div>
          </div>
          <ul className="max-h-56 overflow-y-auto py-1">
            {hits.data?.map((h) => (
              <li key={h.id}>
                <button
                  type="button"
                  className="flex w-full items-baseline gap-2 px-3 py-1.5 text-start text-sm hover:bg-zinc-50"
                  onClick={() => {
                    onChange({ id: h.id, name: h.name });
                    setOpen(false);
                    setQ('');
                  }}
                >
                  <span className="truncate">{h.name}</span>
                  <span className="ms-auto shrink-0 text-xs text-zinc-500">{h.type.name}</span>
                </button>
              </li>
            ))}
            {hits.data && !hits.data.length && <li className="px-3 py-2 text-xs text-zinc-500">No matches.</li>}
          </ul>
        </div>,
        root.current?.closest('dialog') ?? root.current?.closest<HTMLElement>('[role="dialog"]') ?? document.body,
      )}
    </div>
  );
}

/** People who can be given work here. */
export function useAssignees() {
  const { tenantId, project } = useProject();
  const members = useQuery({ queryKey: ['project-members', tenantId, project.key], queryFn: () => api.projectMembers(tenantId, project.key) });
  return useMemo(() => (members.data ?? []).map((m) => ({ value: m.userId, label: m.name ?? m.email ?? 'Someone', description: m.email ?? undefined })), [members.data]);
}

const REPEATS: WorkRepeat[] = [
  { every: 1, unit: 'day' },
  { every: 1, unit: 'week' },
  { every: 2, unit: 'week' },
  { every: 1, unit: 'month' },
  { every: 3, unit: 'month' },
  { every: 6, unit: 'month' },
  { every: 1, unit: 'year' },
];
export const repeatText = (r: WorkRepeat) => (r.every === 1 ? `Every ${r.unit}` : `Every ${r.every} ${r.unit}s`);

const UNIT_LABEL: Record<WorkRepeat['unit'], string> = { day: 'days', week: 'weeks', month: 'months', year: 'years' };

/** How often a task comes round again: a usual rhythm, or one typed in. */
function RepeatPick({ value, onChange, row }: { value: WorkRepeat | null; onChange(v: WorkRepeat | null): void; /** Drawn as a property, with no box. */ row?: boolean }) {
  const usual = !!value && REPEATS.some((r) => repeatText(r) === repeatText(value));
  const [picked, setPicked] = useState(false);
  const custom = !!value && (picked || !usual);
  // Typed as text, and taken on leaving the box, so a half-typed number is never saved.
  const [every, setEvery] = useState<string | null>(null);
  const commit = () => {
    const n = Math.floor(Number(every));
    if (value && every !== null && n >= 1 && n <= 365) onChange({ ...value, every: n });
    setEvery(null);
  };
  return (
    <div className="space-y-2">
      <Listbox
        label="Repeat"
        dense={row}
        trigger={row ? { className: PROP, children: value ? <span className="truncate">{repeatText(value)}</span> : <span className="text-zinc-500">Does not repeat</span> } : undefined}
        value={!value ? 'never' : custom ? 'custom' : repeatText(value)}
        options={[{ value: 'never', label: 'Does not repeat' }, ...REPEATS.map((r) => ({ value: repeatText(r), label: repeatText(r), icon: Repeat })), { value: 'custom', label: 'Custom…', icon: PenLine }]}
        onChange={(v) => {
          setPicked(v === 'custom');
          setEvery(null);
          if (v === 'custom') return void (value ?? onChange({ every: 2, unit: 'day' }));
          onChange(REPEATS.find((r) => repeatText(r) === v) ?? null);
        }}
      />
      {custom && value && (
        <div className="grid grid-cols-[6rem_minmax(0,1fr)] gap-2">
          <Input type="number" min={1} max={365} aria-label="Repeat every" value={every ?? String(value.every)} onChange={(e) => setEvery(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} />
          <Listbox label="Unit" value={value.unit} options={(['day', 'week', 'month', 'year'] as const).map((u) => ({ value: u, label: UNIT_LABEL[u] }))} onChange={(unit) => onChange({ ...value, unit })} />
        </div>
      )}
    </div>
  );
}

/** The form a task asks for, if it is one that is done by filling something in. */
export function TaskFormPick({ value, onChange, required }: { value: string | null; onChange(key: string | null, name: string, subjectType: string | null): void; /** A form submission task: a form has to be picked. */ required?: boolean }) {
  const { tenantId, project } = useProject();
  const forms = useQuery({ queryKey: ['forms', tenantId, project.key], queryFn: () => api.forms(tenantId, project.key) });
  // Only a published form can be filled in; the one already chosen stays on the list.
  const choices = (forms.data ?? []).filter((f) => f.currentVersion !== null || f.key === value);
  const about = (f: (typeof choices)[number]) => ({ label: f.name, description: f.description || 'No description', icon: iconOf(f.draft.icon ?? 'clipboard') });
  const none = { label: 'No form', description: 'Completed by hand', icon: CircleSlash };
  const found = choices.find((f) => f.key === value);
  const chosen = found ? about(found) : required ? { label: 'Choose a form', description: 'Sending it completes the task', icon: ClipboardList } : none;
  return (
    <Listbox
      label="Form"
      searchable
      value={value ?? '__none'}
      options={[...(required ? [] : [{ value: '__none', ...none }]), ...choices.map((f) => ({ value: f.key, ...about(f) }))]}
      onChange={(v) => {
        const f = choices.find((x) => x.key === v);
        onChange(v === '__none' ? null : v, f?.name ?? '', f?.subjectType?.key ?? null);
      }}
      trigger={bigTrigger(chosen.icon, chosen.label, chosen.description)}
    />
  );
}

/** Controls in a list of details look like text until pointed at. */
const QUIET = '[&_button]:px-2 [&_input]:px-2 [&_button]:h-8 [&_button]:border-transparent [&_button]:bg-transparent [&_button]:shadow-none [&_button:hover]:bg-zinc-100 [&_input]:h-8 [&_input]:border-transparent [&_input]:bg-transparent [&_input]:shadow-none [&_input:hover]:bg-zinc-100';

/** A property's value: its icon and words, with no box, as the help desk shows them. */
const PROP = 'flex h-8 w-full items-center gap-2.5 px-2 text-start text-sm hover:bg-zinc-100 disabled:cursor-default disabled:hover:bg-transparent aria-expanded:bg-zinc-100';

/** One property of a task: its name at the start, its value after. */
/** A property shown, not offered (the locked task). */
const Fixed = ({ children }: { children: ReactNode }) => <span className="flex min-h-8 items-center gap-2.5 px-2 text-sm">{children}</span>;
const dateOnlyText = (iso: string) => new Date(iso).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const timeText = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', hour12: true, timeZoneName: 'short' });
const Prop = ({ icon: I, label, children }: { icon: ComponentType<{ className?: string }>; label: string; children: ReactNode }) => (
  <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-2 px-1 py-0.5">
    <span className="flex items-center gap-2 text-sm text-zinc-500">
      <I className="size-4 text-zinc-400" /> {label}
    </span>
    <div className="min-w-0">{children}</div>
  </div>
);

/** One piece of work, in full: its details, what has happened, and a place to answer. */
/** Cancelling a repeating task: this round only (the next is still added), or the whole series. */
function StopSeries({ w, onPick, onClose }: { w: WorkDetailDto; onPick(all: boolean): void; onClose(): void }) {
  const now = new Date();
  const next = w.dueAt && w.repeat ? upcoming(new Date(w.dueAt), w.repeat, w.repeat.until).slice(1).find((d) => d > now) : undefined;
  const choice = (all: boolean, I: ComponentType<{ className?: string }>, title: string, note: string) => (
    <button type="button" onClick={() => onPick(all)} className="flex w-full items-start gap-3 border border-zinc-200 p-3 text-start hover:border-accent-600 hover:bg-accent-50/50">
      <I className="mt-0.5 size-5 shrink-0 text-zinc-500" />
      <span>
        <span className="block text-sm font-medium">{title}</span>
        <span className="block text-xs text-zinc-500">{note}</span>
      </span>
    </button>
  );
  return (
    <Dialog open onClose={onClose} title="Cancel a repeating task" description={`${w.ref} repeats ${repeatText(w.repeat!).toLowerCase()}.`} footer={<Button variant="secondary" onClick={onClose}>Back</Button>}>
      <div className="space-y-2">
        {choice(false, SkipForward, 'Only this one', next ? `The next one is still added, due ${next.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}.` : 'The next one is still added.')}
        {choice(true, CalendarX, 'This and all future ones', 'No more are added: the task stops repeating.')}
      </div>
    </Dialog>
  );
}

/**
 * One task, in a window over the page. `locked` is the assignee's view (My tasks): how the task is set up (its name,
 * details, dates, repeat, entity, links) is shown, not offered, as that is managed in the project; status, assignee,
 * priority, the form and comments stay editable.
 */
export function WorkSheet({ id, types, onClose, locked, brand, onOpen }: { id: string; types: WorkTypeDto[]; onClose(): void; locked?: boolean; brand?: CSSProperties; onOpen?(id: string): void }) {
  const { tenantId, project, base, can } = useProject();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const assignees = useAssignees();
  const key = ['work-item', tenantId, project.key, id];
  const item = useQuery({ queryKey: key, queryFn: () => api.workItem(tenantId, project.key, id) });
  const forms = useQuery({ queryKey: ['forms', tenantId, project.key], queryFn: () => api.forms(tenantId, project.key) });
  const [title, setTitle] = useState<string | null>(null);
  const [details, setDetails] = useState<string | null>(null);
  const [submission, setSubmission] = useState<string | null>(null);
  // Cancelling a repeating task asks first: this round only, or the whole series (the status it is going to).
  const [stopping, setStopping] = useState<string | null>(null);
  const done = (d: WorkDetailDto) => {
    qc.setQueryData(key, d);
    void qc.invalidateQueries({ queryKey: ['work', tenantId, project.key] });
    void qc.invalidateQueries({ queryKey: ['my-work', tenantId] });
  };
  const change = useMutation({ mutationFn: (patch: Parameters<typeof api.updateWork>[3]) => api.updateWork(tenantId, project.key, id, patch), onSuccess: done, onError: (e) => toast(e instanceof Error ? e.message : 'It could not be changed') });
  useEffect(() => {
    // Escape closes what is on top: the submission, when it is open over the task.
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && !submission && !stopping && onClose();
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [onClose, submission, stopping]);
  const w = item.data;
  const type = types.find((t) => t.key === w?.type.key);
  const manager = can('manager');
  const me = useMe();
  // The server's rule: a task is finished by whoever has it or asked for it, anyone while it is nobody's, or a manager.
  const mayFinish = manager || !w?.assignee || w.assignee.id === me.id || w.requester.id === me.id;
  // Completed, for a task with a form, comes only from sending it (Cancelled is still there).
  const byForm = (s: { key: string; kind: string }) => !!w?.form && s.kind === 'done' && s.key !== 'cancelled' && s.key !== w.state.key;
  const moveTo = (kind: 'open' | 'done') => {
    const to = type?.states.find((s) => s.kind === kind);
    if (!to) return;
    // Nobody's task becomes theirs when they finish it, as with a form.
    const others = !manager && w?.requester.id !== me.id;
    change.mutate({ state: to.key, ...(others && !w?.assignee && { assigneeId: me.id }) });
  };
  // Drawn on the page body, outside the project: it takes the project's colour, and so do the pop-ups opened from it.
  const look = brand ?? projectBrand();
  return createPortal(
    <div className={cx('fixed inset-0 z-50 flex items-center justify-center sm:p-4', look && 'brand-scope')} role="dialog" aria-modal aria-label="Task" style={look}>
      <button type="button" aria-label="Close" className="absolute inset-0 bg-black/30" onClick={onClose} />
      <div className="relative flex h-full w-full max-w-6xl flex-col border-zinc-300 bg-snow shadow-2xl sm:max-h-[min(56rem,100%)] sm:border">
        {item.isPending ? (
          <Loading />
        ) : item.isError || !w ? (
          <div className="p-6">
            <ErrorNotice error={item.error} />
          </div>
        ) : (
          <>
            <header className="flex items-center gap-3 border-b border-zinc-200 px-5 py-3 lg:px-6">
              <span className="flex size-7 shrink-0 items-center justify-center text-white" style={{ background: w.type.color }}>
                {(() => {
                  const I = iconOf(w.type.icon);
                  return <I className="size-4" />;
                })()}
              </span>
              <div className="min-w-0 flex-1 truncate text-sm">
                <b className="font-mono font-semibold">{w.ref}</b>
                <span className="text-zinc-500">{[w.type.name, w.entity?.name].filter(Boolean).map((x) => ` · ${x}`).join('')}</span>
              </div>
              <button type="button" aria-label="Close" onClick={onClose} className="p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-ink">
                <X className="size-5" />
              </button>
            </header>
            {/* As the help desk has it: the task and what has happened on the left, its properties down the side. */}
            <div className="min-h-0 flex-1 overflow-y-auto flex flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_24rem] lg:overflow-hidden">
              <div className="min-w-0 space-y-5 p-5 lg:overflow-y-auto lg:p-6">
                {locked ? (
                  <div>
                    <h2 className="text-xl font-semibold tracking-tight">{w.title}</h2>
                    {w.description && <p className="mt-2 text-sm whitespace-pre-wrap text-zinc-700">{w.description}</p>}
                  </div>
                ) : (
                <div className="space-y-4">
                  <div>
                    <label htmlFor="task-name" className="mb-1 block text-xs font-medium text-zinc-600">
                      Task name
                    </label>
                    <input
                      id="task-name"
                      maxLength={200}
                      value={title ?? w.title}
                      onChange={(e) => setTitle(e.target.value)}
                      onBlur={() => {
                        if (title !== null && title.trim() && title.trim() !== w.title) change.mutate({ title: title.trim() });
                        setTitle(null);
                      }}
                      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                      className="w-full border border-zinc-200 bg-snow px-3 py-1.5 text-xl font-semibold tracking-tight hover:border-zinc-400 focus:border-accent-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="task-details" className="mb-1 block text-xs font-medium text-zinc-600">
                      Details
                    </label>
                    <Textarea
                      id="task-details"
                      placeholder="Anything they need to know"
                      maxLength={8000}
                      rows={3}
                      value={details ?? w.description}
                      onChange={(e) => setDetails(e.target.value)}
                      onBlur={() => {
                        if (details !== null && details.trim() !== w.description) change.mutate({ description: details.trim() });
                        setDetails(null);
                      }}
                      className="!min-h-20"
                    />
                  </div>
                </div>
                )}
              {/* The form and the button that fills it in, together. */}
              {/* The form is chosen when the task is made, and stays: it is shown, not offered. */}
              {(w.form || w.resultSubmissionId) && (
                <div className="border border-zinc-200 bg-accent-50/50">
                  {(() => {
                    const f = forms.data?.find((x) => x.key === w.form?.key);
                    const I = f ? iconOf(f.draft.icon ?? 'clipboard') : ClipboardList;
                    return (
                      <div className="flex items-center gap-3 px-4 py-3" title="The form is set when the task is made">
                        <I className="size-5 shrink-0 text-zinc-500" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{w.form?.name ?? 'Form'}</span>
                          {f?.description && <span className="block text-xs text-zinc-500">{f.description}</span>}
                        </span>
                        <Lock className="size-4 shrink-0 text-zinc-400" aria-label="Cannot be changed" />
                      </div>
                    );
                  })()}
                  {(w.form || w.resultSubmissionId) && (
                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-200 px-4 py-2.5">
                      <span className="text-xs text-zinc-600">{w.resultSubmissionId ? 'Filled in' : w.state.kind === 'done' ? 'Finished without it' : mayFinish ? 'Sending it completes this task' : 'To be filled in by whoever has this task'}</span>
                      {w.resultSubmissionId ? (
                        <Button size="sm" variant="secondary" icon={Eye} onClick={() => setSubmission(w.resultSubmissionId)}>
                          View answers
                        </Button>
                      ) : (
                        w.form &&
                        w.state.kind !== 'done' &&
                        mayFinish && (
                          <Button icon={PenLine} onClick={() => void navigate({ to: `${base}/forms/${w.form!.key}/fill`, search: { task: w.id, ...(w.entity && w.entity.type === w.form!.subjectType && { entity: w.entity.id }) } as never })}>
                            Fill in form
                          </Button>
                        )
                      )}
                    </div>
                  )}
                </div>
              )}
              {/* A form that is still to be filled in has its own button, which completes the task. */}
              {mayFinish && (w.state.kind === 'done' || !w.form) && (
                <div>
                  {w.state.kind === 'done' ? (
                    <Button variant="secondary" icon={RotateCcw} loading={change.isPending} onClick={() => moveTo('open')}>
                      Reopen
                    </Button>
                  ) : (
                    <Button icon={Check} loading={change.isPending} onClick={() => moveTo('done')}>
                      Mark as completed
                    </Button>
                  )}
                </div>
              )}
              {w.submissionId && (
                <div>
                  <button type="button" onClick={() => setSubmission(w.submissionId)} className="inline-flex items-center gap-1.5 text-sm font-medium text-accent-700 hover:underline">
                    <ClipboardList className="size-4" /> View the form submission it came from
                  </button>
                </div>
              )}
              {(w.respondBy || w.resolveBy || w.breached) && (
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-zinc-600">
                  {w.respondBy && (
                    <span className={cx(!w.firstResponseAt && new Date(w.respondBy) < new Date() && 'font-medium text-red-700')}>
                      <Clock className="me-1 inline size-3.5" />
                      {w.firstResponseAt ? 'Answered' : 'Answer by'} {dateTime(w.firstResponseAt ?? w.respondBy)}
                    </span>
                  )}
                  {w.resolveBy && (
                    <span className={cx(!w.resolvedAt && new Date(w.resolveBy) < new Date() && 'font-medium text-red-700')}>
                      <Check className="me-1 inline size-3.5" />
                      {w.resolvedAt ? 'Finished' : 'Finish by'} {dateTime(w.resolvedAt ?? w.resolveBy)}
                    </span>
                  )}
                  {w.breached && (
                    <span className="inline-flex items-center gap-1 font-medium text-red-700">
                      <AlertTriangle className="size-3.5" /> Over its time limit
                    </span>
                  )}
                </div>
              )}
                <section className="space-y-3 border-t border-zinc-200 pt-5">
                  <h3 className="text-sm font-semibold">Activity</h3>
                  <WorkActivity w={w} type={type} onChange={done} />
                  <WorkComposer w={w} onChange={done} />
                </section>
              </div>
              <aside className="order-first border-b border-zinc-200 bg-zinc-50/60 p-4 lg:order-none lg:overflow-y-auto lg:border-b-0 lg:border-s">
              <section>
                <h3 className="mb-1 px-1 text-sm font-medium text-zinc-500">Properties</h3>
                <Prop icon={CircleDashed} label="Status">
                  <Listbox
                    dense
                    label="Status"
                    value={w.state.key}
                    trigger={{ className: PROP, children: <>{(() => {
                          const S = stageIcon(w.state.kind, w.state.key, (w.state as { icon?: string }).icon, (w.state as { color?: string }).color);
                          return <S className="size-4" />;
                        })()}<span className="truncate">{w.state.label}</span></> }}
                    options={(type?.states ?? [w.state]).map((s) => ({
                      value: s.key,
                      label: s.label,
                      icon: stageIcon(s.kind, s.key, s.icon, s.color),
                      ...(byForm(s) && { disabled: true, description: 'By sending the form' }),
                    }))}
                    onChange={(state) => {
                      const to = type?.states.find((s) => s.key === state);
                      const cancels = to?.kind === 'done' && (to.key === 'cancelled' || to.icon === 'cross');
                      if (cancels && w.repeat && w.state.kind !== 'done') setStopping(state);
                      else change.mutate({ state });
                    }}
                  />
                </Prop>
                <Prop icon={UserRound} label="Assignee">
                  <Listbox
                    dense
                    searchable
                    label="Assignee"
                    value={w.assignee?.id ?? '__none'}
                    disabled={!manager}
                    trigger={{
                      className: PROP,
                      children: w.assignee ? (
                        <>
                          <Avatar name={w.assignee.name} size={20} /> <span className="truncate">{w.assignee.name}</span>
                        </>
                      ) : (
                        <>
                          <span className="flex size-5 items-center justify-center rounded-full border border-dashed border-zinc-400">
                            <UserRound className="size-3 text-zinc-400" />
                          </span>
                          <span className="text-zinc-500">Unassigned</span>
                        </>
                      ),
                    }}
                    options={[{ value: '__none', label: 'Unassigned', icon: CircleDot }, ...assignees.map((a) => ({ ...a, icon: personIcon(a.label) }))]}
                    onChange={(v) => change.mutate({ assigneeId: v === '__none' ? null : v })}
                  />
                </Prop>
                <Prop icon={Flag} label="Priority">
                  <Listbox
                    dense
                    label="Priority"
                    value={w.priority}
                    trigger={{ className: PROP, children: <><PriorityIcon priority={w.priority} /> {WORK_PRIORITY_LABEL[w.priority]}</> }}
                    options={[...WORK_PRIORITIES].reverse().map((p) => ({ value: p, label: WORK_PRIORITY_LABEL[p], icon: priorityIcon(p) }))}
                    onChange={(priority) => change.mutate({ priority })}
                  />
                </Prop>
                <Prop icon={CalendarClock} label="Due date">
                  {locked ? <Fixed>{w.dueAt ? dateOnlyText(w.dueAt) : <span className="text-zinc-400">None</span>}</Fixed> : <div className={QUIET}>
                    <DatePicker
                      plain
                      aria-label="Due date"
                      value={w.dueAt ? toLocalWall(w.dueAt).slice(0, 10) : ''}
                      onChange={(d) => change.mutate({ dueAt: d ? new Date(`${d}T${w.dueAt ? toLocalWall(w.dueAt).slice(11) : '00:00'}`).toISOString() : null })}
                    />
                  </div>}
                </Prop>
                {(!locked || w.dueAt) && <Prop icon={Clock} label="Due time">
                  {locked ? <Fixed>{timeText(w.dueAt!)}</Fixed> : <div className={QUIET}>
                    <TimePicker
                      aria-label="Due time"
                      disabled={!w.dueAt}
                      value={w.dueAt ? toLocalWall(w.dueAt).slice(11) : ''}
                      onChange={(t) => w.dueAt && change.mutate({ dueAt: new Date(`${toLocalWall(w.dueAt).slice(0, 10)}T${t || '00:00'}`).toISOString() })}
                    />
                  </div>}
                </Prop>}
                {(locked ? !!w.repeat : w.state.kind !== 'done' || w.repeat) && (
                  <Prop icon={Repeat} label="Repeat">
                    {locked || w.state.kind === 'done' ? <span className="flex h-8 items-center px-2 text-sm">{repeatText(w.repeat!)}</span> : <RepeatPick row value={w.repeat} onChange={(repeat) => change.mutate({ repeat: repeat && { ...repeat, until: w.repeat?.until ?? null } })} />}
                  </Prop>
                )}
                {w.repeat && w.state.kind !== 'done' && (
                  <Prop icon={CalendarX} label="Until">
                    {locked ? <Fixed>{w.repeat.until ? dateOnlyText(`${w.repeat.until}T12:00:00`) : <span className="text-zinc-400">No end date</span>}</Fixed> : <div className={QUIET}>
                      <DatePicker plain aria-label="Until" placeholder="Select end date" min={w.dueAt ? toLocalWall(w.dueAt).slice(0, 10) : undefined} value={w.repeat.until ?? ''} onChange={(d) => change.mutate({ repeat: { ...w.repeat!, until: d || null } })} />
                    </div>}
                  </Prop>
                )}
                {(!locked || w.entity) && <Prop icon={MapPin} label="Entity">
                  {locked ? <Fixed>{w.entity?.name}</Fixed> : <div className={QUIET}>
                    <EntityPick plain type={w.form?.subjectType} value={w.entity ? { id: w.entity.id, name: w.entity.name } : null} onChange={(e) => change.mutate({ entityId: e?.id ?? null })} />
                  </div>}
                </Prop>}
              </section>
                {w.repeat && w.state.kind !== 'done' && w.dueAt && (
                  <section className="mt-6 border-t border-zinc-200 px-1 pt-4">
                    <h3 className="mb-1 text-sm font-medium text-zinc-500">Upcoming</h3>
                    <UpcomingDates dates={upcoming(new Date(w.dueAt), w.repeat, w.repeat.until)} until={w.repeat.until} />
                  </section>
                )}
                <div className="mt-6 border-t border-zinc-200 pt-4">
                  <WorkRelations w={w} onChange={done} locked={locked} onOpen={onOpen} />
                </div>
              </aside>
            </div>
          </>
        )}
      </div>
      {submission && <SubmissionSheet tenantId={tenantId} project={project.key} id={submission} onClose={() => setSubmission(null)} />}
      {stopping && w?.repeat && (
        <StopSeries
          w={w}
          onPick={(all) => {
            change.mutate({ state: stopping, ...(all && { repeat: null }) });
            setStopping(null);
          }}
          onClose={() => setStopping(null)}
        />
      )}
    </div>,
    document.body,
  );
}

/** An instant as the `YYYY-MM-DDTHH:MM` the date picker reads, in the viewer's own zone. */
const toLocalWall = (iso: string) => {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

/** Adds a task. A name is enough; everything else is optional. */
function NewWork({ types, onClose, onMade }: { types: WorkTypeDto[]; onClose(): void; onMade(id: string): void }) {
  const { tenantId, project, base, can } = useProject();
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const assignees = useAssignees();
  // The built-in type comes first.
  const [typeKey, setTypeKey] = useState(types[0]?.key ?? BUILT_IN_WORK_TYPE.key);
  const [title, setTitle] = useState('');
  const [picked, setPicked] = useState<{ key: string | null; type: string | null }>({ key: null, type: null });
  // Only a form submission is done by filling in a form.
  const forForms = types.find((t) => t.key === typeKey)?.builtIn ?? true;
  const form = forForms ? picked.key : null;
  const [assignee, setAssignee] = useState<string | null>(null);
  const [due, setDue] = useState('');
  const [repeat, setRepeat] = useState<WorkRepeat | null>(null);
  // A repeating task can be one task, or one for every thing of an entity type ('' is one task).
  const [every, setEvery] = useState('');
  const [early, setEarly] = useState('7');
  const [meterAttribute, setMeterAttribute] = useState('');
  const [meterEvery, setMeterEvery] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<WorkPriority>('normal');
  const [about, setAbout] = useState<{ id: string; name: string } | null>(null);
  const entityTypes = useQuery({ queryKey: ['types', tenantId, project.key], queryFn: () => api.types(tenantId, project.key), enabled: can('manager') });
  const each = repeat ? entityTypes.data?.find((t) => t.key === every) : undefined;
  const numeric = (each?.attributes ?? []).filter((a) => a.type === 'number' || a.type === 'integer');
  const make = useMutation({
    mutationFn: async () => {
      const shared = { type: typeKey, form, description, priority, assigneeId: assignee };
      if (!each || !repeat) return (await api.createWork(tenantId, project.key, { ...shared, title, repeat, entityId: about?.id ?? null, dueAt: due ? new Date(due).toISOString() : null })).id;
      const days = repeatDays(repeat);
      const byUse = meterAttribute && Number(meterEvery) > 0;
      const rules = await qc.fetchQuery({ queryKey: ['work-schedules', tenantId, project.key], queryFn: () => api.workSchedules(tenantId, project.key) });
      const list = await api.saveWorkSchedule(tenantId, project.key, {
        ...shared,
        key: freeKey(`${title} ${each.key}`, rules),
        name: title.trim().slice(0, 80),
        title: scheduleTitle(title),
        entityId: null,
        entityType: each.key,
        everyDays: days,
        endsOn: repeat.until ?? null,
        meterAttribute: byUse ? meterAttribute : null,
        meterEvery: byUse ? Number(meterEvery) : null,
        // Never as long as the round itself, or two would be open at once.
        leadDays: Math.max(0, Math.min(Number(early) || 0, days - 1, 365)),
        active: true,
      });
      qc.setQueryData(['work-schedules', tenantId, project.key], list);
      return null;
    },
    onSuccess: (id) => {
      void qc.invalidateQueries({ queryKey: ['work', tenantId, project.key] });
      if (id) return onMade(id);
      // These tasks are added as they fall due, so what was made is the rule for them.
      toast('Recurring task added');
      onClose();
      void navigate({ to: `${base}/work-schedules` });
    },
  });
  return (
    <Dialog
      open
      wide
      onClose={onClose}
      title="New task"
      description="Give it a name. Everything else is optional."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button icon={Plus} loading={make.isPending} disabled={!title.trim() || !typeKey || (forForms && !form)} onClick={() => make.mutate()}>
            Create
          </Button>
        </>
      }
    >
      <div className="@container space-y-5">
        <ErrorNotice error={make.error} />
        <SettingRow title="Task name" required>
          <Input icon={PenLine} autoFocus aria-label="Task name" value={title} maxLength={each ? 180 : 200} placeholder="e.g. Check the cold store" onChange={(e) => setTitle(e.target.value)} />
        </SettingRow>
        {types.length > 1 && (
          <SettingRow title="Type" help="What kind of task it is">
            <Listbox label="Type" value={typeKey} options={types.map((t) => ({ value: t.key, label: t.name, description: t.description || undefined, icon: dotIcon(t.color) }))} onChange={setTypeKey} />
          </SettingRow>
        )}
        {forForms && (
          <SettingRow title="Form" help="Sending it completes the task" required>
            <TaskFormPick
              required
              value={form}
              onChange={(key, _name, type) => {
                setPicked({ key, type });
                // What it is about has to be something the form can be filled in for.
                if (type) setAbout(null);
              }}
            />
          </SettingRow>
        )}
        {can('manager') && (
          <SettingRow title="Assign to" help="They get an email">
            <Listbox label="Assign to" searchable value={assignee ?? '__none'} options={[{ value: '__none', label: 'Nobody yet' }, ...assignees]} onChange={(v) => setAssignee(v === '__none' ? null : v)} />
          </SettingRow>
        )}
        {!each && (
          <SettingRow title="Due" help={repeat ? 'When the first one is due' : 'Flagged as overdue after this'}>
            <DateTimePicker value={due} onChange={setDue} />
          </SettingRow>
        )}
        <SettingRow title="Repeat" help={each && repeat && (repeat.unit === 'month' || repeat.unit === 'year') ? `Counted as every ${repeatDays(repeat)} days` : 'For a task that comes back'}>
          <RepeatPick value={repeat} onChange={(r) => setRepeat(r && { ...r, until: repeat?.until ?? null })} />
        </SettingRow>
        {repeat && (
          <SettingRow title="Until" help="The last day one can fall on. Leave it empty to keep repeating">
            <DatePicker aria-label="Until" placeholder="Select end date" min={due ? due.slice(0, 10) : undefined} value={repeat.until ?? ''} onChange={(d) => setRepeat({ ...repeat, until: d || null })} />
          </SettingRow>
        )}
        {repeat && !!entityTypes.data?.length && (
          <SettingRow title="How many?" help={each ? 'Each gets its own task, named after it, as it falls due' : 'The next one is added when this one is done'}>
            <Listbox label="How many?" value={each?.key ?? ''} options={[{ value: '', label: 'Just one task' }, ...entityTypes.data.map((t) => ({ value: t.key, label: `One for every ${t.name.toLowerCase()}` }))]} onChange={(v) => (setEvery(v), setMeterAttribute(''))} />
          </SettingRow>
        )}
        <SettingRow title="Details" help="Anything else they need to know">
          <Textarea aria-label="Details" value={description} onChange={(e) => setDescription(e.target.value)} className="min-h-20" />
        </SettingRow>
        <SettingRow title="Priority" help="How pressing it is">
          <Listbox label="Priority" value={priority} options={WORK_PRIORITIES.map((p) => ({ value: p, label: WORK_PRIORITY_LABEL[p], icon: priorityIcon(p) }))} onChange={(v) => setPriority(v as WorkPriority)} />
        </SettingRow>
        {!each && (
          <SettingRow title="Entity" help="The place or thing it is for">
            <EntityPick type={forForms ? picked.type : null} value={about} onChange={setAbout} />
          </SettingRow>
        )}
        {each && (
          <SettingRow title="Add it early" help="Days before it is due">
            <Input type="number" min={0} max={365} aria-label="Add it early, in days" value={early} onChange={(e) => setEarly(e.target.value)} />
          </SettingRow>
        )}
        {each && numeric.length > 0 && (
          <SettingRow title="Or by use" help="When a number has gone up this much">
            <div className="grid grid-cols-2 gap-3">
              <Listbox label="Or by use" value={meterAttribute} onChange={setMeterAttribute} options={[{ value: '', label: 'None' }, ...numeric.map((a) => ({ value: a.key, label: a.label }))]} />
              <Input type="number" min={1} aria-label="Every, by use" placeholder="e.g. 10000" disabled={!meterAttribute} value={meterEvery} onChange={(e) => setMeterEvery(e.target.value)} />
            </div>
          </SettingRow>
        )}
      </div>
    </Dialog>
  );
}

/** The list's columns, shared by its heading and its rows. */
const COLUMNS = 'grid grid-cols-[auto_auto_minmax(0,1fr)_auto] items-center gap-x-3 ps-4 pe-6';
const SORTS = [
  { value: 'updated', label: 'Latest activity', icon: ArrowDownUp },
  { value: 'due', label: 'Due soonest', icon: ArrowDownUp },
  { value: 'priority', label: 'Most urgent', icon: ArrowDownUp },
  { value: 'created', label: 'Newest', icon: ArrowDownUp },
] as const;

/** Tasks (called work in the code): visits, checks, repairs and other jobs for this project. */
export function WorkTab() {
  const { tenantId, project, base } = useProject();
  const navigate = useNavigate();
  const search = useSearch({ strict: false }) as { item?: string };
  const [q, setQ] = useState('');
  // The tab says which part of the list (not finished, finished, everything); the filters narrow it.
  const [tab, setTab] = useState<'open' | 'done' | 'all'>('open');
  const [filters, setFilters] = useState<FilterValue>({});
  const [sort, setSort] = useState<(typeof SORTS)[number]['value']>('updated');
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const assignees = useAssignees();
  const types = useQuery({ queryKey: ['work-types', tenantId, project.key], queryFn: () => api.workTypes(tenantId, project.key) });
  const categories = useMemo<FilterCategory[]>(() => {
    const all = types.data ?? [];
    // Types may share a state; it is offered once, and only when the tab can show it.
    const states = [...new Map(all.flatMap((t) => t.states).map((s) => [s.key, s])).values()].filter((s) => tab === 'all' || (s.kind === 'done') === (tab === 'done'));
    return [
      { id: 'priority', label: 'Priority', icon: Flag, options: [...WORK_PRIORITIES].reverse().map((p) => ({ value: p, label: WORK_PRIORITY_LABEL[p], icon: priorityIcon(p) })) },
      { id: 'stage', label: 'Status', icon: CircleDashed, options: states.map((s) => ({ value: s.key, label: s.label, icon: stageIcon(s.kind, s.key, s.icon, s.color) })) },
      {
        id: 'assignee',
        label: 'Assignee',
        icon: UserRound,
        options: [{ value: 'me', label: 'Me', icon: UserRound }, { value: 'none', label: 'Unassigned', icon: CircleDot }, ...assignees.map((a) => ({ value: a.value, label: a.label, icon: personIcon(a.label) }))],
      },
      ...(all.length > 1 ? [{ id: 'type', label: 'Type', icon: Shapes, options: all.map((t) => ({ value: t.key, label: t.name, icon: dotIcon(t.color) })) }] : []),
      ...(tab === 'done' ? [] : [{ id: 'due', label: 'Due date', icon: CalendarClock, options: [{ value: 'overdue', label: 'Overdue', icon: AlertTriangle }] }]),
    ];
  }, [types.data, assignees, tab]);
  const { due, ...lists } = filters;
  const query = {
    ...(tab !== 'all' && { state: tab }),
    ...Object.fromEntries(Object.entries(lists).filter(([, v]) => v.length).map(([k, v]) => [k, v.join(',')])),
    ...(due?.length && { overdue: true }),
    ...(q.trim() && { q: q.trim() }),
    sort,
    page,
    pageSize: 25,
  };
  const list = useQuery({ queryKey: ['work', tenantId, project.key, query], queryFn: () => api.work(tenantId, project.key, query as never), placeholderData: (p) => p, });
  useEffect(() => setPage(1), [tab, filters, q, sort]);
  const open = (id: string | null) => void navigate({ to: `${base}/work`, search: (id ? { item: id } : {}) as never, replace: true });
  const filtered = !!q.trim() || Object.values(filters).some((v) => v.length);

  if (types.isPending) return <Loading />;
  if (types.isError) return <ErrorNotice error={types.error} />;
  const items = list.data?.items ?? [];
  return (
    <div className="space-y-4">
      <SectionHead
        title="Tasks"
        description="What needs doing, who has it and when it is due."
        actions={
          <Button icon={Plus} onClick={() => setCreating(true)}>
            New task
          </Button>
        }
      />
      <Tabs
        value={tab}
        onChange={(t) => {
          setTab(t);
          // What is finished is never overdue, and the statuses on offer change with the tab.
          setFilters({ ...filters, stage: [], ...(t === 'done' && { due: [] }) });
        }}
        tabs={[
          { id: 'open', label: 'Open', icon: CircleDot },
          { id: 'done', label: 'Closed', icon: CheckCircle2 },
          { id: 'all', label: 'All', icon: ListChecks },
        ]}
      />
      <div className="flex flex-wrap items-center gap-1.5">
        <div className="w-64 max-w-full">
          <Input icon={Search} aria-label="Search tasks" placeholder="Search by title or number" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <FilterMenu categories={categories} value={filters} onChange={setFilters} />
        {filtered && (
          <button type="button" onClick={() => (setQ(''), setFilters({}))} className="inline-flex h-9 items-center gap-1 text-xs text-zinc-500 hover:text-ink">
            <X className="size-3.5" /> Clear
          </button>
        )}
        <Listbox align="end" label="Sort by" className="ms-auto w-44" value={sort} options={SORTS.map((s) => ({ ...s }))} onChange={(v) => setSort(v as typeof sort)} />
      </div>
      <ErrorNotice error={list.error} />
      <div className="border border-zinc-200 bg-snow">
        {list.isPending ? (
          <Loading />
        ) : (
          <>
            <div className={cx(COLUMNS, 'border-b border-zinc-200 bg-zinc-50 py-1.5 text-xs font-medium text-zinc-500')}>
              <span className="w-4" />
              <span className="w-16">ID</span>
              <span>Title</span>
              <span className="flex items-center justify-end gap-3">
                <span className="hidden w-32 md:block">Due</span>
                <span className="hidden w-40 sm:block">Status</span>
                <span className="w-[22px] text-center" title="Assignee">
                  To
                </span>
              </span>
            </div>
            {!items.length && !list.isError && (
              <Empty icon={filtered ? Search : CheckCircle2} title={filtered ? 'Nothing matches' : tab === 'done' ? 'Nothing closed yet' : 'Nothing to do'}>
                {filtered ? 'Try different filters, or clear them.' : tab === 'done' ? 'Tasks appear here once they are finished.' : 'Add a task, give it to someone, and they mark it completed when it is done.'}
              </Empty>
            )}
            <ul>
              {items.map((w) => {
                const finished = w.state.kind === 'done';
                return (
                  <li key={w.id} className="border-b border-zinc-100 last:border-b-0">
                    <button type="button" onClick={() => open(w.id)} className={cx(COLUMNS, 'w-full py-2.5 text-start text-sm hover:bg-zinc-50')}>
                      <PriorityIcon priority={w.priority} />
                      <span className="w-16 truncate font-mono text-xs text-zinc-500 tabular-nums">{w.ref}</span>
                      <span className="flex min-w-0 items-center gap-2">
                        <span className={cx('truncate', finished ? 'text-zinc-500' : 'font-medium')}>{w.title}</span>
                        {types.data.length > 1 && (
                          <span className="hidden shrink-0 items-center gap-1.5 text-xs text-zinc-500 lg:inline-flex">
                            <i className="size-2 rounded-full" style={{ background: w.type.color }} /> {w.type.name}
                          </span>
                        )}
                        {w.form && !finished && (
                          <span title={`Asks for the form “${w.form.name}”`} className="flex shrink-0 text-zinc-400">
                            <ClipboardList className="size-3.5" aria-label="Has a form to fill in" />
                          </span>
                        )}
                        {w.repeat && (
                          <span title={`Repeats ${repeatText(w.repeat).toLowerCase()}`} className="flex shrink-0 text-zinc-400">
                            <Repeat className="size-3.5" aria-label={`Repeats ${repeatText(w.repeat).toLowerCase()}`} />
                          </span>
                        )}
                        {w.entity && (
                          <span className="hidden min-w-0 items-center gap-1 text-xs text-zinc-500 lg:inline-flex">
                            <MapPin className="size-3.5 shrink-0" /> <span className="truncate">{w.entity.name}</span>
                          </span>
                        )}
                        {w.commentCount > 0 && (
                          <span className="inline-flex shrink-0 items-center gap-1 text-xs text-zinc-400">
                            <MessageSquare className="size-3.5" /> {w.commentCount}
                          </span>
                        )}
                        {w.breached && (
                          <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-red-700" title="It has taken longer than its type allows">
                            <Clock className="size-3.5" /> Over time limit
                          </span>
                        )}
                      </span>
                      <span className="flex items-center justify-end gap-3">
                        <span className={cx('hidden w-32 truncate text-xs md:block', w.overdue ? 'font-medium text-red-700' : 'text-zinc-500')} title={w.dueAt ? dateTime(w.dueAt) : 'No due date'}>
                          {w.dueAt ? relTime(w.dueAt) : <span className="text-zinc-300">–</span>}
                        </span>
                        <span className="hidden w-40 min-w-0 overflow-hidden sm:flex">
                          <StagePill stage={w.state} />
                        </span>
                        {w.assignee ? (
                          <span title={w.assignee.name} className="flex">
                            <Avatar name={w.assignee.name} />
                          </span>
                        ) : (
                          <span className="size-[22px] rounded-full border border-dashed border-zinc-300" title="Unassigned" />
                        )}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
      {list.data && list.data.total > list.data.pageSize && (
        <div className="flex items-center justify-between text-sm text-zinc-600">
          <span>
            {(page - 1) * list.data.pageSize + 1}–{Math.min(page * list.data.pageSize, list.data.total)} of {list.data.total}
          </span>
          <div className="flex gap-2">
            <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>
              Previous
            </Button>
            <Button size="sm" variant="secondary" disabled={page * list.data.pageSize >= list.data.total} onClick={() => setPage(page + 1)}>
              Next
            </Button>
          </div>
        </div>
      )}
      {creating && (
        <NewWork
          types={types.data}
          onClose={() => setCreating(false)}
          onMade={(id) => {
            setCreating(false);
            open(id);
          }}
        />
      )}
      {search.item && <WorkSheet id={search.item} types={types.data} onClose={() => open(null)} />}
    </div>
  );
}
