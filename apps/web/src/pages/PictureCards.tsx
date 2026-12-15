import { cx } from '@grids/ui';
import type { CSSProperties, ReactNode } from 'react';
import { contrastOn } from '../theme';

/** Choices that are easier to see than to read: each card has a picture, as the project layouts do. */
export function PictureCards<T extends string>({
  label,
  value,
  options,
  onChange,
  className,
  colour,
}: {
  label: string;
  value: T;
  /** The brand colour the pictures are drawn in, before it is saved. */
  colour: string;
  options: { value: T; label: string; text: string; picture: ReactNode }[];
  onChange(v: T): void;
  className: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={cx('grid gap-3', className)}>
      {options.map((o) => {
        const on = value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={cx(
              'flex flex-col justify-start border p-2.5 text-start transition-colors focus-visible:outline-2 focus-visible:outline-accent-600',
              on
                ? 'border-accent-600 bg-accent-50 ring-2 ring-accent-600/15'
                : 'border-zinc-300 hover:border-zinc-500',
            )}
          >
            <span
              className="brand-scope block w-full"
              style={
                { '--brand-600': colour, '--brand-contrast': contrastOn(colour) } as CSSProperties
              }
              aria-hidden
            >
              {o.picture}
            </span>
            <span className={cx('mt-2.5 block text-sm', on ? 'font-semibold' : 'font-medium')}>
              {o.label}
            </span>
            <span className="mt-0.5 block text-xs leading-snug text-zinc-500">{o.text}</span>
          </button>
        );
      })}
    </div>
  );
}
