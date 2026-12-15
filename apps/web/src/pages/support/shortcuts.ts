// Keyboard shortcuts for the ticket's "…" menu, after Linear's. Each is shown in the menu, beside what it does.

/** `mod` is ⌘ on a Mac and Ctrl elsewhere; `ctrl` is the Control key itself (⌃ on a Mac). */
export type Combo = { code: string; mod?: boolean; shift?: boolean; alt?: boolean; ctrl?: boolean };
/** Two keys pressed one after the other, like "M then R". */
export type Sequence = { seq: [string, string] };
export type Shortcut = Combo | Sequence;

export const isMac =
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/.test(navigator.platform);
const MOD = isMac ? '⌘' : 'Ctrl';
const ALT = isMac ? '⌥' : 'Alt';

/** By menu entry id: what the menu shows, and the keys that do it. */
export const SHORTCUTS: Record<string, { keys: string; shortcut: Shortcut }> = {
  due: { keys: '⇧ D', shortcut: { code: 'KeyD', shift: true } },
  link: isMac
    ? { keys: '⌃ L', shortcut: { code: 'KeyL', ctrl: true } }
    : { keys: 'Alt L', shortcut: { code: 'KeyL', alt: true } },
  'm-parent': { keys: `${MOD} ⇧ P`, shortcut: { code: 'KeyP', mod: true, shift: true } },
  'm-related': { keys: 'M then R', shortcut: { seq: ['KeyM', 'KeyR'] } },
  'm-blocked_by': { keys: 'M then B', shortcut: { seq: ['KeyM', 'KeyB'] } },
  'm-blocks': { keys: 'M then X', shortcut: { seq: ['KeyM', 'KeyX'] } },
  'm-duplicate_of': { keys: 'M then M', shortcut: { seq: ['KeyM', 'KeyM'] } },
  'c-id': { keys: `${MOD} .`, shortcut: { code: 'Period', mod: true } },
  'c-url': { keys: `${MOD} ⇧ ,`, shortcut: { code: 'Comma', mod: true, shift: true } },
  'c-title': { keys: `${MOD} ⇧ '`, shortcut: { code: 'Quote', mod: true, shift: true } },
  // Only when nothing on the page is selected: otherwise ⌘C copies the selection as usual.
  'c-title-link': { keys: `${MOD} C`, shortcut: { code: 'KeyC', mod: true } },
  'c-all': { keys: `${MOD} ${ALT} C`, shortcut: { code: 'KeyC', mod: true, alt: true } },
  'c-prompt': { keys: `${MOD} ${ALT} P`, shortcut: { code: 'KeyP', mod: true, alt: true } },
  template: { keys: `${MOD} ${ALT} T`, shortcut: { code: 'KeyT', mod: true, alt: true } },
  fav: { keys: `${ALT} F`, shortcut: { code: 'KeyF', alt: true } },
  open: { keys: 'W then O', shortcut: { seq: ['KeyW', 'KeyO'] } },
  remind: { keys: '⇧ H', shortcut: { code: 'KeyH', shift: true } },
  sub: { keys: '⇧ S', shortcut: { code: 'KeyS', shift: true } },
  delete: { keys: `${MOD} ⌫`, shortcut: { code: 'Backspace', mod: true } },
};

/** Whether a key press is exactly this combination (no extra modifiers). */
export function matches(e: KeyboardEvent, c: Combo) {
  const mod = isMac ? e.metaKey : e.ctrlKey;
  const ctrl = isMac ? e.ctrlKey : false;
  return (
    e.code === c.code &&
    mod === !!c.mod &&
    e.shiftKey === !!c.shift &&
    e.altKey === !!c.alt &&
    ctrl === !!c.ctrl &&
    // ⌘ and Ctrl both down is never one of ours
    !(isMac && e.metaKey && e.ctrlKey)
  );
}

/** A plain key, with no modifier at all: the keys of a sequence. */
export const plain = (e: KeyboardEvent) => !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey;

/** Typing in a field, or a dialog on top: shortcuts stay out of the way. */
export function busy(e: KeyboardEvent) {
  const el = e.target as HTMLElement | null;
  if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return true;
  return !!document.querySelector('dialog[open], [role="dialog"], [aria-modal="true"]');
}
