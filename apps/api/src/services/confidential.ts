import type { CellTx } from '@grids/data';
import type { AttributeDef } from '@grids/schema';

/** What someone holds in a project, as far as confidential values go. */
export interface Viewer {
  role: string;
  groups: 'all' | Set<string>;
}

/** Outputs many people share (maps, datasets, dashboards) carry no confidential value for anyone. */
export const NOBODY: Viewer = { role: 'viewer', groups: new Set() };

/** Project admins see every confidential value; others need one of the permissions the attribute names. */
export function canSeeValue(d: AttributeDef, v: Viewer): boolean {
  if (!d.sensitive || v.role === 'manager' || v.groups === 'all') return true;
  const held = v.groups;
  return !!d.access?.some((g) => held.has(g));
}

/** Attribute keys this viewer may not see, by entity type key (the project's own types and the organisation's shared ones). */
export async function hiddenAttributes(tx: CellTx, projectId: string | null, viewer: Viewer): Promise<Map<string, Set<string>>> {
  const types = await tx
    .selectFrom('entity_type')
    .select(['key', 'attributes'])
    .where((eb) => eb.or([eb('project_id', 'is', null), ...(projectId ? [eb('project_id', '=', projectId)] : [])]))
    .execute();
  const hidden = new Map<string, Set<string>>();
  for (const t of types)
    for (const d of t.attributes as AttributeDef[])
      if (!canSeeValue(d, viewer)) hidden.set(t.key, (hidden.get(t.key) ?? new Set()).add(d.key));
  return hidden;
}

/** A copy of the values without the hidden ones. */
export function withoutHidden<T extends Record<string, unknown>>(values: T, hidden: Set<string> | undefined): T {
  if (!hidden?.size) return values;
  return Object.fromEntries(Object.entries(values).filter(([k]) => !hidden.has(k))) as T;
}

/** Every attribute key marked confidential on any of the project's types. */
export async function confidentialKeys(tx: CellTx, projectId: string): Promise<Set<string>> {
  return new Set([...(await hiddenAttributes(tx, projectId, NOBODY)).values()].flatMap((s) => [...s]));
}

/** Change entries for the activity log, saying that a confidential value changed without saying what it was. */
export function maskChanges(entries: [string, unknown, unknown][], defs: AttributeDef[]): [string, unknown, unknown][] {
  const secret = new Set(defs.filter((d) => d.sensitive).map((d) => d.key));
  return entries.map(([k, from, to]) => {
    if (!secret.has(k) || JSON.stringify(from ?? null) === JSON.stringify(to ?? null)) return secret.has(k) ? [k, null, null] : [k, from, to];
    return [k, from === null || from === undefined ? null : '••••', to === null || to === undefined ? null : '•••• (new)'];
  });
}
