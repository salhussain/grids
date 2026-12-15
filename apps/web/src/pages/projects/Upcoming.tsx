import { cx } from '@grids/ui';
import { useState } from 'react';

const fmt = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

/** The days a recurring task falls due, as small chips: the first few, and the rest on asking. */
export function UpcomingDates({ dates, until, className }: { dates: Date[]; until?: string | null; className?: string }) {
  const [all, setAll] = useState(false);
  if (!dates.length) return <p className={cx('text-xs text-zinc-500', className)}>No more rounds before the end date.</p>;
  const shown = all ? dates : dates.slice(0, 8);
  return (
    <div className={className}>
      <p className="mb-1.5 text-xs text-zinc-500">
        {dates.length} {dates.length === 1 ? 'round' : 'rounds'} {until ? `until ${fmt.format(new Date(`${until}T00:00:00`))}` : 'in the next 12 months'}
      </p>
      <ul className="flex flex-wrap gap-1.5">
        {shown.map((d, i) => (
          <li key={d.getTime()} className={cx('px-2 py-0.5 text-xs tabular-nums', i === 0 ? 'bg-accent-100 font-medium text-accent-800' : 'bg-zinc-100 text-zinc-700')}>
            {fmt.format(d)}
          </li>
        ))}
        {dates.length > shown.length && (
          <li>
            <button type="button" onClick={() => setAll(true)} className="px-2 py-0.5 text-xs font-medium text-accent-700 hover:underline">
              +{dates.length - shown.length} more
            </button>
          </li>
        )}
      </ul>
    </div>
  );
}
