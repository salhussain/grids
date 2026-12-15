import { sql, type Kysely } from 'kysely';

// The built-in type can be cancelled: finished, but not done. It comes after Completed, so finishing a task (by
// filling in its form, or marking it completed) still picks Completed.
const CANCELLED = '[{"key":"cancelled","label":"Cancelled","kind":"done","icon":"cross"}]';

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`update work_type set states = states || ${CANCELLED}::jsonb where built_in and not states @> '[{"key":"cancelled"}]'::jsonb`.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  // Tasks that were cancelled count as completed again.
  await sql`update work_item i set state = 'done' from work_type t where t.id = i.type_id and t.built_in and i.state = 'cancelled'`.execute(db);
  await sql`update work_type set states = (select coalesce(jsonb_agg(s), '[]'::jsonb) from jsonb_array_elements(states) s where s->>'key' <> 'cancelled') where built_in`.execute(db);
}
