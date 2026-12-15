import { useMutation } from '@tanstack/react-query';
import type { TicketDetail, TicketMessage } from '@grids/schema';
import { cx, useToast } from '@grids/ui';
import { RichEditor } from '@grids/viz';
import { ArrowUp, Loader2, Paperclip, SmilePlus } from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { api } from '../../api';
import { useMe } from '../../session';
import { rememberEmoji } from './emoji';
import { EmojiPicker } from './EmojiPicker';
import { FileChips } from './FileChips';
import { Avatar } from './shared';

const iconButton =
  'inline-flex size-6 items-center justify-center rounded-md text-zinc-500 hover:bg-black/5 hover:text-ink';

/** A small panel under a button, placed against the window so a card's edges do not cut it off. */
export function Pop({
  label,
  icon,
  className = iconButton,
  width,
  height = 260,
  children,
}: {
  label: string;
  icon: ReactNode;
  className?: string;
  width: number;
  /** About how tall the panel is, to know whether it fits below. */
  height?: number;
  children(close: () => void): ReactNode;
}) {
  const [at, setAt] = useState<CSSProperties | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const close = () => (setAt(null), button.current?.focus({ preventScroll: true }));
  useEffect(() => {
    if (!at) return;
    panel.current?.querySelector<HTMLElement>('input, button')?.focus({ preventScroll: true });
    const away = (e: Event) =>
      !panel.current?.contains(e.target as Node) &&
      !button.current?.contains(e.target as Node) &&
      setAt(null);
    document.addEventListener('mousedown', away);
    window.addEventListener('scroll', away, true);
    return () => {
      document.removeEventListener('mousedown', away);
      window.removeEventListener('scroll', away, true);
    };
  }, [at]);
  const toggle = () => {
    if (at) return setAt(null);
    const r = button.current!.getBoundingClientRect();
    // Upwards when there is no room below.
    const up = window.innerHeight - r.bottom < height && r.top > window.innerHeight - r.bottom;
    setAt({
      ...(up ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }),
      left: Math.max(8, Math.min(r.right - width, window.innerWidth - width - 8)),
      width,
    });
  };
  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label={label}
        title={label}
        aria-expanded={!!at}
        onClick={toggle}
        className={className}
      >
        {icon}
      </button>
      {at &&
        createPortal(
          <div
            ref={panel}
            role="menu"
            aria-label={label}
            style={at}
            onKeyDown={(e) => {
              const all = [...(panel.current?.querySelectorAll('button') ?? [])];
              const i = all.indexOf(document.activeElement as HTMLButtonElement);
              const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
              if (step) all[(i + step + all.length) % all.length]?.focus();
              else if (e.key === 'Escape') close();
              else return;
              e.preventDefault();
              e.stopPropagation();
            }}
            className="fixed z-50 rounded-lg border border-zinc-200 bg-snow p-1 shadow-lg"
          >
            {children(close)}
          </div>,
          document.body,
        )}
    </>
  );
}

export interface CommentAction {
  label: string;
  icon: ComponentType<{ className?: string }>;
  run(): void;
  /** Starts a new group. */
  divider?: boolean;
}

export function CommentMenu({ icon, actions }: { icon: ReactNode; actions: CommentAction[] }) {
  return (
    <Pop label="Comment options" icon={icon} width={272}>
      {(close) =>
        actions.map((a) => (
          <div key={a.label}>
            {a.divider && <div className="mx-1 my-1 border-t border-zinc-100" />}
            <button
              type="button"
              role="menuitem"
              onClick={() => (close(), a.run())}
              className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-start text-sm text-zinc-700 outline-none hover:bg-zinc-100 focus-visible:bg-zinc-100"
            >
              <a.icon className="size-4 shrink-0 text-zinc-500" /> {a.label}
            </button>
          </div>
        ))
      }
    </Pop>
  );
}

function useReact(ticketId: string, messageId: string, onChange: (d: TicketDetail) => void) {
  const toast = useToast();
  return useMutation({
    mutationFn: (v: { emoji: string; on: boolean }) =>
      api.reactToMessage(ticketId, messageId, v.emoji, v.on),
    onSuccess: onChange,
    onError: (e) => toast(e instanceof Error ? e.message : 'That did not work'),
  });
}

interface ReactProps {
  ticketId: string;
  m: TicketMessage;
  onChange(d: TicketDetail): void;
}

export function ReactionButton({
  ticketId,
  m,
  onChange,
  className,
}: ReactProps & { className?: string }) {
  const react = useReact(ticketId, m.id, onChange);
  return (
    <Pop
      label="Add reaction"
      icon={<SmilePlus className="size-3.5" />}
      width={298}
      height={340}
      className={className}
    >
      {(close) => (
        <EmojiPicker
          onPick={(emoji) => {
            close();
            rememberEmoji(emoji);
            react.mutate({ emoji, on: !m.reactions.find((r) => r.emoji === emoji)?.mine });
          }}
        />
      )}
    </Pop>
  );
}

/** The reactions a comment has; pressing one adds yours or takes it off. */
export function ReactionChips({ ticketId, m, onChange }: ReactProps) {
  const react = useReact(ticketId, m.id, onChange);
  if (!m.reactions.length) return null;
  return (
    <ul className="mt-2 flex flex-wrap items-center gap-1.5">
      {m.reactions.map((r) => (
        <li key={r.emoji}>
          <button
            type="button"
            aria-pressed={r.mine}
            title={r.names.join(', ')}
            disabled={react.isPending}
            onClick={() => react.mutate({ emoji: r.emoji, on: !r.mine })}
            // Grey either way; yours has the darker edge.
            className={cx(
              'inline-flex h-6 items-center gap-1 rounded-full border bg-zinc-100 px-2 text-xs text-zinc-700 tabular-nums hover:border-zinc-500',
              r.mine ? 'border-zinc-400' : 'border-zinc-200',
            )}
          >
            <span>{r.emoji}</span> {r.names.length}
          </button>
        </li>
      ))}
      <li>
        <ReactionButton ticketId={ticketId} m={m} onChange={onChange} />
      </li>
    </ul>
  );
}

/** "Leave a reply…" at the foot of a comment: one line until you start writing. */
export function ReplyBox({
  t,
  m,
  onChange,
}: {
  t: TicketDetail;
  m: TicketMessage;
  onChange(d: TicketDetail): void;
}) {
  const toast = useToast();
  const me = useMe();
  const name = me.displayName ?? me.email ?? '';
  const [open, setOpen] = useState(false);
  const [body, setBody] = useState('');
  const [files, setFiles] = useState<{ id: string; name: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const pick = useRef<HTMLInputElement>(null);
  const note = m.internal;
  const fail = (e: unknown) => toast(e instanceof Error ? e.message : 'That did not work');
  const addFile = async (file: File) => {
    const up = await api.uploadSupportFile(t.tenantId, file, file.name);
    setFiles((cur) => [...cur, { id: up.id, name: up.name }]);
    return { id: up.id, name: up.name };
  };
  const send = useMutation({
    mutationFn: () =>
      api.replyTicket(t.id, {
        body,
        internal: note,
        parentId: m.id,
        attachments: files.map((f) => f.id),
      }),
    onSuccess: (d) => (onChange(d), setBody(''), setFiles([]), setOpen(false)),
    onError: fail,
  });
  const ready = !!(body.trim() || files.length) && !busy && !send.isPending;
  const cancel = () => (setOpen(false), setBody(''), setFiles([]));
  return (
    <div
      className="flex items-start gap-2.5 border-t border-black/5 px-4 py-2"
      onKeyDown={(e) => e.key === 'Escape' && !body.trim() && !files.length && cancel()}
    >
      <Avatar name={name} size={24} className="mt-0.5" />
      <div className="min-w-0 flex-1 [&_.grids-rich]:py-1 [&_.grids-rich]:leading-5! [&>div]:bg-transparent">
        {open ? (
          <>
            <RichEditor
              bare
              label="Thread reply"
              placeholder="Leave a reply…"
              value={body}
              onChange={setBody}
              minRows={1}
              autoFocus
              tone={note ? 'note' : 'plain'}
              onSubmit={() => ready && send.mutate()}
              onAttach={note ? undefined : () => pick.current?.click()}
              onMedia={note ? undefined : addFile}
            />
            <FileChips
              files={files}
              onRemove={(id) => setFiles(files.filter((f) => f.id !== id))}
            />
            {/* Whether this leaves the team is worth saying before it is sent. */}
            {!note && t.createdBy.name !== name && (
              <p className="mt-1 text-xs text-zinc-400">{t.createdBy.name} will see this reply.</p>
            )}
          </>
        ) : (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="block w-full py-1 text-start text-sm text-zinc-400"
          >
            Leave a reply…
          </button>
        )}
      </div>
      <span className="flex items-center gap-1 self-end pb-0.5">
        {!note && (
          <>
            <input
              ref={pick}
              type="file"
              multiple
              hidden
              onChange={(e) => {
                const picked = [...(e.target.files ?? [])].slice(0, 5 - files.length);
                e.target.value = '';
                if (!picked.length) return;
                setOpen(true);
                setBusy(true);
                Promise.all(picked.map(addFile))
                  .catch(fail)
                  .finally(() => setBusy(false));
              }}
            />
            <button
              type="button"
              aria-label="Attach files"
              title="Attach files"
              disabled={busy || files.length >= 5}
              onClick={() => pick.current?.click()}
              className={cx(iconButton, 'disabled:opacity-40')}
            >
              {busy ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Paperclip className="size-3.5" />
              )}
            </button>
          </>
        )}
        <button
          type="button"
          aria-label="Send reply"
          title="Send reply (⌘↵)"
          disabled={!ready}
          onClick={() => send.mutate()}
          className="inline-flex size-6 items-center justify-center rounded-full bg-accent-700 text-white disabled:bg-zinc-200 disabled:text-zinc-400"
        >
          {send.isPending ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <ArrowUp className="size-3.5" />
          )}
        </button>
      </span>
    </div>
  );
}
