import { sql, type Kysely } from 'kysely';

// The built-in type is "Form Submission", to do or completed. One somebody has already renamed or given its own
// statuses is left as it is.
const WAS = '[{"key":"new","label":"To do","kind":"open"},{"key":"in_progress","label":"In progress","kind":"active"},{"key":"done","label":"Done","kind":"done"}]';
const NOW = '[{"key":"new","label":"To do","kind":"open"},{"key":"done","label":"Completed","kind":"done"}]';
const ABOUT = 'Task to track form submission';

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`update work_item i set state = 'new' from work_type t where t.id = i.type_id and t.built_in and t.states = ${WAS}::jsonb and i.state = 'in_progress'`.execute(db);
  await sql`update work_type set states = ${NOW}::jsonb, name = case when name = 'Task' then 'Form Submission' else name end, description = case when description = '' then ${ABOUT} else description end where built_in and states = ${WAS}::jsonb`.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  // Which tasks were in progress is not kept.
  await sql`update work_type set states = ${WAS}::jsonb, name = case when name = 'Form Submission' then 'Task' else name end, description = case when description = ${ABOUT} then '' else description end where built_in and states = ${NOW}::jsonb`.execute(db);
}
