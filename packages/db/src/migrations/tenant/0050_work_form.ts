import { sql, type Kysely } from 'kysely';

// A type of task can ask for a form to be filled in; sending it finishes the task, which keeps what was sent.
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`alter table work_type add column form_id uuid references form(id) on delete set null`.execute(db);
  await sql`alter table work_item add column result_submission_id uuid references submission(id) on delete set null`.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`alter table work_item drop column result_submission_id`.execute(db);
  await sql`alter table work_type drop column form_id`.execute(db);
}
