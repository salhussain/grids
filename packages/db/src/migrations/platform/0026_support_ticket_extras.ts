import { sql, type Kysely } from 'kysely';

// More of Linear's ticket actions: a due date, "duplicate of" links, outside links (a doc, a pull request), following a
// ticket to hear about changes, and a reminder that brings a ticket back to someone at a set time.
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`alter table support_ticket add column due_date date`.execute(db);

  // duplicate: source is a duplicate of target.
  await sql`alter table support_ticket_link drop constraint support_ticket_link_kind_check`.execute(db);
  await sql`alter table support_ticket_link add constraint support_ticket_link_kind_check check (kind in ('parent', 'blocks', 'related', 'duplicate'))`.execute(db);
  // A ticket duplicates at most one other.
  await sql`create unique index support_ticket_link_one_original on support_ticket_link (source_id) where kind = 'duplicate'`.execute(db);

  await sql`
    create table support_ticket_url (
      id uuid primary key,
      tenant_id uuid not null,
      ticket_id uuid not null references support_ticket(id) on delete cascade,
      url text not null,
      title text,
      created_by uuid,
      created_at timestamptz not null default now()
    )`.execute(db);
  await sql`create index support_ticket_url_ticket_idx on support_ticket_url (ticket_id)`.execute(db);

  await sql`
    create table support_subscription (
      user_id uuid not null,
      ticket_id uuid not null references support_ticket(id) on delete cascade,
      created_at timestamptz not null default now(),
      primary key (user_id, ticket_id)
    )`.execute(db);

  // One reminder per person per ticket; it is removed once sent.
  await sql`
    create table support_reminder (
      user_id uuid not null,
      ticket_id uuid not null references support_ticket(id) on delete cascade,
      remind_at timestamptz not null,
      created_at timestamptz not null default now(),
      primary key (user_id, ticket_id)
    )`.execute(db);
  await sql`create index support_reminder_due_idx on support_reminder (remind_at)`.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`drop table support_reminder`.execute(db);
  await sql`drop table support_subscription`.execute(db);
  await sql`drop table support_ticket_url`.execute(db);
  await sql`delete from support_ticket_link where kind = 'duplicate'`.execute(db);
  await sql`drop index support_ticket_link_one_original`.execute(db);
  await sql`alter table support_ticket_link drop constraint support_ticket_link_kind_check`.execute(db);
  await sql`alter table support_ticket_link add constraint support_ticket_link_kind_check check (kind in ('parent', 'blocks', 'related'))`.execute(db);
  await sql`alter table support_ticket drop column due_date`.execute(db);
}
