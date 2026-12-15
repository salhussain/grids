import { useMutation } from '@tanstack/react-query';
import type { TicketDetail } from '@grids/schema';
import { Button, DatePicker, Dialog, ErrorNotice, Field, Input, cx, useToast } from '@grids/ui';
import { AlarmClock, CalendarClock, ExternalLink, Plus, X } from 'lucide-react';
import { useState } from 'react';
import { api } from '../../api';
import { addDays, dayOf } from './when';

/** "15 Jan", "15 Jan 2027" when it is another year. */
export function shortDay(day: string) {
  const d = new Date(`${day}T00:00:00`);
  return d.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    ...(d.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }),
  });
}

/** Picks any due date. */
export function DueDateDialog({
  tenantId,
  t,
  onClose,
  onChange,
}: {
  tenantId: string;
  t: TicketDetail;
  onClose(): void;
  onChange(d: TicketDetail): void;
}) {
  const [day, setDay] = useState(t.dueDate ?? dayOf(new Date()));
  const save = useMutation({
    mutationFn: () => api.updateOrgTicket(tenantId, t.id, { dueDate: day || null }),
    onSuccess: (d) => (onChange(d), onClose()),
  });
  return (
    <Dialog
      open
      onClose={onClose}
      title="Due date"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={save.isPending} disabled={!day} onClick={() => save.mutate()}>
            Set due date
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <ErrorNotice error={save.error} />
        <DatePicker value={day} onChange={setDay} clearable={false} />
      </div>
    </Dialog>
  );
}

/** Picks any reminder time. */
export function ReminderDialog({
  t,
  onClose,
  onChange,
}: {
  t: TicketDetail;
  onClose(): void;
  onChange(d: TicketDetail): void;
}) {
  const [day, setDay] = useState(dayOf(addDays(1)));
  const [time, setTime] = useState('09:00');
  const when = new Date(`${day}T${time || '09:00'}:00`);
  const future = when.getTime() > Date.now();
  const save = useMutation({
    mutationFn: () => api.setTicketReminder(t.id, when.toISOString()),
    onSuccess: (d) => (onChange(d), onClose()),
  });
  return (
    <Dialog
      open
      onClose={onClose}
      title="Remind me"
      description="You get an email about this ticket at that time."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={save.isPending} disabled={!day || !future} onClick={() => save.mutate()}>
            Set reminder
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <ErrorNotice error={save.error} />
        <div className="grid grid-cols-[minmax(0,1fr)_8rem] gap-3">
          <Field label="Day">
            <DatePicker value={day} onChange={setDay} clearable={false} min={dayOf(new Date())} />
          </Field>
          <Field label="Time">
            <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
          </Field>
        </div>
        {!future && day && <p className="text-xs text-red-700">Pick a time in the future.</p>}
      </div>
    </Dialog>
  );
}

/** Points the ticket at a document, a spreadsheet, a pull request… */
export function AddLinkDialog({
  tenantId,
  t,
  onClose,
  onChange,
}: {
  tenantId: string;
  t: TicketDetail;
  onClose(): void;
  onChange(d: TicketDetail): void;
}) {
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const ok = /^https?:\/\/\S+\.\S+/.test(url.trim());
  const save = useMutation({
    mutationFn: () =>
      api.addTicketUrl(tenantId, t.id, {
        url: url.trim(),
        ...(title.trim() && { title: title.trim() }),
      }),
    onSuccess: (d) => (onChange(d), onClose()),
  });
  return (
    <Dialog
      open
      onClose={onClose}
      title="Add link"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={save.isPending} disabled={!ok} onClick={() => save.mutate()}>
            Add link
          </Button>
        </>
      }
    >
      <form className="space-y-4" onSubmit={(e) => (e.preventDefault(), ok && save.mutate())}>
        <ErrorNotice error={save.error} />
        <Field label="Web address">
          <Input
            autoFocus
            placeholder="https://"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
        </Field>
        <Field label="Title" hint="Optional. Shown instead of the address.">
          <Input
            placeholder="e.g. Fix in pull request #42"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </Field>
      </form>
    </Dialog>
  );
}

const sideRow = 'flex h-9 w-full items-center gap-3 px-2 text-[15px]';

/** The due date and the caller's reminder, under the other properties; only shown when set. */
export function DueAndReminder({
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
  const toast = useToast();
  const fail = (e: unknown) => toast(e instanceof Error ? e.message : 'It could not be changed');
  const clearDue = useMutation({
    mutationFn: () => api.updateOrgTicket(tenantId, t.id, { dueDate: null }),
    onSuccess: onChange,
    onError: fail,
  });
  const clearReminder = useMutation({
    mutationFn: () => api.setTicketReminder(t.id, null),
    onSuccess: onChange,
    onError: fail,
  });
  const overdue = !!t.dueDate && t.dueDate < dayOf(new Date()) && t.stage?.kind !== 'done';
  const clear =
    'ms-auto p-1 text-zinc-400 opacity-0 group-hover:opacity-100 hover:text-ink focus-visible:opacity-100';
  return (
    <>
      {t.dueDate && (
        <div className={cx(sideRow, 'group')}>
          <CalendarClock className={cx('size-4', overdue ? 'text-red-700' : 'text-zinc-500')} />
          <span className={cx(overdue && 'text-red-700')}>
            {overdue ? 'Overdue · ' : 'Due '}
            {shortDay(t.dueDate)}
          </span>
          {editable && (
            <button
              type="button"
              aria-label="Remove due date"
              onClick={() => clearDue.mutate()}
              className={clear}
            >
              <X className="size-3.5" />
            </button>
          )}
        </div>
      )}
      {t.remindAt && (
        <div className={cx(sideRow, 'group')}>
          <AlarmClock className="size-4 text-zinc-500" />
          <span className="truncate" title={new Date(t.remindAt).toLocaleString()}>
            Reminder{' '}
            {new Date(t.remindAt).toLocaleString(undefined, {
              weekday: 'short',
              day: 'numeric',
              month: 'short',
              hour: 'numeric',
              minute: '2-digit',
            })}
          </span>
          <button
            type="button"
            aria-label="Remove reminder"
            onClick={() => clearReminder.mutate()}
            className={clear}
          >
            <X className="size-3.5" />
          </button>
        </div>
      )}
    </>
  );
}

/** Links to things outside the help desk; only shown once there is one. */
export function TicketUrls({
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
  const remove = useMutation({
    mutationFn: (id: string) => api.removeTicketUrl(tenantId, t.id, id),
    onSuccess: onChange,
  });
  if (!t.urls.length) return null;
  return (
    <section>
      <div className="mb-1 flex items-center px-2">
        <h2 className="text-sm font-medium text-zinc-500">Links</h2>
        {editable && (
          <button
            type="button"
            aria-label="Add link"
            onClick={() => setAdding(true)}
            className="ms-auto p-1 text-zinc-500 hover:bg-zinc-100 hover:text-ink"
          >
            <Plus className="size-4" />
          </button>
        )}
      </div>
      <ul>
        {t.urls.map((u) => (
          <li
            key={u.id}
            className="group flex items-center gap-2 px-2 py-1.5 text-sm hover:bg-zinc-100"
          >
            <ExternalLink className="size-4 shrink-0 text-zinc-500" />
            <a
              href={u.url}
              target="_blank"
              rel="noopener noreferrer"
              className="min-w-0 flex-1 truncate hover:underline"
              title={u.url}
            >
              {u.title ?? u.url.replace(/^https?:\/\//, '')}
            </a>
            {editable && (
              <button
                type="button"
                aria-label={`Remove link ${u.title ?? u.url}`}
                onClick={() => remove.mutate(u.id)}
                className="p-0.5 text-zinc-400 opacity-0 group-hover:opacity-100 hover:text-red-700 focus-visible:opacity-100"
              >
                <X className="size-3.5" />
              </button>
            )}
          </li>
        ))}
      </ul>
      {adding && (
        <AddLinkDialog
          tenantId={tenantId}
          t={t}
          onClose={() => setAdding(false)}
          onChange={onChange}
        />
      )}
    </section>
  );
}
