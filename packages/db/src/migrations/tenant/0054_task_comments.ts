import { sql, type Kysely } from 'kysely';
import { enableTenantRls } from './0002_tenant_profile.js';

// Task comments as the help desk has them: answers under a comment, files, reactions and edits.
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    alter table work_event
      add column parent_id uuid references work_event(id) on delete cascade,
      add column attachments jsonb not null default '[]'::jsonb,
      add column reactions jsonb not null default '{}'::jsonb,
      add column edited_at timestamptz
  `.execute(db);
  await db.schema
    .createTable('work_file')
    .addColumn('id', 'uuid', (c) => c.primaryKey())
    .addColumn('tenant_id', 'uuid', (c) => c.notNull())
    // Set when the comment it was sent with is stored.
    .addColumn('item_id', 'uuid', (c) => c.references('work_item.id').onDelete('cascade'))
    .addColumn('created_by', 'uuid')
    .addColumn('name', 'text', (c) => c.notNull())
    .addColumn('content_type', 'text', (c) => c.notNull())
    .addColumn('size', 'integer', (c) => c.notNull())
    .addColumn('content', sql`bytea`, (c) => c.notNull())
    .addColumn('created_at', 'timestamptz', (c) => c.notNull().defaultTo(sql`now()`))
    .execute();
  await sql`create index work_file_item_idx on work_file (item_id)`.execute(db);
  await enableTenantRls(db, 'work_file');
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropTable('work_file').execute();
  await sql`alter table work_event drop column parent_id, drop column attachments, drop column reactions, drop column edited_at`.execute(db);
}
