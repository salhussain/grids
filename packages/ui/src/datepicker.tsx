import { Calendar, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { cx } from './components';

/** Dates travel as "YYYY-MM-DD" strings (what <input type="date"> used), in the viewer's own time zone. */
const parse = (v: string | null | undefined): Date | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v ?? '');
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? null : d;
};
const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const addMonths = (d: Date, n: number) => {
  const t = new Date(d.getFullYear(), d.getMonth() + n, 1);
  t.setDate(Math.min(d.getDate(), new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate()));
  return t;
};
const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/** A region in its own colour (a project's): the same steps the app derives for its brand colour. */
/** The colour of the project a field sits in (the pop-up is drawn on the page body, outside it), when none is given. */
function scopeAccent(el: Element | null): string | undefined {
  const scope = el?.closest('.brand-scope');
  const v = scope ? getComputedStyle(scope).getPropertyValue('--brand-600').trim() : '';
  return /^#[0-9a-f]{6}$/i.test(v) ? v : undefined;
}

function tint(accent: string | undefined): { className?: string; style?: CSSProperties } {
  if (!accent || !/^#[0-9a-f]{6}$/i.test(accent)) return {};
  const n = parseInt(accent.slice(1), 16);
  const lum = (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
  return { className: 'brand-scope', style: { '--brand-600': accent, '--brand-contrast': lum > 0.6 ? '#161616' : '#ffffff' } as CSSProperties };
}

/** "14:15" as "2:15 PM". */
const twelve = (v: string) => {
  const x = /^(\d{2}):(\d{2})$/.exec(v);
  if (!x) return v;
  const h = Number(x[1]);
  return `${h % 12 || 12}:${x[2]} ${h >= 12 ? 'PM' : 'AM'}`;
};
/** The viewer's time zone, short ("GMT+5", "EST"): times are in it. */
const zone = () => new Intl.DateTimeFormat(undefined, { timeZoneName: 'short' }).formatToParts(new Date()).find((p) => p.type === 'timeZoneName')?.value ?? '';

const locale = () => (typeof document !== 'undefined' && document.documentElement.lang) || undefined;

/**
 * A date field with a calendar in the app's own style (instead of the browser's picker).
 * Monday-first; arrow keys move by day and week, PageUp/PageDown by month, Enter picks.
 */
export function DatePicker({
  value,
  onChange,
  min,
  max,
  placeholder = 'Select a date',
  disabled,
  clearable = true,
  className,
  id,
  invalid,
  accent,
  plain,
  ...rest
}: {
  value: string | null | undefined;
  onChange(v: string): void;
  /** Colour for the selected day and the focus ring (a project's colour); the app's brand colour when omitted. */
  accent?: string;
  min?: string;
  max?: string;
  placeholder?: string;
  disabled?: boolean;
  clearable?: boolean;
  className?: string;
  id?: string;
  invalid?: boolean;
  'aria-label'?: string;
  /** The date alone, without the calendar mark (a list of properties). */
  plain?: boolean;
}) {
  const auto = useId();
  const selected = parse(value);
  const lo = parse(min);
  const hi = parse(max);
  const [open, setOpen] = useState(false);
  // The day the keyboard is on, and so the month being shown.
  const [focus, setFocus] = useState<Date>(() => selected ?? new Date());
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<CSSProperties | null>(null);
  const today = new Date();
  const [found, setFound] = useState<string | undefined>();
  const brand = tint(accent ?? found);
  useEffect(() => {
    if (open && !accent) setFound(scopeAccent(box.current));
  }, [open, accent]);

  useEffect(() => {
    if (!open) return;
    setFocus(selected ?? clampDay(new Date()));
    const down = (e: MouseEvent) => !box.current?.contains(e.target as Node) && !panel.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', down);
    return () => document.removeEventListener('mousedown', down);
  }, [open]);
  // The calendar floats over everything (a dialog's body must not grow or clip it): below the field, or above when short of room.
  useLayoutEffect(() => {
    if (!open) return setAt(null);
    const place = () => {
      const r = trigger.current?.getBoundingClientRect();
      if (!r) return;
      const need = 380;
      const up = window.innerHeight - r.bottom < need && r.top > window.innerHeight - r.bottom;
      const rtl = getComputedStyle(trigger.current!).direction === 'rtl';
      setAt({
        position: 'fixed',
        width: 288,
        maxWidth: 'calc(100vw - 16px)',
        ...(up ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }),
        ...(rtl ? { right: Math.max(8, window.innerWidth - r.right) } : { left: Math.max(8, Math.min(r.left, window.innerWidth - 296)) }),
      });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open]);
  useEffect(() => {
    if (open) grid.current?.querySelector<HTMLButtonElement>('button[tabindex="0"]')?.focus();
  }, [open, focus]);

  function clampDay(d: Date) {
    if (lo && d < lo) return lo;
    if (hi && d > hi) return hi;
    return d;
  }
  const outside = (d: Date) => (!!lo && d < lo) || (!!hi && d > hi);
  const pick = (d: Date) => {
    if (outside(d)) return;
    onChange(iso(d));
    setOpen(false);
    trigger.current?.focus();
  };

  const fmt = useMemo(() => new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short', year: 'numeric' }), []);
  const monthName = new Intl.DateTimeFormat(locale(), { month: 'long', year: 'numeric' }).format(focus);
  const weekdays = useMemo(() => {
    const f = new Intl.DateTimeFormat(locale(), { weekday: 'short' });
    const monday = new Date(2024, 0, 1); // a Monday
    return Array.from({ length: 7 }, (_, i) => f.format(addDays(monday, i)));
  }, []);
  // Six weeks starting on the Monday on or before the 1st.
  const first = new Date(focus.getFullYear(), focus.getMonth(), 1);
  const start = addDays(first, -((first.getDay() + 6) % 7));
  const days = Array.from({ length: 42 }, (_, i) => addDays(start, i));

  const onKey = (e: React.KeyboardEvent) => {
    const move = (d: Date) => (e.preventDefault(), setFocus(d));
    if (e.key === 'ArrowLeft') move(addDays(focus, -1));
    else if (e.key === 'ArrowRight') move(addDays(focus, 1));
    else if (e.key === 'ArrowUp') move(addDays(focus, -7));
    else if (e.key === 'ArrowDown') move(addDays(focus, 7));
    else if (e.key === 'PageUp') move(addMonths(focus, e.shiftKey ? -12 : -1));
    else if (e.key === 'PageDown') move(addMonths(focus, e.shiftKey ? 12 : 1));
    else if (e.key === 'Home') move(addDays(focus, -((focus.getDay() + 6) % 7)));
    else if (e.key === 'End') move(addDays(focus, 6 - ((focus.getDay() + 6) % 7)));
    else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      trigger.current?.focus();
    }
  };

  const nav = 'flex size-8 items-center justify-center text-zinc-600 hover:bg-zinc-100 hover:text-ink focus-visible:outline-2 focus-visible:outline-accent-600';
  return (
    <div ref={box} className={cx('relative', brand.className, className)} style={brand.style}>
      <button
        ref={trigger}
        id={id ?? auto}
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-invalid={invalid || undefined}
        aria-label={rest['aria-label']}
        onClick={() => setOpen(!open)}
        className={cx(
          'flex h-9 w-full items-center gap-2 border bg-snow px-3 text-start text-sm transition-colors hover:border-zinc-500 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-600 disabled:opacity-50',
          invalid ? 'border-red-500' : open ? 'border-accent-600' : 'border-zinc-300',
        )}
      >
        {!plain && <Calendar className="size-4 shrink-0 text-zinc-500" />}
        <span className={cx('min-w-0 flex-1 truncate', !selected && 'text-zinc-400')}>{selected ? fmt.format(selected) : placeholder}</span>
      </button>
      {open && at && createPortal(
        <div ref={panel} role="dialog" aria-label="Choose a date" onKeyDown={onKey} style={{ ...at, ...brand.style }} className={cx('z-[100] border border-zinc-300 bg-snow p-3 shadow-lg', brand.className)}>
          <div className="mb-2 flex items-center justify-between gap-1">
            <div className="flex">
              <button type="button" aria-label="Previous year" className={nav} onClick={() => setFocus(addMonths(focus, -12))}>
                <ChevronsLeft className="size-4 rtl:rotate-180" />
              </button>
              <button type="button" aria-label="Previous month" className={nav} onClick={() => setFocus(addMonths(focus, -1))}>
                <ChevronLeft className="size-4 rtl:rotate-180" />
              </button>
            </div>
            <div className="text-sm font-semibold capitalize" aria-live="polite">
              {monthName}
            </div>
            <div className="flex">
              <button type="button" aria-label="Next month" className={nav} onClick={() => setFocus(addMonths(focus, 1))}>
                <ChevronRight className="size-4 rtl:rotate-180" />
              </button>
              <button type="button" aria-label="Next year" className={nav} onClick={() => setFocus(addMonths(focus, 12))}>
                <ChevronsRight className="size-4 rtl:rotate-180" />
              </button>
            </div>
          </div>
          <div ref={grid} role="grid" aria-label={monthName} className="grid grid-cols-7 text-center text-sm">
            {weekdays.map((w) => (
              <div key={w} role="columnheader" className="py-1.5 text-[11px] font-medium text-zinc-500 uppercase">
                {w}
              </div>
            ))}
            {days.map((d) => {
              const inMonth = d.getMonth() === focus.getMonth();
              const isSel = !!selected && sameDay(d, selected);
              const isToday = sameDay(d, today);
              const off = outside(d);
              return (
                <button
                  key={d.getTime()}
                  type="button"
                  role="gridcell"
                  tabIndex={sameDay(d, focus) ? 0 : -1}
                  aria-selected={isSel}
                  aria-current={isToday ? 'date' : undefined}
                  disabled={off}
                  onClick={() => pick(d)}
                  className={cx(
                    'flex h-9 items-center justify-center transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-600',
                    isSel ? 'bg-accent-600 font-semibold text-on-accent' : off ? 'text-zinc-300' : inMonth ? 'text-ink hover:bg-zinc-100' : 'text-zinc-400 hover:bg-zinc-100',
                    isToday && !isSel && 'font-semibold text-accent-700 ring-1 ring-inset ring-accent-600',
                  )}
                >
                  {d.getDate()}
                </button>
              );
            })}
          </div>
          <div className="mt-2 flex items-center justify-between border-t border-zinc-200 pt-2 text-sm">
            {clearable ? (
              <button
                type="button"
                className="px-2 py-1 text-zinc-600 hover:text-ink"
                onClick={() => {
                  onChange('');
                  setOpen(false);
                  trigger.current?.focus();
                }}
              >
                Clear
              </button>
            ) : (
              <span />
            )}
            <button type="button" disabled={outside(today)} className="px-2 py-1 font-medium text-accent-700 hover:underline disabled:text-zinc-300 disabled:no-underline" onClick={() => pick(today)}>
              Today
            </button>
          </div>
        </div>,
        box.current?.closest('dialog') ?? document.body,
      )}
    </div>
  );
}

/**
 * A time of day ("HH:MM", 24-hour): type it, or open the list and pick the hour and the minute.
 */
export function TimePicker({
  value,
  onChange,
  disabled,
  accent,
  className,
  step = 5,
  'aria-label': label = 'Time',
}: {
  value: string;
  onChange(v: string): void;
  disabled?: boolean;
  accent?: string;
  className?: string;
  /** Minutes between the choices in the list. */
  step?: number;
  'aria-label'?: string;
}) {
  // Shown as "2:15 PM" (with the time zone when not being typed in); kept as "14:15".
  const [text, setText] = useState(twelve(value));
  const [typing, setTyping] = useState(false);
  useEffect(() => setText(twelve(value)), [value]);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<CSSProperties | null>(null);
  const [found, setFound] = useState<string | undefined>();
  const brand = tint(accent ?? found);
  useEffect(() => {
    if (open && !accent) setFound(scopeAccent(box.current));
  }, [open, accent]);
  const [h, m] = /^(\d{2}):(\d{2})$/.test(value) ? value.split(':').map(Number) : [null, null];
  const commit = (t: string) => {
    const x = /^(\d{1,2})[:.]?(\d{2})?\s*([ap])?\.?\s*m?\.?$/i.exec(t.trim());
    let hh = x ? Math.min(23, Number(x[1])) : null;
    const half = x?.[3]?.toLowerCase();
    if (hh !== null && half && hh <= 12) hh = (hh % 12) + (half === 'p' ? 12 : 0);
    const mm = x ? Math.min(59, Number(x[2] ?? 0)) : 0;
    const clean = hh === null ? '' : `${pad(hh)}:${pad(mm)}`;
    setText(twelve(clean));
    onChange(clean);
  };
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => !box.current?.contains(e.target as Node) && !panel.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', down);
    return () => document.removeEventListener('mousedown', down);
  }, [open]);
  useLayoutEffect(() => {
    if (!open) return setAt(null);
    const place = () => {
      const r = box.current?.getBoundingClientRect();
      if (!r) return;
      const up = window.innerHeight - r.bottom < 390 && r.top > window.innerHeight - r.bottom;
      setAt({ position: 'fixed', width: 264, ...(up ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }), left: Math.max(8, Math.min(r.right - 264, window.innerWidth - 272)) });
    };
    place();
    // The page moving under the popup moves it too; scrolling the lists inside it does not.
    const onScroll = (e: Event) => !panel.current?.contains(e.target as Node) && place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [open]);
  // The clock works on a draft: the hour first, then the minute; OK keeps it.
  const [draft, setDraft] = useState({ h: 9, m: 0 });
  const [mode, setMode] = useState<'hour' | 'minute'>('hour');
  useEffect(() => {
    if (open) {
      setDraft({ h: h ?? 9, m: m ?? 0 });
      setMode('hour');
    }
  }, [open]);
  const face = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const pm = draft.h >= 12;
  const h12 = draft.h % 12 || 12;
  /** Where a pointer is on the face, as a choice: an hour (1 to 12) or a minute. */
  const pickAt = (x: number, y: number, done: boolean) => {
    const r = face.current?.getBoundingClientRect();
    if (!r) return;
    const deg = (Math.atan2(x - r.left - r.width / 2, -(y - r.top - r.height / 2)) * 180) / Math.PI;
    const turn = (deg + 360) % 360;
    if (mode === 'hour') {
      const n = Math.round(turn / 30) % 12 || 12;
      setDraft((d) => ({ ...d, h: (n % 12) + (d.h >= 12 ? 12 : 0) }));
      if (done) setMode('minute');
    } else setDraft((d) => ({ ...d, m: (Math.round(turn / 6 / step) * step) % 60 }));
  };
  const R = 84;
  const marks = mode === 'hour' ? Array.from({ length: 12 }, (_, i) => i + 1) : Array.from({ length: 12 }, (_, i) => i * 5);
  const chosen = mode === 'hour' ? h12 : draft.m;
  const angle = mode === 'hour' ? (h12 % 12) * 30 : draft.m * 6;
  const keep = () => {
    const t = `${pad(draft.h)}:${pad(draft.m)}`;
    setText(twelve(t));
    onChange(t);
    setOpen(false);
  };
  const big = (on: boolean) => cx('flex h-16 w-20 items-center justify-center text-4xl tabular-nums', on ? 'bg-accent-100 text-accent-700' : 'bg-zinc-100 text-ink hover:bg-zinc-200');
  const half = (on: boolean) => cx('flex h-8 w-12 items-center justify-center text-xs font-medium', on ? 'bg-accent-100 text-accent-700' : 'text-zinc-600 hover:bg-zinc-50');
  return (
    <div ref={box} className={cx('relative', brand.className, className)} style={brand.style}>
      <input
        aria-label={label}
        inputMode="numeric"
        placeholder="e.g. 2:15 PM"
        value={typing || !text ? text : `${text} ${zone()}`}
        onFocus={() => setTyping(true)}
        disabled={disabled}
        onChange={(e) => setText(e.target.value)}
        // Clicking the field opens the clock; the time can still be typed.
        onClick={() => setOpen(true)}
        onBlur={(e) => (setTyping(false), commit(e.target.value))}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit((e.target as HTMLInputElement).value);
          if (e.key === 'ArrowDown' && !open) setOpen(true);
          if (e.key === 'Escape') setOpen(false);
        }}
        aria-expanded={open}
        aria-haspopup="dialog"
        className="h-9 w-full cursor-pointer border border-zinc-300 bg-snow px-3 text-sm tabular-nums focus:border-accent-600 focus:outline-none disabled:cursor-default disabled:opacity-50"
      />
      {open && at && createPortal(
        <div ref={panel} role="dialog" aria-label="Choose a time" style={{ ...at, ...brand.style }} className={cx('z-[100] border border-zinc-300 bg-snow p-4 shadow-lg', brand.className)}
          onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), setOpen(false))}>
          <div className="text-[11px] font-medium tracking-wide text-zinc-500 uppercase">Select time</div>
          <div className="mt-3 flex items-center justify-center gap-1.5">
            <button type="button" aria-label="Hour" aria-pressed={mode === 'hour'} className={big(mode === 'hour')} onClick={() => setMode('hour')}>
              {pad(h12)}
            </button>
            <span className="text-3xl text-ink">:</span>
            <button type="button" aria-label="Minute" aria-pressed={mode === 'minute'} className={big(mode === 'minute')} onClick={() => setMode('minute')}>
              {pad(draft.m)}
            </button>
            <div className="ms-1.5 flex flex-col divide-y divide-zinc-300 border border-zinc-300">
              <button type="button" aria-pressed={!pm} className={half(!pm)} onClick={() => pm && setDraft((d) => ({ ...d, h: d.h - 12 }))}>
                AM
              </button>
              <button type="button" aria-pressed={pm} className={half(pm)} onClick={() => !pm && setDraft((d) => ({ ...d, h: d.h + 12 }))}>
                PM
              </button>
            </div>
          </div>
          <div
            ref={face}
            role="listbox"
            aria-label={mode === 'hour' ? 'Hours' : 'Minutes'}
            className="relative mx-auto mt-4 size-[216px] touch-none rounded-full bg-zinc-100 select-none"
            onPointerDown={(e) => {
              dragging.current = true;
              e.currentTarget.setPointerCapture(e.pointerId);
              pickAt(e.clientX, e.clientY, false);
            }}
            onPointerMove={(e) => dragging.current && pickAt(e.clientX, e.clientY, false)}
            onPointerUp={(e) => {
              if (!dragging.current) return;
              dragging.current = false;
              pickAt(e.clientX, e.clientY, true);
            }}
          >
            <span className="absolute start-1/2 top-1/2 size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent-600" />
            <span className="absolute start-1/2 bottom-1/2 w-0.5 origin-bottom bg-accent-600" style={{ height: R, transform: `translateX(-50%) rotate(${angle}deg)` }} />
            {marks.map((n) => {
              const a = ((mode === 'hour' ? n % 12 : n / 5) * 30 * Math.PI) / 180;
              const on = n === chosen;
              return (
                <span
                  key={n}
                  role="option"
                  aria-selected={on}
                  className={cx('pointer-events-none absolute flex size-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full text-sm tabular-nums', on ? 'bg-accent-600 font-medium text-on-accent' : 'text-zinc-700')}
                  style={{ left: 108 + R * Math.sin(a), top: 108 - R * Math.cos(a) }}
                >
                  {mode === 'hour' ? n : pad(n)}
                </span>
              );
            })}
            {/* A minute between the marks still gets its dot at the end of the hand. */}
            {mode === 'minute' && draft.m % 5 !== 0 && (
              <span className="pointer-events-none absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent-600" style={{ left: 108 + R * Math.sin((angle * Math.PI) / 180), top: 108 - R * Math.cos((angle * Math.PI) / 180) }} />
            )}
          </div>
          <div className="mt-3 flex items-center justify-end gap-1">
            <button type="button" onClick={() => setOpen(false)} className="px-3 py-1.5 text-sm font-medium text-accent-700 hover:bg-accent-50">
              Cancel
            </button>
            <button type="button" onClick={keep} className="px-3 py-1.5 text-sm font-medium text-accent-700 hover:bg-accent-50">
              OK
            </button>
          </div>
        </div>,
        box.current?.closest('dialog') ?? document.body,
      )}
    </div>
  );
}

/** A date and a time ("YYYY-MM-DDTHH:MM"): the calendar above plus a time you can type or pick. */
export function DateTimePicker({
  value,
  onChange,
  invalid,
  className,
  id,
  accent,
}: {
  value: string | null | undefined;
  onChange(v: string): void;
  invalid?: boolean;
  className?: string;
  id?: string;
  /** Colour for the selection (a project's colour); the app's brand colour when omitted. */
  accent?: string;
}) {
  const date = (value ?? '').slice(0, 10);
  const time = (value ?? '').slice(11, 16);
  return (
    <div className={cx('flex gap-2', className)}>
      <DatePicker id={id} value={date} invalid={invalid} accent={accent} className="min-w-0 flex-1" onChange={(d) => onChange(d ? `${d}T${time || '00:00'}` : '')} />
      <TimePicker value={time} accent={accent} disabled={!date} className="w-40 shrink-0" onChange={(t) => onChange(date ? `${date}T${t || '00:00'}` : '')} />
    </div>
  );
}
