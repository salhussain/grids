import { Link } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';

/** The way back from a page that has no place of its own in the menu. */
export const BackLink = ({ to, children }: { to: string; children: string }) => (
  <Link to={to} className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 hover:text-ink">
    <ArrowLeft className="size-3.5" /> {children}
  </Link>
);
