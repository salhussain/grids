/**
 * The choices people make for when a job runs, to and from the five-field cron line that is stored. A line that is none
 * of these is kept as it is, under “Custom”.
 */
export type Frequency = 'manual' | 'minutes' | 'hourly' | 'daily' | 'weekly' | 'monthly' | 'custom';

export interface Schedule {
  frequency: Frequency;
  /** `minutes`: how many apart. */
  every: number;
  /** `daily`, `weekly` and `monthly`: HH:MM. */
  time: string;
  /** `weekly`: 0 is Sunday. */
  weekday: number;
  /** `monthly`: 1 to 28, so that every month has it. */
  day: number;
  cron: string;
}

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
export const MINUTE_STEPS = [5, 10, 15, 20, 30] as const;

const base: Schedule = { frequency: 'manual', every: 15, time: '06:00', weekday: 1, day: 1, cron: '' };
const two = (n: number | string) => String(n).padStart(2, '0');

export function readSchedule(cron: string | null | undefined): Schedule {
  const line = cron?.trim() ?? '';
  if (!line) return base;
  const custom: Schedule = { ...base, frequency: 'custom', cron: line };
  const every = line.match(/^\*\/(\d+) \* \* \* \*$/);
  if (every) return MINUTE_STEPS.includes(Number(every[1]) as (typeof MINUTE_STEPS)[number]) ? { ...base, frequency: 'minutes', every: Number(every[1]), cron: line } : custom;
  if (line === '0 * * * *') return { ...base, frequency: 'hourly', cron: line };
  const at = line.match(/^(\d{1,2}) (\d{1,2}) (\*|\d{1,2}) \* (\*|[0-6])$/);
  if (!at || Number(at[1]) > 59 || Number(at[2]) > 23) return custom;
  const time = `${two(at[2]!)}:${two(at[1]!)}`;
  const [day, weekday] = [at[3]!, at[4]!];
  if (day === '*' && weekday === '*') return { ...base, frequency: 'daily', time, cron: line };
  if (day === '*') return { ...base, frequency: 'weekly', time, weekday: Number(weekday), cron: line };
  if (weekday === '*' && Number(day) >= 1 && Number(day) <= 28) return { ...base, frequency: 'monthly', time, day: Number(day), cron: line };
  return custom;
}

/** The line to store, or null for a job that is only run by hand (or by its triggers). */
export function writeSchedule(s: Schedule): string | null {
  const [hour = 0, minute = 0] = s.time.split(':').map(Number);
  switch (s.frequency) {
    case 'manual':
      return null;
    case 'minutes':
      return `*/${s.every} * * * *`;
    case 'hourly':
      return '0 * * * *';
    case 'daily':
      return `${minute} ${hour} * * *`;
    case 'weekly':
      return `${minute} ${hour} * * ${s.weekday}`;
    case 'monthly':
      return `${minute} ${hour} ${s.day} * *`;
    case 'custom':
      return s.cron.trim() || null;
  }
}

/** The schedule in words. */
export function describeSchedule(cron: string | null | undefined): string {
  const s = readSchedule(cron);
  switch (s.frequency) {
    case 'manual':
      return 'By hand';
    case 'minutes':
      return `Every ${s.every} minutes`;
    case 'hourly':
      return 'Every hour';
    case 'daily':
      return `Daily at ${s.time}`;
    case 'weekly':
      return `${WEEKDAYS[s.weekday]}s at ${s.time}`;
    case 'monthly':
      return `Monthly on day ${s.day} at ${s.time}`;
    case 'custom':
      return s.cron;
  }
}
