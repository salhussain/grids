import { sql, type Kysely } from 'kysely';

// Repeating can stop on a date: a task's repeat, and a recurring task.
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`alter table work_item add column repeat_until date`.execute(db);
  await sql`alter table work_schedule add column ends_on date`.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`alter table work_item drop column repeat_until`.execute(db);
  await sql`alter table work_schedule drop column ends_on`.execute(db);
}
