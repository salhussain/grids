import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import type { SupportTicketTemplate } from '@grids/schema';
import { Button, Dialog, ErrorNotice, Listbox, cx, humanize, useToast } from '@grids/ui';
import {
  Bug,
  CreditCard,
  HelpCircle,
  Lightbulb,
  Loader2,
  Paperclip,
  Shapes,
  Tag,
  UserRound,
  Boxes,
} from 'lucide-react';
import type { ComponentType } from 'react';
import { useRef, useState } from 'react';
import { api } from '../../api';
import { RichEditor, RichFilesProvider } from '@grids/viz';
import { FileChips } from './FileChips';
import { useFiles } from './Timeline';
import { AddTemplate } from './DeskSettings';
import { TemplatePicker } from './TemplatePicker';
import { useCan, useMe, useWorkspace } from '../../session';
import {
  Avatar,
  PRIORITY_LABEL,
  PriorityIcon,
  TeamMark,
  assigneeOptions,
  ExpandToggle,
  dueInDays,
  dotIcon,
  priorityIcon,
  useDesk,
  useHandlers,
  type Priority,
} from './shared';

const CATEGORIES = ['question', 'bug', 'billing', 'feature_request', 'account', 'other'] as const;
const CATEGORY_ICON: Record<(typeof CATEGORIES)[number], ComponentType<{ className?: string }>> = {
  question: HelpCircle,
  bug: Bug,
  billing: CreditCard,
  feature_request: Lightbulb,
  account: UserRound,
  other: Shapes,
};

/** A ticket raised by a member: to the organisation's own team first, which can pass it on to Grids. */
export function NewTicket({
  onClose,
  initialBody = '',
}: {
  onClose(): void;
  initialBody?: string;
}) {
  const ws = useWorkspace();
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const [v, setV] = useState<{
    subject: string;
    category: (typeof CATEGORIES)[number];
    priority: Priority;
    body: string;
  }>({ subject: '', category: 'question', priority: 'normal', body: initialBody });
  const desk = useDesk(ws.tenant.id);
  const handlers = useHandlers(ws.tenant.id);
  const [assignee, setAssignee] = useState('__none');
  const [labels, setLabels] = useState<string[]>([]);
  const me = useMe();
  const [team, setTeam] = useState('__none');
  const manager = useCan()('support.manage');
  const [tpl, setTpl] = useState<SupportTicketTemplate | null>(null);
  const [adding, setAdding] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [files, setFiles] = useState<{ id: string; name: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const pick = useRef<HTMLInputElement>(null);
  const richFiles = useFiles();
  const addFiles = async (picked: File[]) => {
    const list = picked.slice(0, 5 - files.length);
    if (!list.length) return;
    setBusy(true);
    setErr(null);
    try {
      for (const f of list) {
        const up = await api.uploadSupportFile(ws.tenant.id, f, f.name);
        setFiles((cur) => [...cur, { id: up.id, name: up.name }]);
      }
    } catch (x) {
      setErr(x);
    } finally {
      setBusy(false);
    }
  };
  const create = useMutation({
    mutationFn: async () => {
      const made = await api.createTicket(ws.tenant.id, {
        ...v,
        audience: 'organisation',
        attachments: files.map((f) => f.id),
      });
      // Who has it and its labels are set on the ticket once it exists.
      const due = tpl?.dueInDays ?? null;
      const extra = manager && (!!tpl?.stage || due !== null);
      if (assignee !== '__none' || labels.length || team !== '__none' || extra)
        await api.updateOrgTicket(ws.tenant.id, made.id, {
          ...(assignee !== '__none' && { assigneeId: assignee }),
          ...(labels.length && { labels }),
          ...(team !== '__none' && { team }),
          ...(manager && tpl?.stage && { stage: tpl.stage }),
          ...(manager && due !== null && { dueDate: dueInDays(due) }),
        });
      return made;
    },
    onSuccess: async (t) => {
      await qc.invalidateQueries({ queryKey: ['tickets', ws.tenant.id] });
      toast(`Ticket #${t.number} raised`);
      onClose();
      void navigate({
        to: '/o/$tenantId/support/$ticketId',
        params: { tenantId: ws.tenant.id, ticketId: t.id },
      });
    },
  });
  const apply = (t: SupportTicketTemplate) => {
    setTpl(t);
    setV((cur) => ({
      ...cur,
      subject: t.subject || cur.subject,
      body: t.body || cur.body,
      priority: t.priority ?? cur.priority,
      category: t.category ?? cur.category,
    }));
    if (manager) {
      setTeam((cur) => t.team ?? cur);
      setLabels((cur) => [...new Set([...cur, ...t.labels])].slice(0, 10));
    }
  };
  const chip =
    'inline-flex h-8 max-w-full items-center gap-2 border border-zinc-200 bg-snow px-2.5 text-sm text-zinc-700 hover:bg-zinc-50';
  const who = (handlers.data ?? []).find((h) => h.id === assignee);
  const inTeam = desk.data?.teams.find((x) => x.key === team);
  const CatIcon = CATEGORY_ICON[v.category];
  const picked = labels.map((k) => desk.data?.labels.find((l) => l.key === k)).filter((l) => !!l);
  return (
    <Dialog
      open
      wide
      onClose={onClose}
      title="New ticket"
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
      footer={
        <>
          <input
            ref={pick}
            type="file"
            multiple
            hidden
            onChange={(e) => (void addFiles([...(e.target.files ?? [])]), (e.target.value = ''))}
          />
          <button
            type="button"
            aria-label="Attach files"
            title="Attach files (up to 5): or drop them anywhere here"
            disabled={busy || files.length >= 5}
            onClick={() => pick.current?.click()}
            className="me-auto flex size-8 items-center justify-center text-zinc-500 hover:bg-zinc-100 hover:text-ink disabled:opacity-40"
          >
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Paperclip className="size-4" />}
          </button>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            onClick={() => create.mutate()}
            loading={create.isPending}
            disabled={v.subject.trim().length < 4 || !v.body.trim() || busy}
          >
            Create ticket
          </Button>
        </>
      }
    >
      <div
        className={cx(
          'relative -m-1 space-y-4 p-1',
          expanded && 'flex flex-1 flex-col',
          over && 'outline-2 -outline-offset-2 outline-accent-600 outline-dashed',
        )}
        onDragOver={(e) => (e.preventDefault(), setOver(true))}
        onDragLeave={(e) => e.currentTarget.contains(e.relatedTarget as Node) || setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          void addFiles([...e.dataTransfer.files]);
        }}
      >
        <p className="text-sm text-zinc-500">Goes to your organisation’s support team.</p>
        <input
          autoFocus
          aria-label="Subject"
          placeholder="Ticket title"
          value={v.subject}
          maxLength={200}
          onChange={(e) => setV({ ...v, subject: e.target.value })}
          className="block w-full bg-transparent text-xl font-semibold tracking-tight outline-none placeholder:text-zinc-300"
        />
        <RichFilesProvider value={richFiles}>
          <RichEditor
            bare
            fill={expanded}
            label="Description"
            placeholder="What happened, and what you expected. Include steps to reproduce, if any…"
            value={v.body}
            onChange={(body) => setV((cur) => ({ ...cur, body }))}
            minRows={6}
            onAttach={() => pick.current?.click()}
            onMedia={async (file) => {
              const up = await api.uploadSupportFile(ws.tenant.id, file, file.name);
              setFiles((cur) => [...cur, { id: up.id, name: up.name }]);
              return { id: up.id, name: up.name };
            }}
          />
        </RichFilesProvider>
        <FileChips files={files} onRemove={(id) => setFiles(files.filter((x) => x.id !== id))} />
        <div className="flex flex-wrap items-center gap-2 border-t border-zinc-100 pt-4">
          <Listbox
            searchable
            label="Category"
            value={v.category}
            onChange={(category) => setV({ ...v, category })}
            trigger={{
              className: chip,
              children: (
                <>
                  <CatIcon className="size-4 text-zinc-500" /> {humanize(v.category)}
                </>
              ),
            }}
            options={CATEGORIES.map((c) => ({
              value: c,
              label: humanize(c),
              icon: CATEGORY_ICON[c],
            }))}
          />
          <Listbox
            searchable
            label="Priority"
            value={v.priority}
            onChange={(priority) => setV({ ...v, priority })}
            trigger={{
              className: chip,
              children: (
                <>
                  <PriorityIcon priority={v.priority} /> {PRIORITY_LABEL[v.priority]}
                </>
              ),
            }}
            options={(['urgent', 'high', 'normal', 'low'] as const).map((p) => ({
              value: p,
              label: PRIORITY_LABEL[p],
              icon: priorityIcon(p),
            }))}
          />
          {manager && !!desk.data?.teams.length && (
            <Listbox
              searchable
              label="Team"
              value={team}
              onChange={setTeam}
              trigger={{
                className: chip,
                children: inTeam ? (
                  <>
                    <TeamMark color={inTeam.color} /> {inTeam.label}
                  </>
                ) : (
                  <>
                    <Boxes className="size-4 text-zinc-500" /> Team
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
            label="Assign to"
            value={assignee}
            onChange={setAssignee}
            trigger={{
              className: chip,
              children: who ? (
                <>
                  <Avatar name={who.name} size={18} /> {who.name}
                </>
              ) : (
                <>
                  <UserRound className="size-4 text-zinc-500" /> Assignee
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
            values={labels}
            onChangeMany={setLabels}
            trigger={{
              className: chip,
              children: picked.length ? (
                <span className="flex min-w-0 items-center gap-2">
                  {picked.slice(0, 2).map((l) => (
                    <span key={l!.key} className="inline-flex items-center gap-1.5 truncate">
                      <i
                        className="size-2 shrink-0 rounded-full"
                        style={{ background: l!.color }}
                      />
                      {l!.label}
                    </span>
                  ))}
                  {picked.length > 2 && <span className="text-zinc-500">+{picked.length - 2}</span>}
                </span>
              ) : (
                <>
                  <Tag className="size-4 text-zinc-500" /> Labels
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
        <ErrorNotice error={create.error ?? err} />
      </div>
      {adding && (
        <AddTemplate tenantId={ws.tenant.id} onAdded={apply} onClose={() => setAdding(false)} />
      )}
    </Dialog>
  );
}
