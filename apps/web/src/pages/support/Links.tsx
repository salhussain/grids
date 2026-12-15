import { useMutation, useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import type { LinkedTicket, TicketDetail, TicketLinkKind } from '@grids/schema';
import { Button, Dialog, Input, Listbox, cx, useToast } from '@grids/ui';
import { CalendarDays, ChevronDown, Link2, Plus, Search, X } from 'lucide-react';
import { useState, type ComponentType } from 'react';
import { api } from '../../api';
import { Avatar, PriorityIcon, StageDot } from './shared';
import { CreateRelated } from './TicketMenu';
import { RELATION_ICON } from './relationIcons';

const KINDS: { id: TicketLinkKind; label: string; icon: ComponentType<{ className?: string }> }[] =
  [
    { id: 'sub', label: 'Sub-issue', icon: RELATION_ICON.sub },
    { id: 'parent', label: 'Parent', icon: RELATION_ICON.parent },
    { id: 'blocked_by', label: 'Blocked by', icon: RELATION_ICON.blocked_by },
    { id: 'blocks', label: 'Blocking', icon: RELATION_ICON.blocks },
    { id: 'related', label: 'Related', icon: RELATION_ICON.related },
    { id: 'duplicate_of', label: 'Duplicate of', icon: RELATION_ICON.duplicate_of },
    { id: 'duplicate', label: 'Duplicated by', icon: RELATION_ICON.duplicate },
  ];

/** A linked ticket as one line: its stage, number and subject; opens it. */
function Line({
  tenantId,
  t,
  onRemove,
}: {
  tenantId: string;
  t: LinkedTicket;
  onRemove?: () => void;
}) {
  return (
    <li className="group flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-zinc-100">
      {t.stage ? (
        <StageDot kind={t.stage.kind} stageKey={t.stage.key} />
      ) : (
        <span className="size-4" />
      )}
      <Link
        to="/o/$tenantId/support/$ticketId"
        params={{ tenantId, ticketId: t.id }}
        className="flex min-w-0 flex-1 items-center gap-2"
      >
        <span className="shrink-0 font-mono text-xs text-zinc-500">#{t.number}</span>
        <span className={cx('truncate', t.stage?.kind === 'done' && 'text-zinc-500 line-through')}>
          {t.subject}
        </span>
      </Link>
      <PriorityIcon priority={t.priority} />
      {onRemove && (
        <button
          type="button"
          aria-label={`Remove link to #${t.number}`}
          onClick={onRemove}
          className="p-0.5 text-zinc-400 opacity-0 group-hover:opacity-100 hover:text-red-700 focus-visible:opacity-100"
        >
          <X className="size-3.5" />
        </button>
      )}
    </li>
  );
}

/** Finds a ticket of the organisation and links it. */
export function LinkDialog({
  tenantId,
  t,
  kind: first,
  onClose,
  onChange,
}: {
  tenantId: string;
  t: TicketDetail;
  kind: TicketLinkKind;
  onClose(): void;
  onChange(d: TicketDetail): void;
}) {
  const toast = useToast();
  const [kind, setKind] = useState<TicketLinkKind>(first);
  const [q, setQ] = useState('');
  const found = useQuery({
    queryKey: ['ticket-pick', tenantId, q],
    queryFn: () =>
      api.tickets(tenantId, {
        audience: 'organisation',
        pageSize: 20,
        ...(q.trim() && { q: q.trim() }),
      }),
  });
  const linked = new Set([
    t.id,
    t.links.parent?.id,
    ...t.links.subs.map((x) => x.id),
    ...t.links.related.map((x) => x.id),
    ...t.links.blocks.map((x) => x.id),
    ...t.links.blockedBy.map((x) => x.id),
    t.links.duplicateOf?.id,
    ...t.links.duplicates.map((x) => x.id),
  ]);
  const add = useMutation({
    mutationFn: (ticketId: string) => api.linkTicket(tenantId, t.id, { kind, ticketId }),
    onSuccess: (d) => (onChange(d), onClose()),
    onError: (e) => toast(e instanceof Error ? e.message : 'The tickets could not be linked'),
  });
  return (
    <Dialog
      open
      onClose={onClose}
      title="Link a ticket"
      description="Pick how the other ticket relates to this one, then the ticket."
      footer={
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
      }
    >
      <div className="space-y-3">
        <Listbox
          label="The other ticket is"
          value={kind}
          onChange={(k) => setKind(k as TicketLinkKind)}
          options={KINDS.map((k) => ({ value: k.id, label: k.label, icon: k.icon }))}
        />
        <Input
          icon={Search}
          autoFocus
          aria-label="Find a ticket"
          placeholder="Find by number or title"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <ul className="max-h-72 overflow-y-auto">
          {(found.data?.items ?? [])
            .filter((x) => !linked.has(x.id))
            .map((x) => (
              <li key={x.id}>
                <button
                  type="button"
                  disabled={add.isPending}
                  onClick={() => add.mutate(x.id)}
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-start text-sm hover:bg-zinc-100"
                >
                  {x.stage && <StageDot kind={x.stage.kind} stageKey={x.stage.key} />}
                  <span className="shrink-0 font-mono text-xs text-zinc-500">#{x.number}</span>
                  <span className="truncate">{x.subject}</span>
                </button>
              </li>
            ))}
          {found.data && !found.data.items.filter((x) => !linked.has(x.id)).length && (
            <li className="px-2 py-6 text-center text-sm text-zinc-500">No tickets to link.</li>
          )}
        </ul>
      </div>
    </Dialog>
  );
}

/** How far along the sub-issues are, as a ring that closes. */
function Ring({ done, total }: { done: number; total: number }) {
  return (
    <svg viewBox="0 0 16 16" className="size-3.5 -rotate-90" aria-hidden>
      <circle cx="8" cy="8" r="6" fill="none" strokeWidth="2.5" className="stroke-zinc-200" />
      <circle
        cx="8"
        cy="8"
        r="6"
        fill="none"
        strokeWidth="2.5"
        pathLength={100}
        strokeDasharray={`${(done / total) * 100} 100`}
        className={done === total ? 'stroke-emerald-500' : 'stroke-accent-600'}
      />
    </svg>
  );
}

const pill = 'inline-flex shrink-0 items-center gap-1 px-1 text-xs text-zinc-500';

/** One sub-issue: its stage and subject, then its number, due date and who has it. */
function SubRow({
  tenantId,
  s,
  onRemove,
}: {
  tenantId: string;
  s: LinkedTicket;
  onRemove?: () => void;
}) {
  const finished = s.stage?.kind === 'done';
  return (
    <li className="group relative flex items-center rounded-md hover:bg-zinc-50">
      <Link
        to="/o/$tenantId/support/$ticketId"
        params={{ tenantId, ticketId: s.id }}
        className="flex min-w-0 flex-1 items-center gap-2.5 py-1.5 ps-7 pe-2 text-sm"
      >
        <StageDot kind={s.stage?.kind ?? 'open'} stageKey={s.stage?.key} />
        <span className={cx('min-w-0 flex-1 truncate font-semibold', finished && 'text-zinc-500')}>
          {s.subject}
        </span>
        {(s.priority === 'urgent' || s.priority === 'high') && (
          <span className={pill} title={`Priority: ${s.priority}`}>
            <PriorityIcon priority={s.priority} />
          </span>
        )}
        {s.dueDate && (
          <span className={pill} title="Due date">
            <CalendarDays className="size-3" />
            {new Date(`${s.dueDate}T00:00`).toLocaleDateString(undefined, {
              day: 'numeric',
              month: 'short',
            })}
          </span>
        )}
        <span className={cx(pill, 'font-mono max-sm:hidden')}>#{s.number}</span>
        {s.assignee ? (
          <span title={s.assignee} className="flex">
            <Avatar name={s.assignee} size={20} />
          </span>
        ) : (
          <span
            title="Unassigned"
            className="size-5 shrink-0 rounded-full border border-dashed border-zinc-300"
          />
        )}
      </Link>
      {onRemove && (
        <button
          type="button"
          aria-label={`Unlink #${s.number}`}
          onClick={onRemove}
          className="absolute start-full p-1 text-zinc-400 opacity-0 group-hover:opacity-100 hover:text-red-700 focus-visible:opacity-100"
        >
          <X className="size-3.5" />
        </button>
      )}
    </li>
  );
}

/** Sub-issues under the description, with how many are done. */
export function SubIssues({
  tenantId,
  t,
  editable,
  onChange,
}: {
  tenantId: string;
  t: TicketDetail;
  editable: boolean;
  onChange(d: TicketDetail): void;
}) {
  const [adding, setAdding] = useState<'new' | 'existing' | null>(null);
  const [shown, setShown] = useState(true);
  const un = useMutation({
    mutationFn: (id: string) => api.unlinkTicket(tenantId, t.id, id),
    onSuccess: onChange,
  });
  const subs = t.links.subs;
  if (!subs.length && !editable) return null;
  const done = subs.filter((s) => s.stage?.kind === 'done').length;
  const tool =
    'flex size-7 items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-100 hover:text-ink';
  return (
    <section aria-label="Sub-issues">
      <div className="mb-1 flex items-center gap-3 ps-2 pe-1">
        <h2>
          <button
            type="button"
            aria-expanded={shown}
            onClick={() => setShown(!shown)}
            className="flex items-center gap-1.5 text-sm font-medium text-zinc-600 hover:text-ink"
          >
            <ChevronDown className={cx('size-3.5 transition-transform', !shown && '-rotate-90')} />
            Sub-issues
          </button>
        </h2>
        {subs.length > 0 && (
          <span className="flex items-center gap-1.5 text-xs text-zinc-500" title="Done">
            <Ring done={done} total={subs.length} />
            <span className="num">
              {done}/{subs.length}
            </span>
          </span>
        )}
        {editable && (
          <div className="ms-auto flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Link an existing ticket as a sub-issue"
              title="Link an existing ticket"
              onClick={() => setAdding('existing')}
              className={tool}
            >
              <Link2 className="size-3.5" />
            </button>
            <button
              type="button"
              aria-label="Create a sub-issue"
              title="Create a sub-issue"
              onClick={() => (setShown(true), setAdding('new'))}
              className={tool}
            >
              <Plus className="size-3.5" />
            </button>
          </div>
        )}
      </div>
      {shown && subs.length > 0 && (
        <ul>
          {subs.map((s) => (
            <SubRow
              key={s.id}
              tenantId={tenantId}
              s={s}
              onRemove={editable ? () => un.mutate(s.linkId) : undefined}
            />
          ))}
        </ul>
      )}
      {adding === 'existing' && (
        <LinkDialog
          tenantId={tenantId}
          t={t}
          kind="sub"
          onClose={() => setAdding(null)}
          onChange={onChange}
        />
      )}
      {adding === 'new' && (
        <CreateRelated
          tenantId={tenantId}
          from={t}
          kind="sub"
          onClose={() => setAdding(null)}
          onChange={onChange}
        />
      )}
    </section>
  );
}

/** The sidebar's Relations: the parent, what blocks it and what it blocks, and related tickets. */
export function Relations({
  tenantId,
  t,
  editable,
  onChange,
}: {
  tenantId: string;
  t: TicketDetail;
  editable: boolean;
  onChange(d: TicketDetail): void;
}) {
  const [adding, setAdding] = useState(false);
  const un = useMutation({
    mutationFn: (id: string) => api.unlinkTicket(tenantId, t.id, id),
    onSuccess: onChange,
  });
  const l = t.links;
  const groups: {
    title: string;
    icon: ComponentType<{ className?: string }>;
    items: LinkedTicket[];
  }[] = [
    { title: 'Parent', icon: RELATION_ICON.parent, items: l.parent ? [l.parent] : [] },
    { title: 'Blocked by', icon: RELATION_ICON.blocked_by, items: l.blockedBy },
    { title: 'Blocking', icon: RELATION_ICON.blocks, items: l.blocks },
    { title: 'Related', icon: RELATION_ICON.related, items: l.related },
    {
      title: 'Duplicate of',
      icon: RELATION_ICON.duplicate_of,
      items: l.duplicateOf ? [l.duplicateOf] : [],
    },
    { title: 'Duplicated by', icon: RELATION_ICON.duplicate, items: l.duplicates },
  ].filter((g) => g.items.length);
  if (!groups.length && !editable) return null;
  return (
    <section>
      <div className="mb-1 flex items-center px-2">
        <h2 className="text-sm font-medium text-zinc-500">Relations</h2>
        {editable && (
          <button
            type="button"
            aria-label="Link a ticket"
            onClick={() => setAdding(true)}
            className="ms-auto p-1 text-zinc-500 hover:bg-zinc-100 hover:text-ink"
          >
            <Plus className="size-4" />
          </button>
        )}
      </div>
      {groups.map((g) => (
        <div key={g.title} className="mb-2">
          <div className="flex items-center gap-1.5 px-2 text-xs text-zinc-400">
            <g.icon className="size-3.5" /> {g.title}
          </div>
          <ul>
            {g.items.map((x) => (
              <Line
                key={x.linkId}
                tenantId={tenantId}
                t={x}
                onRemove={editable ? () => un.mutate(x.linkId) : undefined}
              />
            ))}
          </ul>
        </div>
      ))}
      {!groups.length && <p className="px-2 text-sm text-zinc-400">No linked tickets.</p>}
      {adding && (
        <LinkDialog
          tenantId={tenantId}
          t={t}
          kind="blocked_by"
          onClose={() => setAdding(false)}
          onChange={onChange}
        />
      )}
    </section>
  );
}
