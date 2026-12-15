import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { isDatabaseKind, type DatasetDto } from '@grids/schema';
import {
  confirmDialog,
  Button,
  cx,
  Dialog,
  ErrorNotice,
  Field,
  Input,
  Listbox,
  Panel,
  Table,
  Textarea,
  relTime,
  dateTime,
  useToast,
  SectionHead,
  Empty,
  Loading,
} from '@grids/ui';
import {
  AlertCircle,
  BarChart3,
  ClipboardList,
  Database,
  ChevronRight,
  FileUp,
  Globe,
  Layers,
  MapPin,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Table2,
  Trash2,
  TriangleAlert,
  Type,
  Upload,
  X,
  ArrowLeft,
} from 'lucide-react';
import { useRef, useState, type ComponentType, type DragEvent } from 'react';
import { FilterMenu, type FilterCategory, type FilterValue } from '../support/FilterMenu';
import { api } from '../../api';
import { FreshnessBadge } from '@grids/viz';
import { DurationInput, fromMinutes, toMinutes } from './Duration';
import { useProject } from './context';
import { KIND } from './ConnectionsTab';
import { DatasetRows } from './DataTab';
import { parseCsv } from './EntitiesTab';
import { bigTrigger, ChoiceSelect } from './fields';
import { BRAND_ICON, DATASET_ICON } from './DbIcons';

/** Where a dataset's rows come from: the names the list, its filter and the New dataset window all use. */
const GROUPS = [
  ['database', 'Database'],
  ['form', 'Forms'],
  ['entity', 'Entities'],
  ['file', 'Files and APIs'],
  ['combined', 'Combined'],
  ['rows', 'Imported'],
] as const;
type Group = (typeof GROUPS)[number][0];
const GROUP_LABEL = Object.fromEntries(GROUPS) as Record<Group, string>;
const groupOf = (d: DatasetDto, conns: Map<string, { name: string; kind: string }>): Group => {
  const s = d.source;
  if (s.type === 'rows') return 'rows';
  if (s.type === 'connection') return 'database';
  const [only, more] = s.inputs;
  if (!only || more || only.kind === 'dataset') return 'combined';
  if (only.kind === 'form') return 'form';
  if (only.kind === 'connection') return isDatabaseKind(conns.get(only.ref)?.kind ?? '') ? 'database' : 'file';
  return 'entity';
};
const LANG_LABEL = { python: 'Python', r: 'R', javascript: 'JavaScript' } as const;

/** When the rows were last loaded: "2 days ago", and a click shows the date and time instead. */
function LoadedAt({ at, live }: { at: string | null | undefined; live?: boolean }) {
  const [exact, setExact] = useState(false);
  if (!at)
    return <div className="mt-0.5 text-zinc-500">{live ? 'Not queried yet' : 'Never loaded'}</div>;
  return (
    <button
      type="button"
      onClick={() => setExact(!exact)}
      title={exact ? 'Show how long ago' : 'Show the date and time'}
      className="mt-0.5 text-zinc-500 hover:text-ink hover:underline"
    >
      {live && !exact ? `Queried ${relTime(at)}` : exact ? dateTime(at) : relTime(at)}
    </button>
  );
}

/** The mark and the words for where a dataset's rows come from. */
function originOf(d: DatasetDto, conns: Map<string, { name: string; kind: string }>) {
  const s = d.source;
  if (s.type === 'connection') {
    const c = conns.get(s.connection);
    const kind = (c?.kind ?? 'postgres') as keyof typeof BRAND_ICON;
    return {
      Icon: BRAND_ICON[kind] ?? BRAND_ICON.postgres,
      title: s.table ? 'Table' : 'SQL',
      detail: `${c?.name ?? s.connection}${s.table ? ` · ${s.table}` : ''}`,
    };
  }
  if (s.type === 'local')
    return {
      Icon: DATASET_ICON.sql,
      title: 'SQL',
      detail: s.inputs.length ? `over ${s.inputs.map((i) => i.ref).join(', ')}` : 'DuckDB',
    };
  if (s.type === 'script')
    return {
      Icon: DATASET_ICON[s.language],
      title: LANG_LABEL[s.language],
      detail: s.inputs.length ? `over ${s.inputs.map((i) => i.ref).join(', ')}` : 'Code',
    };
  return { Icon: DATASET_ICON.rows, title: 'Rows', detail: 'Uploaded or written by an automation' };
}

const IconBtn = ({
  label,
  title,
  icon: I,
  onClick,
  danger,
  busy,
}: {
  label: string;
  title: string;
  icon: typeof Pencil;
  onClick(): void;
  danger?: boolean;
  busy?: boolean;
}) => (
  <button
    type="button"
    aria-label={label}
    title={title}
    disabled={busy}
    onClick={onClick}
    className={cx(
      'p-1.5 text-zinc-500 hover:bg-zinc-100 disabled:opacity-60',
      danger ? 'hover:text-red-700' : 'hover:text-ink',
    )}
  >
    <I className={cx('size-4', busy && 'animate-spin')} />
  </button>
);

/** Datasets: tables of rows that dashboards chart. Made from SQL on a database, SQL over forms, files and APIs, or filled by a job or an upload. */
export function DatasetsTab() {
  const { tenantId, project, base, can } = useProject();
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const datasets = useQuery({
    queryKey: ['datasets', tenantId, project.key],
    queryFn: () => api.datasets(tenantId, project.key),
  });
  const connections = useQuery({
    queryKey: ['connections', tenantId, project.key],
    queryFn: () => api.connections(tenantId, project.key),
    enabled: can('manager'),
  });
  const dashboards = useQuery({
    queryKey: ['dashboards', tenantId, project.key],
    queryFn: () => api.dashboards(tenantId, project.key),
  });
  /** Dataset key to the dashboards whose widgets read it. */
  const usedBy = new Map<string, Set<string>>();
  for (const dash of dashboards.data ?? [])
    for (const w of dash.widgets) {
      const k = (w.query as { dataset?: string } | undefined)?.dataset;
      if (k) usedBy.set(k, (usedBy.get(k) ?? new Set()).add(dash.name));
    }
  const conns = new Map(
    (connections.data ?? []).map((c) => [c.key, { name: c.name, kind: c.kind }]),
  );
  const [q, setQ] = useState('');
  const [filters, setFilters] = useState<FilterValue>({});
  const categories: FilterCategory[] = [
    {
      id: 'type',
      label: 'Source',
      icon: Layers,
      options: GROUPS.map(([value, label]) => ({ value, label })),
    },
    {
      id: 'usage',
      label: 'Usage',
      icon: BarChart3,
      options: [
        { value: 'used', label: 'Used by a dashboard' },
        { value: 'unused', label: 'Unused' },
      ],
    },
  ];
  const matches = (d: DatasetDto) => {
    const t = filters.type ?? [];
    const u = filters.usage ?? [];
    return (
      (!t.length || t.includes(groupOf(d, conns))) &&
      (!u.length || u.includes(usedBy.has(d.key) ? 'used' : 'unused'))
    );
  };
  const filtered = Object.values(filters).some((v) => v.length);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<DatasetDto | null>(null);
  const [importing, setImporting] = useState<DatasetDto | 'new' | null>(null);
  const [view, setView] = useState<string | null>(null);
  const remove = useMutation({
    mutationFn: (key: string) => api.deleteDataset(tenantId, project.key, key),
    onSuccess: (d) => qc.setQueryData(['datasets', tenantId, project.key], d),
  });
  const refresh = useMutation({
    mutationFn: (key: string) => api.refreshDataset(tenantId, project.key, key),
    onSuccess: (d, key) => {
      qc.setQueryData(['datasets', tenantId, project.key], d);
      void qc.invalidateQueries({ queryKey: ['dataset-rows', tenantId, project.key, key] });
      toast(
        `${d.find((x) => x.key === key)?.rowCount.toLocaleString() ?? 0} rows ${d.find((x) => x.key === key)?.freshness.live ? 'returned' : 'loaded'}`,
      );
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: ['datasets', tenantId, project.key] }),
  });
  const edit = (d: DatasetDto) =>
    d.source.type === 'rows'
      ? setEditing(d)
      : void navigate({ to: `${base}/datasets/${d.key}/edit` });
  return (
    <>
      <SectionHead
        title="Datasets"
        description="Tables for dashboard widgets, from databases, forms, files, APIs or other datasets."
        actions={
          can('manager') ? (
            <Button icon={Plus} onClick={() => setCreating(true)}>
              New dataset
            </Button>
          ) : undefined
        }
      />
      <ErrorNotice error={datasets.error ?? remove.error ?? refresh.error} />
      {datasets.isPending ? (
        <Loading />
      ) : datasets.data && !datasets.data.length ? (
        <Panel flush>
          <Table
            head={['Dataset', 'Rows', 'Freshness', 'Used by', '']}
            empty={
              <Empty icon={Database} title="No datasets yet">
                A dataset is a table that dashboard widgets can chart. Start from a database, a form, a file or API, or import a spreadsheet.
              </Empty>
            }
          >
            {[]}
          </Table>
        </Panel>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <div className="w-full sm:w-72">
              <Input
                icon={Search}
                aria-label="Search datasets"
                placeholder="Search datasets…"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </div>
            <FilterMenu categories={categories} value={filters} onChange={setFilters} />
            {filtered && (
              <button
                type="button"
                onClick={() => setFilters({})}
                className="inline-flex h-9 items-center gap-1 text-xs text-zinc-500 hover:text-ink"
              >
                <X className="size-3.5" /> Clear
              </button>
            )}
          </div>
          <Panel flush>
            {(() => {
              const shown = (datasets.data ?? []).filter(
                (d) =>
                  matches(d) &&
                  `${d.name} ${d.key} ${d.description} ${d.columns.join(' ')}`
                    .toLowerCase()
                    .includes(q.trim().toLowerCase()),
              );
              const sections = GROUPS.map(([g, label]) => [label, shown.filter((d) => groupOf(d, conns) === g)] as const);
              if (!shown.length)
                return (
                  <p className="px-4 py-8 text-center text-sm text-zinc-500">No datasets match.</p>
                );
              return sections.map(([title, rows]) =>
                rows.length ? (
                  <section key={title}>
                    <h3 className="border-y border-zinc-100 bg-zinc-50 px-4 py-2 text-[11px] font-medium uppercase tracking-widest text-zinc-500 first:border-t-0">
                      {title}
                    </h3>
                    <ul className="divide-y divide-zinc-100">
                      {rows.map((d) => {
                        const o = originOf(d, conns);
                        const reads =
                          d.source.type === 'local' || d.source.type === 'script'
                            ? d.source.inputs.map((i) => i.ref)
                            : [];
                        const used = [...(usedBy.get(d.key) ?? [])];
                        return (
                          <li
                            key={d.key}
                            className="group flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 hover:bg-zinc-50"
                          >
                            <o.Icon className="size-7 shrink-0" />
                            <div className="min-w-0 flex-1 basis-64">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                <button
                                  type="button"
                                  onClick={() => setView(d.key)}
                                  className="truncate text-start text-sm font-semibold hover:text-accent-700 hover:underline"
                                >
                                  {d.name}
                                </button>
                                {d.source.type === 'script' && (
                                  <span className="border border-zinc-200 bg-zinc-50 px-1.5 text-[11px] text-zinc-600">{o.title}</span>
                                )}
                                {reads.length > 0 && (
                                  <span className="truncate text-xs text-zinc-500">
                                    reads {reads.join(', ')}
                                  </span>
                                )}
                              </div>
                              <div className="truncate text-xs text-zinc-500">
                                {d.description || o.detail}
                              </div>
                            </div>
                            <div className="w-20 text-end">
                              <div className="num text-sm font-semibold">
                                {d.rowCount.toLocaleString()}
                              </div>
                              <div
                                className="text-[11px] text-zinc-500"
                                title={
                                  d.freshness.live
                                    ? 'The rows the last query returned. Nothing is stored.'
                                    : undefined
                                }
                              >
                                {d.freshness.live ? 'rows seen' : 'rows'}
                              </div>
                            </div>
                            <div className="flex w-36 flex-col items-center text-center text-xs">
                              {d.refreshError ? (
                                <span
                                  className="block truncate text-red-700"
                                  title={d.refreshError}
                                >
                                  Refresh failed
                                </span>
                              ) : (
                                <FreshnessBadge value={d.freshness} compact />
                              )}
                              <LoadedAt at={d.lastMaterialisedAt} live={d.freshness.live} />
                            </div>
                            <div className="w-28 text-xs text-zinc-500" title={used.join(', ')}>
                              {used.length ? (
                                <span className="inline-flex items-center gap-1">
                                  <BarChart3 className="size-3.5" /> {used.length} dashboard
                                  {used.length === 1 ? '' : 's'}
                                </span>
                              ) : (
                                'Unused'
                              )}
                            </div>
                            <span className="flex items-center justify-end gap-0.5">
                              <IconBtn
                                label={`See the rows of ${d.name}`}
                                title="Rows"
                                icon={Table2}
                                onClick={() => setView(d.key)}
                              />
                              {can('manager') && d.source.type !== 'rows' && (
                                <IconBtn
                                  label={`${d.freshness.live ? 'Query' : 'Refresh'} ${d.name}`}
                                  title={d.freshness.live ? 'Query now' : 'Refresh'}
                                  icon={RefreshCw}
                                  busy={refresh.isPending && refresh.variables === d.key}
                                  onClick={() => refresh.mutate(d.key)}
                                />
                              )}
                              {can('manager') && d.source.type === 'rows' && (
                                <IconBtn
                                  label={`Import into ${d.name}`}
                                  title="Import"
                                  icon={Upload}
                                  onClick={() => setImporting(d)}
                                />
                              )}
                              {can('manager') && (
                                <>
                                  <IconBtn
                                    label={`Edit ${d.name}`}
                                    title="Edit"
                                    icon={Pencil}
                                    onClick={() => edit(d)}
                                  />
                                  <IconBtn
                                    label={`Delete ${d.name}`}
                                    title="Delete"
                                    icon={Trash2}
                                    danger
                                    onClick={async () =>
                                      (await confirmDialog(
                                        used.length
                                          ? `Delete ${d.name}? ${used.length} dashboard${used.length === 1 ? ' uses' : 's use'} it (${used.join(', ')}).`
                                          : d.freshness.live
                                            ? `Delete ${d.name}?`
                                            : `Delete ${d.name} and its rows?`,
                                      )) && remove.mutate(d.key)
                                    }
                                  />
                                </>
                              )}
                            </span>
                            {d.refreshError && (
                              <p className="w-full basis-full ps-10 text-xs text-red-700">
                                {d.refreshError}
                              </p>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                ) : null,
              );
            })()}
          </Panel>
        </>
      )}
      {creating && (
        <NewDatasetDialog
          onImport={() => (setCreating(false), setImporting('new'))}
          onClose={() => setCreating(false)}
        />
      )}
      {editing && <DatasetDialog dataset={editing} onReplace={() => (setImporting(editing), setEditing(null))} onClose={() => setEditing(null)} />}
      {importing && (
        <ImportDialog
          dataset={importing === 'new' ? null : importing}
          onChange={importing === 'new' ? () => (setImporting(null), setCreating(true)) : undefined}
          onClose={() => setImporting(null)}
        />
      )}
      {view && <DatasetRows datasetKey={view} onClose={() => setView(null)} />}
    </>
  );
}

type Origin = 'database' | 'form' | 'entity' | 'file' | 'dataset' | 'import';

const kindOf = (k: string) => (KIND as Record<string, (typeof KIND)[keyof typeof KIND]>)[k];

/** Making a dataset: where the data is, then which one. It opens on its rows, named after what was picked. */
function NewDatasetDialog({ onImport, onClose }: { onImport(): void; onClose(): void }) {
  const { tenantId, project, base } = useProject();
  const navigate = useNavigate();
  const sources = useQuery({
    queryKey: ['sql-sources', tenantId, project.key],
    queryFn: () => api.localSources(tenantId, project.key),
  });
  const existing = useQuery({ queryKey: ['datasets', tenantId, project.key], queryFn: () => api.datasets(tenantId, project.key) });
  const [origin, setOrigin] = useState<Origin | null>(null);
  const [find, setFind] = useState('');
  const src = sources.data;
  const columns = (n: number) => `${n} column${n === 1 ? '' : 's'}`;
  const connections = (db: boolean) =>
    (src?.connections ?? [])
      .filter((c) => isDatabaseKind(c.kind) === db)
      .map((c) => ({ key: c.key, name: c.name, text: kindOf(c.kind)?.label ?? c.kind, icon: kindOf(c.kind)?.icon }));
  type Item = { key: string; name: string; text: string; icon?: ComponentType<{ className?: string }> };
  const choices: { id: Origin; icon: typeof Database; title: string; text: string; items: Item[]; none: string }[] = [
    {
      id: 'form',
      icon: ClipboardList,
      title: GROUP_LABEL.form,
      text: 'The answers to a form',
      items: (src?.forms ?? []).map((f) => ({ key: f.key, name: f.name, text: columns(f.columns.length) })),
      none: 'No forms yet',
    },
    {
      id: 'entity',
      icon: MapPin,
      title: GROUP_LABEL.entity,
      text: 'The entities of one type',
      items: (src?.entities ?? []).map((e) => ({ key: e.key, name: e.name, text: columns(e.columns.length) })),
      none: 'No entity types yet',
    },
    {
      id: 'dataset',
      icon: Layers,
      title: GROUP_LABEL.combined,
      text: 'Start from a dataset, then filter it or join others',
      items: (src?.datasets ?? []).map((d) => ({ key: d.key, name: d.name, text: columns(d.columns.length) })),
      none: 'No datasets yet',
    },
    {
      id: 'database',
      icon: Database,
      title: GROUP_LABEL.database,
      text: 'A table on one of your connections',
      items: connections(true),
      none: 'Add one under Connections',
    },
    {
      id: 'file',
      icon: Globe,
      title: GROUP_LABEL.file,
      text: 'A hosted spreadsheet or an API',
      items: connections(false),
      none: 'Add one under Connections',
    },
    { id: 'import', icon: Upload, title: 'Import data', text: 'A CSV or Excel file from your computer', items: [], none: '' },
  ];
  const chosen = choices.find((c) => c.id === origin);
  /** The name of what it reads, numbered when a dataset has it already. It can be changed in the editor. */
  const freeName = (from: string) => {
    const slug = (v: string) => v.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').replace(/^(\d)/, 'd_$1');
    const used = new Set((existing.data ?? []).flatMap((d) => [d.key, d.name.trim().toLowerCase()]));
    let name = from;
    for (let i = 2; used.has(name.toLowerCase()) || used.has(slug(name)); i++) name = `${from} ${i}`;
    return name;
  };
  const go = (item: Item) => {
    if (origin === 'database') void navigate({ to: `${base}/datasets/new`, search: { type: 'connection', from: item.key } });
    else
      void navigate({
        to: `${base}/datasets/new`,
        search: { type: 'local', from: `${origin === 'file' ? 'source' : origin}:${item.key}`, name: freeName(item.name) },
      });
    onClose();
  };
  const row = (key: string, Icon: ComponentType<{ className?: string }>, title: string, text: string, onClick: () => void, off?: string) => (
    <li key={key}>
      <button
        type="button"
        disabled={!!off}
        onClick={onClick}
        className="group flex w-full items-center gap-3 bg-snow px-3 py-2.5 text-start hover:bg-accent-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-600 disabled:cursor-not-allowed disabled:bg-zinc-50"
      >
        <Icon className={cx('size-5 shrink-0', off ? 'text-zinc-400' : 'text-accent-700')} />
        <span className={cx('min-w-0 flex-1', off && 'opacity-60')}>
          <span className="block truncate text-sm font-medium">{title}</span>
          <span className="block truncate text-xs text-zinc-500">{text}</span>
        </span>
        {off ? <span className="shrink-0 text-xs text-zinc-500">{off}</span> : <ChevronRight className="size-4 shrink-0 text-zinc-400 group-hover:text-accent-700" />}
      </button>
    </li>
  );
  const items = (chosen?.items ?? []).filter((i) => i.name.toLowerCase().includes(find.trim().toLowerCase()));
  return (
    <Dialog open wide onClose={onClose} title={chosen ? `New dataset from ${chosen.title === GROUP_LABEL.file ? 'a file or API' : { form: 'a form', entity: 'entities', dataset: 'a dataset', database: 'a database' }[chosen.id as string]}` : 'New dataset'} description={chosen ? undefined : 'Where is the data?'}>
      {sources.isPending || existing.isPending ? (
        <Loading />
      ) : sources.error ? (
        <ErrorNotice error={sources.error} />
      ) : !chosen ? (
        <ul className="divide-y divide-zinc-100 border border-zinc-200">
          {choices.map((c) => row(c.id, c.icon, c.title, c.text, () => (c.id === 'import' ? onImport() : (setOrigin(c.id), setFind(''))), c.id !== 'import' && !c.items.length ? c.none : undefined))}
        </ul>
      ) : (
        <div className="space-y-3">
          <button type="button" onClick={() => setOrigin(null)} className="inline-flex items-center gap-1.5 text-xs font-medium text-accent-700 hover:underline">
            <ArrowLeft className="size-3.5" /> Back
          </button>
          {chosen.items.length > 8 && <Input icon={Search} aria-label="Find" placeholder="Find" value={find} onChange={(e) => setFind(e.target.value)} autoFocus />}
          <ul className="max-h-[55vh] divide-y divide-zinc-100 overflow-y-auto border border-zinc-200">
            {items.map((i) => row(i.key, i.icon ?? chosen.icon, i.name, i.text, () => go(i)))}
            {!items.length && <li className="px-3 py-2.5 text-sm text-zinc-500">Nothing matches.</li>}
          </ul>
        </div>
      )}
    </Dialog>
  );
}

type Cell = string | number | boolean | null;
type ImportRow = Record<string, Cell>;
/** Most rows one import may carry. */
const MAX_IMPORT_ROWS = 50_000;

/** Rows from a spreadsheet, the first row as names. Blank and repeated names are made unique, and the change is noted. */
function toRows(grid: unknown[][]): { rows: ImportRow[]; notes: string[] } {
  const [head, ...body] = grid.filter((r) =>
    r.some((c) => c !== null && c !== undefined && c !== ''),
  );
  if (!head) return { rows: [], notes: [] };
  const notes: string[] = [];
  const seen = new Set<string>();
  const names = head.map((h, i) => {
    let n = String(h ?? '').trim();
    if (!n) {
      n = `column_${i + 1}`;
      notes.push(`Column ${i + 1} had no name, so it is called ${n}.`);
    }
    const base = n;
    for (let k = 2; seen.has(n); k++) n = `${base}_${k}`;
    if (n !== base)
      notes.push(`The name ${base} appears more than once. The later one is called ${n}.`);
    seen.add(n);
    return n;
  });
  return { rows: body.map((r) => Object.fromEntries(names.map((n, i) => [n, cell(r[i])]))), notes };
}
function cell(v: unknown): Cell {
  if (v === null || v === undefined || v === '') return null;
  if (v instanceof Date)
    return v.getUTCHours() + v.getUTCMinutes() + v.getUTCSeconds() === 0
      ? v.toISOString().slice(0, 10)
      : v.toISOString();
  return typeof v === 'number' || typeof v === 'boolean' ? v : String(v);
}

type ColType = 'number' | 'date' | 'yes/no' | 'text' | 'empty';
const DATE = /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}.*)?$/;
const typeOf = (v: Cell): Exclude<ColType, 'empty'> =>
  typeof v === 'number'
    ? 'number'
    : typeof v === 'boolean'
      ? 'yes/no'
      : typeof v === 'string' && DATE.test(v)
        ? 'date'
        : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))
          ? 'number'
          : 'text';

/** What is in the file, and what is wrong with it: problems stop the import, notes are worth a look. */
function check(rows: ImportRow[], existing: DatasetDto | null, parseNotes: string[]) {
  const cols = rows[0] ? Object.keys(rows[0]) : [];
  const problems: string[] = [];
  const notes = [...parseNotes];
  if (!rows.length)
    problems.push(
      'The file has no rows. The first row must hold the column names, with data under it.',
    );
  if (rows.length > MAX_IMPORT_ROWS)
    problems.push(
      `The file has ${rows.length.toLocaleString()} rows. One import takes up to ${MAX_IMPORT_ROWS.toLocaleString()}. Split it, or load it from a database.`,
    );
  const types: Record<string, ColType> = {};
  for (const c of cols) {
    const seen = new Map<string, number>();
    let empty = 0;
    for (const r of rows) {
      const v = r[c] ?? null;
      if (v === null) empty++;
      else seen.set(typeOf(v), (seen.get(typeOf(v)) ?? 0) + 1);
    }
    types[c] =
      seen.size === 0
        ? 'empty'
        : ([...seen.entries()].sort((x, y) => y[1] - x[1])[0]![0] as ColType);
    if (seen.size === 0) notes.push(`${c} is empty in every row.`);
    else if (seen.size > 1)
      notes.push(`${c} mixes ${[...seen.keys()].join(' and ')} values. It is read as ${types[c]}.`);
    else if (empty > rows.length / 2)
      notes.push(
        `${c} is empty in ${empty.toLocaleString()} of ${rows.length.toLocaleString()} rows.`,
      );
  }
  if (existing && cols.length) {
    const have = new Set(existing.columns);
    const added = cols.filter((c) => !have.has(c));
    const missing = existing.columns.filter((c) => !cols.includes(c));
    if (added.length) notes.push(`New columns, added to the dataset: ${added.join(', ')}.`);
    if (missing.length) notes.push(`Not in this file, left empty: ${missing.join(', ')}.`);
  }
  return { cols, types, problems, notes };
}

const keyOf = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/^(\d)/, 'd_$1')
    .slice(0, 60) || 'dataset';

/** Import data in two steps: pick the file and see what is in it (with what is wrong), then name it and load it. */
function ImportDialog({
  dataset,
  onChange,
  onClose,
}: {
  dataset: DatasetDto | null;
  onChange?(): void;
  onClose(): void;
}) {
  const { tenantId, project } = useProject();
  const qc = useQueryClient();
  const toast = useToast();
  const taken = new Set(
    (qc.getQueryData<DatasetDto[]>(['datasets', tenantId, project.key]) ?? []).map((d) => d.key),
  );
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [file, setFile] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [grid, setGrid] = useState<{ rows: ImportRow[]; notes: string[] } | null>(null);
  const [sheets, setSheets] = useState<{ sheet: string; data: unknown[][] }[]>([]);
  const [sheet, setSheet] = useState(0);
  const [mode, setMode] = useState<'replace' | 'append'>('replace');
  const [problem, setProblem] = useState('');
  const rows = grid?.rows ?? null;
  const report = grid ? check(grid.rows, dataset, grid.notes) : null;
  const ok = !!rows?.length && !report?.problems.length;
  const load = (g: { rows: ImportRow[]; notes: string[] }) => {
    setGrid(g);
  };
  const take = async (f: File | undefined) => {
    if (!f) return;
    setProblem('');
    try {
      const ext = f.name.split('.').pop()?.toLowerCase();
      if (ext === 'xlsx') {
        const { default: readXlsx } = await import('read-excel-file/browser');
        const all = (await readXlsx(f)) as { sheet: string; data: unknown[][] }[];
        if (!all.length) throw new Error('empty');
        setSheets(all);
        setSheet(0);
        load(toRows(all[0]!.data));
      } else if (ext === 'csv' || ext === 'tsv' || ext === 'txt') {
        setSheets([]);
        load({ rows: parseCsv(await f.text(), ext === 'tsv' ? '\t' : ','), notes: [] });
      } else throw new Error('type');
      setFile(f.name);
      if (!dataset && !name)
        setName(
          f.name
            .replace(/\.[^.]+$/, '')
            .replace(/[_-]+/g, ' ')
            .replace(/\s+/g, ' ')
            .trim(),
        );
    } catch (e) {
      setGrid(null);
      setFile('');
      setProblem(
        (e as Error).message === 'type'
          ? 'Use a .csv, .tsv or .xlsx file.'
          : 'That file could not be read. Check that it is a spreadsheet with a header row.',
      );
    }
  };
  const run = useMutation({
    mutationFn: async () => {
      let key = dataset?.key ?? '';
      if (!dataset) {
        const base = keyOf(name);
        key = base;
        for (let n = 2; taken.has(key); n++) key = `${base}_${n}`;
        await api.saveDataset(tenantId, project.key, {
          key,
          name: name.trim(),
          description: description.trim(),
          source: { type: 'rows' },
          settings: { timeColumn: null, metrics: [], parameters: [] },
        });
      }
      return api.uploadDatasetRows(tenantId, project.key, key, {
        mode: dataset ? mode : 'replace',
        rows: rows!,
      });
    },
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ['datasets', tenantId, project.key] });
      toast(
        `${r.added.toLocaleString()} rows loaded${dataset ? ` · ${r.rows.toLocaleString()} in total` : ''}`,
      );
      onClose();
    },
  });
  const cols = report?.cols ?? [];
  const TYPE_TONE: Record<ColType, string> = {
    number: 'text-sky-700',
    date: 'text-violet-700',
    'yes/no': 'text-emerald-700',
    text: 'text-zinc-500',
    empty: 'text-zinc-400',
  };
  const pick = () => input.current?.click();
  const drop = {
    onDragOver: (e: DragEvent) => {
      if (!e.dataTransfer.types.includes('Files')) return;
      e.preventDefault();
      setOver(true);
    },
    onDragLeave: () => setOver(false),
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      setOver(false);
      void take(e.dataTransfer.files[0]);
    },
  };
  return (
    <Dialog
      open
      wide
      onClose={onClose}
      title={dataset ? `Import into ${dataset.name}` : 'Import data'}
      description="A CSV or Excel file from your computer, with column names in the first row."
      footer={
        <>
          {!dataset && onChange && (
            <Button variant="secondary" icon={ArrowLeft} className="me-auto" onClick={onChange}>
              Back
            </Button>
          )}
          <Button onClick={() => run.mutate()} loading={run.isPending} disabled={!ok || (!dataset && !name.trim())}>
            {ok ? `Import ${rows!.length.toLocaleString()} rows` : 'Import'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <ErrorNotice error={run.error} />
        <input ref={input} type="file" hidden accept=".csv,.tsv,.txt,.xlsx" onChange={(e) => (void take(e.target.files?.[0]), (e.target.value = ''))} />
        {!rows ? (
          <button
            type="button"
            aria-label="Choose or drop a CSV or Excel file"
            onClick={pick}
            {...drop}
            className={cx(
              'flex w-full cursor-pointer flex-col items-center gap-2 border border-dashed px-4 py-16 text-center focus-visible:outline-2 focus-visible:outline-accent-600',
              over ? 'border-accent-600 bg-accent-50' : 'border-zinc-300 bg-zinc-50 hover:border-accent-600 hover:bg-accent-50',
            )}
          >
            <FileUp className="size-6 text-zinc-400" aria-hidden />
            <span className="text-sm text-zinc-700">{over ? 'Drop the file' : 'Drop a file here, or click to choose one'}</span>
            <span className="text-xs text-zinc-400">.csv, .tsv or .xlsx</span>
          </button>
        ) : (
          // Once a file is in, it takes one line; another can still be dropped on it.
          <div className="flex items-stretch gap-2">
          <div {...drop} className={cx('flex min-w-0 flex-1 items-center gap-3 border px-3 py-2', over ? 'border-accent-600 bg-accent-50' : 'border-zinc-300')}>
            <FileUp className="size-5 shrink-0 text-zinc-500" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{file}</p>
              <p className="text-xs text-zinc-500">
                {rows.length.toLocaleString()} rows · {cols.length} columns
              </p>
            </div>
          </div>
          <Button className="h-auto shrink-0 self-stretch" variant="secondary" icon={RefreshCw} onClick={pick}>
            Replace file
          </Button>
          </div>
        )}
        {problem && <p className="text-xs text-red-700">{problem}</p>}
        {!!rows && sheets.length > 1 && (
          <Field label="Sheet" intro="The sheet to read">
            <Listbox<string>
              label="Sheet"
              value={String(sheet)}
              onChange={(v) => (setSheet(Number(v)), load(toRows(sheets[Number(v)]!.data)))}
              options={sheets.map((x, i) => ({ value: String(i), label: x.sheet }))}
              trigger={bigTrigger(Table2, sheets[sheet]?.sheet ?? '', `One of ${sheets.length} sheets in the file`)}
            />
          </Field>
        )}
        {!!rows && !dataset && (
          <Field label="Name" required intro="What people see">
            <Input aria-label="Name" icon={Type} placeholder="e.g. District targets" value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
        )}
        {!!rows && !dataset && (
          <Field label="Description" intro="What the rows are, for the people who build dashboards">
            <Textarea aria-label="Description" placeholder="e.g. Credit balances for each patient, from both systems" value={description} maxLength={500} className="min-h-16" onChange={(e) => setDescription(e.target.value)} />
          </Field>
        )}
        {!!rows && dataset && (
          <Field label="Existing rows" intro="What happens to what is there now">
            <ChoiceSelect<'replace' | 'append'>
              label="Existing rows"
              value={mode}
              onChange={setMode}
              options={{
                replace: { label: 'Replace', text: `Remove the ${dataset.rowCount.toLocaleString()} rows there now`, icon: Trash2 },
                append: { label: 'Append', text: 'Add to the rows already there', icon: Plus },
              }}
            />
          </Field>
        )}
        {report?.problems.map((m) => (
          <p key={m} className="flex items-start gap-2 border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
            <AlertCircle className="mt-px size-3.5 shrink-0" /> {m}
          </p>
        ))}
        {!!report?.notes.length && (
          <ul className="space-y-1 border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            {report.notes.slice(0, 6).map((m) => (
              <li key={m} className="flex items-start gap-2">
                <TriangleAlert className="mt-px size-3.5 shrink-0" /> {m}
              </li>
            ))}
            {report.notes.length > 6 && <li className="ps-5">and {report.notes.length - 6} more</li>}
          </ul>
        )}
        {!!rows?.length && report && (
          <div className="overflow-x-auto border border-zinc-200">
            <table className="w-full text-xs">
              <thead className="bg-zinc-50">
                <tr>
                  {cols.map((c) => (
                    <th key={c} className="whitespace-nowrap px-2 py-1.5 text-start font-medium">
                      {c}
                      <span className={cx('block text-[11px] font-normal', TYPE_TONE[report.types[c]!])}>{report.types[c]}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, 5).map((r, i) => (
                  <tr key={i} className="border-t border-zinc-100">
                    {cols.map((c) => (
                      <td key={c} className="whitespace-nowrap px-2 py-1">
                        {r[c] === null ? <span className="text-zinc-400">empty</span> : String(r[c])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length > 5 && <p className="border-t border-zinc-100 px-2 py-1.5 text-xs text-zinc-500">The first 5 of {rows.length.toLocaleString()} rows.</p>}
          </div>
        )}
      </div>
    </Dialog>
  );
}

/** The name, description and settings of an imported dataset. */
function DatasetDialog({ dataset, onReplace, onClose }: { dataset: DatasetDto; onReplace(): void; onClose(): void }) {
  const { tenantId, project } = useProject();
  const qc = useQueryClient();
  const [f, setF] = useState({
    name: dataset.name,
    description: dataset.description,
    every: fromMinutes(dataset.freshnessMinutes),
    date: dataset.settings.timeColumn,
  });
  const save = useMutation({
    mutationFn: () =>
      api.saveDataset(
        tenantId,
        project.key,
        {
          key: dataset.key,
          name: f.name,
          description: f.description,
          columns: dataset.columns,
          freshnessMinutes: toMinutes(f.every),
          source: dataset.source,
          settings: {
            ...dataset.settings,
            timeColumn: f.date,
          },
        },
        dataset.key,
      ),
    onSuccess: (list) => {
      qc.setQueryData(['datasets', tenantId, project.key], list);
      onClose();
    },
  });
  // Replacing the file opens the import window, so changes typed here would be lost.
  const changed = f.name !== dataset.name || f.description !== dataset.description || f.date !== dataset.settings.timeColumn || toMinutes(f.every) !== dataset.freshnessMinutes;
  return (
    <Dialog
      open
      wide
      onClose={onClose}
      title={`Edit ${dataset.name}`}
      footer={
        <Button onClick={() => save.mutate()} loading={save.isPending} disabled={!f.name.trim()}>
          Save
        </Button>
      }
    >
      <div className="space-y-4">
        <ErrorNotice error={save.error} />
        <div className="flex items-stretch gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-3 border border-zinc-300 px-3 py-2">
          <FileUp className="size-5 shrink-0 text-zinc-500" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">Uploaded data</p>
            <p className="text-xs text-zinc-500">
              {dataset.rowCount.toLocaleString()} rows · {dataset.columns.length} columns{changed ? ' · save your changes before replacing the file' : ''}
            </p>
          </div>
        </div>
        <Button className="h-auto shrink-0 self-stretch" variant="secondary" icon={RefreshCw} disabled={changed} onClick={onReplace}>
          Replace file
        </Button>
        </div>
        <Field label="Name" required intro="What people see">
          <Input aria-label="Name" icon={Type} placeholder="e.g. District targets" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus />
        </Field>
        <Field label="Description" intro="What the rows are, for the people who build dashboards">
          <Textarea aria-label="Description" placeholder="e.g. Cases reported by each clinic, one row a week" value={f.description} maxLength={500} className="min-h-16" onChange={(e) => setF({ ...f, description: e.target.value })} />
        </Field>
        {dataset.columns.length > 0 && (
          <Field label="Date column" intro="Dashboard periods and charts over time use it">
            <Listbox
              searchable={dataset.columns.length > 8}
              label="Date column"
              value={f.date ?? ''}
              onChange={(v) => setF({ ...f, date: v || null })}
              options={[{ value: '', label: 'None' }, ...dataset.columns.map((c) => ({ value: c, label: c }))]}
            />
          </Field>
        )}
        {!dataset.freshness.live && (
          <Field label="Show as stale after" intro="Marks the dataset as old on dashboards. Empty for never">
            <DurationInput value={f.every} onChange={(every) => setF({ ...f, every })} />
          </Field>
        )}
      </div>
    </Dialog>
  );
}
