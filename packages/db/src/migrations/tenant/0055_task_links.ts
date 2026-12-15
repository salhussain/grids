import { sql, type Kysely } from 'kysely';
import { enableTenantRls } from './0002_tenant_profile.js';

// One task holding up another: the blocker has to be done first.
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable('work_link')
    .addColumn('id', 'uuid', (c) => c.primaryKey())
    .addColumn('tenant_id', 'uuid', (c) => c.notNull())
    .addColumn('blocker_id', 'uuid', (c) => c.notNull().references('work_item.id').onDelete('cascade'))
    .addColumn('blocked_id', 'uuid', (c) => c.notNull().references('work_item.id').onDelete('cascade'))
    .addColumn('created_by', 'uuid')
    .addColumn('created_at', 'timestamptz', (c) => c.notNull().defaultTo(sql`now()`))
    .addUniqueConstraint('work_link_pair', ['blocker_id', 'blocked_id'])
    .addCheckConstraint('work_link_not_self', sql`blocker_id <> blocked_id`)
    .execute();
  await sql`create index work_link_blocked_idx on work_link (blocked_id)`.execute(db);
  await enableTenantRls(db, 'work_link');
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropTable('work_link').execute();
}
