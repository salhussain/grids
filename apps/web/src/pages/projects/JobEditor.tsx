import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { JOB_EVENTS, JobInput, type JobDto, type JobEvent } from '@grids/schema';
import { Button, CopyField, Dialog, ErrorNotice, Input, Listbox, SwitchField, Tabs, Textarea, confirmDialog } from '@grids/ui';
import { CalendarClock, Hash, ListOrdered, Plus, Settings2, Trash2, Type } from 'lucide-react';
import { useState } from 'react';
import { api } from '../../api';
import { env } from '../../env';
import { DurationInput, fromMinutes, toMinutes } from './Duration';
import { FIELD_LABEL, StepList, cleanStep, type StepDraft } from './JobSteps';
import { SettingRow } from './fields';
import { useProject } from './context';
import { MINUTE_STEPS, WEEKDAYS, readSchedule, writeSchedule, type Frequency, type Schedule } from './schedule';

export const EVENT_INFO: Record<JobEvent, { label: string; ref: string }> = {
  'submission.created': { label: 'A form is submitted', ref: 'Form' },
  'submission.approved': { label: 'A submission is approved', ref: 'Form' },
  'submission.rejected': { label: 'A submission is rejected', ref: 'Form' },
  'submission.returned': { label: 'A submission is sent back', ref: 'Form' },
  'entity.changed': { label: 'Entities change', ref: 'Entity type' },
  'dataset.materialised': { label: 'A dataset is refreshed', ref: 'Dataset' },
  'job.succeeded': { label: 'Another automation succeeds', ref: 'Automation' },
  'job.failed': { label: 'Another automation fails', ref: 'Automation' },
};

const FREQUENCY: Record<Frequency, string> = {
  manual: 'Only when started',
  minutes: 'Every few minutes',
  hourly: 'Every hour',
  daily: 'Every day',
  weekly: 'Every week',
  monthly: 'Every month',
  custom: 'Custom (cron)',
};

const keyOf = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').replace(/^(\d)/, 'j_$1').slice(0, 63);
const zones = () => ['UTC', ...Intl.supportedValuesOf('timeZone').filter((z) => z !== 'UTC')];

type Tab = 'details' | 'steps' | 'when';

export function JobEditor({ job, onClose }: { job: JobDto | null; onClose(): void }) {
  const { tenantId, project } = useProject();
  const qc = useQueryClient();
  const [tab, setTab] = useState<Tab>('details');
  const [f, setF] = useState({
    key: job?.key ?? '',
    name: job?.name ?? '',
    description: job?.description ?? '',
    timezone: job?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
    enabled: job?.enabled ?? true,
    maxRetries: job?.maxRetries ?? 2,
    timeoutSeconds: job?.timeoutSeconds ?? 300,
    runOnUpload: job?.runOnUpload ?? false,
    triggers: job?.triggers ?? { events: [], webhook: false },
    sensor: job?.sensor ?? null,
  });
  const [keyEdited, setKeyEdited] = useState(!!job);
  const [steps, setSteps] = useState<StepDraft[]>((job?.steps ?? []) as StepDraft[]);
  const [open, setOpen] = useState<string | null>(null);
  const [schedule, setSchedule] = useState<Schedule>(() => readSchedule(job?.schedule));
  const [freshness, setFreshness] = useState(() => fromMinutes(job?.freshnessMinutes ?? null));
  /** Nothing is flagged until saving has been tried. */
  const [tried, setTried] = useState(false);

  const readsFile = steps.some((s) => s.type === 'file.parse');
  const input = {
    ...f,
    runOnUpload: f.runOnUpload && readsFile,
    schedule: writeSchedule(schedule),
    freshnessMinutes: toMinutes(freshness),
    steps: steps.map(cleanStep),
  };
  const parsed = JobInput.safeParse(input);
  const issues = tried && !parsed.success ? parsed.error.issues : [];
  const stepProblems = new Map<string, string>();
  for (const i of issues) {
    const [root, index, field] = i.path;
    const step = root === 'steps' && typeof index === 'number' ? steps[index] : undefined;
    if (step && !stepProblems.has(step.id)) stepProblems.set(step.id, `${FIELD_LABEL[String(field)] ?? String(field)} is missing or not valid`);
  }
  const noSteps = tried && !steps.length;

  const save = useMutation({
    mutationFn: () => api.saveJob(tenantId, project.key, input as Parameters<typeof api.saveJob>[2], job?.key),
    onSuccess: (data) => {
      qc.setQueryData(['jobs', tenantId, project.key], data);
      onClose();
    },
  });
  const remove = useMutation({
    mutationFn: () => api.deleteJob(tenantId, project.key, job!.key),
    onSuccess: (data) => {
      qc.setQueryData(['jobs', tenantId, project.key], data);
      onClose();
    },
  });
  const submit = () => {
    setTried(true);
    if (parsed.success) return save.mutate();
    const [root, index] = parsed.error.issues[0]!.path;
    if (root === 'steps') {
      setTab('steps');
      if (typeof index === 'number') setOpen(steps[index]!.id);
    } else setTab(root === 'name' || root === 'key' || root === 'description' ? 'details' : 'when');
  };
  const wrong = (field: string) => issues.find((i) => i.path[0] === field)?.message;

  return (
    <Dialog
      open
      wide="xl"
      onClose={onClose}
      title={job ? `Edit ${job.name}` : 'New automation'}
      footer={
        <>
          {job && (
            <Button variant="danger" className="me-auto" onClick={async () => (await confirmDialog(`Delete ${job.name} and its run history?`, { confirmLabel: 'Delete', danger: true })) && remove.mutate()}>
              Delete
            </Button>
          )}
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} loading={save.isPending}>
            {job ? 'Save' : 'Create automation'}
          </Button>
        </>
      }
    >
      <ErrorNotice error={save.error ?? remove.error} />
      <Tabs<Tab>
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'details', label: 'Details', icon: Settings2 },
          { id: 'steps', label: 'Steps', icon: ListOrdered, count: steps.length },
          { id: 'when', label: 'When it runs', icon: CalendarClock },
        ]}
      />

      {tab === 'details' && (
        <div className="@container space-y-5">
          <SettingRow title="Name" required help="What the automation does">
            <Input icon={Type} aria-label="Name" autoFocus maxLength={80} placeholder="e.g. Nightly case counts" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value, ...(!keyEdited && { key: keyOf(e.target.value) }) })} />
            {wrong('name') && <p className="mt-1 text-xs text-red-700">A name is needed</p>}
          </SettingRow>
          <SettingRow title="Key" help={job ? 'Fixed once created' : 'Used in links and the API'}>
            <Input icon={Hash} aria-label="Key" className="font-mono" disabled={!!job} value={f.key} onChange={(e) => (setKeyEdited(true), setF({ ...f, key: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_') }))} />
            {wrong('key') && <p className="mt-1 text-xs text-red-700">Lower-case letters, digits and underscores, starting with a letter</p>}
          </SettingRow>
          <SettingRow title="Description" help="What it is for">
            <Textarea aria-label="Description" rows={3} maxLength={500} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
          </SettingRow>
          <SettingRow title="Status" help="A paused automation does not start by itself">
            <SwitchField label={f.enabled ? 'On' : 'Paused'} checked={f.enabled} onChange={(enabled) => setF({ ...f, enabled })} />
          </SettingRow>
          <SettingRow title="Data expected every" help="Marks the data as stale when it is later than this">
            <DurationInput value={freshness} onChange={setFreshness} />
          </SettingRow>
          <SettingRow title="If it fails" help="How many more times to try">
            <Input aria-label="Retries" type="number" min={0} max={10} value={f.maxRetries} onChange={(e) => setF({ ...f, maxRetries: Number(e.target.value) })} />
          </SettingRow>
          <SettingRow title="Time limit" help="Seconds before a run is stopped">
            <Input aria-label="Time limit in seconds" type="number" min={10} max={3600} value={f.timeoutSeconds} onChange={(e) => setF({ ...f, timeoutSeconds: Number(e.target.value) })} />
          </SettingRow>
        </div>
      )}

      {tab === 'steps' && (
        <div className="space-y-3">
          {noSteps && <p className="text-sm text-red-700">Add at least one step.</p>}
          <StepList steps={steps} onChange={setSteps} open={open} onOpen={setOpen} problems={stepProblems} />
          {!!steps.length && <p className="text-xs text-zinc-500">A value is a column name, such as facility_code, or a JSONata formula over the row.</p>}
        </div>
      )}

      {tab === 'when' && (
        <WhenRows
          schedule={schedule}
          onSchedule={setSchedule}
          value={f}
          onChange={(p) => setF({ ...f, ...p })}
          readsFile={readsFile}
          webhookPath={job?.webhookPath ?? null}
          sensorProblem={issues.find((i) => i.path[0] === 'sensor') ? 'Give the web address to watch' : undefined}
        />
      )}
    </Dialog>
  );
}

function WhenRows({
  schedule,
  onSchedule,
  value: f,
  onChange,
  readsFile,
  webhookPath,
  sensorProblem,
}: {
  schedule: Schedule;
  onSchedule(s: Schedule): void;
  value: { timezone: string; runOnUpload: boolean; triggers: JobDto['triggers']; sensor: JobDto['sensor'] };
  onChange(p: Partial<{ timezone: string; runOnUpload: boolean; triggers: JobDto['triggers']; sensor: JobDto['sensor'] }>): void;
  readsFile: boolean;
  webhookPath: string | null;
  sensorProblem?: string;
}) {
  const { tenantId, project } = useProject();
  const forms = useQuery({ queryKey: ['forms', tenantId, project.key], queryFn: () => api.forms(tenantId, project.key) });
  const types = useQuery({ queryKey: ['types', tenantId, project.key], queryFn: () => api.types(tenantId, project.key) });
  const datasets = useQuery({ queryKey: ['datasets', tenantId, project.key], queryFn: () => api.datasets(tenantId, project.key) });
  const jobs = useQuery({ queryKey: ['jobs', tenantId, project.key], queryFn: () => api.jobs(tenantId, project.key) });
  const { triggers: t, sensor } = f;
  const put = (p: Partial<Schedule>) => onSchedule({ ...schedule, ...p });
  const timed = schedule.frequency === 'daily' || schedule.frequency === 'weekly' || schedule.frequency === 'monthly';
  const refs = (e: JobEvent) =>
    (e.startsWith('submission.')
      ? (forms.data ?? []).map((x) => ({ value: x.key, label: x.name }))
      : e === 'entity.changed'
        ? (types.data ?? []).map((x) => ({ value: x.key, label: x.plural }))
        : e === 'dataset.materialised'
          ? (datasets.data ?? []).map((x) => ({ value: x.key, label: x.name }))
          : (jobs.data ?? []).map((x) => ({ value: x.key, label: x.name })));
  const setEvents = (events: JobDto['triggers']['events']) => onChange({ triggers: { ...t, events } });

  return (
    <div className="@container space-y-5">
      <SettingRow title="Schedule" help="Runs on its own at these times">
        <div className="space-y-2">
          <Listbox<Frequency>
            label="Schedule"
            value={schedule.frequency}
            options={(Object.keys(FREQUENCY) as Frequency[]).map((value) => ({ value, label: FREQUENCY[value] }))}
            onChange={(frequency) => put({ frequency, ...(frequency === 'custom' && { cron: writeSchedule(schedule) ?? '0 6 * * *' }) })}
          />
          {schedule.frequency === 'minutes' && (
            <Listbox label="Minutes apart" value={String(schedule.every)} options={MINUTE_STEPS.map((n) => ({ value: String(n), label: `Every ${n} minutes` }))} onChange={(n) => put({ every: Number(n) })} />
          )}
          {schedule.frequency === 'weekly' && <Listbox label="Day of the week" value={String(schedule.weekday)} options={WEEKDAYS.map((d, i) => ({ value: String(i), label: d }))} onChange={(d) => put({ weekday: Number(d) })} />}
          {schedule.frequency === 'monthly' && (
            <Listbox label="Day of the month" value={String(schedule.day)} options={Array.from({ length: 28 }, (_, i) => ({ value: String(i + 1), label: `Day ${i + 1}` }))} onChange={(d) => put({ day: Number(d) })} />
          )}
          {timed && <Input type="time" aria-label="Time" value={schedule.time} onChange={(e) => put({ time: e.target.value })} />}
          {schedule.frequency === 'custom' && <Input aria-label="Cron" className="font-mono" placeholder="minute hour day month weekday" value={schedule.cron} onChange={(e) => put({ cron: e.target.value })} />}
        </div>
      </SettingRow>
      {(timed || schedule.frequency === 'custom') && (
        <SettingRow title="Time zone" help="The zone the time is read in">
          <Listbox searchable label="Time zone" value={f.timezone} options={[...new Set([f.timezone, ...zones()])].map((value) => ({ value, label: value }))} onChange={(timezone) => onChange({ timezone })} />
        </SettingRow>
      )}
      <SettingRow title="Events" help="Runs when something happens in the project">
        <div className="space-y-2">
          {t.events.map((e, i) => (
            <div key={i} className="flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <Listbox<JobEvent> label="Event" value={e.event} options={JOB_EVENTS.map((value) => ({ value, label: EVENT_INFO[value].label }))} onChange={(event) => setEvents(t.events.map((y, j) => (j === i ? { event } : y)))} />
              </div>
              <div className="min-w-0 flex-1">
                <Listbox
                  searchable
                  label={EVENT_INFO[e.event].ref}
                  value={e.ref ?? ''}
                  options={[{ value: '', label: `Any ${EVENT_INFO[e.event].ref.toLowerCase()}` }, ...refs(e.event)]}
                  onChange={(ref) => setEvents(t.events.map((y, j) => (j === i ? { ...y, ref: ref || undefined } : y)))}
                />
              </div>
              <button type="button" aria-label="Remove event" onClick={() => setEvents(t.events.filter((_, j) => j !== i))} className="p-1.5 text-zinc-500 hover:text-red-700">
                <Trash2 className="size-4" />
              </button>
            </div>
          ))}
          <Button size="sm" variant="secondary" icon={Plus} disabled={t.events.length >= 10} onClick={() => setEvents([...t.events, { event: 'submission.created' }])}>
            Add event
          </Button>
          {!!t.events.length && <p className="text-xs text-zinc-500">Formulas in the steps can read the event as $event.</p>}
        </div>
      </SettingRow>
      {readsFile && (
        <SettingRow title="File upload" help="Runs when the file it reads is replaced">
          <SwitchField label="Run on upload" checked={f.runOnUpload} onChange={(runOnUpload) => onChange({ runOnUpload })} />
        </SettingRow>
      )}
      <SettingRow title="Webhook" help="Another system sends rows to a secret address">
        <div className="space-y-2">
          <SwitchField label="Accept a webhook" checked={t.webhook} onChange={(webhook) => onChange({ triggers: { ...t, webhook } })} />
          {t.webhook && (webhookPath ? <CopyField value={`${env.apiUrl}${webhookPath}`} /> : <p className="text-xs text-zinc-500">Save the automation to get its address.</p>)}
        </div>
      </SettingRow>
      <SettingRow title="Watch a web address" help="Checks it regularly and runs when it changes">
        <div className="space-y-2">
          <SwitchField label="Watch" checked={!!sensor} onChange={(on) => onChange({ sensor: on ? { url: '', headers: {}, everyMinutes: 5 } : null })} />
          {sensor && (
            <>
              <Input aria-label="Web address to watch" className="font-mono" placeholder="https://example.com/feed.json" value={sensor.url} onChange={(e) => onChange({ sensor: { ...sensor, url: e.target.value } })} />
              {sensorProblem && <p className="text-xs text-red-700">{sensorProblem}</p>}
              <div className="flex items-center gap-2 text-sm">
                Check every
                <Input aria-label="Minutes between checks" type="number" min={1} max={1440} className="w-24" value={sensor.everyMinutes} onChange={(e) => onChange({ sensor: { ...sensor, everyMinutes: Number(e.target.value) } })} />
                minutes
              </div>
              <Input aria-label="Value that marks a change" className="font-mono" placeholder="Value that marks a change (optional)" value={sensor.cursor ?? ''} onChange={(e) => onChange({ sensor: { ...sensor, cursor: e.target.value || undefined } })} />
            </>
          )}
        </div>
      </SettingRow>
    </div>
  );
}
