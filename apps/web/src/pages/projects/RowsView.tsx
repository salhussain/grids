import { isDatabaseKind, type DatasetInputRef, type SqlResult } from '@grids/schema';
import { Button, cx, Field, Input, Listbox } from '@grids/ui';
import { ArrowDown, ArrowUp, Braces, ClipboardList, Code, Copy, Database, EyeOff, FileSpreadsheet, Filter, Globe, Layers, MapPin, Plus, Search, Table2, X } from 'lucide-react';
import { useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { contrastOn } from '../../theme';
import { KIND_ICON, type ColumnKind } from './columnTypes';
import { useProject } from './context';
import { bigTrigger } from './fields';
import { complete, inWords, OPERATORS, type SimpleQuery, type Test } from './simpleQuery';

/** A column the dataset can have: what it holds, and its SQL type when that is known. */
export interface Col {
  name: string;
  kind: ColumnKind;
  type: string;
}

/** What gets a window of its own outside the editor still wears the project's colour. */
export const brandVars = (color: string) =>
  ({ '--brand-600': color, '--brand-contrast': contrastOn(color) }) as CSSProperties;

/** A column that holds a time as well is compared by its day, so "on 3 May" finds all of 3 May. */
const byDay = (c: Col) => c.kind === 'date' && /timestamp|datetime/i.test(c.type);

const emptyTest = (c: Col): Test => ({
  name: c.name,
  op: OPERATORS[c.kind][0]![0],
  val: '',
  val2: '',
  kind: c.kind,
  ...(byDay(c) ? { day: true } : {}),
});

export interface FilterAt {
  left: number;
  top: number;
  /** The column it opens on. */
  name: string;
  /** Opened from a column's own heading, so the column is not asked for. */
  fixed?: boolean;
  /** The filter being changed. */
  test?: Test;
  index?: number;
}

/** One filter: a column, a test and a value. */
export function FilterPop({ at, columns, rows, onApply, onClose }: { at: FilterAt; columns: Col[]; rows: SqlResult['rows']; onApply(t: Test): void; onClose(): void }) {
  const { project } = useProject();
  const [t, setT] = useState<Test>(() => {
    const c = columns.find((x) => x.name === at.name) ?? columns[0]!;
    // The value is written for the column as it is now known, whatever the SQL had.
    return at.test ? { ...emptyTest(c), op: at.test.op, val: at.test.val, val2: at.test.val2 } : emptyTest(c);
  });
  const noValue = t.op === 'null' || t.op === 'notnull';
  const many = t.op === 'in' || t.op === 'notin';
  const type = t.kind === 'date' ? 'date' : t.kind === 'number' && !many ? 'number' : 'text';
  const apply = () => complete(t) && (onApply(t), onClose());
  // The values already on screen are offered while typing.
  const seen =
    t.kind === 'text' && !many
      ? [...new Set(rows.slice(0, 1000).map((r) => r[t.name]).filter((v): v is string => typeof v === 'string' && v !== '' && v.length < 80))].sort().slice(0, 50)
      : [];
  const value = (key: 'val' | 'val2', label: string) => (
    <Input
      autoFocus={key === 'val'}
      aria-label={label}
      placeholder={key === 'val2' ? 'and' : t.kind === 'date' ? undefined : 'Value'}
      type={type}
      step="any"
      className="[&::-webkit-calendar-picker-indicator]:text-zinc-500 [&[list]::-webkit-calendar-picker-indicator]:hidden!"
      list={seen.length && key === 'val' ? 'filter-values' : undefined}
      value={t[key]}
      onChange={(e) => setT({ ...t, [key]: e.target.value })}
      onKeyDown={(e) => e.key === 'Enter' && apply()}
    />
  );
  return createPortal(
    <div className="brand-scope fixed inset-0 z-[60]" style={brandVars(project.color)} onMouseDown={onClose}>
      <div
        role="dialog"
        aria-label="Filter"
        style={{ left: Math.max(8, Math.min(at.left, window.innerWidth - 296)), top: Math.max(8, Math.min(at.top, window.innerHeight - 270)) }}
        className="fixed w-72 space-y-2 border border-zinc-300 bg-snow p-3 text-ink shadow-raised"
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), onClose())}
      >
        {at.fixed ? (
          <p className="truncate text-sm font-medium">{t.name}</p>
        ) : (
          <Listbox
            label="Column"
            searchable={columns.length > 8}
            value={t.name}
            onChange={(name) => setT(emptyTest(columns.find((c) => c.name === name)!))}
            options={columns.map((c) => ({ value: c.name, label: c.name, icon: KIND_ICON[c.kind] }))}
          />
        )}
        <Listbox label="Test" value={t.op} onChange={(op) => setT({ ...t, op })} options={OPERATORS[t.kind].map(([value, label]) => ({ value, label }))} />
        {noValue ? null : t.kind === 'flag' ? (
          <Listbox
            label="Value"
            value={/^(false|no|0)$/i.test(t.val) ? 'false' : 'true'}
            onChange={(val) => setT({ ...t, val })}
            options={[
              { value: 'true', label: 'Yes' },
              { value: 'false', label: 'No' },
            ]}
          />
        ) : (
          <>
            {value('val', 'Value')}
            {t.op === 'between' && value('val2', 'Up to')}
            {seen.length > 0 && (
              <datalist id="filter-values">
                {seen.map((v) => (
                  <option key={v} value={v} />
                ))}
              </datalist>
            )}
          </>
        )}
        <div className="flex justify-end gap-2 pt-1">
          <Button size="sm" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button size="sm" disabled={!complete(t)} onClick={apply}>
            {at.test ? 'Done' : 'Add filter'}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** The right-click menu of the rows: order them, keep or drop what this cell says, hide the column. */
export function RowMenu({
  x,
  y,
  column,
  cell,
  onSort,
  onFilter,
  onTest,
  onHide,
  onClose,
}: {
  x: number;
  y: number;
  column: Col;
  cell?: { value: unknown };
  onSort(dir: 1 | -1): void;
  /** Left out when a query makes the rows: then they can be ordered and copied only. */
  onFilter?(): void;
  onTest?(t: Test): void;
  onHide?(): void;
  onClose(): void;
}) {
  const { project } = useProject();
  const empty = !!cell && (cell.value === null || cell.value === undefined || cell.value === '');
  const text = cell && !empty ? (typeof cell.value === 'object' ? JSON.stringify(cell.value) : String(cell.value)) : '';
  const base = emptyTest(column);
  const val = column.kind === 'date' ? text.slice(0, 10) : text;
  const short = val.length > 24 ? `${val.slice(0, 24)}…` : val;
  // An empty text is not the same as no value, so it is left to the filter window.
  const asTest = (not: boolean): Test | null =>
    !cell || cell.value === '' || (typeof cell.value === 'object' && cell.value !== null)
      ? null
      : empty
        ? { ...base, op: not ? 'notnull' : 'null', kind: 'text', day: undefined }
        : column.kind === 'flag' && not
          ? { ...base, op: '=', val: /^(true|yes|1)$/i.test(text) ? 'false' : 'true' }
          : { ...base, op: not ? '<>' : '=', val };
  const item = 'flex w-full items-center gap-2 px-3 py-1.5 text-start text-sm hover:bg-zinc-100';
  const row = (Icon: typeof Filter, label: ReactNode, fn: () => void) => (
    <button type="button" role="menuitem" className={item} onClick={() => (onClose(), fn())}>
      <Icon className="size-4 shrink-0 text-zinc-500" />
      <span className="min-w-0 truncate">{label}</span>
    </button>
  );
  const keep = asTest(false);
  const drop = asTest(true);
  return createPortal(
    <div className="brand-scope fixed inset-0 z-[60]" style={brandVars(project.color)} onMouseDown={onClose} onContextMenu={(e) => (e.preventDefault(), onClose())}>
      <div
        role="menu"
        style={{ left: Math.min(x, window.innerWidth - 264), top: Math.min(y, window.innerHeight - 260) }}
        className="fixed w-64 border border-zinc-300 bg-snow py-1 text-ink shadow-raised"
        onMouseDown={(e) => e.stopPropagation()}
      >
        {onTest && keep && drop && (
          <>
            {row(Filter, empty ? 'Only empty' : `Only “${short}”`, () => onTest(keep))}
            {row(X, empty ? 'Leave out empty' : `Leave out “${short}”`, () => onTest(drop))}
          </>
        )}
        {onFilter && row(Filter, 'Filter…', onFilter)}
        {row(ArrowUp, 'Sort ascending', () => onSort(1))}
        {row(ArrowDown, 'Sort descending', () => onSort(-1))}
        {onHide && row(EyeOff, `Remove ${column.name}`, onHide)}
        {text && row(Copy, 'Copy value', () => void navigator.clipboard.writeText(text))}
      </div>
    </div>,
    document.body,
  );
}

interface Sources {
  forms: { key: string; name: string }[];
  datasets: { key: string; name: string }[];
  entities: { key: string; name: string }[];
  connections: { key: string; name: string; kind: string }[];
}
const SOURCE_ICON = { form: ClipboardList, entity: MapPin, entity_types: Layers, dataset: Table2, connection: Globe } as const;
const SOURCE_LABEL = { form: 'Form', entity: 'Entities', entity_types: 'Entity types', dataset: 'Dataset', connection: 'Connection' } as const;
const fileIcon = (kind: string) => (kind === 'http' ? Globe : FileSpreadsheet);

/** The one thing a dataset without a query reads: a form, entities, a file or API, or another dataset. */
export function SourcePick({ input, sources, self, onPick, onPatch }: { input?: DatasetInputRef; sources?: Sources; self?: string; onPick(kind: DatasetInputRef['kind'], ref: string): void; onPatch(p: { endpoint?: string; path?: string }): void }) {
  const conn = (ref: string) => sources?.connections.find((c) => c.key === ref);
  const options = [
    ...(sources?.forms ?? []).map((f) => ({ value: `form:${f.key}`, label: f.name, icon: ClipboardList, group: 'Forms' })),
    ...(sources?.entities ?? []).map((e) => ({ value: `entity:${e.key}`, label: e.name, icon: MapPin, group: 'Entities' })),
    ...(sources ? [{ value: 'entity_types:entity_types', label: 'Entity types', icon: Layers, group: 'Entities' }] : []),
    ...(sources?.connections ?? []).filter((c) => !isDatabaseKind(c.kind)).map((c) => ({ value: `connection:${c.key}`, label: c.name, icon: fileIcon(c.kind), group: 'Files and APIs' })),
    ...(sources?.datasets ?? []).filter((d) => d.key !== self).map((d) => ({ value: `dataset:${d.key}`, label: d.name, icon: Table2, group: 'Datasets' })),
  ];
  const value = input ? `${input.kind}:${input.kind === 'entity_types' ? 'entity_types' : input.ref}` : '';
  const chosen = options.find((o) => o.value === value);
  const http = input?.kind === 'connection' && conn(input.ref)?.kind === 'http' ? input : null;
  return (
    <div className="space-y-2">
      <Listbox
        label="Source"
        searchable={options.length > 8}
        value={value}
        onChange={(v) => {
          const i = v.indexOf(':');
          if (v !== value) onPick(v.slice(0, i) as DatasetInputRef['kind'], v.slice(i + 1));
        }}
        options={options}
        trigger={bigTrigger(chosen?.icon ?? (input ? SOURCE_ICON[input.kind] : Plus), chosen?.label ?? input?.ref ?? 'Choose a source', chosen?.group ?? (input ? SOURCE_LABEL[input.kind] : 'A form, entities, a file or a dataset'))}
      />
      {http && (
        <>
          <Late icon={Globe} label="Endpoint" placeholder="/v1/items" value={http.endpoint ?? ''} onDone={(endpoint) => onPatch({ endpoint })} />
          <Late icon={Braces} label="Path to the rows" placeholder="data.items" value={http.path ?? ''} onDone={(path) => onPatch({ path })} />
        </>
      )}
    </div>
  );
}

/** A text that counts once it is finished (Enter, or leaving the box), so the API is not asked at every letter. */
function Late({ icon, label, placeholder, value, onDone }: { icon: typeof Globe; label: string; placeholder: string; value: string; onDone(v: string): void }) {
  const [text, setText] = useState(value);
  const done = () => text.trim() !== value && onDone(text.trim());
  return (
    <Field label={label}>
      <Input icon={icon} className="font-mono text-xs" placeholder={placeholder} value={text} onChange={(e) => setText(e.target.value)} onBlur={done} onKeyDown={(e) => e.key === 'Enter' && done()} />
    </Field>
  );
}

const Section = ({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) => (
  <section className="border-b border-zinc-200 p-3 last:border-b-0">
    <div className="mb-2 flex h-5 items-center justify-between">
      <h2 className="text-[13px] font-medium text-zinc-700">{title}</h2>
      {aside}
    </div>
    {children}
  </section>
);
const linkButton = 'text-xs font-medium text-accent-700 hover:underline';

/** What the rows are made of: the source, which rows to keep, and which columns. */
export function DataPane({
  source,
  query,
  columns,
  partial,
  onFilter,
  onChange,
}: {
  source: ReactNode;
  query: SimpleQuery;
  columns: Col[];
  /** Only the chosen columns are known, so the rest can be brought back only all at once. */
  partial: boolean;
  /** Opens the filter window on a new filter or one to change. */
  onFilter(at: FilterAt): void;
  onChange(q: SimpleQuery): void;
}) {
  const [find, setFind] = useState('');
  const kept = query.columns;
  const shown = columns.filter((c) => c.name.toLowerCase().includes(find.trim().toLowerCase()));
  const toggle = (name: string) => {
    const all = columns.map((c) => c.name);
    const now = kept ?? all;
    const next = now.includes(name) ? now.filter((n) => n !== name) : all.filter((n) => n === name || now.includes(n));
    if (!next.length) return;
    onChange({ ...query, columns: !partial && next.length === all.length ? null : next });
  };
  const open = (e: React.MouseEvent<HTMLElement>, more: Partial<FilterAt>) => {
    const r = e.currentTarget.getBoundingClientRect();
    onFilter({ left: r.left, top: r.bottom + 4, name: columns[0]?.name ?? '', ...more });
  };
  return (
    <>
      <Section title="Source">{source}</Section>
      <Section
        title="Filters"
        aside={
          <button type="button" disabled={!columns.length} onClick={(e) => open(e, {})} className={cx(linkButton, 'inline-flex items-center gap-1 disabled:opacity-40')}>
            <Plus className="size-3.5" /> Add filter
          </button>
        }
      >
        {query.tests.length ? (
          <ul className="divide-y divide-zinc-100 border border-zinc-200">
            {query.tests.map((t, i) => {
              const kind = columns.find((c) => c.name === t.name)?.kind ?? t.kind;
              const w = inWords(t, kind);
              return (
                <li key={i} className="flex items-center hover:bg-zinc-50">
                  <button type="button" title="Change this filter" onClick={(e) => open(e, { name: t.name, test: t, index: i })} className="min-w-0 flex-1 truncate px-2.5 py-1.5 text-start text-[13px]">
                    <span className="font-medium">{t.name}</span> <span className="text-zinc-500">{w.op}</span> {w.value}
                  </button>
                  <button type="button" aria-label={`Remove the filter on ${t.name}`} onClick={() => onChange({ ...query, tests: query.tests.filter((_, j) => j !== i) })} className="p-2 text-zinc-400 hover:text-red-700">
                    <X className="size-3.5" />
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-xs text-zinc-500">All rows are kept.</p>
        )}
      </Section>
      <Section
        title="Columns"
        aside={
          kept ? (
            <button type="button" onClick={() => onChange({ ...query, columns: null })} className={linkButton}>
              Keep all
            </button>
          ) : (
            columns.length > 0 && <span className="text-xs text-zinc-500">All {columns.length}</span>
          )
        }
      >
        {columns.length > 12 && (
          <div className="mb-2">
            <Input icon={Search} aria-label="Find a column" placeholder="Find a column" value={find} onChange={(e) => setFind(e.target.value)} />
          </div>
        )}
        {columns.length ? (
          <ul className="-mx-1">
            {shown.map((c) => {
              const on = !kept || kept.includes(c.name);
              const Icon = KIND_ICON[c.kind];
              return (
                <li key={c.name}>
                  <label className="flex cursor-pointer items-center gap-2 px-1 py-1 text-[13px] hover:bg-zinc-100">
                    <input type="checkbox" checked={on} onChange={() => toggle(c.name)} className="size-3.5 shrink-0 accent-accent-600" />
                    <span className={cx('min-w-0 flex-1 truncate', !on && 'text-zinc-500')}>{c.name}</span>
                    <Icon className="size-3.5 shrink-0 text-zinc-400" aria-hidden />
                  </label>
                </li>
              );
            })}
            {!shown.length && <li className="px-1 text-xs text-zinc-500">No column matches.</li>}
          </ul>
        ) : (
          <p className="text-xs text-zinc-500">They show once the rows are read.</p>
        )}
      </Section>
    </>
  );
}

/** A dataset whose query does more than filter: its rows are shown, and changed in the query. */
export function CustomPane({ code, reads, onEdit }: { code: boolean; reads: string[]; onEdit(): void }) {
  return (
    <>
      <Section title={code ? 'Made with code' : 'Made with a query'}>
        <p className="mb-3 text-xs text-zinc-500">{code ? 'These rows come from a script.' : 'This query does more than filter, so it is changed as text.'}</p>
        <Button variant="secondary" size="sm" className="w-full" icon={Code} onClick={onEdit}>
          {code ? 'Edit code' : 'Edit query'}
        </Button>
      </Section>
      {reads.length > 0 && (
        <Section title="Reads">
          <ul className="space-y-1">
            {reads.map((r) => (
              <li key={r} className="flex items-center gap-2 text-[13px]">
                <Database className="size-3.5 shrink-0 text-zinc-400" aria-hidden /> <span className="truncate">{r}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </>
  );
}
