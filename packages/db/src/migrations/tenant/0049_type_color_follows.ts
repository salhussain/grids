import { sql, type Kysely } from 'kysely';

// An entity type with no colour of its own takes the project's, and keeps taking it when that changes.
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`alter table entity_type add column color_follows boolean not null default false`.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`alter table entity_type drop column color_follows`.execute(db);
}
