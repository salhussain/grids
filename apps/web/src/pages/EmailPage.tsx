import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { EMAIL_MESSAGES, EmailSettings, type EmailMessageSettings } from '@grids/schema';
import {
  Button,
  Dialog,
  ErrorNotice,
  Field,
  Input,
  PageHeader,
  Textarea,
  cx,
  useToast,
} from '@grids/ui';
import {
  AlignCenter,
  AlignLeft,
  ChevronDown,
  Eye,
  Mail,
  MoveHorizontal,
  Plus,
  Send,
  Square,
  SquareDashed,
  SquareRoundCorner,
  Trash2,
  Type,
} from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { api } from '../api';
import { useT } from '../i18n';
import { NoAccess, useCan, useWorkspace } from '../session';
import { PictureCards } from './PictureCards';
import { ChoiceSelect, ColourPicker, Section, SettingRow, YesNo } from './projects/fields';

const FONTS = {
  sans: { label: 'Sans-serif', text: 'Clean and modern', icon: Type },
  system: { label: 'System', text: 'The reader’s own device font', icon: Type },
  serif: { label: 'Serif', text: 'Traditional, like a printed letter', icon: Type },
};
const ALIGN = {
  left: { label: 'Left', text: 'In line with the message', icon: AlignLeft },
  center: { label: 'Centre', text: 'In the middle of the email', icon: AlignCenter },
};
const CORNERS = {
  square: { label: 'Square', text: 'Straight corners', icon: Square },
  soft: { label: 'Soft', text: 'Slightly rounded corners', icon: SquareRoundCorner },
};
const HEADERS = [
  {
    value: 'logo',
    label: 'Logo',
    text: 'Your logo on a thin line',
    strip: 'h-5 border-b-[3px] border-accent-600',
  },
  { value: 'colour', label: 'Colour bar', text: 'The name on a bar', strip: 'h-5 bg-accent-600' },
  { value: 'none', label: 'None', text: 'Straight into the message', strip: 'h-5' },
] as const;

const WIDTH_TEXT: Record<number, string> = {
  480: 'Narrow',
  600: 'The usual width for email',
  720: 'Wide',
};
/** The widths on offer, with the saved one added if it is not among them. */
const widths = (current: number) =>
  Object.fromEntries(
    [...new Set([480, 520, 560, 600, 640, 680, 720, current])].map((w) => [
      String(w),
      {
        label: `${w} pixels`,
        text: WIDTH_TEXT[w] ?? (w < 600 ? 'Narrower than usual' : 'Wider than usual'),
        icon: MoveHorizontal,
      },
    ]),
  );

const PREVIEWS = {
  '': { label: 'A sample message', text: 'Shows the look on its own', icon: Mail },
  ...Object.fromEntries(
    EMAIL_MESSAGES.map((m) => [m.key, { label: m.label, text: m.about, icon: Mail }]),
  ),
};
const GROUPS = [...new Set(EMAIL_MESSAGES.map((m) => m.group))];

const EMPTY_MESSAGE: EmailMessageSettings = { subjectPrefix: '', intro: '', outro: '' };
const touched = (m: EmailMessageSettings | undefined) =>
  !!m && (!!m.subjectPrefix || !!m.intro || !!m.outro);

function Problem({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="mt-1.5 text-xs text-red-700">
      {children}
    </p>
  );
}

/** The emails an organisation sends: who they come from, how they look, and what it adds to each kind. */
export function EmailPage() {
  const t = useT();
  const can = useCan();
  const ws = useWorkspace();
  if (!can('branding.manage')) return <NoAccess what={t('web.nav.email')} />;
  return <EmailForm key={ws.tenant.id} />;
}

function EmailForm() {
  const t = useT();
  const ws = useWorkspace();
  const qc = useQueryClient();
  const toast = useToast();
  const [draft, setDraft] = useState<EmailSettings>(ws.theme.email);
  // The kind of message being edited; also the one the preview and the test show.
  const [message, setMessage] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState(false);
  // Mistakes are pointed out once someone tries to use the settings, not while they type.
  const [tried, setTried] = useState(false);
  const name = ws.theme.appName || ws.tenant.name;
  const form = useRef<HTMLDivElement>(null);
  const dirty = JSON.stringify(draft) !== JSON.stringify(ws.theme.email);
  const set = (patch: Partial<EmailSettings>) => setDraft((d) => ({ ...d, ...patch }));

  const issues = EmailSettings.safeParse(draft).error?.issues ?? [];
  const wrong = (field: keyof EmailSettings) => tried && issues.some((i) => i.path[0] === field);
  /** Runs `then` if everything is filled in properly; otherwise goes to the first thing that is not. */
  const whenValid = (then: () => void) => {
    if (!issues.length) {
      setTried(false);
      return then();
    }
    // Shown straight away, so the page can go to it.
    flushSync(() => setTried(true));
    form.current?.querySelector('[role=alert]')?.scrollIntoView({ block: 'center' });
  };

  const save = useMutation({
    mutationFn: () => api.setTheme(ws.tenant.id, { ...ws.theme, email: draft }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['workspace', ws.tenant.id] });
      toast('Email settings saved');
    },
  });
  const test = useMutation({
    mutationFn: () => api.emailTest(ws.tenant.id, { settings: draft, message }),
    onSuccess: (r) =>
      toast(
        r.sent ? `A test email is on its way to ${r.to}` : 'The test email could not be sent',
        r.sent ? 'good' : 'warn',
      ),
  });

  const editMessage = (key: string, patch: Partial<EmailMessageSettings>) =>
    set({
      messages: {
        ...draft.messages,
        [key]: { ...EMPTY_MESSAGE, ...draft.messages[key], ...patch },
      },
    });
  const setLink = (i: number, patch: Partial<EmailSettings['links'][number]>) =>
    set({ links: draft.links.map((l, j) => (j === i ? { ...l, ...patch } : l)) });
  const colourProblem = 'Use six letters or numbers, like #7ea6f4';

  return (
    <>
      <PageHeader
        eyebrow={t('web.nav.settings')}
        title={t('web.nav.email')}
        meta={<span>How emails from {ws.tenant.name} look, and who they come from.</span>}
        actions={
          <>
            {dirty && (
              <Button
                variant="ghost"
                onClick={() => {
                  setDraft(ws.theme.email);
                  setTried(false);
                }}
              >
                Discard changes
              </Button>
            )}
            <Button
              variant="secondary"
              icon={Send}
              loading={test.isPending}
              onClick={() => whenValid(() => test.mutate())}
            >
              Send me a test
            </Button>
            <Button
              variant="secondary"
              icon={Eye}
              onClick={() => whenValid(() => setPreviewing(true))}
            >
              Preview
            </Button>
            <Button
              loading={save.isPending}
              disabled={!dirty}
              onClick={() => whenValid(() => save.mutate())}
            >
              Save changes
            </Button>
          </>
        }
      />
      <ErrorNotice error={save.error ?? test.error} />
      <div ref={form} className="max-w-6xl space-y-5">
        <Section title="Sender" description="Who emails come from, and where replies go.">
          <SettingRow title="Sender name" help="The name people see on the email">
            <Input
              aria-label="Sender name"
              value={draft.fromName}
              maxLength={60}
              placeholder={name}
              onChange={(e) => set({ fromName: e.target.value })}
            />
          </SettingRow>
          <SettingRow title="Reply-to address" help="The platform’s address if empty">
            <Input
              type="email"
              aria-label="Reply-to address"
              value={draft.replyTo}
              maxLength={200}
              placeholder="help@example.org"
              onChange={(e) => set({ replyTo: e.target.value.trim() })}
            />
            {wrong('replyTo') && <Problem>Use a full email address, like help@example.org</Problem>}
          </SettingRow>
        </Section>
        <Section
          title="Header"
          description="The strip at the top of every email. Its logo and name come from Branding."
        >
          <SettingRow title="Style" help="What the strip shows">
            <PictureCards
              label="Email header"
              className="sm:grid-cols-3"
              colour={
                /^#[0-9a-f]{6}$/i.test(draft.accentColor ?? '')
                  ? draft.accentColor!
                  : ws.theme.primaryColor
              }
              value={draft.header}
              onChange={(header) => set({ header })}
              options={HEADERS.map(({ strip, ...o }) => ({
                ...o,
                picture: (
                  <span className="block h-16 border border-zinc-200 bg-snow">
                    <i className={cx('block', strip)} />
                    <i className="m-2 block h-1.5 bg-zinc-200" />
                    <i className="m-2 block h-1.5 w-2/3 bg-zinc-200" />
                  </span>
                ),
              }))}
            />
          </SettingRow>
          {draft.header !== 'none' && (
            <SettingRow title="Alignment" help="Where the logo or name sits">
              <ChoiceSelect
                label="Alignment"
                value={draft.headerAlign}
                options={ALIGN}
                onChange={(headerAlign) => set({ headerAlign })}
              />
            </SettingRow>
          )}
        </Section>
        <Section title="Message" description="Colours, type and shape.">
          <SettingRow title="Page colour" help="Behind the message">
            <ColourPicker
              hideLabel
              swatches={false}
              value={draft.pageColor}
              onChange={(pageColor) => set({ pageColor })}
            />
            {wrong('pageColor') && <Problem>{colourProblem}</Problem>}
          </SettingRow>
          <SettingRow title="Text colour" help="The words of the message">
            <ColourPicker
              hideLabel
              swatches={false}
              value={draft.textColor}
              onChange={(textColor) => set({ textColor })}
            />
            {wrong('textColor') && <Problem>{colourProblem}</Problem>}
          </SettingRow>
          <SettingRow title="Accent colour" help="Links, and the header’s line or bar">
            <ColourPicker
              hideLabel
              swatches={false}
              value={draft.accentColor ?? ws.theme.primaryColor}
              unset={draft.accentColor === null}
              unsetLabel="Workspace colour"
              onUnset={() => set({ accentColor: null })}
              onChange={(accentColor) => set({ accentColor })}
            />
            {wrong('accentColor') && <Problem>{colourProblem}</Problem>}
          </SettingRow>
          <SettingRow title="Font" help="The style of the letters">
            <ChoiceSelect
              label="Font"
              value={draft.font}
              options={FONTS}
              onChange={(font) => set({ font })}
            />
          </SettingRow>
          <SettingRow title="Width" help="How wide the message is">
            <ChoiceSelect
              label="Width"
              value={String(draft.width)}
              options={widths(draft.width)}
              onChange={(width) => set({ width: Number(width) })}
            />
          </SettingRow>
          <YesNo
            title="Background"
            help="What the words sit on"
            checked={draft.card}
            onChange={(card) => set({ card })}
            yes={{ label: 'White card', text: 'A card over the page colour.', icon: Square }}
            no={{ label: 'No card', text: 'Straight on the page colour.', icon: SquareDashed }}
          />
          <SettingRow title="Corners" help="The shape of the card and header">
            <ChoiceSelect
              label="Corners"
              value={draft.corners}
              options={CORNERS}
              onChange={(corners) => set({ corners })}
            />
          </SettingRow>
        </Section>
        <Section title="Sign-off and footer" description="What comes after every message.">
          <SettingRow title="Sign-off" help="Closing words">
            <Textarea
              aria-label="Sign-off"
              rows={2}
              value={draft.signature}
              maxLength={400}
              placeholder="For example, Warm regards, The team"
              onChange={(e) => set({ signature: e.target.value })}
            />
          </SettingRow>
          <SettingRow title="Footer" help="Small print under the message">
            <Textarea
              aria-label="Footer"
              rows={2}
              value={draft.footer}
              maxLength={300}
              placeholder="For example, your address or registration number"
              onChange={(e) => set({ footer: e.target.value })}
            />
          </SettingRow>
          <SettingRow title="Links" help="Up to 4, under the footer">
            {draft.links.length > 0 && (
              <ul className="mb-2 space-y-2">
                {draft.links.map((l, i) => (
                  <li
                    key={i}
                    className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 sm:grid-cols-[10rem_minmax(0,1fr)_auto]"
                  >
                    <Input
                      aria-label={`Link ${i + 1} text`}
                      placeholder="Help centre"
                      value={l.label}
                      maxLength={40}
                      onChange={(e) => setLink(i, { label: e.target.value })}
                    />
                    <div className="max-sm:order-last max-sm:col-span-2">
                      <Input
                        aria-label={`Link ${i + 1} address`}
                        placeholder="https://example.org/help"
                        value={l.url}
                        onChange={(e) => setLink(i, { url: e.target.value.trim() })}
                      />
                    </div>
                    <button
                      type="button"
                      aria-label={`Remove ${l.label || 'link'}`}
                      title="Remove"
                      className="p-2 text-zinc-500 hover:text-red-700"
                      onClick={() => set({ links: draft.links.filter((_, j) => j !== i) })}
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <Button
              variant="secondary"
              size="sm"
              icon={Plus}
              disabled={draft.links.length >= 4}
              onClick={() => set({ links: [...draft.links, { label: '', url: '' }] })}
            >
              Add a link
            </Button>
            {wrong('links') && (
              <Problem>Each link needs its text and an address that starts with https://</Problem>
            )}
          </SettingRow>
        </Section>
        <Section title="Messages" description="Add your own words to one kind of message.">
          {GROUPS.map((g) => (
            <SettingRow key={g} title={g}>
              <ul className="divide-y divide-zinc-200 border border-zinc-300">
                {EMAIL_MESSAGES.filter((m) => m.group === g).map((m) => {
                  const on = message === m.key;
                  const cur = draft.messages[m.key] ?? EMPTY_MESSAGE;
                  return (
                    <li key={m.key}>
                      <button
                        type="button"
                        aria-expanded={on}
                        onClick={() => setMessage(on ? null : m.key)}
                        className={cx(
                          'flex w-full items-center gap-3 px-3 py-2 text-start hover:bg-zinc-50',
                          on && 'bg-accent-50',
                        )}
                      >
                        <Mail className="size-5 shrink-0 text-zinc-500" />
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-medium">{m.label}</span>
                          <span className="block text-xs text-zinc-500">{m.about}</span>
                        </span>
                        {touched(draft.messages[m.key]) && (
                          <span className="bg-accent-50 px-1.5 py-0.5 text-[11px] text-accent-700">
                            Customised
                          </span>
                        )}
                        <ChevronDown
                          className={cx(
                            'size-4 shrink-0 text-zinc-500 transition-transform',
                            on && 'rotate-180',
                          )}
                        />
                      </button>
                      {on && (
                        <div className="space-y-4 border-t border-zinc-200 p-3">
                          <Field label="Start of the subject">
                            <Input
                              value={cur.subjectPrefix}
                              maxLength={40}
                              placeholder={`For example, [${name}]`}
                              onChange={(e) =>
                                editMessage(m.key, { subjectPrefix: e.target.value })
                              }
                            />
                          </Field>
                          <Field label="Words before the message">
                            <Textarea
                              rows={2}
                              value={cur.intro}
                              maxLength={600}
                              onChange={(e) => editMessage(m.key, { intro: e.target.value })}
                            />
                          </Field>
                          <Field label="Words after the message">
                            <Textarea
                              rows={2}
                              value={cur.outro}
                              maxLength={600}
                              onChange={(e) => editMessage(m.key, { outro: e.target.value })}
                            />
                          </Field>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </SettingRow>
          ))}
        </Section>
      </div>
      {previewing && (
        <EmailPreview
          settings={draft}
          message={message}
          from={draft.fromName || name}
          onMessage={setMessage}
          onClose={() => setPreviewing(false)}
        />
      )}
    </>
  );
}

/** One email as it will arrive, with the changes that are not saved yet. */
function EmailPreview({
  settings,
  message,
  from,
  onMessage,
  onClose,
}: {
  settings: EmailSettings;
  message: string | null;
  from: string;
  onMessage(key: string | null): void;
  onClose(): void;
}) {
  const ws = useWorkspace();
  const preview = useQuery({
    queryKey: ['email-preview', ws.tenant.id, JSON.stringify(settings), message],
    queryFn: () => api.emailPreview(ws.tenant.id, { settings, message }),
    placeholderData: (prev) => prev,
    retry: false,
  });
  return (
    <Dialog
      open
      wide="xl"
      onClose={onClose}
      title="Preview"
      description="How an email will look, with your changes before they are saved."
    >
      <div className="space-y-4">
        <ChoiceSelect
          label="Message to preview"
          value={message ?? ''}
          options={PREVIEWS as Record<string, (typeof PREVIEWS)['']>}
          onChange={(key) => onMessage(key || null)}
        />
        {preview.error ? (
          <ErrorNotice error={preview.error} />
        ) : (
          <div className="border border-zinc-200">
            <div className="border-b border-zinc-200 px-3 py-2">
              <p className="truncate text-sm font-medium">{preview.data?.subject ?? ' '}</p>
              <p className="text-xs text-zinc-500">
                From {from}
                {settings.replyTo && ` · Replies go to ${settings.replyTo}`}
              </p>
            </div>
            {/* A new frame for each email: one filled while it is still loading can stay blank. */}
            {preview.data ? (
              <iframe
                key={preview.data.html}
                title="Email preview"
                sandbox=""
                srcDoc={preview.data.html}
                className={cx(
                  'block h-[55vh] w-full bg-white transition-opacity',
                  preview.isFetching && 'opacity-60',
                )}
              />
            ) : (
              <div className="h-[55vh]" />
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
