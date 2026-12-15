import { expect, it } from 'vitest';
import { parseWhen, dayOf } from './when';
const now = new Date(2026, 11, 14, 10, 55); // Mon 14 Dec 2026, 10:55
const p = (s: string) => {
  const d = parseWhen(s, now);
  return (
    d &&
    `${dayOf(d)} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  );
};
it('parses', () => {
  expect(p('24h')).toBe('2026-12-15 10:55');
  expect(p('in 2 days')).toBe('2026-12-16 10:55');
  expect(p('7 days')).toBe('2026-12-21 10:55');
  expect(p('5 weeks')).toBe('2027-01-18 10:55');
  expect(p('1 month')).toBe('2027-01-14 10:55');
  expect(p('4 pm')).toBe('2026-12-14 16:00');
  expect(p('9am')).toBe('2026-12-15 09:00');
  expect(p('16:30')).toBe('2026-12-14 16:30');
  expect(p('tomorrow')).toBe('2026-12-15 09:00');
  expect(p('tomorrow 4pm')).toBe('2026-12-15 16:00');
  expect(p('friday')).toBe('2026-12-18 09:00');
  expect(p('next week')).toBe('2026-12-21 09:00');
  expect(p('Feb 9')).toBe('2027-02-09 09:00');
  expect(p('9 feb')).toBe('2027-02-09 09:00');
  expect(p('Dec 20')).toBe('2026-12-20 09:00');
  expect(p('2027-03-01')).toBe('2027-03-01 09:00');
  expect(p('tonight')).toBe('2026-12-14 18:00');
  expect(p('feb 31')).toBeNull();
  expect(p('banana')).toBeNull();
  expect(p('')).toBeNull();
});
