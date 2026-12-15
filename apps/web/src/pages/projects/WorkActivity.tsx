import { useMutation } from '@tanstack/react-query';
import type { WorkDetailDto, WorkTypeDto } from '@grids/schema';
import { Button, cx, dateTime, relTime, useToast } from '@grids/ui';
import { RichBody, RichEditor, RichFilesProvider, type RichFiles } from '@grids/viz';
import {
  ArrowUp,
  CalendarClock,
  CalendarX,
  ChevronRight,
  CircleDot,
  ClipboardCheck,
  Clock,
  FileText,
  Flag,
  Loader2,
  Lock,
  MessageSquare,
  Paperclip,
  Pencil,
  Plus,
  Repeat,
  SmilePlus,
  UserRound,
  Unlink,
  UserRoundMinus,
} from 'lucide-react';
import { useMemo, useRef, useState, type ComponentType } from 'react';
import { api } from '../../api';
import { useMe } from '../../session';
import { Pop } from '../support/CommentBits';
import { rememberEmoji } from '../support/emoji';
import { EmojiPicker } from '../support/EmojiPicker';
import { FileChips } from '../support/FileChips';
import { RELATION_ICON } from '../support/relationIcons';
import { Avatar } from '../support/shared';
import { useProject } from './context';

type Event = WorkDetailDto['events'][number];
type Changed = (d: WorkDetailDto) => void;

/** How a task's files reach rich text: fetched with the sign-in token, shown from memory. */
function useTaskFiles(): RichFiles & { openFile(id: string): void } {
  const { tenantId, project } = useProject();
  const cache = useRef(new Map<string, Promise<string>>());
  return useMemo(() => {
    const url = (id: string) => {
      let p = cache.current.get(id);
      if (!p) {
        p = api.workFile(tenantId, project.key, id).then((b) => URL.createObjectURL(b));
        cache.current.set(id, p);
      }
      return p;
    };
    const openFile = (id: string) => void url(id).then((u) => window.open(u, '_blank', 'noopener'));
    return { url, open: openFile, openFile };
  }, [tenantId, project.key]);
}

/** What happened, in a few words. */
export function describe(e: Event, type: WorkTypeDto | undefined): string {
  const label = (k: unknown) => type?.states.find((s) => s.key === k)?.label ?? String(k);
  const d = e.data as Record<string, string | null | undefined>;
  switch (e.kind) {
    case 'created':
      return 'opened it';
    case 'state':
      return `moved it from ${label(d.from)} to ${label(d.to)}`;
    case 'form':
      return 'filled in the form, which completed it';
    case 'priority':
      return `changed the priority from ${d.from} to ${d.to}`;
    case 'assign':
      return d.to ? 'assigned it' : 'took the assignment off';
    case 'due':
      return d.to ? `set the due date to ${dateTime(d.to)}` : 'cleared the due date';
    case 'edited':
      if (d.field === 'repeat' && !d.to) return 'stopped it repeating';
      return { title: 'renamed it', entity: 'changed what it is about', form: 'changed the form to fill in', repeat: 'changed how often it repeats' }[d.field ?? ''] ?? 'edited the details';
    case 'repeat':
      return `finished this round, so ${d.ref} was added for the next`;
    case 'repeat_end':
      return 'finished the last round, so it stops repeating';
    case 'link':
      return d.blocks ? `marked it as blocking ${d.blocks}` : `marked it as blocked by ${d.blockedBy}`;
    case 'unlink':
      return d.blocks ? `marked it as no longer blocking ${d.blocks}` : `marked it as no longer blocked by ${d.blockedBy}`;
    default:
      return e.kind;
  }
}

const iconOf = (e: Event): ComponentType<{ className?: string }> => {
  const d = e.data as Record<string, unknown>;
  switch (e.kind) {
    case 'created':
      return Plus;
    case 'state':
      return CircleDot;
    case 'form':
      return ClipboardCheck;
    case 'priority':
      return Flag;
    case 'assign':
      return d.to ? UserRound : UserRoundMinus;
    case 'due':
      return d.to ? CalendarClock : CalendarX;
    case 'edited':
      return Pencil;
    case 'repeat':
    case 'repeat_end':
      return Repeat;
    case 'link':
      return d.blocks ? RELATION_ICON.blocks : RELATION_ICON.blocked_by;
    case 'unlink':
      return Unlink;
    default:
      return Clock;
  }
};

/** A change: who did what, and when, on one quiet line. */
function Change({ e, type }: { e: Event; type: WorkTypeDto | undefined }) {
  const Icon = iconOf(e);
  return (
    <div className="flex max-w-full items-center gap-2 px-1 py-1 text-sm text-zinc-600" title={dateTime(e.createdAt)}>
      <Icon className="size-4 shrink-0 text-zinc-400" />
      <span className="min-w-0 truncate">
        <b className="font-medium text-zinc-800">{e.actor?.name ?? 'Someone'}</b> {describe(e, type)}
      </span>
      <span className="shrink-0 text-xs text-zinc-400">· {relTime(e.createdAt)}</span>
    </div>
  );
}

const iconButton = 'inline-flex size-6 items-center justify-center text-zinc-500 hover:bg-black/5 hover:text-ink';

/** Adds or takes off the caller's reaction. */
function useReact(itemId: string, eventId: string, onChange: Changed) {
  const { tenantId, project } = useProject();
  const toast = useToast();
  return useMutation({
    mutationFn: (v: { emoji: string; on: boolean }) => api.reactWork(tenantId, project.key, itemId, eventId, v.emoji, v.on),
    onSuccess: onChange,
    onError: (e) => toast(e instanceof Error ? e.message : 'That did not work'),
  });
}

function ReactionButton({ itemId, e, onChange }: { itemId: string; e: Event; onChange: Changed }) {
  const react = useReact(itemId, e.id, onChange);
  return (
    <Pop label="Add reaction" icon={<SmilePlus className="size-3.5" />} width={298} height={340} className={iconButton}>
      {(close) => (
        <EmojiPicker
          onPick={(emoji) => {
            close();
            rememberEmoji(emoji);
            react.mutate({ emoji, on: !e.reactions.find((r) => r.emoji === emoji)?.mine });
          }}
        />
      )}
    </Pop>
  );
}

function Reactions({ itemId, e, onChange }: { itemId: string; e: Event; onChange: Changed }) {
  const react = useReact(itemId, e.id, onChange);
  if (!e.reactions.length) return null;
  return (
    <ul className="mt-2 flex flex-wrap items-center gap-1.5">
      {e.reactions.map((r) => (
        <li key={r.emoji}>
          <button
            type="button"
            aria-pressed={r.mine}
            title={r.names.join(', ')}
            disabled={react.isPending}
            onClick={() => react.mutate({ emoji: r.emoji, on: !r.mine })}
            className={cx('inline-flex h-6 items-center gap-1 rounded-full border bg-zinc-100 px-2 text-xs text-zinc-700 tabular-nums hover:border-zinc-500', r.mine ? 'border-zinc-400' : 'border-zinc-200')}
          >
            <span>{r.emoji}</span> {r.names.length}
          </button>
        </li>
      ))}
      <li>
        <ReactionButton itemId={itemId} e={e} onChange={onChange} />
      </li>
    </ul>
  );
}

const size = (n: number) => (n > 1_048_576 ? `${(n / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** Uploading files for something being written. */
function useUploads() {
  const { tenantId, project } = useProject();
  const toast = useToast();
  const [files, setFiles] = useState<{ id: string; name: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const add = async (file: File) => {
    const up = await api.uploadWorkFile(tenantId, project.key, file, file.name);
    setFiles((cur) => [...cur, { id: up.id, name: up.name }]);
    return { id: up.id, name: up.name };
  };
  const pick = (list: FileList | null) => {
    const picked = [...(list ?? [])].slice(0, 5 - files.length);
    if (!picked.length) return;
    setBusy(true);
    Promise.all(picked.map(add))
      .catch((e) => toast(e instanceof Error ? e.message : 'The file could not be attached'))
      .finally(() => setBusy(false));
  };
  return { files, setFiles, busy, add, pick };
}

/** One comment: who wrote it, what, its files and reactions, and its answers under it. */
function Comment({ w, e, replies, onChange, nested }: { w: WorkDetailDto; e: Event; replies?: Event[]; onChange: Changed; nested?: boolean }) {
  const { tenantId, project } = useProject();
  const me = useMe();
  const toast = useToast();
  const files = useTaskFiles();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(e.body);
  const save = useMutation({
    mutationFn: () => api.editWorkComment(tenantId, project.key, w.id, e.id, text.trim()),
    onSuccess: (d) => (onChange(d), setEditing(false)),
    onError: (x) => toast(x instanceof Error ? x.message : 'That did not work'),
  });
  const name = e.actor?.name ?? 'Someone';
  return (
    <article id={`comment-${e.id}`} className={cx('min-w-0', !nested && 'border', !nested && (e.internal ? 'border-accent-600/30 bg-accent-50' : 'border-zinc-200 bg-snow'))}>
      <div className="group/c">
        <header className={cx('flex items-center gap-2.5 pt-3 pe-3 text-xs', !nested && 'ps-4')}>
          <Avatar name={name} size={24} />
          <b className="min-w-0 truncate text-sm font-semibold text-ink">{name}</b>
          <time className="shrink-0 text-zinc-500" title={dateTime(e.createdAt)}>
            {relTime(e.createdAt)}
          </time>
          {e.internal && !nested && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-accent-100 px-2 py-px font-medium text-accent-800" title="Only the team sees this">
              <Lock className="size-3" /> Team note
            </span>
          )}
          <span className="ms-auto flex items-center gap-0.5 opacity-0 group-hover/c:opacity-100 focus-within:opacity-100 has-aria-expanded:opacity-100 [@media(hover:none)]:opacity-100">
            {e.actor?.id === me.id && !editing && (
              <button type="button" onClick={() => (setText(e.body), setEditing(true))} className={iconButton} aria-label="Edit" title="Edit">
                <Pencil className="size-3.5" />
              </button>
            )}
            <ReactionButton itemId={w.id} e={e} onChange={onChange} />
          </span>
        </header>
        <div className={cx('pt-1 pe-4 pb-3', nested ? 'ps-[34px]' : 'ps-[50px]')}>
          {editing ? (
            <div className="border border-zinc-300 bg-snow">
              <RichEditor label="Edit comment" value={text} onChange={setText} minRows={3} autoFocus onSubmit={() => text.trim() && save.mutate()} />
              <div className="flex justify-end gap-2 border-t border-black/5 px-3 py-2">
                <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
                  Cancel
                </Button>
                <Button size="sm" loading={save.isPending} disabled={!text.trim() || text.trim() === e.body} onClick={() => save.mutate()}>
                  Save
                </Button>
              </div>
            </div>
          ) : (
            <>
              {e.body ? <RichBody text={e.body} /> : <p className="text-sm text-zinc-400">(a file)</p>}
              {e.attachments.filter((f) => !e.body.includes(`file:${f.id}`)).length > 0 && (
                <ul className="mt-2 flex flex-wrap gap-1.5">
                  {e.attachments
                    .filter((f) => !e.body.includes(`file:${f.id}`))
                    .map((f) => (
                      <li key={f.id}>
                        <button type="button" onClick={() => files.openFile(f.id)} className="inline-flex max-w-full items-center gap-1.5 border border-zinc-300 bg-snow px-2 py-1 text-xs hover:border-zinc-500">
                          <FileText className="size-3.5 shrink-0 text-zinc-500" /> <span className="truncate">{f.name}</span>
                          <span className="text-zinc-400">{size(f.size)}</span>
                        </button>
                      </li>
                    ))}
                </ul>
              )}
              {e.editedAt && (
                <div className="mt-1.5 text-xs text-zinc-400" title={dateTime(e.editedAt)}>
                  edited {relTime(e.editedAt)}
                </div>
              )}
            </>
          )}
          <Reactions itemId={w.id} e={e} onChange={onChange} />
        </div>
      </div>
      {!!replies?.length && (
        <ul>
          {replies.map((r) => (
            <li key={r.id} className="ms-4 border-t border-black/5">
              <Comment w={w} e={r} onChange={onChange} nested />
            </li>
          ))}
        </ul>
      )}
      {!nested && <ReplyBox w={w} e={e} onChange={onChange} />}
    </article>
  );
}

/** "Leave a reply…" at the foot of a comment: one line until you start writing. */
function ReplyBox({ w, e, onChange }: { w: WorkDetailDto; e: Event; onChange: Changed }) {
  const { tenantId, project } = useProject();
  const toast = useToast();
  const me = useMe();
  const [open, setOpen] = useState(false);
  const [body, setBody] = useState('');
  const up = useUploads();
  const pick = useRef<HTMLInputElement>(null);
  const send = useMutation({
    mutationFn: () => api.commentWork(tenantId, project.key, w.id, { body, parentId: e.id, attachments: up.files.map((f) => f.id) }),
    onSuccess: (d) => (onChange(d), setBody(''), up.setFiles([]), setOpen(false)),
    onError: (x) => toast(x instanceof Error ? x.message : 'It could not be sent'),
  });
  const ready = !!(body.trim() || up.files.length) && !up.busy && !send.isPending;
  return (
    <div className="flex items-start gap-2.5 border-t border-black/5 px-4 py-2" onKeyDown={(k) => k.key === 'Escape' && !body.trim() && setOpen(false)}>
      <Avatar name={me.displayName ?? me.email ?? ''} size={24} className="mt-0.5" />
      <div className="min-w-0 flex-1 [&_.grids-rich]:py-1 [&_.grids-rich]:leading-5! [&>div]:bg-transparent">
        {open ? (
          <>
            <RichEditor bare label="Reply" placeholder="Leave a reply…" value={body} onChange={setBody} minRows={1} autoFocus tone={e.internal ? 'note' : 'plain'} onSubmit={() => ready && send.mutate()} onAttach={() => pick.current?.click()} onMedia={up.add} />
            <FileChips files={up.files} onRemove={(id) => up.setFiles(up.files.filter((f) => f.id !== id))} />
          </>
        ) : (
          <button type="button" onClick={() => setOpen(true)} className="block w-full py-1 text-start text-sm text-zinc-400">
            Leave a reply…
          </button>
        )}
      </div>
      <span className="flex items-center gap-1 self-end pb-0.5">
        <input ref={pick} type="file" multiple hidden onChange={(x) => (up.pick(x.target.files), (x.target.value = ''), setOpen(true))} />
        <button type="button" aria-label="Attach files" title="Attach files" disabled={up.busy || up.files.length >= 5} onClick={() => pick.current?.click()} className={cx(iconButton, 'disabled:opacity-40')}>
          {up.busy ? <Loader2 className="size-3.5 animate-spin" /> : <Paperclip className="size-3.5" />}
        </button>
        <button type="button" aria-label="Send reply" title="Send reply (⌘↵)" disabled={!ready} onClick={() => send.mutate()} className="inline-flex size-6 items-center justify-center rounded-full bg-accent-700 text-white disabled:bg-zinc-200 disabled:text-zinc-400">
          {send.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <ArrowUp className="size-3.5" />}
        </button>
      </span>
    </div>
  );
}

type Row = { kind: 'comment'; e: Event; replies: Event[] } | { kind: 'changes'; es: Event[] };

/** What has happened, in order: comments as cards with their answers, runs of changes folded. */
export function WorkActivity({ w, type, onChange }: { w: WorkDetailDto; type: WorkTypeDto | undefined; onChange: Changed }) {
  const files = useTaskFiles();
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const rows = useMemo(() => {
    const out: Row[] = [];
    for (const e of w.events) {
      if (e.parentId) continue;
      if (e.kind === 'comment') out.push({ kind: 'comment', e, replies: w.events.filter((r) => r.parentId === e.id) });
      else {
        const last = out.at(-1);
        if (last?.kind === 'changes') last.es.push(e);
        else out.push({ kind: 'changes', es: [e] });
      }
    }
    return out;
  }, [w.events]);
  return (
    <RichFilesProvider value={files}>
      <ol className="space-y-3">
        {rows.map((r) => {
          if (r.kind === 'comment')
            return (
              <li key={r.e.id}>
                <Comment w={w} e={r.e} replies={r.replies} onChange={onChange} />
              </li>
            );
          const key = r.es[0]!.id;
          // A long run shows its first and last, with the rest behind a button.
          const fold = r.es.length > 3 && !open[key];
          return (
            <li key={key} className="ps-3">
              {fold ? (
                <>
                  <Change e={r.es[0]!} type={type} />
                  <button type="button" onClick={() => setOpen({ ...open, [key]: true })} className="flex items-center gap-2 px-1 py-1 text-sm text-zinc-500 hover:text-ink">
                    <ChevronRight className="size-4" /> {r.es.length - 2} more changes
                  </button>
                  <Change e={r.es.at(-1)!} type={type} />
                </>
              ) : (
                r.es.map((e) => <Change key={e.id} e={e} type={type} />)
              )}
            </li>
          );
        })}
      </ol>
    </RichFilesProvider>
  );
}

/** Write a comment, with files and formatting. */
export function WorkComposer({ w, onChange }: { w: WorkDetailDto; onChange: Changed }) {
  const { tenantId, project } = useProject();
  const toast = useToast();
  const [body, setBody] = useState('');
  const up = useUploads();
  const pick = useRef<HTMLInputElement>(null);
  const send = useMutation({
    mutationFn: () => api.commentWork(tenantId, project.key, w.id, { body, attachments: up.files.map((f) => f.id) }),
    onSuccess: (d) => (onChange(d), setBody(''), up.setFiles([])),
    onError: (x) => toast(x instanceof Error ? x.message : 'It could not be sent'),
  });
  const ready = !!(body.trim() || up.files.length) && !up.busy && !send.isPending;
  return (
    <form
      className="border border-zinc-300 bg-snow"
      onSubmit={(x) => {
        x.preventDefault();
        if (ready) send.mutate();
      }}
    >
      <RichEditor label="Comment" placeholder="Write a comment" value={body} onChange={setBody} minRows={2} onSubmit={() => ready && send.mutate()} onAttach={() => pick.current?.click()} onMedia={up.add} />
      <div className="px-3">
        <FileChips files={up.files} onRemove={(id) => up.setFiles(up.files.filter((f) => f.id !== id))} />
      </div>
      <div className="flex items-center justify-between gap-2 px-3 py-2">
        <span className="flex items-center gap-1">
          <input ref={pick} type="file" multiple hidden onChange={(x) => (up.pick(x.target.files), (x.target.value = ''))} />
          <button type="button" aria-label="Attach files" title="Attach files" disabled={up.busy || up.files.length >= 5} onClick={() => pick.current?.click()} className={cx(iconButton, 'size-8 disabled:opacity-40')}>
            {up.busy ? <Loader2 className="size-4 animate-spin" /> : <Paperclip className="size-4" />}
          </button>
        </span>
        <Button type="submit" size="sm" icon={MessageSquare} loading={send.isPending} disabled={!ready}>
          Comment
        </Button>
      </div>
    </form>
  );
}
