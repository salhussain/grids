import { sql, type Kysely } from 'kysely';

// A form is linked to a task (or a recurring one), not to its type: what took its type's form keeps it as its own.
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`update work_item i set form_id = t.form_id from work_type t where t.id = i.type_id and i.form_id is null and t.form_id is not null`.execute(db);
  await sql`update work_schedule s set form_id = t.form_id from work_type t where t.id = s.type_id and s.form_id is null and t.form_id is not null`.execute(db);
  await sql`alter table work_type drop column form_id`.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`alter table work_type add column form_id uuid references form(id) on delete set null`.execute(db);
}
