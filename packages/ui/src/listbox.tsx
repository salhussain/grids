import { Check, ChevronDown, CornerDownRight, Monitor, Moon, Search, Sun } from 'lucide-react';
import { Children, Fragment, isValidElement, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactElement, type ReactNode, type SelectHTMLAttributes } from 'react';
import { createPortal } from 'react-dom';
import { cx } from './components';
import type { ColorMode } from './mode';

export interface ListboxOption<T extends string> {
  value: T;
  label: ReactNode;
  /** Secondary line under the label. */
  description?: ReactNode;
  icon?: React.ComponentType<{ className?: string }>;
  /** How far down a tree it sits: it is set in that far, with a corner arrow. */
  depth?: number;
  /** Text used for type-ahead (defaults to the label when it is a string). */
  text?: string;
  /** Shown greyed out, and cannot be picked. */
  disabled?: boolean;
  /** A heading drawn above the first of the options that share it. */
  group?: string;
  /** A number key that picks this one while nothing is typed; it is shown at the end of the row. */
  shortcut?: string;
}

/**
 * A styled single-select (replaces the native dropdown popup): button + listbox
 * with keyboard support (arrows, Home/End, type-ahead, Enter/Space, Escape).
 */
export function Listbox<T extends string>({
  value,
  options,
  onChange,
  label,
  placeholder = 'Choose…',
  className,
  align = 'start',
  compact,
  dense,
  beside,
  searchPlaceholder,
  disabled,
  searchable,
  onSearch,
  id: triggerId,
  invalid,
  values,
  onChangeMany,
  trigger,
  grid,
  checkboxes,
}: {
  value: T | null;
  /** The options as a grid of their icons alone; each name shows on hover and is still searched. */
  grid?: boolean;
  /** With several choices, a tick box in front of each instead of a mark at the end. */
  checkboxes?: boolean;
  /** Several choices at once: pass `values` and `onChangeMany`; the list stays open while ticking. */
  values?: T[];
  onChangeMany?(v: T[]): void;
  /** Shows the list from a plain button with this look and content instead of a select box. */
  trigger?: { className: string; children: ReactNode };
  options: ListboxOption<NoInfer<T>>[];
  onChange?(v: T): void;
  /** Accessible name (omit when a <label for> points at `id`). */
  label?: string;
  id?: string;
  invalid?: boolean;
  placeholder?: string;
  className?: string;
  align?: 'start' | 'end';
  /** Smaller trigger (toolbars). */
  compact?: boolean;
  disabled?: boolean;
  /** A search box at the top of the list that filters the options. */
  searchable?: boolean;
  /** The options come from somewhere that does the searching (a server): called as the person types, and the list is shown as given instead of being filtered here. */
  onSearch?(query: string): void;
  /** A tighter, narrower list for side panels: one line per choice, and no search box over a handful. */
  dense?: boolean;
  /** Opens at the side of the button (towards the start of the line) when there is room, as a side panel's menus do. */
  beside?: boolean;
  /** Words in the search box; giving them keeps the box however few the choices are. */
  searchPlaceholder?: string;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<CSSProperties | null>(null);
  const typed = useRef({ text: '', at: 0 });
  const search = useRef<HTMLInputElement>(null);
  const hasSearch =
    !!searchable && !(dense && !onSearch && !searchPlaceholder && options.length <= 6);
  const [query, setQuery] = useState('');
  const multiple = !!values;
  const picked = multiple ? options.filter((o) => values.includes(o.value)) : [];
  const current = options.find((o) => o.value === value) ?? null;
  const textOf = (o: ListboxOption<T>) => (o.text ?? (typeof o.label === 'string' ? o.label : '')).toLowerCase();
  const shown = searchable && !onSearch && query.trim() ? options.filter((o) => `${textOf(o)} ${typeof o.description === 'string' ? o.description.toLowerCase() : ''}`.includes(query.trim().toLowerCase())) : options;

  useEffect(() => {
    if (!open) {
      setQuery('');
      onSearch?.('');
      return;
    }
    setActive(Math.max(0, options.findIndex((o) => (multiple ? values.includes(o.value) : o.value === value))));
    const close = (e: MouseEvent) => !root.current?.contains(e.target as Node) && !pop.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  // The list floats over everything (a dialog's scrolling body or footer must not clip it): it is placed
  // against the viewport below the button, or above it when there is no room, and never taller than the room.
  useLayoutEffect(() => {
    if (!open) return setBox(null);
    const place = () => {
      const r = root.current?.querySelector('button')?.getBoundingClientRect();
      if (!r) return;
      const below = window.innerHeight - r.bottom - 12;
      const above = r.top - 12;
      const up = below < 220 && above > below;
      const rtl = getComputedStyle(root.current!).direction === 'rtl';
      const fromEnd = (align === 'end') !== rtl;
      // The list is drawn on the page body, outside any project: it takes the colour of the project it was opened from.
      const scope = root.current?.closest('.brand-scope');
      const look = scope ? getComputedStyle(scope) : null;
      const brand = look && look.getPropertyValue('--brand-600').trim() ? ({ '--brand-600': look.getPropertyValue('--brand-600').trim(), '--brand-contrast': look.getPropertyValue('--brand-contrast').trim() } as CSSProperties) : {};
      // Beside the button: level with its top, or with its bottom when the button is low on the screen.
      const room = rtl ? window.innerWidth - r.right : r.left;
      const width = 224;
      if (beside && room >= width + 12) {
        const rise = window.innerHeight - r.top < 260 && r.bottom > window.innerHeight - r.top;
        return setBox({
          ...brand,
          position: 'fixed',
          width,
          maxHeight: Math.min(400, (rise ? r.bottom : window.innerHeight - r.top) - 12),
          ...(rise ? { bottom: window.innerHeight - r.bottom } : { top: r.top }),
          ...(rtl ? { left: r.right + 6 } : { right: window.innerWidth - r.left + 6 }),
        });
      }
      setBox({
        ...brand,
        position: 'fixed',
        minWidth: trigger ? Math.max(r.width, dense ? 208 : 320) : r.width,
        maxWidth: 'calc(100vw - 16px)',
        maxHeight: Math.max(120, Math.min(400, up ? above : below)),
        ...(up ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }),
        ...(fromEnd ? { right: window.innerWidth - r.right } : { left: r.left }),
      });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, align, beside]);

  // Keys go to the list (or its search box) once it is on the page: it is drawn a moment after opening.
  const drawn = !!box;
  useEffect(() => {
    if (open && drawn) (hasSearch ? search.current : list.current)?.focus({ preventScroll: true });
  }, [open, drawn]);

  // Keep the active option in view by scrolling the list itself (scrollIntoView would also scroll the page behind).
  useEffect(() => {
    const ul = list.current;
    const el = ul?.querySelector<HTMLElement>(`[data-index="${active}"]`);
    if (!ul || !el) return;
    if (el.offsetTop < ul.scrollTop) ul.scrollTop = el.offsetTop;
    else if (el.offsetTop + el.offsetHeight > ul.scrollTop + ul.clientHeight) ul.scrollTop = el.offsetTop + el.offsetHeight - ul.clientHeight;
  }, [active, open, box]);

  const choose = (i: number) => {
    const o = shown[i];
    if (!o || o.disabled) return;
    if (multiple) {
      onChangeMany?.(values.includes(o.value) ? values.filter((v) => v !== o.value) : [...values, o.value]);
      setActive(i);
      return;
    }
    onChange?.(o.value);
    setOpen(false);
    root.current?.querySelector('button')?.focus();
  };
  const onKey = (e: React.KeyboardEvent) => {
    const numbered = query ? -1 : shown.findIndex((o) => o.shortcut === e.key);
    if (numbered >= 0) {
      e.preventDefault();
      choose(numbered);
      return;
    }
    // In a grid up and down go a row; left and right go one along, unless they are moving the search caret.
    const cells = grid ? [...(list.current?.querySelectorAll<HTMLElement>('[data-index]') ?? [])] : [];
    const row = cells.filter((c) => c.offsetTop === cells[0]!.offsetTop).length || 1;
    if (e.key === 'ArrowDown') setActive((a) => Math.min(shown.length - 1, a + row));
    else if (e.key === 'ArrowUp') setActive((a) => Math.max(0, a - row));
    else if (grid && !query && (e.key === 'ArrowLeft' || e.key === 'ArrowRight'))
      setActive((a) => Math.max(0, Math.min(shown.length - 1, a + (e.key === 'ArrowRight' ? 1 : -1))));
    else if (e.key === 'Home' && !hasSearch) setActive(0);
    else if (e.key === 'End' && !hasSearch) setActive(shown.length - 1);
    else if (e.key === 'Enter' || (e.key === ' ' && !hasSearch)) choose(active);
    else if (e.key === 'Escape' || e.key === 'Tab') {
      setOpen(false);
      if (e.key === 'Escape') {
        // Only the list closes, not the dialog it sits in.
        e.preventDefault();
        e.stopPropagation();
        root.current?.querySelector('button')?.focus();
      }
      return;
    } else if (e.key.length === 1) {
      if (hasSearch) return; // typing goes to the search box
      const now = Date.now();
      typed.current = { text: (now - typed.current.at < 700 ? typed.current.text : '') + e.key.toLowerCase(), at: now };
      const i = shown.findIndex((o) => textOf(o).startsWith(typed.current.text));
      if (i >= 0) setActive(i);
      return;
    } else return;
    e.preventDefault();
  };

  const Icon = current?.icon;
  return (
    <div ref={root} className={cx('relative', className)}>
      <button
        type="button"
        id={triggerId}
        disabled={disabled}
        aria-invalid={invalid || undefined}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-label={label}
        onClick={() => setOpen(!open)}
        onKeyDown={(e) => {
          if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
            e.preventDefault();
            setOpen(true);
          }
        }}
        className={
          trigger
            ? cx('focus-visible:outline-2 focus-visible:outline-accent-600 disabled:opacity-50', trigger.className)
            : cx(
                'flex w-full items-center gap-2 border border-zinc-300 bg-snow text-start text-ink transition-colors hover:border-zinc-500 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-600 disabled:opacity-50',
                compact ? 'h-8 px-2.5 text-[13px]' : 'min-h-9 px-3 py-1.5 text-sm',
                invalid ? 'border-red-500' : open && 'border-accent-600',
              )
        }
      >
        {trigger ? (
          trigger.children
        ) : multiple ? (
          <span className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
            {picked.length === 0 && <span className="text-zinc-400">{placeholder}</span>}
            {picked.map((o) => {
              const PIcon = o.icon;
              return (
                <span key={o.value} className="inline-flex items-center gap-1.5 border border-zinc-300 bg-zinc-100 px-2 py-0.5 text-[13px]">
                  {PIcon && <PIcon className="size-3.5 text-zinc-500" />}
                  {o.label}
                </span>
              );
            })}
          </span>
        ) : (
          <>
            {Icon && <Icon className="size-4 shrink-0 text-zinc-500" />}
            <span className={cx('min-w-0 flex-1 truncate', !current && 'text-zinc-400')}>{current ? current.label : placeholder}</span>
          </>
        )}
        {!trigger && <ChevronDown className={cx('size-4 shrink-0 text-zinc-500 transition-transform', open && 'rotate-180')} />}
      </button>
      {open &&
        box &&
        createPortal(
        <div
          ref={pop}
          onKeyDown={onKey}
          style={box}
          className={cx(
            'z-[100] flex flex-col bg-snow text-ink shadow-lg border',
            dense ? 'overflow-hidden rounded-xl border-zinc-200' : 'border-zinc-300',
          )}
        >
          {hasSearch && (
            <div className={cx('relative shrink-0 border-b border-zinc-200', dense ? 'p-1' : 'p-2')}>
              <Search
                className={cx(
                  'pointer-events-none absolute top-1/2 -translate-y-1/2 text-zinc-400',
                  dense ? 'start-3 size-3.5' : 'start-4 size-4',
                )}
              />
              <input
                ref={search}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  onSearch?.(e.target.value);
                  setActive(0);
                }}
                aria-label={`Search ${label ?? ''}`}
                placeholder={searchPlaceholder ?? 'Search'}
                className={cx(
                  'w-full bg-snow ps-8 pe-2 focus:outline-none',
                  dense
                    ? 'h-7 text-[13px]'
                    : 'h-8 border border-zinc-300 text-sm focus:border-accent-600',
                )}
              />
            </div>
          )}
        <ul
          ref={list}
          id={`${id}-list`}
          role="listbox"
          aria-multiselectable={multiple || undefined}
          aria-label={label}
          tabIndex={-1}
          aria-activedescendant={`${id}-o${active}`}
          className={cx(
            'relative min-h-0 flex-1 overflow-auto focus:outline-none',
            grid ? 'grid grid-cols-[repeat(auto-fill,minmax(2.5rem,1fr))] content-start gap-1 p-2' : 'py-1',
          )}
        >
          {!shown.length && <li className="col-span-full px-3 py-3 text-sm text-zinc-500">Nothing matches.</li>}
          {shown.map((o, i) => {
            const selected = multiple ? values.includes(o.value) : o.value === value;
            const OIcon = o.depth ? CornerDownRight : o.icon;
            if (grid)
              return (
                <li
                  key={o.value}
                  id={`${id}-o${i}`}
                  data-index={i}
                  role="option"
                  aria-selected={selected}
                  aria-label={o.text ?? String(o.label)}
                  title={o.text ?? String(o.label)}
                  onMouseEnter={() => setActive(i)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    choose(i);
                  }}
                  className={cx(
                    'flex aspect-square cursor-pointer items-center justify-center border',
                    selected ? 'border-accent-600 bg-accent-50 text-accent-700' : 'border-transparent text-zinc-600',
                    i === active && !selected && 'bg-zinc-100 text-ink',
                  )}
                >
                  {OIcon && <OIcon className="size-5" />}
                </li>
              );
            return (
              <Fragment key={o.value}>
                {o.group && o.group !== shown[i - 1]?.group && (
                  <li role="presentation" className="px-2.5 pt-2 pb-1 text-xs text-zinc-500">
                    {o.group}
                  </li>
                )}
              <li
                id={`${id}-o${i}`}
                data-index={i}
                role="option"
                aria-selected={selected}
                aria-disabled={o.disabled || undefined}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  choose(i);
                }}
                style={o.depth ? { paddingInlineStart: (dense ? 6 : 12) + o.depth * 20 } : undefined}
                className={cx(
                  'flex cursor-pointer items-center whitespace-nowrap',
                  dense ? 'mx-1 gap-2 rounded-md px-1.5 py-1 text-[13px]' : 'gap-2.5 px-3 py-2 text-sm',
                  i === active && 'bg-zinc-100',
                  o.disabled && 'cursor-default opacity-50',
                  selected && !dense && 'font-medium',
                )}
              >
                {(dense || checkboxes) && multiple && (
                  <span
                    aria-hidden
                    className={cx(
                      'flex shrink-0 items-center justify-center border',
                      dense ? 'size-3.5 rounded-[4px]' : 'size-4',
                      selected ? 'border-accent-600 bg-accent-600 text-white' : 'border-zinc-300',
                    )}
                  >
                    {selected && <Check className="size-3" />}
                  </span>
                )}
                {OIcon && <OIcon className="size-4 shrink-0 text-zinc-500" />}
                <span className="min-w-0 flex-1">
                  <span className="block text-ink">{o.label}</span>
                  {o.description && !dense && <span className="block text-xs font-normal whitespace-normal text-zinc-500">{o.description}</span>}
                </span>
                {!((dense || checkboxes) && multiple) && <Check
                  className={cx(
                    'shrink-0 text-accent-600',
                    dense ? 'size-3.5' : 'size-4',
                    !selected && 'invisible',
                  )}
                />}
                {o.shortcut !== undefined && (
                  <span className="num w-3 text-center text-xs text-zinc-400">{o.shortcut}</span>
                )}
              </li>
              </Fragment>
            );
          })}
        </ul>
        </div>,
        root.current?.closest('dialog') ?? document.body,
      )}
    </div>
  );
}

/** Light / dark / system as a compact segmented control. */
export function ModeSwitch({
  value,
  onChange,
  labels = { light: 'Light', dark: 'Dark', system: 'System', group: 'Appearance' },
  className,
}: {
  value: ColorMode;
  onChange(m: ColorMode): void;
  labels?: { light: string; dark: string; system: string; group: string };
  className?: string;
}) {
  const opts = [
    { v: 'light', icon: Sun },
    { v: 'dark', icon: Moon },
    { v: 'system', icon: Monitor },
  ] as const;
  return (
    <div role="radiogroup" aria-label={labels.group} className={cx('flex h-8 border border-zinc-300 bg-snow', className)}>
      {opts.map((o) => (
        <button
          key={o.v}
          type="button"
          role="radio"
          aria-checked={value === o.v}
          aria-label={labels[o.v]}
          title={labels[o.v]}
          onClick={() => onChange(o.v)}
          className={cx(
            'flex w-8 items-center justify-center transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-600',
            value === o.v ? 'bg-ink text-canvas' : 'text-zinc-500 hover:text-ink',
          )}
        >
          <o.icon className="size-4" />
        </button>
      ))}
    </div>
  );
}

/** Text of an <option>'s children (they may be several strings and numbers). */
const textOf = (n: ReactNode): string =>
  Children.toArray(n)
    .map((c) => (typeof c === 'string' || typeof c === 'number' ? String(c) : isValidElement(c) ? textOf((c.props as { children?: ReactNode }).children) : ''))
    .join('');

/** The <option>s inside a select's children, however they are wrapped (fragments, arrays, maps). */
function optionsOf(children: ReactNode, out: ListboxOption<string>[] = []): ListboxOption<string>[] {
  Children.forEach(children, (c) => {
    if (!isValidElement(c)) return;
    const el = c as ReactElement<{ value?: string | number; children?: ReactNode; disabled?: boolean; 'data-depth'?: number }>;
    if (el.type === Fragment || el.type === 'optgroup') optionsOf(el.props.children, out);
    else if (el.type === 'option') {
      const label = textOf(el.props.children);
      out.push({ value: String(el.props.value ?? label), label, text: label, depth: el.props['data-depth'] });
    }
  });
  return out;
}

const SEARCH_FROM = 8;

/**
 * Drop-in for the native <select>: same <option> children and onChange(e.target.value),
 * drawn as the app's own dropdown (searchable once the list is long).
 */
export function Select({ className, children, value, onChange, disabled, id, icon, searchable, ...props }: SelectHTMLAttributes<HTMLSelectElement> & { icon?: React.ComponentType<{ className?: string }>; /** Always show the search box (otherwise only for long lists). */ searchable?: boolean }) {
  const options = optionsOf(children).map((o) => (icon ? { ...o, icon } : o));
  const w = className && /(^|\s)(\w+:)?w-/.test(className) ? '' : 'w-full';
  const v = value === undefined || value === null ? '' : String(value);
  return (
    <Listbox
      id={id}
      value={v}
      options={options}
      label={props['aria-label']}
      invalid={props['aria-invalid'] === true || props['aria-invalid'] === 'true'}
      disabled={disabled}
      searchable={searchable ?? options.length > SEARCH_FROM}
      placeholder=""
      className={cx(w, className)}
      onChange={(next) => onChange?.({ target: { value: next }, currentTarget: { value: next } } as unknown as React.ChangeEvent<HTMLSelectElement>)}
    />
  );
}
