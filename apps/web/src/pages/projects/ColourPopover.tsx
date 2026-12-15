import { cx } from '@grids/ui';
import { ChevronsUpDown, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';

type Hsv = { h: number; s: number; v: number };
const FULL_HEX = /^#[0-9a-f]{6}$/i;
const clamp = (n: number) => Math.min(1, Math.max(0, n));

const PALETTE = [
  ...['#ef4444', '#f97316', '#facc15', '#22c55e', '#14b8a6', '#0f62fe', '#6366f1'],
  ...['#ec4899', '#be123c', '#d946ef', '#8b5cf6', '#0ea5e9', '#0e7c66', '#84cc16'],
];
const SAVED_KEY = 'grids.colours.saved';
const readSaved = (): string[] => {
  try {
    const list = JSON.parse(localStorage.getItem(SAVED_KEY) ?? '[]') as unknown;
    return Array.isArray(list)
      ? list.filter((c): c is string => typeof c === 'string' && FULL_HEX.test(c)).slice(0, 14)
      : [];
  } catch {
    return [];
  }
};

function toHsv(hex: string): Hsv {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [
    number,
    number,
    number,
  ];
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  const h =
    d === 0 ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, s: max === 0 ? 0 : d / max, v: max };
}

function toHex({ h, s, v }: Hsv): string {
  const channel = (n: number) => {
    const k = (n + h / 60) % 6;
    const value = v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
    return Math.round(value * 255)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${channel(5)}${channel(3)}${channel(1)}`;
}

/** A colour square that opens a small picker: any shade by hand or by code, then saved colours. */
export function ColourPopover({
  value,
  onChange,
  label = 'Pick a colour',
  trigger,
  children,
}: {
  value: string;
  onChange(v: string): void;
  label?: string;
  /** What opens it, in place of the colour square. */
  trigger?: ReactNode;
  /** Choices shown above the colours, such as the icon that takes the colour. */
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  // The hue is kept here: a grey or black has none of its own, and dragging must not lose it.
  const [hsv, setHsv] = useState<Hsv>(() => toHsv(FULL_HEX.test(value) ? value : '#000000'));
  const root = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [format, setFormat] = useState<'hex' | 'rgb'>('hex');
  // The person's own colours, kept in this browser.
  const [saved, setSaved] = useState<string[]>(readSaved);
  const keep = (list: string[]) => {
    setSaved(list);
    localStorage.setItem(SAVED_KEY, JSON.stringify(list));
  };
  // What is in the hex box while it is being typed; the colour changes once it is a whole code.
  const [typed, setTyped] = useState<string | null>(null);
  const type = (text: string) => {
    const digits = text.replace(/[^0-9a-f]/gi, '').slice(0, 6);
    setTyped(digits);
    if (digits.length === 6) onChange(`#${digits.toLowerCase()}`);
  };

  useEffect(() => {
    if (FULL_HEX.test(value) && value.toLowerCase() !== toHex(hsv)) setHsv(toHsv(value));
  }, [value]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    const escape = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Only the picker closes, not a window it sits in.
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', escape, true);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', escape, true);
    };
  }, [open]);

  // Shown in the browser's top layer, so the window it sits in does not cut it off; kept beside the square and on screen.
  useLayoutEffect(() => {
    const el = panel.current;
    if (!open || !el) return;
    if (el.showPopover && !el.matches(':popover-open')) el.showPopover();
    const place = () => {
      const at = root.current!.getBoundingClientRect();
      const [w, h, gap] = [el.offsetWidth, el.offsetHeight, 8];
      const below = at.bottom + gap;
      const top = below + h + gap <= window.innerHeight ? below : at.top - gap - h;
      el.style.top = `${Math.max(gap, Math.min(top, window.innerHeight - h - gap))}px`;
      el.style.left = `${Math.max(gap, Math.min(at.left, window.innerWidth - w - gap))}px`;
    };
    place();
    // Its own height changes as colours are saved.
    const sized = new ResizeObserver(place);
    sized.observe(el);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      sized.disconnect();
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open]);

  const pick = (next: Hsv) => {
    setHsv(next);
    onChange(toHex(next));
  };
  const fromPointer = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    pick({
      h: hsv.h,
      s: clamp((e.clientX - box.left) / box.width),
      v: 1 - clamp((e.clientY - box.top) / box.height),
    });
  };
  const fromKeys = (e: KeyboardEvent) => {
    const step: Record<string, [number, number]> = {
      ArrowLeft: [-0.02, 0],
      ArrowRight: [0.02, 0],
      ArrowUp: [0, 0.02],
      ArrowDown: [0, -0.02],
    };
    const move = step[e.key];
    if (!move) return;
    e.preventDefault();
    pick({ h: hsv.h, s: clamp(hsv.s + move[0]), v: clamp(hsv.v + move[1]) });
  };

  // Red, green and blue of the colour; while a hex code is half typed they keep the last whole one.
  const shown = FULL_HEX.test(value) ? value : toHex(hsv);
  const rgb = [1, 3, 5].map((i) => parseInt(shown.slice(i, i + 2), 16));
  const setChannel = (index: number, text: string) => {
    const n = Math.min(255, Number(text.replace(/\D/g, '')));
    onChange(`#${rgb.map((c, i) => (i === index ? n : c).toString(16).padStart(2, '0')).join('')}`);
  };

  return (
    <div ref={root} className="relative shrink-0">
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className={
          trigger
            ? 'flex items-center p-1 hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-accent-600 aria-expanded:bg-zinc-100'
            : 'block size-7 border border-black/10'
        }
        style={trigger ? undefined : { background: value }}
      >
        {trigger}
      </button>
      {open && (
        <div
          ref={panel}
          popover="manual"
          role="dialog"
          aria-label="Colour"
          className="fixed inset-auto z-50 m-0 max-h-[calc(100vh-1rem)] w-64 overflow-y-auto text-ink space-y-3 border border-zinc-200 bg-snow p-3 shadow-lg"
        >
          {children}
          <div
            role="slider"
            tabIndex={0}
            aria-label="Shade, arrow keys to adjust"
            aria-valuetext={toHex(hsv)}
            aria-valuenow={Math.round(hsv.s * 100)}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              fromPointer(e);
            }}
            onPointerMove={(e) => e.buttons === 1 && fromPointer(e)}
            onKeyDown={fromKeys}
            className="relative h-36 cursor-crosshair touch-none focus-visible:outline-2 focus-visible:outline-accent-600"
            style={{
              background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, hsl(${hsv.h} 100% 50%))`,
            }}
          >
            <span
              className="pointer-events-none absolute size-3.5 -translate-x-1/2 -translate-y-1/2 border-2 border-white shadow-[0_0_0_1px_rgb(0_0_0/0.35)]"
              style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%` }}
            />
          </div>
          <input
            type="range"
            aria-label="Hue"
            min={0}
            max={359}
            value={Math.round(hsv.h)}
            onChange={(e) => pick({ ...hsv, h: Number(e.target.value) })}
            className="block h-2.5 w-full cursor-pointer appearance-none [&::-moz-range-thumb]:size-4 [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-zinc-500 [&::-moz-range-thumb]:bg-white [&::-webkit-slider-thumb]:size-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-white [&::-webkit-slider-thumb]:bg-transparent [&::-webkit-slider-thumb]:shadow-[0_0_0_1px_rgb(0_0_0/0.35)]"
            style={{
              background: 'linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)',
            }}
          />
          <div className="flex gap-1.5">
            <button
              type="button"
              aria-label={format === 'hex' ? 'Show as RGB' : 'Show as hex'}
              onClick={() => setFormat(format === 'hex' ? 'rgb' : 'hex')}
              className="flex h-8 w-16 shrink-0 items-center justify-between border border-zinc-300 bg-snow px-2 text-sm hover:border-zinc-500 focus-visible:outline-2 focus-visible:outline-accent-600"
            >
              {format === 'hex' ? 'Hex' : 'RGB'}
              <ChevronsUpDown className="size-3.5 text-zinc-500" />
            </button>
            {format === 'hex' ? (
              <label className="flex h-8 min-w-0 flex-1 items-center gap-1 border border-zinc-300 px-2 focus-within:border-accent-600">
                <span aria-hidden className="font-mono text-sm text-zinc-400">
                  #
                </span>
                <input
                  aria-label="Hex code"
                  spellCheck={false}
                  value={(typed ?? value.replace('#', '')).toUpperCase()}
                  onChange={(e) => type(e.target.value)}
                  onBlur={() => setTyped(null)}
                  onKeyDown={(e) => {
                    // Enter finishes the code; it must not send the form around the picker.
                    if (e.key !== 'Enter') return;
                    e.preventDefault();
                    setTyped(null);
                  }}
                  className="min-w-0 flex-1 bg-transparent font-mono text-sm focus:outline-none"
                />
              </label>
            ) : (
              <div className="grid min-w-0 flex-1 grid-cols-3 gap-1.5">
                {(['Red', 'Green', 'Blue'] as const).map((channel, i) => (
                  <label key={channel} className="block">
                    <input
                      aria-label={channel}
                      inputMode="numeric"
                      maxLength={3}
                      value={rgb[i]}
                      onChange={(e) => setChannel(i, e.target.value)}
                      onFocus={(e) => e.target.select()}
                      onKeyDown={(e) => {
                        const step = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0;
                        // Enter must not send the form around the picker.
                        if (step || e.key === 'Enter') e.preventDefault();
                        if (step) setChannel(i, String(Math.max(0, rgb[i]! + step)));
                      }}
                      className="h-8 w-full border border-zinc-300 bg-transparent text-center font-mono text-sm focus:border-accent-600 focus:outline-none"
                    />
                  </label>
                ))}
              </div>
            )}
          </div>
          <div>
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="font-medium text-zinc-600">Saved colours</span>
              <button
                type="button"
                disabled={
                  [...PALETTE, ...saved].includes(shown.toLowerCase()) || saved.length >= 14
                }
                onClick={() => keep([...saved, shown.toLowerCase()])}
                className="font-medium text-zinc-500 hover:text-ink disabled:opacity-40"
              >
                + Add
              </button>
            </div>
            <div className="grid grid-cols-7 gap-2" role="group" aria-label="Saved colours">
              {[...PALETTE, ...saved].map((c) => {
                const on = value.toLowerCase() === c;
                return (
                  <span key={c} className="group relative">
                    <button
                      type="button"
                      aria-label={`Use ${c}`}
                      aria-pressed={on}
                      onClick={() => onChange(c)}
                      className={cx(
                        'block aspect-square w-full transition-transform hover:scale-110',
                        on && 'ring-2 ring-zinc-400 ring-offset-2 ring-offset-snow',
                      )}
                      style={{ background: c }}
                    />
                    {saved.includes(c) && (
                      <button
                        type="button"
                        aria-label={`Remove ${c}`}
                        title="Remove"
                        onClick={() => keep(saved.filter((x) => x !== c))}
                        className="absolute -end-1 -top-1 hidden size-3.5 items-center justify-center bg-ink text-snow group-focus-within:flex group-hover:flex"
                      >
                        <X className="size-2.5" />
                      </button>
                    )}
                  </span>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
