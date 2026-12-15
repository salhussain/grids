import { FileText, X } from 'lucide-react';

/** The files that go with what is being written, each with a way to take it off. */
export function FileChips({
  files,
  onRemove,
}: {
  files: { id: string; name: string }[];
  onRemove(id: string): void;
}) {
  if (!files.length) return null;
  return (
    <ul className="flex flex-wrap gap-1.5">
      {files.map((f) => (
        <li key={f.id} className="flex items-center gap-1.5 bg-zinc-100 py-1 ps-2 pe-1 text-xs">
          <FileText className="size-3.5 text-zinc-500" /> {f.name}
          <button
            type="button"
            aria-label={`Remove ${f.name}`}
            onClick={() => onRemove(f.id)}
            className="p-0.5 text-zinc-500 hover:text-ink"
          >
            <X className="size-3" />
          </button>
        </li>
      ))}
    </ul>
  );
}
