import { sql, type Kysely } from 'kysely';

// Comments the Linear way: emoji reactions on a comment, and following one thread without following the whole ticket.
export async function up(db: Kysely<unknown>): Promise<void> {
  // { "👍": ["<user id>", …] }
  await sql`alter table support_message add column reactions jsonb not null default '{}'::jsonb`.execute(db);
  await sql`
    create table support_thread_subscription (
      user_id uuid not null,
      message_id uuid not null references support_message(id) on delete cascade,
      created_at timestamptz not null default now(),
      primary key (user_id, message_id)
    )`.execute(db);
  await sql`create index support_thread_subscription_message_idx on support_thread_subscription (message_id)`.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`drop table support_thread_subscription`.execute(db);
  await sql`alter table support_message drop column reactions`.execute(db);
}
