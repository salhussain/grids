import type { HelpDeskConfig, SupportTicketTemplate } from '@grids/schema';
import { cx } from '@grids/ui';
import { LayoutTemplate, Plus } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { templateSummary } from './DeskSettings';

/** Starts a new ticket from one of the organisation's templates, as Linear's "Apply template" does. */
export function TemplatePicker({
  desk,
  value,
  onPick,
  onAdd,
}: {
  desk: HelpDeskConfig | undefined;
  value: string | null;
  onPick(t: SupportTicketTemplate): void;
  /** Opens the form for a new template (for people who can make one). */
  onAdd?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [at, setAt] = useState<CSSProperties>({});
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const all = desk?.templates ?? [];
  const shown = all.filter((t) => t.title.toLowerCase().includes(query.trim().toLowerCase()));
  // The last row, after the templates, adds one.
  const rows = shown.length + (onAdd ? 1 : 0);
  const chosen = all.find((t) => t.id === value);

  useEffect(() => {
    if (!open) return;
    const panelNow = panel.current;
    panelNow?.querySelector('input')?.focus();
    const away = (e: MouseEvent) =>
      !panel.current?.contains(e.target as Node) &&
      !button.current?.contains(e.target as Node) &&
      setOpen(false);
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, [open]);

  const toggle = () => {
    const r = button.current!.getBoundingClientRect();
    // Placed against the window, so the dialog's edges do not cut it off.
    setAt({ top: r.bottom + 4, right: window.innerWidth - r.right });
    setQuery('');
    setActive(0);
    setOpen(!open);
  };
  const close = () => (setOpen(false), button.current?.focus());
  const choose = (i: number) => {
    const t = shown[i];
    close();
    if (t) onPick(t);
    else onAdd?.();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') setActive((a) => Math.min(rows - 1, a + 1));
    else if (e.key === 'ArrowUp') setActive((a) => Math.max(0, a - 1));
    else if (e.key === 'Enter' && rows) choose(active);
    else if (e.key === 'Escape') close();
    else return;
    // Escape would otherwise close the whole dialog.
    e.preventDefault();
    e.stopPropagation();
  };
  const row = (i: number) => ({
    type: 'button' as const,
    onMouseEnter: () => setActive(i),
    onClick: () => choose(i),
    className: cx(
      'flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-start text-sm',
      i === active && 'bg-zinc-100',
    ),
  });

  // Nothing to apply until the organisation has a template.
  if (!all.length) return null;

  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label="Apply template"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={toggle}
        className={cx(
          'flex h-7 max-w-52 items-center gap-1.5 rounded-md px-2 text-xs font-medium hover:bg-zinc-100 hover:text-ink',
          open || chosen ? 'bg-zinc-100 text-ink' : 'text-zinc-500',
        )}
      >
        <LayoutTemplate className="size-3.5 shrink-0" />
        <span className="truncate">{chosen?.title ?? 'Template'}</span>
      </button>
      {open &&
        createPortal(
          <div
            ref={panel}
            role="dialog"
            aria-label="Templates"
            tabIndex={-1}
            onKeyDown={onKey}
            style={at}
            className="fixed z-[100] w-72 overflow-hidden rounded-xl border border-zinc-200 bg-snow text-ink shadow-[var(--shadow-raised)] outline-none"
          >
            <input
              aria-label="Search templates"
              placeholder="Apply template…"
              value={query}
              onChange={(e) => (setQuery(e.target.value), setActive(0))}
              className="block w-full border-b border-zinc-100 bg-transparent px-3 py-2.5 text-sm outline-none placeholder:text-zinc-400"
            />
            <div className="max-h-56 overflow-y-auto p-1">
              {shown.map((t, i) => (
                <button key={t.id} {...row(i)}>
                  <LayoutTemplate className="size-4 shrink-0 text-zinc-400" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{t.title}</span>
                    <span className="block truncate text-xs text-zinc-400">
                      {templateSummary(t, desk!)}
                    </span>
                  </span>
                </button>
              ))}
              {!shown.length && (
                <p className="px-2 py-1.5 text-sm text-zinc-500">Nothing matches.</p>
              )}
            </div>
            {onAdd && (
              <div className="border-t border-zinc-100 p-1">
                <button {...row(shown.length)}>
                  <Plus className="size-4 shrink-0 text-zinc-400" /> New template
                </button>
              </div>
            )}
          </div>,
          button.current!.closest('dialog') ?? document.body,
        )}
    </>
  );
}
