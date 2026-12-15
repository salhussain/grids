import { useQuery } from '@tanstack/react-query';
import type { JobStepInput } from '@grids/schema';
import { Button, Input, Listbox, Textarea, cx } from '@grids/ui';
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Database, FileText, Filter, Globe, Plus, Shapes, Sigma, Trash2, Wand2, type LucideIcon } from 'lucide-react';
import { useId, useState } from 'react';
import { api } from '../../api';
import { FileField } from './JobFiles';
import { SettingRow } from './fields';
import { useProject } from './context';

export type StepType = JobStepInput['type'];

/** A step while it is being written: any of its fields may still be missing. */
export type StepDraft = { id: string; type: StepType; label?: string } & Record<string, unknown>;

export const STEP_INFO: Record<StepType, { label: string; text: string; icon: LucideIcon; group: string }> = {
  'http.extract': { label: 'Fetch from the web', text: 'Get rows from an API or a web address', icon: Globe, group: 'Get data' },
  'file.parse': { label: 'Read a file', text: 'Get rows from an uploaded CSV or JSON file', icon: FileText, group: 'Get data' },
  transform: { label: 'Change rows', text: 'Reshape or calculate each row', icon: Wand2, group: 'Prepare' },
  filter: { label: 'Filter rows', text: 'Keep only the rows that match', icon: Filter, group: 'Prepare' },
  'entity.upsert': { label: 'Save entities', text: 'Add or update places and things', icon: Shapes, group: 'Save' },
  'observation.write': { label: 'Record indicators', text: 'Add indicator readings', icon: Sigma, group: 'Save' },
  'dataset.write': { label: 'Save a dataset', text: 'Keep the rows as a table for dashboards', icon: Database, group: 'Save' },
};

/** What each field is called, for saying what is wrong with a step. */
export const FIELD_LABEL: Record<string, string> = {
  url: 'Web address',
  headers: 'Headers',
  body: 'Body',
  rows: 'Where the rows are',
  file: 'File',
  expression: 'New row',
  condition: 'Keep rows where',
  entityType: 'Entity type',
  code: 'Code',
  name: 'Name',
  parentType: 'Parent type',
  parentCode: 'Parent code',
  attributes: 'Attributes',
  lon: 'Longitude',
  lat: 'Latitude',
  entityCode: 'Entity code',
  at: 'When',
  values: 'Readings',
  dataset: 'Dataset',
  columns: 'Columns',
};

export function newStep(type: StepType, taken: string[]): StepDraft {
  const base = type.replace(/\W.*$/, '') === 'http' ? 'fetch' : type.replace(/\W+/g, '_');
  let id = base;
  for (let n = 2; taken.includes(id); n++) id = `${base}_${n}`;
  return { id, type, ...(type === 'observation.write' && { values: {} }), ...(type === 'entity.upsert' && { attributes: {} }) };
}

/** The step as it is sent: fields left empty are left out, so their defaults apply. */
export function cleanStep(step: StepDraft): StepDraft {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(step)) {
    if (v === undefined || v === '') continue;
    if (k === 'headers' || k === 'attributes' || k === 'values') out[k] = Object.fromEntries(Object.entries(v as Record<string, string>).filter(([key, value]) => key.trim() && value.trim()));
    else if (k === 'columns') {
      const cols = (v as { name: string; value: string }[]).filter((c) => c.name.trim() && c.value.trim());
      if (cols.length) out[k] = cols;
    } else out[k] = v;
  }
  return out as StepDraft;
}

/** A line saying what the step is set to do. */
function summary(s: StepDraft): string {
  const t = (k: string) => (typeof s[k] === 'string' ? (s[k] as string) : '');
  switch (s.type) {
    case 'http.extract':
      return t('url');
    case 'file.parse':
      return t('file');
    case 'transform':
      return t('expression');
    case 'filter':
      return t('condition');
    case 'entity.upsert':
      return t('entityType');
    case 'observation.write':
      return [t('entityType'), ...Object.keys((s.values as object | undefined) ?? {}).filter(Boolean)].filter(Boolean).join(' · ');
    case 'dataset.write':
      return [t('dataset'), t('dataset') && (s.mode === 'append' ? 'add to it' : 'replace it')].filter(Boolean).join(' · ');
  }
}

function AddStep({ onAdd, full }: { onAdd(type: StepType): void; full?: boolean }) {
  return (
    <Listbox<StepType>
      label="Add a step"
      value={null}
      onChange={onAdd}
      options={(Object.entries(STEP_INFO) as [StepType, (typeof STEP_INFO)[StepType]][]).map(([value, s]) => ({ value, label: s.label, description: s.text, icon: s.icon, group: s.group }))}
      trigger={{
        className: cx('flex h-9 items-center justify-center gap-2 border border-dashed border-zinc-400 bg-snow px-4 text-sm font-medium text-zinc-700 hover:border-accent-600 hover:text-accent-800', full && 'w-full'),
        children: (
          <>
            <Plus className="size-4" /> Add a step
          </>
        ),
      }}
    />
  );
}

/** The job's steps in the order they run: each takes the rows from the one before it. */
export function StepList({ steps, onChange, open, onOpen, problems }: { steps: StepDraft[]; onChange(v: StepDraft[]): void; open: string | null; onOpen(id: string | null): void; problems: Map<string, string> }) {
  const add = (type: StepType) => {
    const step = newStep(type, steps.map((s) => s.id));
    onChange([...steps, step]);
    onOpen(step.id);
  };
  const move = (i: number, by: number) => {
    const next = [...steps];
    const [step] = next.splice(i, 1);
    next.splice(i + by, 0, step!);
    onChange(next);
  };

  if (!steps.length)
    return (
      <div className="border border-dashed border-zinc-300 px-6 py-10 text-center">
        <p className="text-sm font-medium">No steps yet</p>
        <p className="mx-auto mt-1 mb-4 max-w-sm text-sm text-zinc-500">Start by getting data, then prepare it and save it. Each step passes its rows to the next.</p>
        <div className="flex justify-center">
          <AddStep onAdd={add} />
        </div>
      </div>
    );

  return (
    <div className="space-y-2">
      <ol className="space-y-2">
        {steps.map((s, i) => {
          const info = STEP_INFO[s.type];
          const isOpen = open === s.id;
          const problem = problems.get(s.id);
          return (
            <li key={s.id} className={cx('border bg-snow', problem ? 'border-red-300' : isOpen ? 'border-accent-600' : 'border-zinc-200')}>
              <div className="flex items-center gap-1 pe-2">
                <button type="button" aria-expanded={isOpen} onClick={() => onOpen(isOpen ? null : s.id)} className="flex min-w-0 flex-1 items-center gap-2.5 px-3 py-2 text-start">
                  {isOpen ? <ChevronDown className="size-4 shrink-0 text-zinc-500" /> : <ChevronRight className="size-4 shrink-0 text-zinc-500 rtl:rotate-180" />}
                  <span className="num w-4 shrink-0 text-xs text-zinc-400">{i + 1}</span>
                  <info.icon className="size-4 shrink-0 text-zinc-500" />
                  <span className="shrink-0 text-sm font-medium">{s.label || info.label}</span>
                  <span className={cx('min-w-0 truncate text-xs', problem ? 'text-red-700' : 'text-zinc-500')}>{problem ?? summary(s)}</span>
                </button>
                <button type="button" aria-label={`Move step ${i + 1} up`} disabled={i === 0} onClick={() => move(i, -1)} className="p-1.5 text-zinc-500 hover:bg-zinc-100 disabled:opacity-30">
                  <ArrowUp className="size-4" />
                </button>
                <button type="button" aria-label={`Move step ${i + 1} down`} disabled={i === steps.length - 1} onClick={() => move(i, 1)} className="p-1.5 text-zinc-500 hover:bg-zinc-100 disabled:opacity-30">
                  <ArrowDown className="size-4" />
                </button>
                <button type="button" aria-label={`Remove step ${i + 1}`} onClick={() => onChange(steps.filter((x) => x.id !== s.id))} className="p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-red-700">
                  <Trash2 className="size-4" />
                </button>
              </div>
              {isOpen && (
                <div className="@container space-y-4 border-t border-zinc-100 px-4 py-4">
                  <StepFields step={s} onChange={(next) => onChange(steps.map((x) => (x.id === s.id ? next : x)))} />
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {steps.length < 20 && <AddStep onAdd={add} full />}
    </div>
  );
}

function StepFields({ step, onChange }: { step: StepDraft; onChange(v: StepDraft): void }) {
  const { tenantId, project } = useProject();
  const types = useQuery({ queryKey: ['types', tenantId, project.key], queryFn: () => api.types(tenantId, project.key) });
  const datasets = useQuery({ queryKey: ['datasets', tenantId, project.key], queryFn: () => api.datasets(tenantId, project.key) });
  const indicators = useQuery({ queryKey: ['elements', tenantId, project.key], queryFn: () => api.elements(tenantId, project.key) });
  const datasetList = useId();

  const put = (p: Record<string, unknown>) => onChange({ ...step, ...p });
  const get = (k: string) => (step[k] as string | undefined) ?? '';
  const typeOptions = (types.data ?? []).map((t) => ({ value: t.key, label: t.plural }));
  const attributesOf = (key: string) => (types.data?.find((t) => t.key === key)?.attributes ?? []).map((a) => ({ value: a.key, label: a.label }));

  /** A box for a value read from each row: a column name, or a formula. */
  const value = (k: string, title: string, help: string, placeholder: string, required?: boolean) => (
    <SettingRow title={title} help={help} required={required}>
      <Input aria-label={title} className="font-mono" placeholder={placeholder} value={get(k)} onChange={(e) => put({ [k]: e.target.value })} />
    </SettingRow>
  );
  const formula = (k: string, title: string, help: string, placeholder: string) => (
    <SettingRow title={title} help={help} required>
      <Textarea aria-label={title} rows={3} className="font-mono text-xs" spellCheck={false} placeholder={placeholder} value={get(k)} onChange={(e) => put({ [k]: e.target.value })} />
    </SettingRow>
  );
  const pick = (k: string, title: string, help: string, options: { value: string; label: string }[], placeholder: string, required = true) => (
    <SettingRow title={title} help={help} required={required}>
      <Listbox searchable label={title} placeholder={placeholder} value={get(k) || null} options={options} onChange={(v) => put({ [k]: v })} />
    </SettingRow>
  );

  switch (step.type) {
    case 'http.extract':
      return (
        <>
          <SettingRow title="Web address" help="Where to fetch from" required>
            <Input icon={Globe} aria-label="Web address" className="font-mono" placeholder="https://api.example.com/cases" value={get('url')} onChange={(e) => put({ url: e.target.value })} />
          </SettingRow>
          <SettingRow title="Method" help="GET unless the service asks for POST">
            <Listbox label="Method" value={(step.method as string) ?? 'GET'} options={[{ value: 'GET', label: 'GET' }, { value: 'POST', label: 'POST' }]} onChange={(method) => put({ method })} />
          </SettingRow>
          {step.method === 'POST' && (
            <SettingRow title="Body" help="Sent with the request">
              <Textarea aria-label="Body" rows={3} className="font-mono text-xs" value={get('body')} onChange={(e) => put({ body: e.target.value })} />
            </SettingRow>
          )}
          <SettingRow title="Headers" help="Sent with the request">
            <Pairs label="header" value={(step.headers as Record<string, string>) ?? {}} onChange={(headers) => put({ headers })} keyPlaceholder="Authorization" valuePlaceholder="Bearer …" />
          </SettingRow>
          {value('rows', 'Where the rows are', 'Leave empty if the response is already a list', 'data.items')}
        </>
      );
    case 'file.parse':
      return (
        <>
          <SettingRow title="File" help="CSV, JSON or NDJSON. The latest upload is read" required>
            <FileField value={get('file')} onChange={(file) => put({ file })} />
          </SettingRow>
          <SettingRow title="Format" help="Detected from the file name">
            <Listbox
              label="Format"
              value={(step.format as string) ?? 'auto'}
              options={[{ value: 'auto', label: 'Detect' }, { value: 'csv', label: 'CSV' }, { value: 'json', label: 'JSON' }, { value: 'ndjson', label: 'NDJSON' }]}
              onChange={(format) => put({ format })}
            />
          </SettingRow>
          {value('rows', 'Where the rows are', 'For JSON where the list is nested', 'data.items')}
        </>
      );
    case 'transform':
      return (
        <>
          {formula('expression', 'New row', 'A formula giving the new row from the old one', '{ "beds": total - empty }')}
          <SettingRow title="Other columns" help="What happens to the ones the formula leaves out">
            <Listbox
              label="Other columns"
              value={step.replace === false ? 'keep' : 'drop'}
              options={[{ value: 'drop', label: 'Remove them' }, { value: 'keep', label: 'Keep them' }]}
              onChange={(v) => put({ replace: v === 'drop' })}
            />
          </SettingRow>
        </>
      );
    case 'filter':
      return formula('condition', 'Keep rows where', 'A test that is true for the rows to keep', 'status = "active" and beds > 0');
    case 'entity.upsert':
      return (
        <>
          {pick('entityType', 'Entity type', 'What each row is', typeOptions, 'Choose a type')}
          {value('code', 'Code', 'Identifies it, so it is updated rather than added twice', 'facility_code', true)}
          {value('name', 'Name', 'What it is called', 'facility_name', true)}
          <SettingRow title="Attributes" help="Which column fills each one">
            <Pairs label="attribute" value={(step.attributes as Record<string, string>) ?? {}} onChange={(attributes) => put({ attributes })} keys={attributesOf(get('entityType'))} valuePlaceholder="column" />
          </SettingRow>
          {pick('parentType', 'Parent type', 'Where it sits in the hierarchy', typeOptions, 'None', false)}
          {value('parentCode', 'Parent code', 'The code of the one it sits under', 'district_code')}
          {value('lat', 'Latitude', 'To put it on the map', 'lat')}
          {value('lon', 'Longitude', 'To put it on the map', 'lon')}
        </>
      );
    case 'observation.write':
      return (
        <>
          {pick('entityType', 'Entity type', 'What the readings are about', typeOptions, 'Choose a type')}
          {value('entityCode', 'Entity code', 'Which one each row is about', 'facility_code', true)}
          {value('at', 'When', 'Leave empty to use the time the automation runs', 'report_date')}
          <SettingRow title="Readings" help="Which column is recorded as each indicator" required>
            {/* Jobs record into indicators of the General group only: a step names them by key. */}
            <Pairs label="reading" value={(step.values as Record<string, string>) ?? {}} onChange={(values) => put({ values })} keys={(indicators.data ?? []).filter((e) => e.group === 'general').map((e) => ({ value: e.key, label: e.name }))} valuePlaceholder="column" />
          </SettingRow>
        </>
      );
    case 'dataset.write': {
      const columns = (step.columns as { name: string; value: string }[] | undefined) ?? [];
      const set = (i: number, p: Partial<{ name: string; value: string }>) => put({ columns: columns.map((c, j) => (j === i ? { ...c, ...p } : c)) });
      return (
        <>
          <SettingRow title="Dataset" help="Choose one, or type a new key to make it" required>
            <Input icon={Database} aria-label="Dataset" list={datasetList} className="font-mono" placeholder="weekly_cases" value={get('dataset')} onChange={(e) => put({ dataset: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_') })} />
            <datalist id={datasetList}>
              {(datasets.data ?? []).map((d) => (
                <option key={d.key} value={d.key}>
                  {d.name}
                </option>
              ))}
            </datalist>
          </SettingRow>
          <SettingRow title="Each run" help="What happens to the rows already there">
            <Listbox label="Each run" value={(step.mode as string) ?? 'replace'} options={[{ value: 'replace', label: 'Replaces the rows' }, { value: 'append', label: 'Adds to the rows' }]} onChange={(mode) => put({ mode })} />
          </SettingRow>
          <SettingRow title="Columns" help="Leave empty to keep each row as it is">
            <div className="space-y-2">
              {columns.map((c, i) => (
                <div key={i} className="flex items-center gap-2">
                  <Input aria-label="Column name" placeholder="name" className="min-w-0 flex-1 font-mono" value={c.name} onChange={(e) => set(i, { name: e.target.value })} />
                  <Input aria-label="Column value" placeholder="value" className="min-w-0 flex-1 font-mono" value={c.value} onChange={(e) => set(i, { value: e.target.value })} />
                  <button type="button" aria-label="Remove column" className="p-1.5 text-zinc-500 hover:text-red-700" onClick={() => put({ columns: columns.filter((_, j) => j !== i) })}>
                    <Trash2 className="size-4" />
                  </button>
                </div>
              ))}
              <Button size="sm" variant="secondary" icon={Plus} onClick={() => put({ columns: [...columns, { name: '', value: '' }] })}>
                Add column
              </Button>
            </div>
          </SettingRow>
        </>
      );
    }
  }
}

/** Rows of a name and what fills it. With `keys` the name is picked from them; otherwise it is typed. */
function Pairs({ label, value, onChange, keys, keyPlaceholder, valuePlaceholder }: { label: string; value: Record<string, string>; onChange(v: Record<string, string>): void; keys?: { value: string; label: string }[]; keyPlaceholder?: string; valuePlaceholder?: string }) {
  // Held as a list while editing, so a row can be unnamed for a moment.
  const [rows, setRows] = useState<[string, string][]>(() => Object.entries(value));
  const put = (next: [string, string][]) => {
    setRows(next);
    onChange(Object.fromEntries(next.filter(([k]) => k)));
  };
  return (
    <div className="space-y-2">
      {rows.map(([k, v], i) => (
        <div key={i} className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            {keys ? (
              <Listbox
                searchable
                label={`Which ${label}`}
                placeholder={`Choose ${/^[aeiou]/.test(label) ? 'an' : 'a'} ${label}`}
                value={k || null}
                options={keys.filter((o) => o.value === k || !rows.some(([used]) => used === o.value))}
                onChange={(next) => put(rows.map((r, j) => (j === i ? [next, r[1]] : r)))}
              />
            ) : (
              <Input aria-label={`${label} name`} placeholder={keyPlaceholder} value={k} onChange={(e) => put(rows.map((r, j) => (j === i ? [e.target.value, r[1]] : r)))} />
            )}
          </div>
          <Input aria-label={`${label} value`} placeholder={valuePlaceholder} className="min-w-0 flex-1 font-mono" value={v} onChange={(e) => put(rows.map((r, j) => (j === i ? [r[0], e.target.value] : r)))} />
          <button type="button" aria-label={`Remove ${label}`} className="p-1.5 text-zinc-500 hover:text-red-700" onClick={() => put(rows.filter((_, j) => j !== i))}>
            <Trash2 className="size-4" />
          </button>
        </div>
      ))}
      <Button size="sm" variant="secondary" icon={Plus} onClick={() => put([...rows, ['', '']])}>
        Add {label}
      </Button>
    </div>
  );
}
