import type { TicketLinkKind } from '@grids/schema';
import type { ComponentType, ReactNode } from 'react';

// Icons for how two tickets relate, in the spirit of Linear's: a ticket (a rounded square) with a small badge in its
// corner that says how, and solid shapes for the two that stop work (blocked by) or end it (duplicate of).

type Props = { className?: string };

function Svg({ className, children, label }: Props & { children: ReactNode; label?: string }) {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.4}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden={label ? undefined : true}
      role={label ? 'img' : undefined}
      aria-label={label}
    >
      {children}
    </svg>
  );
}

/** The ticket: a rounded square, open at the bottom-right corner where the badge sits. */
const TICKET = 'M8 14H5a3 3 0 0 1-3-3V5a3 3 0 0 1 3-3h6a3 3 0 0 1 3 3v3';
/** The page colour, to cut shapes out of a solid badge. */
const CUT = 'var(--color-snow, #fff)';

/** This ticket is the parent of another: a ticket with a plus. */
export function ParentOfIcon(p: Props) {
  return (
    <Svg {...p}>
      <path d={TICKET} />
      <path d="M12 9.5v5M9.5 12h5" />
    </Svg>
  );
}

/** This ticket sits under another: a ticket with an arrow curving up. */
export function SubIssueOfIcon(p: Props) {
  return (
    <Svg {...p}>
      <path d={TICKET} />
      <path d="M10.5 14.5V13a2.5 2.5 0 0 1 2.5-2.5h1.5" />
      <path d="M13 9l1.5 1.5L13 12" />
    </Svg>
  );
}

/** The two are related: a ticket with a small flag. */
export function RelatedToIcon(p: Props) {
  return (
    <Svg {...p}>
      <path d={TICKET} />
      <path d="M10.5 15V9.5h4l-1 1.5 1 1.5h-4" fill="currentColor" />
    </Svg>
  );
}

/** Another ticket stops this one: a solid stop sign with a bar. */
export function BlockedByIcon(p: Props) {
  return (
    <Svg {...p}>
      <path d="M5.5 1.5h5l4 4v5l-4 4h-5l-4-4v-5z" fill="currentColor" />
      <path d="M5 8h6" stroke={CUT} strokeWidth={1.8} />
    </Svg>
  );
}

/** This ticket stops another: a ticket with a solid bar badge. */
export function BlockingIcon(p: Props) {
  return (
    <Svg {...p}>
      <path d={TICKET} />
      <circle cx="12" cy="12" r="3.25" fill="currentColor" stroke="none" />
      <path d="M10.6 12h2.8" stroke={CUT} strokeWidth={1.3} />
    </Svg>
  );
}

/** This ticket repeats another: a solid circle struck through. */
export function DuplicateIcon(p: Props) {
  return (
    <Svg {...p}>
      <circle cx="8" cy="8" r="6.5" fill="currentColor" stroke="none" />
      <path d="M5.5 10.5l5-5" stroke={CUT} strokeWidth={1.8} />
    </Svg>
  );
}

/** The icon for `kind`, which is what the other ticket is to this one. */
export const RELATION_ICON: Record<TicketLinkKind, ComponentType<Props>> = {
  sub: ParentOfIcon, // the other is a sub-issue: this is its parent
  parent: SubIssueOfIcon, // the other is the parent: this is a sub-issue of it
  related: RelatedToIcon,
  blocked_by: BlockedByIcon,
  blocks: BlockingIcon,
  duplicate_of: DuplicateIcon,
  duplicate: DuplicateIcon,
};
