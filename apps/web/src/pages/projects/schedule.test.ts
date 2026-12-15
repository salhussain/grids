import { expect, it } from 'vitest';
import { describeSchedule, readSchedule, writeSchedule } from './schedule';

it('keeps every stored line as it was', () => {
  for (const line of ['*/15 * * * *', '0 * * * *', '30 6 * * *', '0 9 * * 1', '0 0 5 * *', '*/7 * * * *', '0 6 31 * *', '0 6 * * 1-5', '15 */2 * * *'])
    expect(writeSchedule(readSchedule(line))).toBe(line);
});

it('reads the choices', () => {
  expect(readSchedule(null).frequency).toBe('manual');
  expect(readSchedule('30 6 * * *')).toMatchObject({ frequency: 'daily', time: '06:30' });
  expect(readSchedule('0 9 * * 1')).toMatchObject({ frequency: 'weekly', weekday: 1, time: '09:00' });
  expect(readSchedule('*/7 * * * *').frequency).toBe('custom');
});

it('says it in words', () => {
  expect(describeSchedule(null)).toBe('By hand');
  expect(describeSchedule('0 9 * * 1')).toBe('Mondays at 09:00');
  expect(describeSchedule('0 6 * * 1-5')).toBe('0 6 * * 1-5');
});
