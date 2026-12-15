import { useMutation } from '@tanstack/react-query';
import type { TicketDetail, TicketMessage } from '@grids/schema';
import { Button, Dialog, cx, dateTime, relTime, useToast } from '@grids/ui';
import { RichBody, RichEditor, RichFilesProvider, type RichFiles } from '@grids/viz';
import {
  Bell,
  BellOff,
  Copy,
  Ellipsis,
  ListTree,
  SquarePlus,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleDot,
  Clock,
  FileText,
  Flag,
  Lock,
  Mail,
  Phone,
  Pencil,
  RotateCcw,
  Tag,
  UserRound,
  Boxes,
  CalendarClock,
  CalendarX,
  LayoutTemplate,
  LifeBuoy,
  Link2,
  Shapes,
  Unlink,
  UserRoundMinus,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode, type ComponentType } from 'react';
import { api } from '../../api';
import { useCan } from '../../session';
import {
  CommentMenu,
  ReactionButton,
  ReactionChips,
  ReplyBox,
  type CommentAction,
} from './CommentBits';
import { NewTicket } from './NewTicket';
import { CreateRelated } from './TicketMenu';
import { RELATION_ICON } from './relationIcons';
import { Avatar, openSupportFile } from './shared';

const WHO = {
  requester: 'Requester',
  staff: 'Team',
  platform: 'Grids support',
  escalation: 'Note to Grids',
  system: '',
} as const;

/** How rich text reaches this ticket's files: a picture is fetched with the sign-in token and shown from memory. */
export function useFiles(): RichFiles {
  const cache = useRef(new Map<string, Promise<string>>());
  return useMemo<RichFiles>(
    () => ({
      url: (id) => {
        let p = cache.current.get(id);
        if (!p) {
          p = api.supportFile(id).then((b) => URL.createObjectURL(b));
          cache.current.set(id, p);
        }
        return p;
      },
      open: (id) => openSupportFile(id),
    }),
    [],
  );
}

/** What a change was about, to pick its icon (by how the change is worded; the first that fits). */
const CHANGE_ICONS: [RegExp, ComponentType<{ className?: string }>][] = [
  [/^Stage /, CircleDot],
  [/^Assigned /, UserRound],
  [/^Unassigned$/, UserRoundMinus],
  [/^Team /, Boxes],
  [/^Labels/, Tag],
  [/^Priority /, Flag],
  [/^Converted /, Shapes],
  [/^Due date removed/, CalendarX],
  [/^Due date /, CalendarClock],
  [/^Added a link/, Link2],
  [/^(Removed |No longer )|is no longer a duplicate/, Unlink],
  [/^Applied the /, LayoutTemplate],
  [/^Parent set /, RELATION_ICON.parent],
  [/^Added sub-issue/, RELATION_ICON.sub],
  [/^Now blocks /, RELATION_ICON.blocks],
  [/^Now blocked /, RELATION_ICON.blocked_by],
  [/^Related to /, RELATION_ICON.related],
  [/^Marked as a duplicate/, RELATION_ICON.duplicate_of],
  [/^Duplicated by/, RELATION_ICON.duplicate],
  [/Grids support team/, LifeBuoy],
];
const iconOf = (m: TicketMessage) =>
  CHANGE_ICONS.find(([words]) => words.test(m.body))?.[1] ?? (m.internal ? Lock : Clock);
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** A change, drawn on the left, borderless: who did it, what, and when. */
function Change({ m }: { m: TicketMessage }) {
  const Icon = iconOf(m);
  return (
    <div
      className="inline-flex max-w-full items-center gap-2 px-1 py-1.5 text-sm text-zinc-600"
      title={m.internal ? 'Only the team sees this' : dateTime(m.createdAt)}
    >
      <Icon className="size-4 shrink-0 text-zinc-400" />
      <span className="min-w-0 truncate">
        <b className="font-medium text-zinc-800">{m.author.name}</b> {lower(m.body)}
      </span>
      <span className="shrink-0 text-xs text-zinc-400">· {relTime(m.createdAt)}</span>
    </div>
  );
}

type Row =
  | { kind: 'message'; m: TicketMessage; replies: TicketMessage[] }
  | { kind: 'changes'; ms: TicketMessage[] }
  | { kind: 'resolved'; m: TicketMessage; replies: TicketMessage[] };

/** Messages in the order they happened, with answers gathered under the note they answer, runs of changes folded, and settled threads folded. */
/** The message that opened the ticket: what it is about, shown as the overview rather than as a comment. */
export const openingOf = (messages: TicketMessage[]) =>
  messages.find((m) => !m.parentId && !m.internal && m.kind !== 'system') ?? null;

function rowsOf(messages: TicketMessage[]): Row[] {
  const replies = new Map<string, TicketMessage[]>();
  for (const m of messages)
    if (m.parentId) replies.set(m.parentId, [...(replies.get(m.parentId) ?? []), m]);
  const rows: Row[] = [];
  let run: TicketMessage[] = [];
  const flush = () => {
    if (run.length) rows.push({ kind: 'changes', ms: run });
    run = [];
  };
  for (const m of messages) {
    if (m.parentId) continue;
    if (m.kind === 'system') {
      run.push(m);
      continue;
    }
    flush();
    const r = replies.get(m.id) ?? [];
    rows.push(
      m.resolvedAt ? { kind: 'resolved', m, replies: r } : { kind: 'message', m, replies: r },
    );
  }
  flush();
  return rows;
}

/** The words of a message, with a way to see what it said before it was changed. */
/** Every wording a message has had, newest first. */
export function EditHistory({
  m,
  title = 'Edit history',
  onClose,
}: {
  m: TicketMessage;
  title?: string;
  onClose(): void;
}) {
  return (
    <Dialog
      open
      onClose={onClose}
      title={title}
      description={
        m.edits.length
          ? `${m.edits.length} earlier ${m.edits.length === 1 ? 'version' : 'versions'}, newest first`
          : 'It has not been edited.'
      }
    >
      <ol className="max-h-[60vh] space-y-4 overflow-y-auto">
        <li>
          <div className="mb-1 text-xs font-medium text-ink">
            Current
            {m.editedAt
              ? ` · edited ${dateTime(m.editedAt)}`
              : ` · written ${dateTime(m.createdAt)}`}
          </div>
          <RichBody text={m.body} />
        </li>
        {[...m.edits].reverse().map((e, i) => (
          <li key={i} className="border-t border-zinc-100 pt-3 text-zinc-600">
            <div className="mb-1 text-xs text-zinc-500">
              {e.by} · {dateTime(e.at)}
            </div>
            <RichBody text={e.body} className="text-zinc-600" />
          </li>
        ))}
      </ol>
    </Dialog>
  );
}

function Body({ m, history }: { m: TicketMessage; history: boolean }) {
  const [open, setOpen] = useState(false);
  const toast = useToast();
  return (
    <>
      {m.body ? <RichBody text={m.body} /> : <p className="text-sm text-zinc-400">(a file)</p>}
      {m.attachments.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-1.5">
          {m.attachments
            .filter((f) => !m.body.includes(`file:${f.id}`))
            .map((f) => (
              <li key={f.id}>
                <button
                  type="button"
                  onClick={() =>
                    void openSupportFile(f.id).catch((e) =>
                      toast(e instanceof Error ? e.message : 'The file could not be opened'),
                    )
                  }
                  className="inline-flex max-w-full items-center gap-1.5 border border-zinc-300 bg-snow px-2 py-1 text-xs hover:border-zinc-500"
                >
                  <FileText className="size-3.5 shrink-0 text-zinc-500" />{' '}
                  <span className="truncate">{f.name}</span>
                  <span className="text-zinc-400">
                    {f.size > 1_048_576
                      ? `${(f.size / 1_048_576).toFixed(1)} MB`
                      : `${Math.max(1, Math.round(f.size / 1024))} KB`}
                  </span>
                </button>
              </li>
            ))}
        </ul>
      )}
      {m.editedAt && (
        <div className="mt-1.5">
          <button
            type="button"
            onClick={() => history && setOpen(!open)}
            disabled={!history}
            className={cx('text-xs text-zinc-400', history && 'hover:text-ink hover:underline')}
            title={dateTime(m.editedAt)}
          >
            edited {relTime(m.editedAt)}
            {history &&
              m.edits.length > 0 &&
              ` · ${m.edits.length} earlier ${m.edits.length === 1 ? 'version' : 'versions'}`}
          </button>
          {open && <EditHistory m={m} onClose={() => setOpen(false)} />}
        </div>
      )}
    </>
  );
}

/** A comment as the start of a new ticket. Pictures stay with the ticket they were sent on. */
const quoted = (m: TicketMessage, t: TicketDetail) =>
  `${m.body.replace(/!?\[[^\]]*\]\(file:[^)]+\)/g, '').trim()}\n\n_From a comment by ${m.author.name} on #${t.number}_`;

/** One comment card: who wrote it, what, and what you can do with it. */
function Comment({
  m,
  t,
  me,
  team,
  nested,
  plain,
  onChange,
  children,
}: {
  m: TicketMessage;
  plain?: boolean;
  t: TicketDetail;
  me: string;
  team: boolean;
  nested?: boolean;
  onChange(d: TicketDetail): void;
  children?: ReactNode;
}) {
  const toast = useToast();
  const { tenantId } = t;
  const can = useCan();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(m.body);
  const [making, setMaking] = useState<'issue' | 'sub' | null>(null);
  const mine = m.author.id === me && m.kind !== 'escalation';
  const note = m.internal;
  const visitor = m.author.id === 'visitor';
  const root = !nested && !plain;
  const fail = (e: unknown) => toast(e instanceof Error ? e.message : 'That did not work');
  const save = useMutation({
    mutationFn: () => api.editTicketMessage(t.id, m.id, text.trim()),
    onSuccess: (d) => (onChange(d), setEditing(false)),
    onError: fail,
  });
  const resolve = useMutation({
    mutationFn: (resolved: boolean) => api.resolveThread(t.id, m.id, resolved),
    onSuccess: onChange,
    onError: fail,
  });
  const follow = useMutation({
    mutationFn: (subscribed: boolean) => api.followThread(t.id, m.id, subscribed),
    onSuccess: (d, subscribed) => {
      onChange(d);
      toast(subscribed ? 'You will hear about replies in this thread' : 'Thread unsubscribed');
    },
    onError: fail,
  });
  const copy = (words: string, what: string) =>
    void navigator.clipboard?.writeText(words).then(() => toast(`${what} copied`));
  const actions: CommentAction[] = [
    ...(root
      ? [
          {
            label: m.following ? 'Unsubscribe from thread' : 'Subscribe to thread',
            icon: m.following ? BellOff : Bell,
            run: () => follow.mutate(!m.following),
          },
          ...(team && !m.resolvedAt
            ? [{ label: 'Resolve thread', icon: CheckCircle2, run: () => resolve.mutate(true) }]
            : []),
        ]
      : []),
    {
      label: 'Copy link to comment',
      icon: Link2,
      divider: root,
      run: () =>
        copy(`${window.location.origin}${window.location.pathname}#comment-${m.id}`, 'Link'),
    },
    { label: 'Copy content as Markdown', icon: Copy, run: () => copy(m.body, 'Comment') },
    ...(can('support.create')
      ? [
          {
            label: 'New issue from comment…',
            icon: SquarePlus,
            divider: true,
            run: () => setMaking('issue'),
          },
        ]
      : []),
    ...(can('support.manage') && t.audience === 'organisation'
      ? [{ label: 'New sub-issue from comment…', icon: ListTree, run: () => setMaking('sub') }]
      : []),
  ];
  const tone = note
    ? 'border-accent-600/30 bg-accent-50'
    : m.kind === 'escalation'
      ? 'border-violet-200 bg-violet-50'
      : 'border-zinc-200 bg-snow';
  // Who they are is only worth saying when it is not the organisation's own people.
  const badge =
    note && !nested
      ? 'Internal note'
      : m.kind === 'platform' || m.kind === 'escalation'
        ? WHO[m.kind]
        : visitor
          ? 'Visitor'
          : null;
  return (
    <article
      id={`comment-${m.id}`}
      className={cx('min-w-0 scroll-mt-20', root && 'border', root && tone)}
    >
      <div className="group/c">
        <header
          className={cx('flex items-center gap-2.5 pt-3 text-xs', !plain && 'pe-3', root && 'ps-4')}
        >
          {!plain && <Avatar name={m.author.name} size={24} />}
          <b className="min-w-0 truncate text-sm font-semibold text-ink">{m.author.name}</b>
          <time className="shrink-0 text-zinc-500" title={dateTime(m.createdAt)}>
            {relTime(m.createdAt)}
          </time>
          {badge && (
            <span
              className={cx(
                'inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-px font-medium',
                note ? 'bg-accent-100 text-accent-800' : 'bg-zinc-100 text-zinc-600',
              )}
              title={note ? 'Only the team sees this' : undefined}
            >
              {note && <Lock className="size-3" />}
              {badge}
            </span>
          )}
          {/* The actions come up on the comment being pointed at; a touch screen has them always. */}
          <span
            className={cx(
              'flex items-center gap-0.5 opacity-0 group-hover/c:opacity-100 focus-within:opacity-100 has-aria-expanded:opacity-100 [@media(hover:none)]:opacity-100',
              plain ? 'absolute end-3 top-2.5' : 'ms-auto',
            )}
          >
            {mine && !editing && (
              <button
                type="button"
                onClick={() => (setText(m.body), setEditing(true))}
                className="inline-flex size-6 items-center justify-center text-zinc-500 hover:bg-black/5 hover:text-ink"
                aria-label="Edit"
                title="Edit"
              >
                <Pencil className="size-3.5" />
              </button>
            )}
            <ReactionButton ticketId={t.id} m={m} onChange={onChange} />
            <CommentMenu icon={<Ellipsis className="size-3.5" />} actions={actions} />
          </span>
        </header>
        {/* The words start under the name, past the picture. */}
        <div
          className={cx('pt-1 pb-3', !plain && 'pe-4', root && 'ps-[50px]', nested && 'ps-[34px]')}
        >
          {editing ? (
            <div className="border border-zinc-300 bg-snow">
              <RichEditor
                label="Edit message"
                value={text}
                onChange={setText}
                minRows={4}
                autoFocus
                onSubmit={() => text.trim() && save.mutate()}
              />
              <div className="flex items-center justify-between gap-2 border-t border-black/5 px-3 py-2">
                <span className="text-xs text-zinc-500">The earlier wording is kept.</span>
                <span className="flex gap-2">
                  <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    loading={save.isPending}
                    disabled={!text.trim() || text.trim() === m.body}
                    onClick={() => save.mutate()}
                  >
                    Save
                  </Button>
                </span>
              </div>
            </div>
          ) : (
            <Body m={m} history={team} />
          )}
          <ReactionChips ticketId={t.id} m={m} onChange={onChange} />
        </div>
      </div>
      {children}
      {/* A note's thread is the team's; a public comment's is for everyone who reads it. */}
      {root && !m.resolvedAt && (team || !note) && <ReplyBox t={t} m={m} onChange={onChange} />}
      {making === 'issue' && (
        <NewTicket initialBody={quoted(m, t)} onClose={() => setMaking(null)} />
      )}
      {making === 'sub' && (
        <CreateRelated
          tenantId={tenantId}
          from={t}
          kind="sub"
          initialBody={quoted(m, t)}
          onClose={() => setMaking(null)}
          onChange={onChange}
        />
      )}
    </article>
  );
}

/** A thread: the note, and the team's answers under it. */
function Thread({
  m,
  replies,
  t,
  me,
  team,
  onChange,
}: {
  m: TicketMessage;
  replies: TicketMessage[];
  t: TicketDetail;
  me: string;
  team: boolean;
  onChange(d: TicketDetail): void;
}) {
  return (
    <Comment m={m} t={t} me={me} team={team} onChange={onChange}>
      {replies.length > 0 && (
        <ul>
          {replies.map((r) => (
            <li key={r.id} className="ms-4 border-t border-black/5">
              <Comment m={r} t={t} me={me} team={team} nested onChange={onChange} />
            </li>
          ))}
        </ul>
      )}
    </Comment>
  );
}

const names = (ms: TicketMessage[]) => {
  const n = [...new Set(ms.map((m) => m.author.name.split(' ')[0]!))];
  return n.length <= 2 ? n.join(' and ') : `${n.slice(0, 2).join(', ')} and ${n.length - 2} more`;
};

/**
 * The conversation as a timeline (the Linear way): a rail down the left with each comment and change on it, changes
 * drawn on the left in a bordered line and folded together when there are many, and settled threads folded away.
 */
export function Timeline({
  t,
  me,
  team,
  onChange,
}: {
  t: TicketDetail;
  me: string;
  team: boolean;
  onChange(d: TicketDetail): void;
}) {
  const files = useFiles();
  const opening = openingOf(t.messages);
  const rows = useMemo(
    () => rowsOf(t.messages.filter((m) => m.id !== opening?.id)),
    [t.messages, opening?.id],
  );
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const toggle = (k: string) => setOpen((o) => ({ ...o, [k]: !o[k] }));
  useEffect(() => {
    const id = /^#comment-(.+)$/.exec(window.location.hash)?.[1];
    if (!id) return;
    const at = t.messages.find((m) => m.id === id);
    if (!at) return;
    setOpen((o) => ({ ...o, [at.parentId ?? at.id]: true }));
    // Once the thread it is in has opened.
    const timer = setTimeout(() => {
      const el = document.getElementById(`comment-${id}`);
      el?.scrollIntoView({ block: 'center' });
      el?.classList.add('ring-2', 'ring-accent-600');
      setTimeout(() => el?.classList.remove('ring-2', 'ring-accent-600'), 2500);
    }, 150);
    return () => clearTimeout(timer);
  }, [t.id]);
  const reopen = useMutation({
    mutationFn: (id: string) => api.resolveThread(t.id, id, false),
    onSuccess: onChange,
  });
  return (
    <RichFilesProvider value={files}>
      <ol className="relative space-y-3">
        {rows.map((r) => {
          const key = r.kind === 'changes' ? `c${r.ms[0]!.id}` : r.m.id;
          if (r.kind === 'changes') {
            const many = r.ms.length >= 3 && !open[key];
            return (
              <li key={key} className="ps-3">
                {many ? (
                  <button
                    type="button"
                    onClick={() => toggle(key)}
                    className="flex items-center gap-2 py-1.5 text-start text-sm text-zinc-500 hover:text-ink"
                  >
                    <ChevronRight className="size-4" /> Show {r.ms.length} events:{' '}
                    {[
                      ...new Set(
                        r.ms.map((m) =>
                          m.body.startsWith('Stage')
                            ? 'changed stage'
                            : m.body.startsWith('Assigned') || m.body === 'Unassigned'
                              ? 'assignee'
                              : m.body.startsWith('Labels')
                                ? 'labels'
                                : m.body.startsWith('Priority')
                                  ? 'priority'
                                  : 'passed on',
                        ),
                      ),
                    ].join(', ')}
                    …
                  </button>
                ) : (
                  <div className="space-y-1.5">
                    {r.ms.length >= 3 && (
                      <button
                        type="button"
                        onClick={() => toggle(key)}
                        className="flex items-center gap-1 text-xs text-zinc-400 hover:text-ink"
                      >
                        <ChevronDown className="size-3.5" /> Hide events
                      </button>
                    )}
                    {r.ms.map((m) => (
                      <div key={m.id}>
                        <Change m={m} />
                      </div>
                    ))}
                  </div>
                )}
              </li>
            );
          }
          if (r.kind === 'resolved') {
            const all = [r.m, ...r.replies];
            return (
              <li key={key}>
                <div className="border border-zinc-200 bg-snow shadow-sm">
                  <button
                    type="button"
                    aria-expanded={!!open[key]}
                    onClick={() => toggle(key)}
                    className="flex w-full items-center gap-3 px-4 py-3 text-start text-sm text-zinc-600 hover:bg-zinc-50"
                  >
                    <CheckCircle2 className="size-4 text-emerald-600" />
                    <span className="flex-1">
                      {all.length} resolved {all.length === 1 ? 'comment' : 'comments'} from{' '}
                      {names(all)}
                      {r.m.resolvedBy && (
                        <span className="text-zinc-400"> · settled by {r.m.resolvedBy}</span>
                      )}
                    </span>
                    <ChevronDown
                      className={cx(
                        'size-4 text-zinc-400 transition-transform',
                        open[key] && 'rotate-180',
                      )}
                    />
                  </button>
                  {open[key] && (
                    <div className="space-y-2 border-t border-zinc-200 p-3">
                      <Thread
                        m={r.m}
                        replies={r.replies}
                        t={t}
                        me={me}
                        team={team}
                        onChange={onChange}
                      />
                      {team && (
                        <Button
                          size="sm"
                          variant="secondary"
                          icon={RotateCcw}
                          loading={reopen.isPending}
                          onClick={() => reopen.mutate(r.m.id)}
                        >
                          Open this thread again
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              </li>
            );
          }
          return (
            <li key={key}>
              <Thread m={r.m} replies={r.replies} t={t} me={me} team={team} onChange={onChange} />
            </li>
          );
        })}
      </ol>
    </RichFilesProvider>
  );
}

/** What the ticket is about: the opening message, set out like a description. The person who wrote it can edit it (the history is kept). */
export function Overview({
  t,
  me,
  team,
  onChange,
}: {
  t: TicketDetail;
  me: string;
  team: boolean;
  onChange(d: TicketDetail): void;
}) {
  const files = useFiles();
  const m = openingOf(t.messages);
  if (!m) return null;
  return (
    <RichFilesProvider value={files}>
      <section
        aria-label="Overview"
        className="relative border-s-4 border-accent-600 bg-zinc-50 px-5 pt-3 pb-1"
      >
        <h2 className="mb-1 text-sm font-medium text-zinc-500">Overview</h2>
        <p className="mb-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-zinc-500">
          {t.createdBy.email && (
            <a
              href={`mailto:${t.createdBy.email}`}
              className="inline-flex items-center gap-1 hover:text-ink"
            >
              <Mail className="size-3" /> {t.createdBy.email}
            </a>
          )}
          {t.requesterPhone && (
            <a
              href={`tel:${t.requesterPhone}`}
              className="inline-flex items-center gap-1 hover:text-ink"
            >
              <Phone className="size-3" /> {t.requesterPhone}
            </a>
          )}
          <span>{m.author.id === 'visitor' ? 'Visitor, no account' : 'Signed in'}</span>
          {t.sourceProject && <span>From {t.sourceProject}</span>}
        </p>
        <Comment m={m} t={t} me={me} team={team} plain onChange={onChange} />
      </section>
    </RichFilesProvider>
  );
}
