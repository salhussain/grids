import type { WorkRepeat, WorkScheduleDto } from '@grids/schema';

/** What a task "for every one of a type" needs beyond a plain one. */
const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/^(\d)/, 'k_$1')
    .slice(0, 40);

/** A key made from the words, with a number when another already has it. */
export function freeKey(words: string, list: WorkScheduleDto[]): string {
  const base = slug(words).slice(0, 36) || 'recurring';
  let key = base;
  for (let n = 2; list.some((s) => s.key === key); n++) key = `${base}_${n}`;
  return key;
}

const NAME = '${name}';
/** Each task's title ends in the name of what it is for; that part is added here, so nobody has to type a code. */
export const shownTitle = (title: string) =>
  title.endsWith(`: ${NAME}`) ? title.slice(0, -`: ${NAME}`.length) : title;
export const scheduleTitle = (what: string) =>
  what.includes('${') ? what : `${what.trim()}: ${NAME}`;

/** A repeat in days, which is how tasks for every one of a type are counted. */
export const repeatDays = (r: WorkRepeat) =>
  r.every * { day: 1, week: 7, month: 30, year: 365 }[r.unit];

/**
 * The days a repeating task will fall due, from its next one: for a year, or to its last day when that is sooner.
 * Counted as the server counts them (a month later is the same day, or that month's last day when it is shorter).
 */
export function upcoming(from: Date, step: WorkRepeat | { days: number }, until?: string | null, months = 12): Date[] {
  const end = new Date(from);
  end.setMonth(end.getMonth() + months);
  const last = until ? new Date(`${until}T23:59:59`) : null;
  const stop = last && last < end ? last : end;
  const at = (n: number) => {
    const d = new Date(from);
    if ('days' in step) return new Date(d.getTime() + n * step.days * 86_400_000);
    if (step.unit === 'day' || step.unit === 'week') return new Date(d.getTime() + n * step.every * (step.unit === 'week' ? 7 : 1) * 86_400_000);
    const day = d.getDate();
    d.setDate(1);
    d.setMonth(d.getMonth() + n * step.every * (step.unit === 'year' ? 12 : 1));
    d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
    return d;
  };
  const out: Date[] = [];
  for (let n = 0; out.length < 400; n++) {
    const d = at(n);
    if (d > stop) break;
    out.push(d);
  }
  return out;
}
