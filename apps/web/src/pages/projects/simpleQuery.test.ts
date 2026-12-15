import { describe, expect, it } from 'vitest';
import { condition, readSimple, tableParts, writeSimple, type SimpleQuery, type Test } from './simpleQuery';

const t = (name: string, op: string, val = '', kind: Test['kind'] = 'text', val2 = '', day?: boolean): Test => ({ name, op, val, val2, kind, ...(day ? { day } : {}) });
const KINDS = ['local', 'postgres', 'redshift', 'mysql', 'mariadb', 'mssql', 'oracle', 'clickhouse', 'snowflake', 'bigquery'];

describe('simple queries', () => {
  it.each(KINDS)('reads back what it writes, for %s', (kind) => {
    const q: SimpleQuery = {
      from: 'visits',
      columns: ['district', 'Week start', 'order', 'a"b`c]d'],
      tests: [
        t('district', '=', "St. John's"),
        t('district', '<>', 'back\\slash'),
        t('name', 'contains', 'and x = 1'),
        t('name', 'notcontains', 'b'),
        t('name', 'starts', "o'"),
        t('name', 'ends', '%a'.slice(1)),
        t('cases', '>=', '10', 'number'),
        t('cases', 'between', '1', 'number', '2.5'),
        t('cases', 'in', '1, 2', 'number'),
        t('code', 'notin', 'a, b'),
        t('seen', '>', '2026-01-01', 'date', '', true),
        t('seen', 'between', '2026-01-01', 'date', '2026-02-01', true),
        t('x', 'null'),
        t('x', 'notnull'),
        ...(kind === 'mssql' || kind === 'oracle' ? [] : [t('ok', '=', 'false', 'flag')]),
      ],
    };
    const sql = writeSimple(kind, q);
    expect(readSimple(kind, sql)).toEqual(q);
  });

  it('reads the plain forms people write', () => {
    expect(readSimple('local', 'select * from visit;')).toEqual({ from: 'visit', columns: null, tests: [] });
    expect(readSimple('postgres', 'SELECT a, b\nFROM public.visits\nWHERE a = 1 AND b IS NOT NULL')).toMatchObject({ from: 'public.visits', columns: ['a', 'b'] });
    expect(readSimple('mssql', 'select * from [dbo].[Visits]')?.from).toBe('[dbo].[Visits]');
  });

  it('leaves every other query alone', () => {
    for (const sql of [
      '',
      'select',
      'select count(*) from v',
      'select a as b from v',
      'select * from v x',
      'select * from v join w on v.a = w.a',
      'select * from v where a = 1 or b = 2',
      'select * from v where (a = 1)',
      'select * from v where a = :pick',
      'select * from v where a = b',
      'select * from v order by a',
      'select * from v limit 5',
      'select * from v group by a',
      'select distinct a from v',
      'select * from v -- note',
      'select * from (select 1) as q',
      'with q as (select 1) select * from q',
      "select * from v where a in ('x, y')",
      "select * from v where a like 'x%'",
      "select * from v where a ilike '%%'",
      'select * from v; select * from w',
      'select * from read_csv(1)',
      'select a, a from v',
    ])
      expect(readSimple('local', sql), sql).toBeNull();
  });

  it('cannot be broken out of by a value', () => {
    expect(condition('postgres', t('a', '=', "x' or 1=1 --"))).toBe(`"a" = 'x'' or 1=1 --'`);
    expect(condition('mysql', t('a', '=', "x\\' or 1=1"))).toBe("`a` = 'x\\\\'' or 1=1'");
    expect(condition('local', t('a', '=', '1 or 1=1', 'number'))).toBe(`"a" = '1 or 1=1'`);
  });

  it('names the parts of a table', () => {
    expect(tableParts('postgres', '"public"."My ""t"""')).toEqual(['public', 'My "t"']);
    expect(tableParts('local', 'visit')).toEqual(['visit']);
  });
});
