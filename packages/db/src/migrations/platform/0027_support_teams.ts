import { sql, type Kysely } from 'kysely';

// The team a ticket is with: the key of one of the teams in the organisation's help desk settings.
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`alter table support_ticket add column team text`.execute(db);
  await sql`create index support_ticket_team_idx on support_ticket (tenant_id, team) where team is not null`.execute(
    db,
  );
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`drop index support_ticket_team_idx`.execute(db);
  await sql`alter table support_ticket drop column team`.execute(db);
}
