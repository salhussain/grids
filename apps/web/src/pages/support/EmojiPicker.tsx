import { useState, type KeyboardEvent } from 'react';
import { EMOJI_GROUPS, frequentEmoji } from './emoji';

const COLUMNS = 9;
const ALL = EMOJI_GROUPS.flatMap((g) => g.emoji);
const wordsOf = new Map(ALL.map((e) => [e.char, e.words]));

/** Search, the ones you use most, then everything by group. */
export function EmojiPicker({ onPick }: { onPick(emoji: string): void }) {
  const [query, setQuery] = useState('');
  const [frequent] = useState(frequentEmoji);
  const q = query.trim().toLowerCase();
  const found = ALL.filter((e) => e.words.includes(q) || e.char === q);
  const groups = q
    ? [{ title: found.length ? 'Results' : 'Nothing found', emoji: found }]
    : [
        {
          title: 'Frequently used',
          emoji: frequent.map((char) => ({ char, words: wordsOf.get(char) ?? char })),
        },
        ...EMOJI_GROUPS,
      ];

  // Arrows move over the grid; in the search box, left and right stay with the text.
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const all = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')];
    const i = all.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0) {
      if (e.key === 'ArrowDown') all[0]?.focus();
      else if (e.key === 'Enter' && q) all[0]?.click();
      else if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') e.preventDefault();
    } else {
      const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: COLUMNS, ArrowUp: -COLUMNS }[e.key];
      if (!step) return;
      e.preventDefault();
      all[Math.min(all.length - 1, Math.max(0, i + step))]?.focus();
    }
    e.stopPropagation();
  };

  return (
    <div onKeyDown={onKey}>
      <input
        aria-label="Search emoji"
        placeholder="Search emoji…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        className="block w-full border-b border-zinc-100 bg-transparent px-2 py-2 text-sm outline-none placeholder:text-zinc-400"
      />
      <div className="h-64 overflow-y-auto">
        {groups.map((g) => (
          <section key={g.title}>
            <h3 className="px-1 pt-2 pb-1 text-xs font-medium text-zinc-500">{g.title}</h3>
            <div className="grid grid-cols-9">
              {g.emoji.map((e) => (
                <button
                  key={e.char}
                  type="button"
                  role="menuitem"
                  aria-label={e.words}
                  title={e.words}
                  onClick={() => onPick(e.char)}
                  className="flex size-8 items-center justify-center rounded-md text-xl outline-none hover:bg-zinc-100 focus-visible:bg-zinc-100"
                >
                  {e.char}
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
