// Dates and times for the ticket menu's due dates and reminders, in the viewer's own time zone.

/** A calendar day (YYYY-MM-DD) in the viewer's own time zone. */
export const dayOf = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const addDays = (n: number, from = new Date()) => {
  const d = new Date(from);
  d.setDate(d.getDate() + n);
  return d;
};

const at9 = (d: Date) => (d.setHours(9, 0, 0, 0), d);
const sameYear = (d: Date) => d.getFullYear() === new Date().getFullYear();

/** "Tue, 15 Dec" (with the year when it is another one). */
export const dayHint = (d: Date) =>
  d.toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...(!sameYear(d) && { year: 'numeric' }),
  });
/** "Mon, 14 Dec, 10:55 AM". */
export const timeHint = (d: Date) =>
  `${dayHint(d)}, ${d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;

/** Quick due dates, as Linear offers them: each is a calendar day. */
export const DUE_CHOICES: { id: string; label: string; at: () => Date }[] = [
  { id: 'tomorrow', label: 'Tomorrow', at: () => addDays(1) },
  // Friday of this week (or next Friday, from the weekend).
  {
    id: 'week-end',
    label: 'End of this week',
    at: () => addDays((5 - new Date().getDay() + 7) % 7 || 7),
  },
  { id: 'week', label: 'In one week', at: () => addDays(7) },
];

/** Quick reminder times, in the viewer's own time zone. "This evening" only while there is still time for it. */
export const remindChoices = (): { id: string; label: string; at: Date }[] => {
  const now = new Date();
  const evening = new Date(now);
  evening.setHours(18, 0, 0, 0);
  const month = new Date(now);
  month.setMonth(month.getMonth() + 1);
  return [
    { id: '1h', label: 'An hour from now', at: new Date(now.getTime() + 3_600_000) },
    { id: '3h', label: 'In 3 hours', at: new Date(now.getTime() + 3 * 3_600_000) },
    ...(now.getHours() < 17 ? [{ id: 'evening', label: 'This evening', at: evening }] : []),
    { id: 'tomorrow', label: 'Tomorrow', at: at9(addDays(1)) },
    { id: 'week', label: 'Next week', at: at9(addDays((8 - now.getDay()) % 7 || 7)) },
    { id: 'month', label: 'A month from now', at: at9(month) },
  ];
};

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const UNIT_MS: [RegExp, number][] = [
  [/^(m|min|mins|minute|minutes)$/, 60_000],
  [/^(h|hr|hrs|hour|hours)$/, 3_600_000],
  [/^(d|day|days)$/, 86_400_000],
  [/^(w|wk|wks|week|weeks)$/, 7 * 86_400_000],
];

/**
 * Reads what people type in the menu, as Linear does: "24h", "in 2 days", "7 weeks", "1 month", "tomorrow", "friday",
 * "next week", "4 pm", "16:30", "tomorrow 4pm", "Feb 9", "9 Feb", "2027-02-09". Times without a day are today, or
 * tomorrow once passed; days without a time are 9 AM; dates without a year are the next one to come. `null` when it
 * makes no sense or is in the past.
 */
export function parseWhen(input: string, now = new Date()): Date | null {
  let text = input
    .trim()
    .toLowerCase()
    .replace(/^in\s+/, '')
    .replace(/\s+/g, ' ');
  if (!text) return null;
  // A length of time from now: "24h", "2 days", "1 month"
  const span = /^(\d+(?:\.\d+)?)\s*([a-z]+)$/.exec(text);
  if (span) {
    const n = Number(span[1]);
    if (/^(mo|mos|month|months)$/.test(span[2]!)) {
      const d = new Date(now);
      d.setMonth(d.getMonth() + Math.round(n));
      return d;
    }
    const unit = UNIT_MS.find(([re]) => re.test(span[2]!));
    if (unit) return new Date(now.getTime() + n * unit[1]);
  }
  // A time of day, possibly after a day: "4 pm", "16:30", "tomorrow 9am"
  let hours: number | null = null;
  let minutes = 0;
  const time = /(?:^|\s)(?:at\s)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/.exec(text);
  if (time && (time[2] || time[3])) {
    let h = Number(time[1]);
    if (time[3] === 'pm' && h < 12) h += 12;
    if (time[3] === 'am' && h === 12) h = 0;
    if (h < 24 && Number(time[2] ?? 0) < 60) {
      hours = h;
      minutes = Number(time[2] ?? 0);
      text = text.slice(0, time.index).trim();
    }
  }
  let day: Date;
  if (!text) day = new Date(now);
  else if (text === 'today' || text === 'tonight' || text === 'this evening') {
    day = new Date(now);
    if (hours === null && text !== 'today') hours = 18;
  } else if (text === 'tomorrow' || text === 'tmr') day = addDays(1, now);
  else if (text === 'next week') day = addDays((8 - now.getDay()) % 7 || 7, now);
  else if (text === 'next month') {
    day = new Date(now);
    day.setMonth(day.getMonth() + 1);
  } else {
    const wd = /^(?:next\s)?([a-z]{3})[a-z]*$/.exec(text);
    const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
    const md = /^([a-z]{3})[a-z]*\.?\s(\d{1,2})(?:,?\s(\d{4}))?$/.exec(text) ?? null;
    const dm = /^(\d{1,2})\s([a-z]{3})[a-z]*\.?(?:\s(\d{4}))?$/.exec(text) ?? null;
    if (wd && DAYS.includes(wd[1]!))
      day = addDays((DAYS.indexOf(wd[1]!) - now.getDay() + 7) % 7 || 7, now);
    else if (iso) day = new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
    else if (md || dm) {
      const [mon, date, year] = md ? [md[1]!, md[2]!, md[3]] : [dm![2]!, dm![1]!, dm![3]];
      const m = MONTHS.indexOf(mon);
      if (m < 0) return null;
      day = new Date(year ? Number(year) : now.getFullYear(), m, Number(date));
      if (day.getMonth() !== m) return null; // 31 Feb
      if (!year && dayOf(day) < dayOf(now)) day.setFullYear(day.getFullYear() + 1);
    } else return null;
  }
  const out = new Date(day);
  if (hours !== null) out.setHours(hours, minutes, 0, 0);
  else if (text && text !== 'today') at9(out);
  // A bare time that has passed today means tomorrow.
  if (!text && hours !== null && out <= now) out.setDate(out.getDate() + 1);
  return out;
}
