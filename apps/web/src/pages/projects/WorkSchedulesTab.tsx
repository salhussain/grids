import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { WORK_PRIORITIES, WORK_PRIORITY_LABEL, type WorkPriority, type WorkScheduleDto } from '@grids/schema';
import { Button, DatePicker, Dialog, Empty, ErrorNotice, Input, Listbox, Loading, Panel, SectionHead, SwitchField, Table, Td, Textarea, confirmDialog, dateTime, useToast } from '@grids/ui';
import { CalendarDays, PenLine, Pencil, Repeat, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { api } from '../../api';
import { useProject } from './context';
import { SettingRow } from './fields';
import { scheduleTitle, shownTitle, upcoming } from './recurring';
import { UpcomingDates } from './Upcoming';
import { repeatText, TaskFormPick, useAssignees } from './WorkTab';

type Unit = 'day' | 'week';
const UNIT_LABEL: Record<Unit, string> = { day: 'days', week: 'weeks' };

/** The parts of a recurring task that can be changed. */
interface Draft {
  what: string;
  every: string;
  unit: Unit;
  assignee: string | null;
  type: string;
  form: string | null;
  details: string;
  priority: WorkPriority;
  early: string;
  meterAttribute: string;
  meterEvery: string;
  endsOn: string;
  active: boolean;
}
const draftOf = (s: WorkScheduleDto): Draft => {
  const weeks = !!s.everyDays && s.everyDays % 7 === 0;
  return {
    what: shownTitle(s.title),
    every: s.everyDays ? String(weeks ? s.everyDays / 7 : s.everyDays) : '',
    unit: weeks ? 'week' : 'day',
    assignee: s.assigneeId,
    type: s.type,
    form: s.form?.key ?? null,
    details: s.description,
    priority: s.priority,
    early: String(s.leadDays),
    meterAttribute: s.meterAttribute ?? '',
    meterEvery: s.meterEvery ? String(s.meterEvery) : '',
    endsOn: s.endsOn ?? '',
    active: s.active,
  };
};
const everyDays = (n: number) => (n % 7 === 0 ? repeatText({ every: n / 7, unit: 'week' }) : repeatText({ every: n, unit: 'day' }));
const rhythm = (s: WorkScheduleDto) => [s.everyDays && everyDays(s.everyDays), s.meterEvery && `${s.everyDays ? 'or every' : 'Every'} ${s.meterEvery.toLocaleString()} ${s.meterAttribute}`].filter(Boolean).join(' ');

/** Changes a task that comes back for every one of a type. New ones are made with the New task button. */
function RecurringDialog({ existing, onClose }: { existing: WorkScheduleDto; onClose(): void }) {
  const { tenantId, project } = useProject();
  const qc = useQueryClient();
  const assignees = useAssignees();
  const types = useQuery({ queryKey: ['work-types', tenantId, project.key], queryFn: () => api.workTypes(tenantId, project.key) });
  const entityTypes = useQuery({ queryKey: ['types', tenantId, project.key], queryFn: () => api.types(tenantId, project.key) });
  const [d, setD] = useState<Draft>(() => draftOf(existing));
  const patch = (p: Partial<Draft>) => setD({ ...d, ...p });
  // Only a form submission is done by filling in a form; one moved to another type lets go of it.
  const forForms = types.data?.find((t) => t.key === (d.type || existing.type))?.builtIn ?? false;
  const kind = entityTypes.data?.find((t) => t.key === existing.entityType);
  const numeric = (kind?.attributes ?? []).filter((a) => a.type === 'number' || a.type === 'integer');
  const days = (Math.floor(Number(d.every)) || 0) * (d.unit === 'week' ? 7 : 1);
  const meter = d.meterAttribute && Number(d.meterEvery) > 0 ? { meterAttribute: d.meterAttribute, meterEvery: Number(d.meterEvery) } : { meterAttribute: null, meterEvery: null };
  const ready = !!d.what.trim() && (days > 0 || !!meter.meterEvery) && (!forForms || !!d.form);
  const save = useMutation({
    mutationFn: async () => {
      const list = await api.saveWorkSchedule(
        tenantId,
        project.key,
        {
          key: existing.key,
          type: d.type || existing.type,
          form: forForms || !d.type || d.type === existing.type ? d.form : null,
          description: d.details,
          priority: d.priority,
          assigneeId: d.assignee,
          name: shownTitle(existing.title) === d.what ? existing.name : d.what.trim().slice(0, 80),
          title: scheduleTitle(d.what),
          entityId: existing.entityId,
          entityType: existing.entityId ? null : existing.entityType,
          everyDays: days || null,
          ...meter,
          // Never as long as the round itself, or two would be open at once.
          leadDays: Math.min(Number(d.early) || 0, days ? days - 1 : 365),
          endsOn: d.endsOn || null,
          active: d.active,
        },
        existing.key,
      );
      qc.setQueryData(['work-schedules', tenantId, project.key], list);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['work', tenantId, project.key] });
      onClose();
    },
  });
  return (
    <Dialog
      open
      wide
      onClose={onClose}
      title={`Edit ${existing.name}`}
      description={existing.entityName ? `A task that comes back for ${existing.entityName}.` : `A task for every ${kind?.name.toLowerCase() ?? existing.entityType}.`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={save.isPending} disabled={!ready} onClick={() => save.mutate()}>
            Save
          </Button>
        </>
      }
    >
      <div className="@container space-y-5">
        <ErrorNotice error={save.error} />
        <SettingRow title="Task name" required>
          <Input icon={PenLine} autoFocus aria-label="Task name" value={d.what} maxLength={180} onChange={(e) => patch({ what: e.target.value })} />
        </SettingRow>
        {(types.data?.length ?? 0) > 1 && (
          <SettingRow title="Type" help="What kind of task it is">
            <Listbox label="Type" value={d.type || existing.type} onChange={(v) => patch({ type: v })} options={(types.data ?? []).map((t) => ({ value: t.key, label: t.name }))} />
          </SettingRow>
        )}
        {forForms && (
          <SettingRow title="Form" help="Sending it completes the task" required>
            <TaskFormPick required value={d.form} onChange={(form) => patch({ form })} />
          </SettingRow>
        )}
        <SettingRow title="Assign to">
          <Listbox label="Assign to" searchable value={d.assignee ?? '__none'} options={[{ value: '__none', label: 'Nobody yet' }, ...assignees]} onChange={(v) => patch({ assignee: v === '__none' ? null : v })} />
        </SettingRow>
        <SettingRow title="Repeat every" required>
          <div className="grid grid-cols-[6rem_minmax(0,1fr)] gap-3">
            <Input type="number" min={1} aria-label="Repeat every" value={d.every} onChange={(e) => patch({ every: e.target.value })} />
            <Listbox label="Unit" value={d.unit} onChange={(unit) => patch({ unit })} options={(['day', 'week'] as const).map((u) => ({ value: u, label: UNIT_LABEL[u] }))} />
          </div>
        </SettingRow>
        <SettingRow title="Details" help="Anything else they need to know">
          <Textarea aria-label="Details" value={d.details} maxLength={2000} className="min-h-16" onChange={(e) => patch({ details: e.target.value })} />
        </SettingRow>
        <SettingRow title="Priority" help="How pressing it is">
          <Listbox label="Priority" value={d.priority} onChange={(v) => patch({ priority: v as WorkPriority })} options={WORK_PRIORITIES.map((p) => ({ value: p, label: WORK_PRIORITY_LABEL[p] }))} />
        </SettingRow>
        <SettingRow title="Until" help="No more are added after this day. Leave it empty to keep repeating">
          <DatePicker aria-label="Until" placeholder="Select end date" value={d.endsOn} onChange={(v) => patch({ endsOn: v })} />
        </SettingRow>
        <SettingRow title="Add it early" help="Days before it is due">
          <Input type="number" min={0} max={365} aria-label="Add it early, in days" value={d.early} onChange={(e) => patch({ early: e.target.value })} />
        </SettingRow>
        {(numeric.length > 0 || d.meterAttribute) && (
          <SettingRow title="Or by use" help="When a number has gone up this much">
            <div className="grid grid-cols-2 gap-3">
              <Listbox label="Or by use" value={d.meterAttribute} onChange={(v) => patch({ meterAttribute: v })} options={[{ value: '', label: 'None' }, ...numeric.map((a) => ({ value: a.key, label: a.label }))]} />
              <Input type="number" min={1} aria-label="Every, by use" placeholder="e.g. 10000" disabled={!d.meterAttribute} value={d.meterEvery} onChange={(e) => patch({ meterEvery: e.target.value })} />
            </div>
          </SettingRow>
        )}
        <SwitchField label="Active" description="Turn off to stop adding tasks." checked={d.active} onChange={(active) => patch({ active })} />
      </div>
    </Dialog>
  );
}

/** Everything that comes back by itself: single tasks that repeat, and tasks for every thing of a type. */
export function WorkSchedulesTab() {
  const { tenantId, project, base, can } = useProject();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const rules = useQuery({ queryKey: ['work-schedules', tenantId, project.key], queryFn: () => api.workSchedules(tenantId, project.key) });
  const singles = useQuery({ queryKey: ['work', tenantId, project.key, 'repeating'], queryFn: () => api.work(tenantId, project.key, { repeats: true, state: 'open', sort: 'due', pageSize: 100 }) });
  const entityTypes = useQuery({ queryKey: ['types', tenantId, project.key], queryFn: () => api.types(tenantId, project.key) });
  const [editing, setEditing] = useState<WorkScheduleDto | null>(null);
  // Rows showing the days they fall due.
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const toggle = (id: string) => setOpen((o) => ({ ...o, [id]: !o[id] }));
  const failed = (e: unknown) => toast(e instanceof Error ? e.message : 'It could not be changed');
  const remove = useMutation({ mutationFn: (key: string) => api.deleteWorkSchedule(tenantId, project.key, key), onSuccess: (l) => qc.setQueryData(['work-schedules', tenantId, project.key], l), onError: failed });
  const stop = useMutation({ mutationFn: (id: string) => api.updateWork(tenantId, project.key, id, { repeat: null }), onSuccess: () => qc.invalidateQueries({ queryKey: ['work', tenantId, project.key] }), onError: failed });
  if (rules.isPending || singles.isPending) return <Loading />;
  const manage = can('manager');
  const typeName = (key: string | null) => entityTypes.data?.find((t) => t.key === key)?.name.toLowerCase() ?? key;
  const due = (at: string | null) => (at ? dateTime(at) : <span className="text-zinc-400">–</span>);
  const tool = 'p-1 text-zinc-500 hover:text-ink';
  return (
    <div className="space-y-4">
      <SectionHead
        title="Recurring tasks"
        description="Tasks that come back by themselves."
      />
      <ErrorNotice error={rules.error ?? singles.error} />
      <Panel flush>
        <Table
          head={['Task', 'For', 'Repeats', 'Next due', '']}
          empty={
            rules.data && singles.data ? (
              <Empty icon={Repeat} title="No recurring tasks yet">
                Add a task and set Repeat: for example a weekly report, or a monthly check of every clinic’s fridge.
              </Empty>
            ) : undefined
          }
        >
          {[
            ...(singles.data?.items ?? []).flatMap((w) => [
              <tr key={w.id}>
                <Td className="font-medium">{w.title}</Td>
                <Td>{w.entity?.name ?? 'Just one task'}</Td>
                <Td>{w.repeat && repeatText(w.repeat)}</Td>
                <Td>{due(w.dueAt)}</Td>
                <Td>
                  <span className="flex items-center gap-1">
                    {w.dueAt && w.repeat && (
                      <button type="button" aria-label={`Upcoming for ${w.title}`} title="Upcoming" aria-expanded={!!open[w.id]} className={tool} onClick={() => toggle(w.id)}>
                        <CalendarDays className="size-4" />
                      </button>
                    )}
                    <button type="button" aria-label={`Open ${w.title}`} title="Open" className={tool} onClick={() => void navigate({ to: `${base}/work`, search: { item: w.id } as never })}>
                      <Pencil className="size-4" />
                    </button>
                    {manage && (
                      <button type="button" aria-label={`Stop repeating ${w.title}`} title="Stop repeating" disabled={stop.isPending} className={`${tool} hover:text-red-700`} onClick={async () => (await confirmDialog(`Stop repeating "${w.title}"? The task itself stays.`, { confirmLabel: 'Stop repeating', danger: true })) && stop.mutate(w.id)}>
                        <Trash2 className="size-4" />
                      </button>
                    )}
                  </span>
                </Td>
              </tr>,
              ...(open[w.id] && w.dueAt && w.repeat
                ? [
                    <tr key={`${w.id}-up`}>
                      <td colSpan={5} className="bg-zinc-50 px-3 py-2">
                        <UpcomingDates dates={upcoming(new Date(w.dueAt), w.repeat, w.repeat.until)} until={w.repeat.until} />
                      </td>
                    </tr>,
                  ]
                : []),
            ]),
            ...(rules.data ?? []).flatMap((s) => [
              <tr key={s.id}>
                <Td className="font-medium">
                  {shownTitle(s.title)} {!s.active && <span className="ms-1 text-xs font-normal text-zinc-500">Paused</span>}
                </Td>
                <Td>{s.entityName ?? `Every ${typeName(s.entityType)} (${s.targets})`}</Td>
                <Td>{rhythm(s)}</Td>
                <Td>{due(s.nextDueAt)}</Td>
                <Td>
                  <span className="flex items-center gap-1">
                    {s.nextDueAt && s.everyDays && (
                      <button type="button" aria-label={`Upcoming for ${s.name}`} title="Upcoming" aria-expanded={!!open[s.id]} className={tool} onClick={() => toggle(s.id)}>
                        <CalendarDays className="size-4" />
                      </button>
                    )}
                  {manage && (
                    <span className="flex items-center gap-1">
                      <button type="button" aria-label={`Edit ${s.name}`} title="Edit" className={tool} onClick={() => setEditing(s)}>
                        <Pencil className="size-4" />
                      </button>
                      <button type="button" aria-label={`Delete ${s.name}`} title="Delete" disabled={remove.isPending} className={`${tool} hover:text-red-700`} onClick={async () => (await confirmDialog(`Delete "${s.name}"? Tasks already added stay.`, { confirmLabel: 'Delete', danger: true })) && remove.mutate(s.key)}>
                        <Trash2 className="size-4" />
                      </button>
                    </span>
                  )}
                  </span>
                </Td>
              </tr>,
              ...(open[s.id] && s.nextDueAt && s.everyDays
                ? [
                    <tr key={`${s.id}-up`}>
                      <td colSpan={5} className="bg-zinc-50 px-3 py-2">
                        <UpcomingDates dates={upcoming(new Date(s.nextDueAt), { days: s.everyDays }, s.endsOn)} until={s.endsOn} />
                        {s.targets > 1 && <p className="mt-1.5 text-xs text-zinc-500">Each date is one task for each of the {s.targets} {typeName(s.entityType)}s.</p>}
                      </td>
                    </tr>,
                  ]
                : []),
            ]),
          ]}
        </Table>
      </Panel>
      {editing && <RecurringDialog existing={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
