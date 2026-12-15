import { useMutation } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import type {
  TicketDetail,
  TicketLinkKind,
  TicketSummary,
  SupportTicketTemplate,
} from '@grids/schema';

type TicketCategory = TicketSummary['category'];
import { Button, Dialog, Listbox, confirmDialog, cx, useToast } from '@grids/ui';
import {
  AlarmClock,
  BotMessageSquare,
  CalendarDays,
  FileText,
  Files,
  IdCard,
  Link,
  Type,
  ArrowUpRight,
  Bell,
  BellOff,
  CalendarClock,
  CalendarX,
  LayoutTemplate,
  Repeat2,
  Trash2,
  Check,
  Copy,
  CopyPlus,
  ExternalLink,
  Flag,
  FlagOff,
  History,
  Link2,
  MoreHorizontal,
  Paperclip,
  Plus,
  Star,
  SquarePlus,
  Tag,
  UserRound,
  X,
  Boxes,
} from 'lucide-react';
import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ComponentType } from 'react';
import { api } from '../../api';
import { AddTemplate } from './DeskSettings';
import { TemplatePicker } from './TemplatePicker';
import { useCan, useMe } from '../../session';
import { LinkDialog } from './Links';
import { AddLinkDialog, DueDateDialog, ReminderDialog } from './TicketExtras';
import { openingOf, useFiles } from './Timeline';
import { FileChips } from './FileChips';
import { RichEditor, RichFilesProvider } from '@grids/viz';
import { RELATION_ICON } from './relationIcons';
import { SHORTCUTS, busy, matches, plain, type Combo } from './shortcuts';
import { DUE_CHOICES, dayHint, dayOf, parseWhen, remindChoices, timeHint } from './when';
import {
  Avatar,
  PRIORITY_LABEL,
  PriorityIcon,
  dotIcon,
  priorityIcon,
  useDesk,
  useHandlers,
  TeamMark,
  assigneeOptions,
  ExpandToggle,
  dueInDays,
} from './shared';

type Icon = ComponentType<{ className?: string }>;
interface Item {
  id: string;
  label: string;
  icon: Icon;
  /** Grey text after the label, cut short when long (a linked ticket's title). */
  sub?: string;
  /** Grey text at the end of the row (the date a choice means). */
  hint?: string;
  keys?: string;
  on?: boolean;
  run?: () => void;
  children?: Item[];
  /** A box at the top of the second level that reads what is typed ("Type: 24h, 7 days, Feb 9"). */
  ask?: { placeholder: string; read(text: string): Item | null };
  divider?: boolean;
  /** Keep the menu open after choosing it (labels, which take several). */
  stay?: boolean;
}

/** The small solid arrow that marks an entry with a second level. */
function Caret() {
  return (
    <svg viewBox="0 0 6 8" aria-hidden className="ms-1 h-2 w-1.5 shrink-0 text-zinc-400">
      <path d="M0 0.5v7L5.5 4z" fill="currentColor" />
    </svg>
  );
}

/**
 * A menu whose entries can open a second level beside them, as Linear's "…" menu does: a rounded card with a soft
 * shadow, rows of one height with rounded highlights, quiet icons and hints, and full-width separators.
 */
function Menu({
  items,
  ask,
  initial,
  onDone,
}: {
  items: Item[];
  ask?: Item['ask'];
  /** The entry whose second level is open from the start (a shortcut opened the menu there). */
  initial?: string | null;
  onDone(): void;
}) {
  const [open, setOpen] = useState<string | null>(initial ?? null);
  const list = useRef<HTMLUListElement>(null);
  // A second level opens to the left when there is no room for it on the right.
  const [left, setLeft] = useState(false);
  const [text, setText] = useState('');
  const input = useRef<HTMLInputElement>(null);
  // Focused once it opens, without scrolling anything: the menu must not move under the pointer.
  useEffect(() => input.current?.focus({ preventScroll: true }), []);
  const leaf = !items.some((it) => it.children);
  const wide = items.some((it) => it.hint || it.sub || it.keys) || !!ask;
  useLayoutEffect(() => {
    const el = initial && list.current?.querySelector<HTMLElement>(`[data-id="${initial}"]`);
    if (el) setLeft(el.getBoundingClientRect().right + 340 > window.innerWidth);
  }, [initial]);
  const show = (it: Item, el: HTMLElement) => {
    setOpen(it.children ? it.id : null);
    if (it.children) setLeft(el.getBoundingClientRect().right + 340 > window.innerWidth);
  };
  const run = (it: Item) => (it.run?.(), !it.stay && onDone());
  const typing = !!ask && !!text.trim();
  const typed = typing ? ask!.read(text) : null;
  const rows = typing ? (typed ? [typed] : []) : items;
  return (
    <div
      className={cx(
        'rounded-xl border border-zinc-200/80 bg-snow text-ink shadow-[0_10px_38px_-10px_rgba(22,23,24,0.25),0_10px_20px_-15px_rgba(22,23,24,0.15)]',
        wide ? 'w-max max-w-80 min-w-52' : 'w-52',
      )}
    >
      {ask && (
        <input
          ref={input}
          aria-label={ask.placeholder}
          placeholder={ask.placeholder}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && typed && run(typed)}
          className="block h-9 w-full rounded-t-xl border-b border-zinc-100 bg-transparent px-3 text-[13px] outline-none placeholder:text-zinc-400"
        />
      )}
      <ul
        ref={list}
        role="menu"
        className={cx('p-1', leaf && 'max-h-[min(24rem,70vh)] overflow-y-auto')}
      >
        {typing && !typed && (
          <li className="flex h-7 items-center px-2 text-[13px] text-zinc-400">
            Nothing matches “{text.trim()}”
          </li>
        )}
        {rows.map((it, i) => (
          <Fragment key={it.id}>
            {it.divider && i > 0 && !typing && (
              <li role="separator" className="-mx-1 my-1 h-px bg-zinc-100" />
            )}
            <li
              data-id={it.id}
              className="relative"
              onMouseEnter={(e) => show(it, e.currentTarget)}
            >
              <button
                type="button"
                role="menuitem"
                aria-haspopup={it.children ? 'menu' : undefined}
                aria-expanded={it.children ? open === it.id : undefined}
                onClick={(e) => (it.children ? show(it, e.currentTarget.parentElement!) : run(it))}
                className={cx(
                  'flex h-7 w-full items-center gap-2 rounded-md px-2 text-start text-[13px] outline-none hover:bg-zinc-100 focus-visible:bg-zinc-100',
                  (open === it.id || typing) && 'bg-zinc-100',
                )}
              >
                <it.icon className="size-[15px] shrink-0 stroke-[1.75] text-zinc-500" />
                <span className={cx('truncate', it.sub ? 'shrink-0' : 'min-w-0 flex-1')}>
                  {it.label}
                </span>
                {it.sub && <span className="min-w-0 flex-1 truncate text-zinc-400">{it.sub}</span>}
                {it.hint && (
                  <span className="ms-4 shrink-0 text-[11px] whitespace-nowrap text-zinc-400 tabular-nums">
                    {it.hint}
                  </span>
                )}
                {it.on && <Check className="size-3.5 shrink-0 text-ink" />}
                {it.keys && (
                  <kbd className="ms-4 flex shrink-0 gap-1 font-sans text-[11px] whitespace-nowrap text-zinc-400">
                    {it.keys.split(' ').map((k, j) => (
                      <span key={j}>{k}</span>
                    ))}
                  </kbd>
                )}
                {it.children && <Caret />}
              </button>
              {it.children && open === it.id && (
                // Lined up so the second level's first row sits level with this one.
                <div
                  className={cx(
                    'absolute -top-[5px] z-50',
                    left ? 'end-full me-1.5' : 'start-full ms-1.5',
                  )}
                >
                  <Menu items={it.children} ask={it.ask} onDone={onDone} />
                </div>
              )}
            </li>
          </Fragment>
        ))}
      </ul>
    </div>
  );
}

const RELATED: { kind: TicketLinkKind; title: string }[] = [
  { kind: 'sub', title: 'Sub-issue' },
  { kind: 'parent', title: 'Parent issue' },
  { kind: 'blocks', title: 'Blocked issue' },
  { kind: 'blocked_by', title: 'Blocking issue' },
  { kind: 'related', title: 'Related issue' },
];

/** What "Mark as" links this ticket to: the label reads from this ticket's side, `kind` from the other's. */
const MARK: { kind: TicketLinkKind; label: string }[] = [
  { kind: 'sub', label: 'Parent of…' },
  { kind: 'parent', label: 'Sub-issue of…' },
  { kind: 'related', label: 'Related to…' },
  { kind: 'blocked_by', label: 'Blocked by…' },
  { kind: 'blocks', label: 'Blocking…' },
  { kind: 'duplicate_of', label: 'Duplicate of…' },
];

const CATEGORY_LABEL: Record<TicketCategory, string> = {
  question: 'Question',
  bug: 'Bug',
  billing: 'Billing',
  feature_request: 'Feature request',
  account: 'Account',
  other: 'Other',
};

const relIcon = (k: TicketLinkKind): Icon => RELATION_ICON[k];

/** A new ticket made from this one, and linked to it: title, description, priority and who has it. */
export function CreateRelated({
  tenantId,
  from,
  kind,
  initialBody = '',
  onClose,
  onChange,
}: {
  tenantId: string;
  from: TicketDetail;
  kind: TicketLinkKind;
  initialBody?: string;
  onClose(): void;
  onChange(d: TicketDetail): void;
}) {
  const toast = useToast();
  const handlers = useHandlers(tenantId);
  const desk = useDesk(tenantId);
  const me = useMe();
  const manager = useCan()('support.manage');
  const [tpl, setTpl] = useState<SupportTicketTemplate | null>(null);
  const [adding, setAdding] = useState(false);
  const [files, setFiles] = useState<{ id: string; name: string }[]>([]);
  const pick = useRef<HTMLInputElement>(null);
  const richFiles = useFiles();
  const addFile = async (file: File) => {
    try {
      const up = await api.uploadSupportFile(tenantId, file, file.name);
      setFiles((cur) => [...cur, { id: up.id, name: up.name }]);
      return { id: up.id, name: up.name };
    } catch (e) {
      toast(e instanceof Error ? e.message : 'The file could not be uploaded');
      throw e;
    }
  };
  const [expanded, setExpanded] = useState(false);
  const [f, setF] = useState({
    subject: '',
    body: initialBody,
    priority: 'normal' as 'low' | 'normal' | 'high' | 'urgent',
    assignee: '__none',
    labels: [] as string[],
    team: '__none',
  });
  const title = RELATED.find((r) => r.kind === kind)!.title;
  const make = useMutation({
    mutationFn: async () => {
      const made = await api.createTicket(tenantId, {
        subject: f.subject.trim(),
        body: f.body.trim() || f.subject.trim(),
        priority: f.priority,
        ...(tpl?.category && { category: tpl.category }),
        audience: 'organisation',
        attachments: files.map((x) => x.id),
      });
      const due = tpl?.dueInDays ?? null;
      if (
        f.assignee !== '__none' ||
        f.labels.length ||
        f.team !== '__none' ||
        tpl?.stage ||
        due !== null
      )
        await api.updateOrgTicket(tenantId, made.id, {
          ...(f.assignee !== '__none' && { assigneeId: f.assignee }),
          ...(f.labels.length && { labels: f.labels }),
          ...(f.team !== '__none' && { team: f.team }),
          ...(tpl?.stage && { stage: tpl.stage }),
          ...(due !== null && { dueDate: dueInDays(due) }),
        });
      // The link as seen from the new ticket: if it is a sub-issue of this one, this is its parent.
      const back: Record<TicketLinkKind, TicketLinkKind> = {
        sub: 'parent',
        parent: 'sub',
        blocks: 'blocked_by',
        blocked_by: 'blocks',
        related: 'related',
        duplicate: 'duplicate_of',
        duplicate_of: 'duplicate',
      };
      await api.linkTicket(tenantId, made.id, { kind: back[kind], ticketId: from.id });
      return api.ticket(from.id);
    },
    onSuccess: (d) => (onChange(d), toast(`${title} created`), onClose()),
    onError: (e) => toast(e instanceof Error ? e.message : 'The ticket could not be created'),
  });
  const ok = f.subject.trim().length >= 4;
  const chip =
    'inline-flex h-7 max-w-full items-center gap-1.5 rounded-md border border-zinc-200 bg-snow px-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50';
  const who = (handlers.data ?? []).find((h) => h.id === f.assignee);
  const Rel = relIcon(kind);
  const inTeam = desk.data?.teams.find((x) => x.key === f.team);
  const apply = (t: SupportTicketTemplate) => {
    setTpl(t);
    setF((cur) => ({
      ...cur,
      subject: t.subject || cur.subject,
      body: t.body || cur.body,
      priority: t.priority ?? cur.priority,
      team: t.team ?? cur.team,
      labels: [...new Set([...cur.labels, ...t.labels])].slice(0, 10),
    }));
  };
  return (
    <Dialog
      open
      compact
      expanded={expanded}
      headerActions={
        <>
          <TemplatePicker
            desk={desk.data}
            value={tpl?.id ?? null}
            onPick={apply}
            onAdd={manager ? () => setAdding(true) : undefined}
          />
          <ExpandToggle expanded={expanded} onToggle={() => setExpanded(!expanded)} />
        </>
      }
      onClose={onClose}
      title={
        <span className="flex min-w-0 items-center gap-2 text-sm">
          <Rel className="size-4 shrink-0 text-zinc-500" />
          <span className="shrink-0">New {title.toLowerCase()}</span>
          <span className="flex min-w-0 items-center gap-1.5 rounded-md bg-zinc-100 px-2 py-0.5 text-xs font-normal tracking-normal">
            <span className="shrink-0 font-mono text-zinc-500">#{from.number}</span>
            <span className="truncate text-zinc-700">{from.subject}</span>
          </span>
        </span>
      }
      footer={
        <>
          <input
            ref={pick}
            type="file"
            multiple
            hidden
            onChange={(e) => {
              const picked = [...(e.target.files ?? [])].slice(0, 5 - files.length);
              e.target.value = '';
              picked.forEach((x) => void addFile(x).catch(() => undefined));
            }}
          />
          <button
            type="button"
            aria-label="Attach files"
            title="Attach files (up to 5)"
            disabled={files.length >= 5}
            onClick={() => pick.current?.click()}
            className="flex size-7 items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-100 hover:text-ink disabled:opacity-40"
          >
            <Paperclip className="size-4" />
          </button>
          <span className="me-auto hidden text-xs text-zinc-400 sm:inline">⌘↵ to create</span>
          <Button size="sm" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button size="sm" loading={make.isPending} disabled={!ok} onClick={() => make.mutate()}>
            Create {title.toLowerCase()}
          </Button>
        </>
      }
    >
      <div
        className={cx('space-y-1.5', expanded && 'flex flex-1 flex-col')}
        onKeyDown={(e) => (e.metaKey || e.ctrlKey) && e.key === 'Enter' && ok && make.mutate()}
      >
        <input
          autoFocus
          aria-label="Title"
          placeholder="Issue title"
          value={f.subject}
          maxLength={200}
          onChange={(e) => setF({ ...f, subject: e.target.value })}
          className="block w-full bg-transparent text-base font-semibold tracking-tight outline-none placeholder:text-zinc-400"
        />
        <RichFilesProvider value={richFiles}>
          <RichEditor
            bare
            fill={expanded}
            label="Description"
            placeholder="Add description…"
            value={f.body}
            onChange={(body) => setF((cur) => ({ ...cur, body }))}
            minRows={4}
            onAttach={() => pick.current?.click()}
            onMedia={addFile}
          />
        </RichFilesProvider>
        <FileChips files={files} onRemove={(id) => setFiles(files.filter((x) => x.id !== id))} />
        <div className="flex flex-wrap items-center gap-1.5">
          <Listbox
            label="Priority"
            value={f.priority}
            onChange={(priority) => setF({ ...f, priority: priority as typeof f.priority })}
            trigger={{
              className: chip,
              children: (
                <>
                  <PriorityIcon priority={f.priority} /> {PRIORITY_LABEL[f.priority]}
                </>
              ),
            }}
            options={(['urgent', 'high', 'normal', 'low'] as const).map((p) => ({
              value: p,
              label: PRIORITY_LABEL[p],
              icon: priorityIcon(p),
            }))}
          />
          {!!desk.data?.teams.length && (
            <Listbox
              searchable
              label="Team"
              value={f.team}
              onChange={(team) => setF({ ...f, team })}
              trigger={{
                className: chip,
                children: inTeam ? (
                  <>
                    <TeamMark color={inTeam.color} /> {inTeam.label}
                  </>
                ) : (
                  <>
                    <Boxes className="size-3.5 text-zinc-500" /> Team
                  </>
                ),
              }}
              options={[
                { value: '__none', label: 'No team', icon: Boxes },
                ...desk.data.teams.map((x) => ({
                  value: x.key,
                  label: x.label,
                  icon: dotIcon(x.color),
                })),
              ]}
            />
          )}
          <Listbox
            searchable
            label="Assignee"
            value={f.assignee}
            onChange={(assignee) => setF({ ...f, assignee })}
            trigger={{
              className: chip,
              children: who ? (
                <>
                  <Avatar name={who.name} size={16} /> {who.name}
                </>
              ) : (
                <>
                  <UserRound className="size-3.5 text-zinc-500" /> Assignee
                </>
              ),
            }}
            dense
            searchPlaceholder="Assign to…"
            options={assigneeOptions(handlers.data ?? [], { me: me.id, team: inTeam })}
          />
          <Listbox
            searchable
            label="Labels"
            value={null}
            values={f.labels}
            onChangeMany={(labels) => setF({ ...f, labels })}
            trigger={{
              className: chip,
              children: f.labels.length ? (
                <>
                  {f.labels.map((k) => {
                    const l = desk.data?.labels.find((x) => x.key === k);
                    return l ? (
                      <span key={k} className="inline-flex items-center gap-1.5">
                        <i className="size-2 rounded-full" style={{ background: l.color }} />
                        {l.label}
                      </span>
                    ) : null;
                  })}
                </>
              ) : (
                <>
                  <Tag className="size-3.5 text-zinc-500" /> Labels
                </>
              ),
            }}
            options={(desk.data?.labels ?? []).map((l) => ({
              value: l.key,
              label: l.label,
              icon: dotIcon(l.color),
            }))}
          />
        </div>
      </div>
      {adding && (
        <AddTemplate tenantId={tenantId} onAdded={apply} onClose={() => setAdding(false)} />
      )}
    </Dialog>
  );
}

/** The star, and the "…" menu: create related, links, copy, make a copy, favourite. Status, priority, assignee and labels live in the Properties sidebar. */
export function TicketMenu({
  tenantId,
  t,
  editable,
  onChange,
  onHistory,
  onEscalate,
}: {
  tenantId: string;
  t: TicketDetail;
  editable: boolean;
  onChange(d: TicketDetail): void;
  onHistory?: () => void;
  /** Hands the ticket to the Grids team (the page asks for a note first). */
  onEscalate?: () => void;
}) {
  const toast = useToast();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  /** Which second level the menu opened at (a shortcut such as ⇧D opens it at Due date). */
  const [at, setAt] = useState<string | null>(null);
  const [related, setRelated] = useState<TicketLinkKind | null>(null);
  const [mark, setMark] = useState<TicketLinkKind | null>(null);
  const [dialog, setDialog] = useState<'due' | 'remind' | 'link' | 'template' | null>(null);
  const desk = useDesk(tenantId);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => (
      document.removeEventListener('mousedown', away),
      document.removeEventListener('keydown', esc)
    );
  }, [open]);
  const star = useMutation({
    mutationFn: () => api.setFavorite(t.id, !t.favorite),
    onSuccess: (d) => (
      onChange(d),
      toast(d.favorite ? 'Added to favorites' : 'Removed from favorites')
    ),
  });
  const unlink = useMutation({
    mutationFn: (linkId: string) => api.unlinkTicket(tenantId, t.id, linkId),
    onSuccess: (d) => (onChange(d), toast('Link removed')),
    onError: (e) => toast(e instanceof Error ? e.message : 'The link could not be removed'),
  });
  // Each link as Linear names it in "Remove": what the other ticket is to this one.
  const links: { x: (typeof t.links.subs)[number]; what: string; kind: TicketLinkKind }[] = [
    ...(t.links.parent
      ? [{ x: t.links.parent, what: 'Parent issue', kind: 'parent' as const }]
      : []),
    ...t.links.subs.map((x) => ({ x, what: 'Sub-issue', kind: 'sub' as const })),
    ...t.links.related.map((x) => ({ x, what: 'Related issue', kind: 'related' as const })),
    ...t.links.blockedBy.map((x) => ({ x, what: 'Blocking issue', kind: 'blocked_by' as const })),
    ...t.links.blocks.map((x) => ({ x, what: 'Blocked issue', kind: 'blocks' as const })),
    ...(t.links.duplicateOf
      ? [{ x: t.links.duplicateOf, what: 'Original issue', kind: 'duplicate_of' as const }]
      : []),
    ...t.links.duplicates.map((x) => ({ x, what: 'Duplicate issue', kind: 'duplicate' as const })),
  ];
  const fail = (e: unknown) => toast(e instanceof Error ? e.message : 'It could not be changed');
  const patch = useMutation({
    mutationFn: (p: Parameters<typeof api.updateOrgTicket>[2]) =>
      api.updateOrgTicket(tenantId, t.id, p),
    onSuccess: onChange,
    onError: fail,
  });
  const template = useMutation({
    mutationFn: (id: string) => api.applyTicketTemplate(tenantId, t.id, id),
    onSuccess: (d) => (onChange(d), toast('Template applied')),
    onError: fail,
  });
  const subscribe = useMutation({
    mutationFn: () => api.setTicketSubscribed(t.id, !t.subscribed),
    onSuccess: (d) => (
      onChange(d),
      toast(d.subscribed ? 'You’ll get an email when it changes' : 'Unsubscribed')
    ),
    onError: fail,
  });
  const remind = useMutation({
    mutationFn: (at: Date | null) => api.setTicketReminder(t.id, at ? at.toISOString() : null),
    onSuccess: (d) => (onChange(d), toast(d.remindAt ? 'Reminder set' : 'Reminder removed')),
    onError: fail,
  });
  const remove = useMutation({
    mutationFn: () => api.deleteTicket(tenantId, t.id),
    onSuccess: () => (
      toast(`#${t.number} deleted`),
      void navigate({ to: '/o/$tenantId/support', params: { tenantId } })
    ),
    onError: fail,
  });
  const askDelete = async () => {
    if (
      await confirmDialog(
        `Delete #${t.number} “${t.subject}”? Its conversation, files and links go too. This cannot be undone.`,
        { confirmLabel: 'Delete ticket', danger: true },
      )
    )
      remove.mutate();
  };
  const templates = desk.data?.templates ?? [];
  const copy = (text: string, what: string) =>
    void navigator.clipboard?.writeText(text).then(() => toast(`${what} copied`));
  const url = () => window.location.href;
  /** The title as a link that pastes as one in documents and chats (and as Markdown in plain text). */
  const copyLink = () => {
    const html = `<a href="${url().replace(/"/g, '&quot;')}">#${t.number} ${t.subject.replace(/[<>&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' })[c]!)}</a>`;
    const plain = `[#${t.number} ${t.subject}](${url()})`;
    const write =
      typeof ClipboardItem !== 'undefined'
        ? navigator.clipboard?.write([
            new ClipboardItem({
              'text/html': new Blob([html], { type: 'text/html' }),
              'text/plain': new Blob([plain], { type: 'text/plain' }),
            }),
          ])
        : navigator.clipboard?.writeText(plain);
    void write?.then(() => toast('Link copied'));
  };
  const labelNames = t.labels.map((k) => desk.data?.labels.find((l) => l.key === k)?.label ?? k);
  const description = openingOf(t.messages)?.body ?? '';
  const facts = () =>
    [
      `- Stage: ${t.stage?.label ?? t.status}`,
      `- Priority: ${PRIORITY_LABEL[t.priority]}`,
      `- Type: ${CATEGORY_LABEL[t.category]}`,
      `- Assignee: ${t.assignee?.name ?? 'Unassigned'}`,
      `- Requester: ${t.createdBy.name}`,
      ...(labelNames.length ? [`- Labels: ${labelNames.join(', ')}`] : []),
      ...(t.dueDate ? [`- Due: ${t.dueDate}`] : []),
      `- Opened: ${t.createdAt.slice(0, 10)}`,
    ].join('\n');
  /** The ticket (and, for "everything", its properties and conversation) as Markdown. */
  const asMarkdown = (everything: boolean) => {
    const head = `# [#${t.number} ${t.subject}](${url()})\n\n${description}`;
    if (!everything) return head;
    const talk = t.messages
      .filter((m) => m !== openingOf(t.messages))
      .map((m) =>
        m.kind === 'system'
          ? `_${m.body} · ${m.createdAt.slice(0, 16).replace('T', ' ')}_`
          : `**${m.author.name}**${m.internal ? ' (internal note)' : ''} · ${m.createdAt.slice(0, 16).replace('T', ' ')}\n\n${m.body}`,
      )
      .join('\n\n---\n\n');
    return `${head}\n\n## Properties\n\n${facts()}${talk ? `\n\n## Conversation\n\n${talk}` : ''}`;
  };
  /** The ticket written for an AI assistant to help with. */
  const asPrompt = () =>
    `Help me with this support ticket. Suggest what is most likely wrong, what to check or ask next, and a reply to the person.\n\n<ticket>\nTitle: #${t.number} ${t.subject}\n${facts()}\n\nDescription:\n${description}\n</ticket>`;
  const duplicate = useMutation({
    mutationFn: async () => {
      const first = t.messages.find((m) => !m.internal && m.kind !== 'system' && !m.parentId);
      return api.createTicket(tenantId, {
        subject: `Copy of ${t.subject}`.slice(0, 200),
        body: first?.body || t.subject,
        priority: t.priority,
        audience: 'organisation',
      });
    },
    onSuccess: (d) =>
      void navigate({ to: '/o/$tenantId/support/$ticketId', params: { tenantId, ticketId: d.id } }),
    onError: (e) => toast(e instanceof Error ? e.message : 'It could not be copied'),
  });
  const org = editable && t.audience === 'organisation';
  const items: Item[] = [
    ...(org
      ? [
          {
            id: 'due',
            label: 'Due date',
            icon: CalendarClock,
            ask: {
              placeholder: 'Type: 24h, 7 days, Feb 9',
              read: (text) => {
                const d = parseWhen(text);
                return d && dayOf(d) >= dayOf(new Date())
                  ? {
                      id: 'd-typed',
                      label: text.trim(),
                      icon: CalendarDays,
                      hint: dayHint(d),
                      run: () => patch.mutate({ dueDate: dayOf(d) }),
                    }
                  : null;
              },
            },
            children: [
              { id: 'd-pick', label: 'Custom…', icon: CalendarDays, run: () => setDialog('due') },
              ...DUE_CHOICES.map((c) => ({
                id: `d-${c.id}`,
                label: c.label,
                icon: CalendarDays,
                hint: dayHint(c.at()),
                on: t.dueDate === dayOf(c.at()),
                run: () => patch.mutate({ dueDate: dayOf(c.at()) }),
              })),
              ...(t.dueDate
                ? [
                    {
                      id: 'd-none',
                      label: 'Remove due date',
                      icon: CalendarX,
                      divider: true,
                      run: () => patch.mutate({ dueDate: null }),
                    },
                  ]
                : []),
            ],
          } satisfies Item,
          { id: 'link', label: 'Add link…', icon: Link2, run: () => setDialog('link') },
          {
            id: 'related',
            label: 'Create related',
            icon: SquarePlus,
            divider: true,
            children: RELATED.map((r) => ({
              id: r.kind,
              label: `${r.title}…`,
              icon: relIcon(r.kind),
              run: () => setRelated(r.kind),
            })),
          },
          {
            id: 'mark',
            label: 'Mark as',
            icon: Flag,
            children: MARK.map((m) => ({
              id: `m-${m.kind}`,
              label: m.label,
              icon: relIcon(m.kind),
              run: () => setMark(m.kind),
            })),
          },
          ...(links.length
            ? [
                {
                  id: 'remove',
                  label: 'Remove',
                  icon: FlagOff,
                  children: links.map(({ x, what, kind }) => ({
                    id: `r-${x.linkId}`,
                    label: `${what} #${x.number}`,
                    sub: x.subject,
                    icon: relIcon(kind),
                    run: () => unlink.mutate(x.linkId),
                  })),
                } satisfies Item,
              ]
            : []),
        ]
      : []),
    {
      id: 'copy',
      label: 'Copy',
      icon: Copy,
      divider: org,
      children: [
        { id: 'c-id', label: 'ID', icon: IdCard, run: () => copy(`#${t.number}`, 'ID') },
        { id: 'c-url', label: 'URL', icon: Link2, run: () => copy(window.location.href, 'URL') },
        { id: 'c-title', label: 'Title', icon: Type, run: () => copy(t.subject, 'Title') },
        { id: 'c-title-link', label: 'Title as link', icon: Link, run: () => copyLink() },
        {
          id: 'c-md',
          label: 'Ticket as Markdown',
          icon: FileText,
          run: () => copy(asMarkdown(false), 'Ticket'),
        },
        {
          id: 'c-all',
          label: 'Everything as Markdown',
          icon: Files,
          run: () => copy(asMarkdown(true), 'Ticket and conversation'),
        },
        {
          id: 'c-prompt',
          label: 'As prompt',
          icon: BotMessageSquare,
          run: () => copy(asPrompt(), 'Prompt'),
        },
      ],
    },
    ...(org
      ? [
          {
            id: 'convert',
            label: 'Convert to',
            icon: Repeat2,
            children: [
              ...(Object.keys(CATEGORY_LABEL) as TicketCategory[]).map((c) => ({
                id: `k-${c}`,
                label: CATEGORY_LABEL[c],
                icon: Tag,
                on: t.category === c,
                run: () => patch.mutate({ category: c }),
              })),
              ...(onEscalate
                ? [
                    {
                      id: 'k-grids',
                      label: 'Grids support ticket…',
                      icon: ArrowUpRight,
                      divider: true,
                      run: onEscalate,
                    },
                  ]
                : []),
            ],
          } satisfies Item,
          { id: 'dup', label: 'Make a copy…', icon: CopyPlus, run: () => duplicate.mutate() },
          {
            id: 'template',
            label: 'Apply template',
            icon: LayoutTemplate,
            children: [
              ...templates.map((x) => ({
                id: `t-${x.id}`,
                label: x.title,
                icon: LayoutTemplate,
                run: () => template.mutate(x.id),
              })),
              {
                id: 't-add',
                label: 'Add template…',
                icon: Plus,
                divider: templates.length > 0,
                run: () => setDialog('template'),
              },
            ],
          } satisfies Item,
        ]
      : []),
    {
      id: 'fav',
      label: t.favorite ? 'Remove from favorites' : 'Favorite',
      icon: Star,
      divider: true,
      run: () => star.mutate(),
    },
    {
      id: 'open',
      label: 'Open in',
      icon: ExternalLink,
      children: [
        {
          id: 'o-tab',
          label: 'New tab',
          icon: ExternalLink,
          run: () => window.open(window.location.href, '_blank', 'noopener'),
        },
      ],
    },
    {
      id: 'remind',
      label: 'Remind me',
      icon: AlarmClock,
      ask: {
        placeholder: 'Type: 4 pm, 2 days, in 5 weeks…',
        read: (text) => {
          const d = parseWhen(text);
          return d && d.getTime() > Date.now()
            ? {
                id: 'rm-typed',
                label: text.trim(),
                icon: AlarmClock,
                hint: timeHint(d),
                run: () => remind.mutate(d),
              }
            : null;
        },
      },
      children: [
        ...remindChoices().map((c) => ({
          id: `rm-${c.id}`,
          label: c.label,
          icon: AlarmClock,
          hint: timeHint(c.at),
          run: () => remind.mutate(c.at),
        })),
        { id: 'rm-pick', label: 'Custom…', icon: AlarmClock, run: () => setDialog('remind') },
        ...(t.remindAt
          ? [
              {
                id: 'rm-none',
                label: 'Remove reminder',
                icon: X,
                hint: timeHint(new Date(t.remindAt)),
                divider: true,
                run: () => remind.mutate(null),
              },
            ]
          : []),
      ],
    },
    {
      id: 'sub',
      label: t.subscribed ? 'Unsubscribe' : 'Subscribe',
      icon: t.subscribed ? BellOff : Bell,
      run: () => subscribe.mutate(),
    },
    ...(onHistory
      ? [
          {
            id: 'hist',
            label: 'Show description history',
            icon: History,
            divider: true,
            run: onHistory,
          },
        ]
      : []),
    ...(org
      ? [
          {
            id: 'delete',
            label: 'Delete',
            icon: Trash2,
            divider: !onHistory,
            run: () => void askDelete(),
          },
        ]
      : []),
  ];
  // Each entry that has a shortcut shows it.
  const withKeys = (list: Item[]): Item[] =>
    list.map((it) => ({
      ...it,
      keys: it.keys ?? SHORTCUTS[it.id]?.keys,
      ...(it.children && { children: withKeys(it.children) }),
    }));
  const shown = withKeys(items);
  // The shortcuts themselves: only for entries this person has (so the team's own actions stay theirs).
  const latest = useRef(shown);
  latest.current = shown;
  useEffect(() => {
    let first: { code: string; at: number } | null = null;
    const find = (id: string, list = latest.current): Item | null => {
      for (const it of list) {
        if (it.id === id) return it;
        const inner = it.children && find(id, it.children);
        if (inner) return inner;
      }
      return null;
    };
    const go = (id: string) => {
      const it = find(id);
      if (!it) return false;
      if (id === 'open') window.open(window.location.href, '_blank', 'noopener');
      else if (it.children) {
        setAt(id);
        setOpen(true);
      } else {
        setOpen(false);
        it.run?.();
      }
      return true;
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || busy(e)) return;
      // The second key of a sequence ("M then R")
      if (first && plain(e) && Date.now() - first.at < 1500) {
        const prev = first.code;
        first = null;
        const hit = Object.entries(SHORTCUTS).find(
          ([, v]) =>
            'seq' in v.shortcut && v.shortcut.seq[0] === prev && v.shortcut.seq[1] === e.code,
        );
        if (hit && go(hit[0])) return e.preventDefault();
      }
      const combo = Object.entries(SHORTCUTS).find(
        ([, v]) => !('seq' in v.shortcut) && matches(e, v.shortcut as Combo),
      );
      if (combo) {
        // ⌘C copies what is selected, as always; only with nothing selected does it copy the ticket's link.
        if (combo[0] === 'c-title-link' && window.getSelection()?.toString()) return;
        if (go(combo[0])) return e.preventDefault();
      }
      if (
        plain(e) &&
        Object.values(SHORTCUTS).some((v) => 'seq' in v.shortcut && v.shortcut.seq[0] === e.code)
      )
        first = { code: e.code, at: Date.now() };
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  return (
    <>
      <button
        type="button"
        aria-label={t.favorite ? 'Remove from favorites' : 'Add to favorites'}
        aria-pressed={t.favorite}
        onClick={() => star.mutate()}
        className="flex size-8 items-center justify-center text-zinc-500 hover:bg-zinc-100 hover:text-ink"
      >
        <Star className={cx('size-4', t.favorite && 'fill-amber-400 text-amber-500')} />
      </button>
      <div ref={box} className="relative">
        <button
          type="button"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label="More actions"
          onClick={() => (setAt(null), setOpen(!open))}
          className={cx(
            'flex size-8 items-center justify-center text-zinc-500 hover:bg-zinc-100 hover:text-ink',
            open && 'bg-zinc-100',
          )}
        >
          <MoreHorizontal className="size-4" />
        </button>
        {open && (
          <div className="absolute end-0 top-full z-40 mt-1">
            <Menu key={at ?? 'menu'} items={shown} initial={at} onDone={() => setOpen(false)} />
          </div>
        )}
      </div>
      {mark && (
        <LinkDialog
          tenantId={tenantId}
          t={t}
          kind={mark}
          onClose={() => setMark(null)}
          onChange={onChange}
        />
      )}
      {dialog === 'template' && <AddTemplate tenantId={tenantId} onClose={() => setDialog(null)} />}
      {dialog === 'due' && (
        <DueDateDialog
          tenantId={tenantId}
          t={t}
          onClose={() => setDialog(null)}
          onChange={onChange}
        />
      )}
      {dialog === 'remind' && (
        <ReminderDialog t={t} onClose={() => setDialog(null)} onChange={onChange} />
      )}
      {dialog === 'link' && (
        <AddLinkDialog
          tenantId={tenantId}
          t={t}
          onClose={() => setDialog(null)}
          onChange={onChange}
        />
      )}
      {related && (
        <CreateRelated
          tenantId={tenantId}
          from={t}
          kind={related}
          onClose={() => setRelated(null)}
          onChange={onChange}
        />
      )}
    </>
  );
}
