import { sql, type Kysely } from 'kysely';

// Tasks work without setting anything up: every project has a built-in "Task" type. A task (or a recurring one) can
// ask for a form of its own, and a task can repeat: finishing it adds the next.
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`alter table work_type add column built_in boolean not null default false`.execute(db);
  await sql`alter table work_item add column form_id uuid references form(id) on delete set null`.execute(db);
  await sql`alter table work_item add column repeat_every integer`.execute(db);
  await sql`alter table work_item add column repeat_unit text`.execute(db);
  await sql`alter table work_item add constraint work_item_repeat_ck check ((repeat_every is null) = (repeat_unit is null) and repeat_every > 0 and repeat_unit in ('day', 'week', 'month', 'year'))`.execute(db);
  await sql`alter table work_schedule add column form_id uuid references form(id) on delete set null`.execute(db);

  // A project that already made its own "task" type keeps it as it is; that one becomes the built-in.
  await sql`update work_type set built_in = true where key = 'task'`.execute(db);
  await sql`
    insert into work_type (id, tenant_id, project_id, key, name, icon, color, prefix, states, built_in)
    select gen_random_uuid(), p.tenant_id, p.id, 'task', 'Task', 'list-checks', '#0f62fe', 'TSK',
      '[{"key":"new","label":"To do","kind":"open"},{"key":"in_progress","label":"In progress","kind":"active"},{"key":"done","label":"Done","kind":"done"}]'::jsonb, true
    from project p
    where not exists (select 1 from work_type t where t.project_id = p.id and t.key = 'task')
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  // A built-in type that has been used stays, as an ordinary type.
  await sql`delete from work_type t where t.built_in and not exists (select 1 from work_item i where i.type_id = t.id) and not exists (select 1 from work_schedule s where s.type_id = t.id)`.execute(db);
  await sql`alter table work_schedule drop column form_id`.execute(db);
  await sql`alter table work_item drop column repeat_unit`.execute(db);
  await sql`alter table work_item drop column repeat_every`.execute(db);
  await sql`alter table work_item drop column form_id`.execute(db);
  await sql`alter table work_type drop column built_in`.execute(db);
}
