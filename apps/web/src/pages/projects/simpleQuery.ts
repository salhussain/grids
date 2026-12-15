import type { ColumnKind } from './columnTypes';

/**
 * The queries a person can build without writing SQL: one table, the columns to keep and the rows to keep.
 * They are stored as ordinary SQL and read back from it, so a dataset can move between the two at any time.
 * Anything else a query does makes it a custom one, which readSimple reports as null.
 */
export type Op = string;
export interface Test {
  name: string;
  op: Op;
  val: string;
  val2: string;
  /** How the value is written: a number bare, a flag as true or false, the rest in quotes. */
  kind: ColumnKind;
  /** Compares the day of a column that also holds a time. */
  day?: boolean;
}
export interface SimpleQuery {
  /** The table as the SQL writes it. */
  from: string;
  /** Null keeps every column, new ones included. */
  columns: string[] | null;
  tests: Test[];
}

export const OPERATORS: Record<ColumnKind, [Op, string][]> = {
  text: [
    ['=', 'is'],
    ['<>', 'is not'],
    ['contains', 'contains'],
    ['notcontains', 'does not contain'],
    ['starts', 'starts with'],
    ['ends', 'ends with'],
    ['in', 'is one of (a, b, c)'],
    ['notin', 'is none of (a, b, c)'],
    ['null', 'is empty'],
    ['notnull', 'is not empty'],
  ],
  number: [
    ['=', '='],
    ['<>', '≠'],
    ['>', '>'],
    ['>=', '≥'],
    ['<', '<'],
    ['<=', '≤'],
    ['between', 'between'],
    ['in', 'is one of (1, 2, 3)'],
    ['notin', 'is none of (1, 2, 3)'],
    ['null', 'is empty'],
    ['notnull', 'is not empty'],
  ],
  date: [
    ['=', 'on'],
    ['<>', 'not on'],
    ['>', 'after'],
    ['>=', 'on or after'],
    ['<', 'before'],
    ['<=', 'on or before'],
    ['between', 'between'],
    ['null', 'is empty'],
    ['notnull', 'is not empty'],
  ],
  flag: [
    ['=', 'is'],
    ['null', 'is empty'],
    ['notnull', 'is not empty'],
  ],
};

// ---------------------------------------------------------------- writing

const QUOTE: Record<string, [string, string]> = {
  mysql: ['`', '`'],
  mariadb: ['`', '`'],
  clickhouse: ['`', '`'],
  bigquery: ['`', '`'],
  mssql: ['[', ']'],
};
/** A name as the database writes it. `kind` is a connection kind, or "local" for forms, files and datasets. */
export const quote = (kind: string, id: string) => {
  const [a, b] = QUOTE[kind] ?? ['"', '"'];
  return `${a}${id.replaceAll(b, b + b)}${b}`;
};
/** In these a backslash in a text is an escape of its own. */
const BACKSLASH = new Set(['mysql', 'mariadb', 'clickhouse', 'bigquery', 'snowflake']);
const ILIKE = new Set(['local', 'postgres', 'redshift', 'snowflake', 'clickhouse']);
const text = (kind: string, v: string) => {
  const s = BACKSLASH.has(kind) ? v.replaceAll('\\', '\\\\') : v;
  return `'${kind === 'bigquery' ? s.replaceAll("'", "\\'") : s.replaceAll("'", "''")}'`;
};
const isNumber = (v: string) => /^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(v.trim());
const listOf = (v: string) =>
  v
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);
const yes = (v: string) => v === '' || /^(true|yes|1)$/i.test(v);

/** The SQL condition for one test on a column. */
export function condition(kind: string, t: Test): string {
  const id = quote(kind, t.name);
  const oracleDate = kind === 'oracle' && t.kind === 'date';
  const col = oracleDate ? `trunc(${id})` : t.day ? `cast(${id} as date)` : id;
  const value = (v: string) =>
    t.kind === 'number' && isNumber(v) ? v.trim() : `${oracleDate ? 'date ' : ''}${text(kind, v)}`;
  const like = (not: string, v: string) =>
    ILIKE.has(kind)
      ? `${id} ${not}ilike ${text(kind, v)}`
      : `lower(${id}) ${not}like ${text(kind, v.toLowerCase())}`;
  switch (t.op) {
    case 'null':
      return `${id} is null`;
    case 'notnull':
      return `${id} is not null`;
    case 'contains':
      return like('', `%${t.val}%`);
    case 'notcontains':
      return like('not ', `%${t.val}%`);
    case 'starts':
      return like('', `${t.val}%`);
    case 'ends':
      return like('', `%${t.val}`);
    case 'in':
    case 'notin':
      return `${id} ${t.op === 'notin' ? 'not ' : ''}in (${listOf(t.val).map(value).join(', ')})`;
    case 'between':
      return `${col} between ${value(t.val)} and ${value(t.val2)}`;
    default:
      if (t.kind === 'flag')
        return kind === 'mssql' || kind === 'oracle'
          ? `${id} ${t.op} ${yes(t.val) ? 1 : 0}`
          : `${id} ${t.op} ${yes(t.val) ? 'true' : 'false'}`;
      return `${col} ${t.op} ${value(t.val)}`;
  }
}

/** Whether a test has the values it needs. */
export const complete = (t: Test) =>
  t.op === 'null' || t.op === 'notnull' || t.kind === 'flag'
    ? true
    : t.op === 'in' || t.op === 'notin'
      ? listOf(t.val).length > 0
      : !!t.val.trim() && (t.op !== 'between' || !!t.val2.trim());

export const writeSimple = (kind: string, q: SimpleQuery): string =>
  [
    `select ${q.columns ? q.columns.map((c) => quote(kind, c)).join(', ') : '*'}`,
    ` from ${q.from}`,
    q.tests.length ? `\nwhere ${q.tests.map((t) => condition(kind, t)).join('\n  and ')}` : '',
  ].join('');

// ---------------------------------------------------------------- reading

const RESERVED = /^(select|from|where|and|or|not|group|order|having|limit|join|left|right|inner|outer|full|cross|on|union|as|distinct|case|null|true|false|fetch|offset|window|qualify|except|intersect|using|sample|tablesample|natural|pivot|unpivot|for|top)$/i;

export function readSimple(kind: string, sql: string): SimpleQuery | null {
  let at = 0;
  const src = sql.trim().replace(/;\s*$/, '').trimEnd();
  const skip = () => {
    while (/\s/.test(src[at] ?? '')) at++;
  };
  const eat = (re: RegExp): string | null => {
    skip();
    const m = new RegExp(`^(?:${re.source})`, 'i').exec(src.slice(at));
    if (!m) return null;
    at += m[0].length;
    return m[0];
  };
  const word = (w: string) => eat(new RegExp(`${w.replaceAll(' ', '\\s+')}(?![A-Za-z0-9_$])`)) !== null;
  const name = (): string | null => {
    skip();
    const [a, b] = QUOTE[kind] ?? ['"', '"'];
    for (const [open, close] of [[a, b], ['"', '"']] as const) {
      // In MySQL and BigQuery double quotes hold a text, not a name.
      if (src[at] !== open || (open === '"' && BACKSLASH.has(kind) && kind !== 'snowflake')) continue;
      let out = '';
      for (let i = at + 1; i < src.length; i++) {
        if (src[i] !== close) out += src[i];
        else if (src[i + 1] === close) {
          out += close;
          i++;
        } else return (at = i + 1), out;
      }
      return null;
    }
    const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(at))?.[0];
    if (!m || RESERVED.test(m)) return null;
    at += m.length;
    return m;
  };
  type Lit = { v: string; kind: ColumnKind };
  const literal = (): Lit | null => {
    const start = at;
    const dated = kind === 'oracle' && word('date');
    skip();
    if (src[at] === "'") {
      let out = '';
      for (let i = at + 1; i < src.length; i++) {
        const c = src[i]!;
        if (c === '\\' && BACKSLASH.has(kind)) {
          const next = src[++i];
          if (next !== '\\' && next !== "'") return null;
          out += next;
        } else if (c !== "'") out += c;
        else if (src[i + 1] === "'" && kind !== 'bigquery') {
          out += "'";
          i++;
        } else return (at = i + 1), { v: out, kind: dated ? 'date' : 'text' };
      }
      return null;
    }
    if (dated) return (at = start), null;
    const n = eat(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?(?![A-Za-z0-9_.])/);
    if (n !== null) return { v: n, kind: 'number' };
    const b = eat(/(?:true|false)(?![A-Za-z0-9_])/);
    return b === null ? null : { v: b.toLowerCase(), kind: 'flag' };
  };
  const test = (): Test | null => {
    let wrap: 'day' | 'lower' | null = null;
    if (eat(/cast\s*\(/) || (kind === 'oracle' && eat(/trunc\s*\(/))) wrap = 'day';
    else if (eat(/lower\s*\(/)) wrap = 'lower';
    const id = name();
    if (id === null) return null;
    if (wrap) {
      if (wrap === 'day' && kind !== 'oracle' && !word('as date')) return null;
      if (!eat(/\)/)) return null;
    }
    const make = (op: Op, a?: Lit, b?: Lit): Test => ({
      name: id,
      op,
      val: a?.v ?? '',
      val2: b?.v ?? '',
      kind: wrap === 'day' ? 'date' : (a?.kind ?? 'text'),
      ...(wrap === 'day' ? { day: true } : {}),
    });
    if (!wrap && word('is not null')) return make('notnull');
    if (!wrap && word('is null')) return make('null');
    const not = wrap !== 'day' && word('not');
    if (wrap !== 'day' && word(ILIKE.has(kind) ? 'ilike' : 'like')) {
      if (!ILIKE.has(kind) !== (wrap === 'lower')) return null;
      const l = literal();
      const m = l?.kind === 'text' ? /^(%?)([\s\S]*?)(%?)$/.exec(l.v) : null;
      if (!l || !m?.[2]) return null;
      const op = m[1] && m[3] ? (not ? 'notcontains' : 'contains') : not ? null : m[3] ? 'starts' : m[1] ? 'ends' : null;
      return op ? make(op, { v: m[2], kind: 'text' }) : null;
    }
    if (wrap === 'lower') return null;
    if (!wrap && word('in')) {
      if (!eat(/\(/)) return null;
      const all: Lit[] = [];
      do {
        const l = literal();
        // A value the list of the filter window could not hold.
        if (!l || l.kind !== (all[0]?.kind ?? l.kind) || l.v.includes(',') || l.v !== l.v.trim() || !l.v) return null;
        all.push(l);
      } while (eat(/,/));
      if (!eat(/\)/)) return null;
      return make(not ? 'notin' : 'in', { v: all.map((l) => l.v).join(', '), kind: all[0]!.kind });
    }
    if (not) return null;
    if (word('between')) {
      const a = literal();
      const b = a && word('and') ? literal() : null;
      return a && b && a.kind === b.kind ? make('between', a, b) : null;
    }
    const op = eat(/<>|!=|<=|>=|=|<|>/);
    const l = op ? literal() : null;
    return l ? make(op === '!=' ? '<>' : op!, l) : null;
  };

  if (!word('select')) return null;
  let columns: string[] | null = null;
  if (!eat(/\*/)) {
    columns = [];
    do {
      const c = name();
      if (c === null || columns.includes(c)) return null;
      columns.push(c);
    } while (eat(/,/));
  }
  if (!word('from')) return null;
  skip();
  const start = at;
  do if (name() === null) return null;
  while (eat(/\./));
  const from = src.slice(start, at).trimEnd();
  const tests: Test[] = [];
  if (word('where'))
    do {
      const t = test();
      if (!t) return null;
      tests.push(t);
    } while (word('and'));
  skip();
  return at === src.length ? { from, columns, tests } : null;
}

/** The parts of a table's name without their quotes: `"public"."visits"` is public, visits. */
export function tableParts(kind: string, from: string): string[] {
  const [a, b] = QUOTE[kind] ?? ['"', '"'];
  const out: string[] = [];
  let cur = '';
  let inside: string | null = null;
  for (let i = 0; i < from.length; i++) {
    const c = from[i]!;
    if (inside) {
      if (c !== inside) cur += c;
      else if (from[i + 1] === inside) {
        cur += c;
        i++;
      } else inside = null;
    } else if (c === a || c === '"') inside = c === a ? b : '"';
    else if (c === '.') {
      out.push(cur);
      cur = '';
    } else if (!/\s/.test(c)) cur += c;
  }
  return [...out, cur];
}

/** A test in words: "district contains North". */
export function inWords(t: Test, kind: ColumnKind): { op: string; value: string } {
  const op = (OPERATORS[kind].find(([id]) => id === t.op) ?? OPERATORS.date.find(([id]) => id === t.op))?.[1] ?? t.op;
  if (t.op === 'null' || t.op === 'notnull') return { op, value: '' };
  if (kind === 'flag') return { op, value: yes(t.val) ? 'Yes' : 'No' };
  return { op: op.replace(/ \(.*\)$/, ''), value: t.op === 'between' ? `${t.val} and ${t.val2}` : t.val };
}
