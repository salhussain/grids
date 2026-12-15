import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Eye,
  FileText,
  Home,
  LayoutDashboard,
  LifeBuoy,
  Link,
  Network,
  PanelBottom,
  PanelLeft,
  PanelRight,
  Plus,
  ShieldCheck,
  Smartphone,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Theme } from '@grids/schema';
import {
  Button,
  Dialog,
  ErrorNotice,
  Input,
  PageHeader,
  Status,
  Textarea,
  cx,
  useToast,
} from '@grids/ui';
import { api } from '../api';
import { NoAccess, useCan, useWorkspace } from '../session';
import { useT } from '../i18n';
import { applyTheme, brandRange, chartPalette } from '../theme';
import { PictureCards } from './PictureCards';
import { ColourPopover } from './projects/ColourPopover';
import {
  ChoiceSelect,
  ColourPicker,
  ImageField,
  Section,
  SettingRow,
  YesNo,
} from './projects/fields';

const HEX = /^#[0-9a-f]{6}$/i;

type View = 'workspace' | 'signin' | 'tab' | 'charts' | 'help';
function Mark({ draft, name, className }: { draft: Theme; name: string; className?: string }) {
  return draft.logo ? (
    <img src={draft.logo} alt="" className={cx('object-contain', className)} />
  ) : (
    <span
      className={cx(
        'flex items-center justify-center bg-accent-600 font-semibold text-on-accent',
        className,
      )}
    >
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}

function SigninView({ draft, name }: { draft: Theme; name: string }) {
  const bg = draft.signin.background;
  return (
    <div
      className={cx(
        'flex min-h-80 items-center justify-center p-6',
        bg === 'dark' ? 'bg-chrome' : bg === 'glow' ? 'bg-accent-100' : 'bg-zinc-100',
      )}
      style={
        bg === 'stripes'
          ? {
              backgroundImage:
                'repeating-linear-gradient(135deg,transparent 0 6px,rgb(0 0 0/0.05) 6px 12px)',
            }
          : undefined
      }
    >
      <div className="w-60 border border-zinc-200 bg-snow p-5 text-center text-xs">
        <Mark draft={draft} name={name} className="mx-auto mb-2 size-9" />
        <div className="text-sm font-semibold">{name}</div>
        {draft.signin.tagline && <div className="text-zinc-500">{draft.signin.tagline}</div>}
        <div className="mt-3 h-7 border border-zinc-300" />
        <div className="mt-2 inline-flex h-7 w-full items-center justify-center bg-accent-600 font-medium text-on-accent">
          Sign in
        </div>
        {(!draft.signin.ownLinks || draft.signin.termsUrl || draft.signin.privacyUrl) && (
          <div className="mt-3 flex justify-center gap-3 text-zinc-500">
            {(!draft.signin.ownLinks || draft.signin.termsUrl) && (
              <span className="underline">Terms</span>
            )}
            {(!draft.signin.ownLinks || draft.signin.privacyUrl) && (
              <span className="underline">Privacy</span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function TabView({ draft, name }: { draft: Theme; name: string }) {
  const icon = draft.favicon ?? draft.logo;
  const side = draft.helpPosition === 'left' ? 'left-3' : 'right-3';
  const credit = [draft.publicPages.footer, 'Powered by Grids'].filter(Boolean).join(' · ');
  return (
    <div className="min-h-80 bg-zinc-200 pt-3">
      <div
        className="mx-3 flex h-3 items-center"
        aria-hidden
        style={draft.toolbarColour ? { background: draft.primaryColor } : undefined}
      />
      <div className="flex flex-wrap gap-2 px-3">
        <div className="inline-flex max-w-full items-center gap-2 bg-snow px-3 py-2 text-xs">
          {icon ? (
            <img src={icon} alt="" className="size-4 object-contain" />
          ) : (
            <span className="size-4 bg-accent-600" />
          )}
          <span className="truncate">{['People', draft.tabTitle || name].join(' · ')}</span>
        </div>
        <div className="inline-flex max-w-full items-center gap-2 bg-chrome px-3 py-2 text-xs text-zinc-200">
          {(draft.faviconDark ?? icon) ? (
            <img src={(draft.faviconDark ?? icon)!} alt="" className="size-4 object-contain" />
          ) : (
            <span className="size-4 bg-accent-600" />
          )}
          <span className="truncate">{['People', draft.tabTitle || name].join(' · ')}</span>
        </div>
      </div>
      <div className="relative mx-3 h-60 bg-snow">
        <div className="space-y-2 p-4">
          <div className="h-2.5 w-1/3 bg-zinc-200" />
          <div className="h-2 w-5/6 bg-zinc-100" />
          <div className="h-2 w-2/3 bg-zinc-100" />
        </div>
        {credit && (
          <div className="absolute inset-x-0 bottom-0 border-t border-zinc-100 px-3 py-1.5 text-center text-[10px] text-zinc-500">
            {credit}
          </div>
        )}
        <div
          className={cx(
            'absolute bottom-10 w-32 border border-zinc-200 bg-snow text-[10px] shadow-lg',
            side,
          )}
        >
          <div className="bg-accent-600 px-2 py-1 font-semibold text-on-accent">Get help</div>
          <div className="space-y-1 p-2">
            <div className="h-1.5 w-5/6 bg-zinc-100" />
            <div className="h-1.5 w-2/3 bg-zinc-100" />
          </div>
        </div>
        <div
          className={cx(
            'absolute bottom-3 flex size-7 items-center justify-center rounded-full bg-accent-600 text-on-accent',
            side,
          )}
        >
          <LifeBuoy className="size-4" />
        </div>
      </div>
    </div>
  );
}

/** The help window people open on public pages, as it looks with these colours. */
function HelpView({ draft, name }: { draft: Theme; name: string }) {
  const left = draft.helpPosition === 'left';
  const credit = [draft.publicPages.footer, 'Powered by Grids'].filter(Boolean).join(' · ');
  return (
    <div className="relative min-h-[26rem] overflow-hidden bg-zinc-200 p-3">
      <div className="h-full min-h-[24rem] space-y-2 bg-snow p-4">
        <div className="h-2.5 w-1/3 bg-zinc-200" />
        <div className="h-2 w-5/6 bg-zinc-100" />
        <div className="h-2 w-2/3 bg-zinc-100" />
        {credit && (
          <div className="absolute inset-x-3 bottom-3 border-t border-zinc-100 bg-snow px-3 py-1.5 text-center text-[10px] text-zinc-500">
            {credit}
          </div>
        )}
      </div>
      <div
        className={cx(
          'absolute bottom-14 w-72 overflow-hidden rounded-[18px] bg-snow text-xs shadow-2xl',
          left ? 'start-6' : 'end-6',
        )}
      >
        <header className="flex items-center gap-2 bg-accent-600 px-4 py-3 text-on-accent">
          <span className="flex min-w-0 flex-1 items-center gap-2 text-sm font-semibold">
            <LifeBuoy className="size-4 shrink-0" />{' '}
            <span className="truncate">New request · {name}</span>
          </span>
          <X className="size-4 opacity-70" aria-hidden />
        </header>
        <div className="space-y-3 p-4">
          <p className="text-zinc-600">Tell us what you need and we will get back to you.</p>
          <div className="h-8 border border-zinc-300 bg-snow px-2 leading-8 text-zinc-400">
            What is it about?
          </div>
          <div className="h-16 border border-zinc-300 bg-snow px-2 pt-1.5 text-zinc-400">
            Your message
          </div>
          <span className="inline-flex h-8 items-center bg-accent-600 px-3 font-medium text-on-accent">
            Send
          </span>
        </div>
      </div>
      <div
        className={cx(
          'absolute bottom-6 flex size-8 items-center justify-center rounded-full bg-accent-600 text-on-accent',
          left ? 'start-6' : 'end-6',
        )}
      >
        <LifeBuoy className="size-4" />
      </div>
    </div>
  );
}

const STANDARD = [
  '#6929c4',
  '#1192e8',
  '#005d5d',
  '#9f1853',
  '#fa4d56',
  '#198038',
  '#002d9c',
  '#b28600',
];
const PALETTES: { id: string; label: string; note: string; colors?: string[] }[] = [
  { id: 'standard', label: 'Standard', note: 'Clear, accessible colours', colors: STANDARD },
  { id: 'brand', label: 'Brand shades', note: 'Made from your brand colour' },
  {
    id: 'ocean',
    label: 'Ocean',
    note: 'Blues and teals',
    colors: ['#0b3c5d', '#1192e8', '#33b1ff', '#007d79', '#08bdba', '#82cfff'],
  },
  {
    id: 'warm',
    label: 'Warm',
    note: 'Reds, oranges and golds',
    colors: ['#a2191f', '#da1e28', '#ff832b', '#f1c21b', '#ba4e00', '#ff8389'],
  },
  {
    id: 'earth',
    label: 'Earth',
    note: 'Greens and browns',
    colors: ['#198038', '#24a148', '#6fdc8c', '#8e6a00', '#ba4e00', '#525252'],
  },
  { id: 'custom', label: 'Your own', note: 'Pick each colour' },
];
const SAME = (a: string[], b: string[]) =>
  a.length === b.length && a.every((c, i) => c.toLowerCase() === b[i]!.toLowerCase());
/** Which palette tile a theme's chart colours match. */
function paletteId(c: Theme['chartColors']): string {
  if (c.mode !== 'custom') return c.mode;
  return (
    PALETTES.find((p) => p.colors && p.id !== 'standard' && SAME(p.colors, c.colors))?.id ??
    'custom'
  );
}

type NavItem = [React.ComponentType<{ className?: string }>, string];
const WORKSPACE_ITEMS: NavItem[] = [
  [Home, 'Home'],
  [Users, 'People'],
  [Network, 'Structure'],
];
const DASHBOARD_ITEMS: NavItem[] = [
  [Home, 'Home'],
  [LayoutDashboard, 'Dashboards'],
  [Network, 'Structure'],
];

/** The workspace navigation as the sidebar setting would draw it. */
function PreviewSidebar({
  draft,
  name,
  items,
  active,
}: {
  draft: Theme;
  name: string;
  items: NavItem[];
  active: number;
}) {
  return (
    <div
      className={cx(
        'flex w-40 shrink-0 flex-col',
        draft.sidebar === 'dark'
          ? 'chrome bg-chrome text-zinc-300'
          : draft.sidebar === 'light'
            ? 'border-r border-zinc-200 bg-snow text-zinc-700'
            : 'bg-accent-700 text-on-accent',
      )}
    >
      <div className="flex items-center gap-2 border-b border-current/10 p-3">
        {(draft.sidebar === 'dark' && draft.logoDark) || draft.logo ? (
          <img
            src={(draft.sidebar === 'dark' && draft.logoDark) || draft.logo!}
            alt=""
            className="size-6 object-contain"
          />
        ) : (
          <span className="flex size-6 items-center justify-center bg-accent-600 text-xs font-semibold text-on-accent">
            {name.slice(0, 1)}
          </span>
        )}
        <span className="truncate text-xs font-semibold">{name}</span>
      </div>
      {items.map(([Icon, label], i) => (
        <div
          key={label}
          className={cx(
            'flex items-center gap-2 border-s-[3px] px-3 py-1.5 text-xs',
            i === active
              ? draft.sidebar === 'brand'
                ? 'border-on-accent bg-black/20'
                : 'border-accent-500 bg-accent-600/10'
              : 'border-transparent',
          )}
        >
          <Icon className="size-3.5" /> {label}
        </div>
      ))}
    </div>
  );
}

function ChartsView({ draft, name }: { draft: Theme; name: string }) {
  const colours = (chartPalette(draft.chartColors, draft.primaryColor) ?? STANDARD).slice(0, 4);
  const series = [
    { name: 'Confirmed', data: [18, 26, 24, 38, 47, 55, 62] },
    { name: 'Probable', data: [12, 15, 22, 21, 30, 33, 41] },
    { name: 'Suspected', data: [8, 10, 9, 15, 14, 19, 22] },
    { name: 'Ruled out', data: [3, 5, 4, 6, 8, 7, 10] },
  ];
  const weeks = ['W1', 'W2', 'W3', 'W4', 'W5', 'W6', 'W7'];
  const W = 420;
  const H = 180;
  const L = 36;
  const R = 10;
  const T = 8;
  const B = 26;
  const x = (i: number) => L + (i * (W - L - R)) / (weeks.length - 1);
  const y = (v: number) => T + (H - T - B) * (1 - v / 70);
  const kpis: [string, string, string][] = [
    ['Cases this week', '62', '+12%'],
    ['Under review', '41', '−4%'],
    ['Districts reporting', '18', '+2'],
  ];
  return (
    <div className="flex min-h-80">
      <PreviewSidebar draft={draft} name={name} items={DASHBOARD_ITEMS} active={1} />
      <div className="min-w-0 flex-1 space-y-3 p-4">
        <div className="text-sm font-semibold">Surveillance overview</div>
        <div className="grid grid-cols-3 gap-2">
          {kpis.map(([label, value, delta], i) => (
            <div key={label} className="border border-zinc-200 bg-snow p-2">
              <div className="truncate text-[10px] text-zinc-500">{label}</div>
              <div className="num text-base font-semibold">{value}</div>
              <div
                className="text-[10px] font-medium"
                style={{ color: colours[i % colours.length] }}
              >
                {delta}
              </div>
            </div>
          ))}
        </div>
        <div className="border border-zinc-200 bg-snow p-3">
          <div className="text-xs font-semibold">Cases by week</div>
          <div className="text-[10px] text-zinc-500">Reported cases, last 7 weeks</div>
          <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-zinc-600">
            {series.map((sr, i) => (
              <span key={sr.name} className="inline-flex items-center gap-1">
                <i
                  className="size-2 shrink-0"
                  style={{ background: colours[i % colours.length] }}
                />{' '}
                {sr.name}
              </span>
            ))}
          </div>
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="mt-1 w-full"
            role="img"
            aria-label="Sample line chart"
          >
            {[0, 20, 40, 60].map((v) => (
              <g key={v}>
                <line
                  x1={L}
                  x2={W - R}
                  y1={y(v)}
                  y2={y(v)}
                  stroke="#e4e4e7"
                  strokeDasharray={v ? '3 3' : undefined}
                />
                <text x={L - 6} y={y(v) + 3} textAnchor="end" fontSize="10" fill="#71717a">
                  {v}
                </text>
              </g>
            ))}
            {weeks.map((w, i) => (
              <text key={w} x={x(i)} y={H - 12} textAnchor="middle" fontSize="10" fill="#71717a">
                {w}
              </text>
            ))}
            <text x={(L + W - R) / 2} y={H - 1} textAnchor="middle" fontSize="10" fill="#52525b">
              Week of report
            </text>
            <text
              transform={`translate(8 ${(T + H - B) / 2}) rotate(-90)`}
              textAnchor="middle"
              fontSize="10"
              fill="#52525b"
            >
              Cases
            </text>
            {series.map((sr, i) => {
              const c = colours[i % colours.length]!;
              return (
                <g key={sr.name}>
                  <polyline
                    fill="none"
                    stroke={c}
                    strokeWidth="2"
                    points={sr.data.map((v, j) => `${x(j)},${y(v)}`).join(' ')}
                  />
                  {sr.data.map((v, j) => (
                    <circle key={j} cx={x(j)} cy={y(v)} r="2.5" fill={c} />
                  ))}
                </g>
              );
            })}
          </svg>
          <div className="border-t border-zinc-100 pt-1.5 text-[10px] text-zinc-500">
            Source: surveillance reports. Counts include cases awaiting review.
          </div>
        </div>
      </div>
    </div>
  );
}

const BACKGROUNDS = [
  ['mist', 'Soft', 'Light grey, calm', 'bg-zinc-100'],
  ['dark', 'Dark', 'Dark, high contrast', 'bg-chrome'],
  ['glow', 'Brand glow', 'A tint of your colour', 'bg-accent-100'],
  [
    'stripes',
    'Stripes',
    'Light with fine lines',
    'bg-zinc-100 [background-image:repeating-linear-gradient(135deg,transparent_0_6px,rgb(0_0_0/0.06)_6px_12px)]',
  ],
] as const;

/** One surface as it will look with the draft applied. */
function BrandPreview({
  draft,
  view,
  name,
  tenantName,
}: {
  draft: Theme;
  view: View;
  name: string;
  tenantName: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (ref.current) applyTheme(draft, ref.current);
  }, [draft, view]);
  return (
    <div
      ref={ref}
      className={cx(
        'brand-scope min-h-80 overflow-hidden border border-zinc-200 bg-canvas',
        view === 'workspace' && 'flex',
      )}
      aria-label="Branding preview"
    >
      {view === 'workspace' && (
        <>
          <PreviewSidebar draft={draft} name={name} items={WORKSPACE_ITEMS} active={1} />
          <div className="flex-1 space-y-3 p-4">
            <div className="text-sm font-semibold">People</div>
            <div className="flex gap-2">
              <span className="inline-flex h-7 items-center bg-accent-600 px-2.5 text-xs font-medium text-on-accent">
                Invite people
              </span>
              <span className="inline-flex h-7 items-center border border-zinc-300 bg-snow px-2.5 text-xs">
                Export
              </span>
            </div>
            <div className="border border-zinc-200 bg-snow p-3 text-xs">
              <div className="flex justify-between">
                <span>Ana Smith</span>
                <Status value="active" />
              </div>
              <div className="mt-2 h-1.5 bg-zinc-100">
                <div className="h-full w-2/3 bg-accent-600" />
              </div>
            </div>
            <div className="border-s-4 border-accent-600 bg-accent-50 p-2 text-xs">
              Your branding applies to everyone in {tenantName}.
            </div>
          </div>
        </>
      )}
      {view === 'signin' && <SigninView draft={draft} name={name} />}
      {view === 'tab' && <TabView draft={draft} name={name} />}
      {view === 'charts' && <ChartsView draft={draft} name={name} />}
      {view === 'help' && <HelpView draft={draft} name={name} />}
    </div>
  );
}

const CORNERS = {
  left: { label: 'Bottom left', text: 'In the left corner of the window', icon: PanelLeft },
  right: { label: 'Bottom right', text: 'In the right corner of the window', icon: PanelRight },
};

const SIDEBARS = [
  { value: 'dark', label: 'Dark', text: 'Dark panel, light text', panel: 'bg-chrome' },
  {
    value: 'light',
    label: 'Light',
    text: 'White panel, soft lines',
    panel: 'border-e border-zinc-200 bg-snow',
  },
  {
    value: 'brand',
    label: 'Brand colour',
    text: 'Filled with your colour',
    panel: 'bg-accent-700',
  },
] as const;

function SidebarPicture({ panel, light }: { panel: string; light: boolean }) {
  return (
    <span className="flex h-16 border border-zinc-200 bg-zinc-50">
      <span className={cx('flex w-1/3 flex-col gap-1.5 p-2', panel)}>
        {[0, 1, 2].map((i) => (
          <i
            key={i}
            className={cx('h-1.5', light ? 'bg-zinc-300' : 'bg-white/40', i === 1 && 'w-2/3')}
          />
        ))}
      </span>
      <span className="flex-1 space-y-1.5 p-2">
        <i className="block h-1.5 w-1/2 bg-zinc-300" />
        <i className="block h-5 bg-snow" />
      </span>
    </span>
  );
}

export function BrandingPage() {
  const t = useT();
  const ws = useWorkspace();
  const can = useCan();
  const qc = useQueryClient();
  const toast = useToast();
  const [draft, setDraft] = useState<Theme>(ws.theme);
  const [previewing, setPreviewing] = useState(false);
  // "Your own" was picked, even while its colours are still those of a ready-made set.
  const [ownPalette, setOwnPalette] = useState(false);
  const save = useMutation({
    mutationFn: () => api.setTheme(ws.tenant.id, draft),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['workspace', ws.tenant.id] });
      toast('Branding saved');
    },
  });
  if (!can('branding.manage')) return <NoAccess what="branding" />;

  const set = <K extends keyof Theme>(k: K, v: Theme[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const setSignin = (v: Partial<Theme['signin']>) => set('signin', { ...draft.signin, ...v });
  const featured = ws.features.includes('custom_branding');
  const dirty = JSON.stringify(draft) !== JSON.stringify(ws.theme);
  const name = draft.appName || ws.tenant.name;
  // While a colour code is half typed, everything drawn with it keeps the saved colour.
  const wholeColour = HEX.test(draft.primaryColor);
  const primaryColor = wholeColour ? draft.primaryColor : ws.theme.primaryColor;

  const chartColours = draft.chartColors.colors;
  const setChartColours = (colors: string[]) => set('chartColors', { mode: 'custom', colors });
  const palette =
    ownPalette && draft.chartColors.mode === 'custom' ? 'custom' : paletteId(draft.chartColors);
  const setPalette = (id: string) => {
    setOwnPalette(id === 'custom');
    if (id === 'standard' || id === 'brand')
      return set('chartColors', { mode: id, colors: chartColours });
    setChartColours(
      PALETTES.find((p) => p.id === id)?.colors ??
        (chartColours.length ? chartColours : STANDARD.slice(0, 4)),
    );
  };

  return (
    <>
      <PageHeader
        eyebrow={t('web.nav.settings')}
        title={t('web.nav.branding')}
        meta={<span>Make the workspace look like {ws.tenant.name}.</span>}
        actions={
          <>
            {dirty && (
              <Button variant="ghost" onClick={() => setDraft(ws.theme)}>
                Discard changes
              </Button>
            )}
            <Button variant="secondary" icon={Eye} onClick={() => setPreviewing(true)}>
              Preview
            </Button>
            <Button
              onClick={() => save.mutate()}
              loading={save.isPending}
              disabled={!dirty || !wholeColour}
            >
              Save changes
            </Button>
          </>
        }
      />
      {!featured && (
        <div className="mb-6 border-s-4 border-amber-500 bg-amber-50 px-5 py-3 text-sm">
          Custom colours and logos need a plan with custom branding. You can still set the name and
          welcome message.
        </div>
      )}
      <ErrorNotice error={save.error} />
      <div className="max-w-6xl space-y-5">
        <Section title="Workspace" description="Name, logos and welcome message.">
          <SettingRow title="Workspace name" help={`Shown instead of “${ws.tenant.name}”`}>
            <Input
              aria-label="Workspace name"
              value={draft.appName}
              onChange={(e) => set('appName', e.target.value)}
              placeholder={ws.tenant.name}
              maxLength={40}
            />
          </SettingRow>
          <SettingRow title="Welcome message" help="Shown on everyone’s home page">
            <Textarea
              aria-label="Welcome message"
              rows={3}
              value={draft.welcomeMessage}
              onChange={(e) => set('welcomeMessage', e.target.value)}
              placeholder="For example, who to contact for help"
              maxLength={500}
            />
          </SettingRow>
          <SettingRow
            title="Logos"
            help="In the sidebar and on sign-in. Without a dark one, the logo is used everywhere."
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <ImageField
                fill
                hideLabel
                label="Logo"
                intro="Logo"
                value={draft.logo}
                maxSize={256}
                onChange={(v) => set('logo', v)}
              />
              <ImageField
                fill
                hideLabel
                label="Dark logo"
                intro="For dark backgrounds"
                value={draft.logoDark}
                maxSize={256}
                onChange={(v) => set('logoDark', v)}
              />
            </div>
          </SettingRow>
        </Section>
        <Section title="Colour" description="Used across the workspace.">
          <SettingRow title="Brand colour" help="Buttons, links and highlights">
            <ColourPicker
              hideLabel
              swatches={false}
              label="Brand colour"
              value={draft.primaryColor}
              onChange={(c) => set('primaryColor', c)}
            />
            {!wholeColour && (
              <p className="mt-1.5 text-xs text-red-700">
                Use six letters or numbers, like #7ea6f4
              </p>
            )}
          </SettingRow>
          <SettingRow title="Sidebar" help="How the panel on the left looks">
            <PictureCards
              colour={primaryColor}
              label="Sidebar style"
              className="sm:grid-cols-3"
              value={draft.sidebar}
              onChange={(v) => set('sidebar', v)}
              options={SIDEBARS.map(({ panel, ...o }) => ({
                ...o,
                picture: <SidebarPicture panel={panel} light={o.value === 'light'} />,
              }))}
            />
          </SettingRow>
        </Section>
        <Section title="Charts" description="The colours dashboards use.">
          <SettingRow title="Chart colours" help="Pick a set, or make your own">
            <PictureCards
              colour={primaryColor}
              label="Chart colours"
              className="grid-cols-2 sm:grid-cols-3"
              value={palette}
              onChange={setPalette}
              options={PALETTES.map((p) => {
                const colours =
                  p.colors ?? (p.id === 'brand' ? brandRange(primaryColor) : chartColours);
                return {
                  value: p.id,
                  label: p.label,
                  text: p.note,
                  picture: (
                    <span className="flex h-6">
                      {(colours.length ? colours : ['#d4d4d8']).slice(0, 8).map((c, i) => (
                        <i key={i} className="block flex-1" style={{ background: c }} />
                      ))}
                    </span>
                  ),
                };
              })}
            />
          </SettingRow>
          {palette === 'custom' && (
            <SettingRow title="Your colours" help="Up to 8, in the order charts use them">
              <div className="flex flex-wrap items-center gap-2">
                {chartColours.map((c, i) => (
                  <span
                    key={i}
                    className="flex h-10 items-center gap-1 border border-zinc-300 bg-snow ps-1.5 pe-1"
                  >
                    <ColourPopover
                      label={`Change colour ${i + 1}`}
                      value={c}
                      onChange={(v) =>
                        setChartColours(chartColours.map((x, j) => (j === i ? v : x)))
                      }
                    />
                    <button
                      type="button"
                      aria-label={`Remove colour ${i + 1}`}
                      title="Remove"
                      onClick={() => setChartColours(chartColours.filter((_, j) => j !== i))}
                      className="p-1 text-zinc-500 hover:text-red-700"
                    >
                      <X className="size-3.5" />
                    </button>
                  </span>
                ))}
                {chartColours.length < 8 && (
                  <Button
                    variant="secondary"
                    icon={Plus}
                    className="h-10!"
                    onClick={() =>
                      setChartColours([
                        ...chartColours,
                        STANDARD.find((c) => !chartColours.includes(c)) ?? STANDARD[0]!,
                      ])
                    }
                  >
                    Add
                  </Button>
                )}
              </div>
              {!chartColours.length && (
                <p className="mt-1.5 text-xs text-zinc-500">
                  With no colours here, charts use the standard set.
                </p>
              )}
            </SettingRow>
          )}
        </Section>
        <Section title="Sign-in page" description="What people see before they sign in.">
          <SettingRow title="Background" help="Behind the sign-in card">
            <PictureCards
              colour={primaryColor}
              label="Sign-in background"
              className="grid-cols-2 sm:grid-cols-4"
              value={draft.signin.background}
              onChange={(background) => setSignin({ background })}
              options={BACKGROUNDS.map(([value, label, text, cls]) => ({
                value,
                label,
                text,
                picture: (
                  <span className={cx('flex h-16 items-center justify-center', cls)}>
                    <span className="w-12 space-y-1 border border-zinc-200 bg-snow p-1.5">
                      <i className="mx-auto block size-2.5 bg-accent-600" />
                      <i className="block h-1 bg-zinc-200" />
                      <i className="block h-2 bg-accent-600" />
                    </span>
                  </span>
                ),
              }))}
            />
          </SettingRow>
          <SettingRow title="Tagline" help="The line under the name">
            <Input
              aria-label="Tagline"
              value={draft.signin.tagline}
              maxLength={80}
              placeholder="For example, Ministry of Health"
              onChange={(e) => setSignin({ tagline: e.target.value })}
            />
          </SettingRow>
          <YesNo
            title="Terms and privacy"
            help="Where the links under the card go"
            checked={draft.signin.ownLinks}
            onChange={(ownLinks) => setSignin({ ownLinks })}
            yes={{ label: 'My own links', text: 'Open your own pages.', icon: Link }}
            no={{
              label: 'Standard links',
              text: 'Open the platform’s terms and privacy pages.',
              icon: ShieldCheck,
            }}
          />
          {draft.signin.ownLinks && (
            <>
              <SettingRow title="Terms link" help="Leave empty to hide it">
                <Input
                  aria-label="Terms link"
                  icon={FileText}
                  placeholder="https://example.org/terms"
                  value={draft.signin.termsUrl}
                  onChange={(e) => setSignin({ termsUrl: e.target.value.trim() })}
                />
              </SettingRow>
              <SettingRow title="Privacy link" help="Leave empty to hide it">
                <Input
                  aria-label="Privacy link"
                  icon={ShieldCheck}
                  placeholder="https://example.org/privacy"
                  value={draft.signin.privacyUrl}
                  onChange={(e) => setSignin({ privacyUrl: e.target.value.trim() })}
                />
              </SettingRow>
            </>
          )}
        </Section>
        <Section title="Browser" description="The browser tab, and the top bar on phones.">
          <SettingRow title="Tab title" help="Shown after the page name">
            <Input
              aria-label="Tab title"
              value={draft.tabTitle}
              maxLength={40}
              onChange={(e) => set('tabTitle', e.target.value)}
              placeholder={name}
            />
          </SettingRow>
          <SettingRow title="Tab icons" help="Without them, the logo is used">
            <div className="grid gap-3 sm:grid-cols-2">
              <ImageField
                fill
                hideLabel
                label="Tab icon"
                intro="Icon"
                value={draft.favicon}
                maxSize={128}
                onChange={(v) => set('favicon', v)}
              />
              <ImageField
                fill
                hideLabel
                label="Tab icon, dark"
                intro="For dark browsers"
                value={draft.faviconDark}
                maxSize={128}
                onChange={(v) => set('faviconDark', v)}
              />
            </div>
          </SettingRow>
          <YesNo
            title="Phone toolbar"
            help="The browser’s top bar on phones"
            checked={draft.toolbarColour}
            onChange={(v) => set('toolbarColour', v)}
            yes={{ label: 'Brand colour', text: 'Filled with your colour.', icon: Smartphone }}
            no={{ label: 'Standard', text: 'The browser’s own colour.', icon: Smartphone }}
          />
        </Section>
        <Section title="Help button" description="Which corner it sits in.">
          <SettingRow title="In the workspace" help="For people who are signed in">
            <ChoiceSelect
              label="Help button in the workspace"
              value={draft.platformHelpPosition ?? draft.helpPosition}
              options={CORNERS}
              onChange={(v) => set('platformHelpPosition', v)}
            />
          </SettingRow>
          <SettingRow title="On public pages" help="Also the portal and embedded windows">
            <ChoiceSelect
              label="Help button on public pages"
              value={draft.helpPosition}
              options={CORNERS}
              onChange={(v) => set('helpPosition', v)}
            />
          </SettingRow>
        </Section>
        <Section title="Public pages" description="Pages anyone can open.">
          <SettingRow title="Footer text" help="Shown next to “Powered by Grids”">
            <Input
              aria-label="Footer text"
              icon={PanelBottom}
              value={draft.publicPages.footer}
              maxLength={200}
              placeholder={`For example, © ${name}`}
              onChange={(e) => set('publicPages', { ...draft.publicPages, footer: e.target.value })}
            />
          </SettingRow>
        </Section>
      </div>
      {previewing && (
        <Dialog
          open
          wide="full"
          onClose={() => setPreviewing(false)}
          title="Preview"
          description="How your branding looks across the workspace, with your changes before they are saved."
        >
          <div className="space-y-6">
            {(
              [
                ['workspace', 'Workspace'],
                ['charts', 'Charts'],
                ['signin', 'Sign-in page'],
                ['tab', 'Browser and help button'],
                ['help', 'Help window on public pages'],
              ] as const
            ).map(([v, title]) => (
              <section key={v}>
                <h3 className="mb-2 text-sm font-semibold">{title}</h3>
                <BrandPreview
                  draft={{ ...draft, primaryColor }}
                  view={v}
                  name={name}
                  tenantName={ws.tenant.name}
                />
              </section>
            ))}
          </div>
        </Dialog>
      )}
    </>
  );
}
