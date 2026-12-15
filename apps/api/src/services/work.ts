import { sql } from 'kysely';
import { interpolate } from '@grids/forms';
import {
  BUILT_IN_WORK_TYPE,
  DEFAULT_WORK_STATES,
  uuidv7,
  WORK_FILE_MAX_BYTES,
  WORK_PRIORITIES,
  WorkItemInput,
  WorkItemUpdate,
  WorkQuery,
  WorkTypeInput,
  type FormWork,
  type WorkComment,
  type WorkDetailDto,
  type WorkEventDto,
  type WorkFileDto,
  type WorkLinkInput,
  type WorkItemDto,
  type WorkMineDto,
  type WorkPageDto,
  type WorkPriority,
  type WorkRepeat,
  type WorkState,
  type WorkTypeDto,
} from '@grids/schema';
import type { z } from 'zod';
import { badRequest, conflict, forbidden, notFound } from '../errors.js';
import { audit, type Actor, type ServiceContext } from './context.js';
import { workspacePolicy } from './policy.js';
import { ATTACHMENT_TYPES } from './forms.js';
import type { ProjectAccess, ProjectService } from './projects.js';
import { dateOnly, iso, isoOrNull } from './util.js';

type Tx = Parameters<Parameters<ProjectService['cellTx']>[1]>[0];
type Sla = { respondHours?: Partial<Record<string, number>>; resolveHours?: Partial<Record<string, number>> };
const HOUR = 3_600_000;

/** Whether people in this part of the project may work with it: members, and managers. */
const canWork = (a: Pick<ProjectAccess, 'member' | 'role'>) => a.member || a.role === 'manager';
const kindOf = (states: WorkState[], key: string): WorkState['kind'] => states.find((s) => s.key === key)?.kind ?? 'active';
const firstOf = (states: WorkState[], kind: WorkState['kind']) => states.find((s) => s.kind === kind)!;

/** When a piece of work is due to be answered and finished, from the type's service levels. */
function deadlines(sla: Sla, priority: WorkPriority, from: Date) {
  const at = (h: number | undefined) => (h ? new Date(from.getTime() + h * HOUR) : null);
  return { respondBy: at(sla.respondHours?.[priority]), resolveBy: at(sla.resolveHours?.[priority]) };
}

/** The type every project has from the start, so tasks can be added without setting anything up. */
export async function insertBuiltInType(tx: Tx, p: { tenantId: string; projectId: string }) {
  const { states, ...t } = BUILT_IN_WORK_TYPE;
  await tx.insertInto('work_type').values({ id: uuidv7(), tenant_id: p.tenantId, project_id: p.projectId, ...t, states: JSON.stringify(states), built_in: true }).onConflict((c) => c.columns(['project_id', 'key']).doUpdateSet({ built_in: true })).execute();
}

/** A project's task type by its key. The built-in one is added back if the project has lost it. */
export async function taskTypeOf(tx: Tx, p: { tenantId: string; projectId: string }, key: string) {
  const find = () => tx.selectFrom('work_type').selectAll().where('project_id', '=', p.projectId).where('key', '=', key).executeTakeFirst();
  let type = await find();
  if (!type && key === BUILT_IN_WORK_TYPE.key) {
    await insertBuiltInType(tx, p);
    type = await find();
  }
  if (!type) throw badRequest(`Unknown task type "${key}"`);
  return type;
}

/** The id of a form of the project, by its key; none when no form is asked for. */
export async function taskFormId(tx: Tx, projectId: string, key: string | null): Promise<string | null> {
  if (!key) return null;
  const f = await tx.selectFrom('form').select('id').where('project_id', '=', projectId).where('key', '=', key).where('archived_at', 'is', null).executeTakeFirst();
  if (!f) throw badRequest('That form is not in this project');
  return f.id;
}

const repeatOf = (r: { repeat_every: number | null; repeat_unit: WorkRepeat['unit'] | null; repeat_until: string | Date | null }): WorkRepeat | null =>
  r.repeat_every && r.repeat_unit ? { every: r.repeat_every, unit: r.repeat_unit, until: dateOnly(r.repeat_until) } : null;

/** `from` moved on by n of the repeat's units (days, weeks, months or years). */
function unitsOn(from: Date, unit: WorkRepeat['unit'], n: number): Date {
  const d = new Date(from);
  if (unit === 'day' || unit === 'week') {
    d.setUTCDate(d.getUTCDate() + n * (unit === 'week' ? 7 : 1));
    return d;
  }
  // The same day of a later month, or that month's last day when it is shorter.
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + n * (unit === 'year' ? 12 : 1));
  d.setUTCDate(Math.min(day, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()));
  return d;
}

/** Rounds still to come after a repeating task that is open: up to its last day, or a year from now when it has none. */
export function roundsAfter(due: Date | null, repeat: WorkRepeat, now: Date): number {
  const year = unitsOn(now, 'year', 1);
  const last = repeat.until ? new Date(`${repeat.until}T23:59:59Z`) : null;
  const stop = last && last < year ? last : year;
  let first = nextDue(due, repeat, now);
  let n = 0;
  while (first <= stop && n < 400) (n++, (first = nextDue(first, repeat, first)));
  return n;
}

/** The next date on the rhythm after `now`. Counted from the last due date, so finishing early or late does not shift it. */
export function nextDue(due: Date | null, repeat: WorkRepeat, now: Date): Date {
  const from = due ?? now;
  const at = (n: number) => unitsOn(from, repeat.unit, n);
  // Whole rounds missed are skipped. A round is never longer than this many days, so the first guess is not past `now`.
  const longest = { day: 1, week: 7, month: 31, year: 366 }[repeat.unit] * repeat.every;
  let round = Math.max(1, Math.floor((now.getTime() - from.getTime()) / (longest * 24 * HOUR)));
  while (at(round * repeat.every) <= now) round++;
  return at(round * repeat.every);
}

/** Everything needed to open a piece of work (by a person, or by a form's submission). */
export interface NewWork {
  tenantId: string;
  projectId: string;
  type: string;
  title: string;
  description?: string;
  priority?: WorkPriority;
  assigneeId?: string | null;
  entityId?: string | null;
  dueAt?: Date | null;
  requesterId?: string | null;
  requesterName?: string | null;
  submissionId?: string | null;
  createdBy?: string | null;
  formId?: string | null;
  repeat?: WorkRepeat | null;
  source: 'manual' | 'form' | 'public' | 'schedule' | 'repeat';
}

/** Whether someone may be given work in a project: a member of it, or an administrator of the organisation. */
async function assignable(ctx: Pick<ServiceContext, 'db'>, tx: Tx, tenantId: string, projectId: string, userId: string): Promise<boolean> {
  const m = await tx.selectFrom('project_member').select('user_id').where('project_id', '=', projectId).where('user_id', '=', userId).executeTakeFirst();
  if (m) return true;
  const org = await ctx.db.selectFrom('membership').select('user_id').where('tenant_id', '=', tenantId).where('user_id', '=', userId).where('role', '=', 'org_admin').executeTakeFirst();
  return !!org;
}

/** Opens a piece of work: numbers it, sets its service deadlines, and records that it began. */
export async function insertWork(ctx: Pick<ServiceContext, 'db' | 'now'>, tx: Tx, w: NewWork): Promise<{ id: string; ref: string }> {
  const type = await taskTypeOf(tx, w, w.type);
  if (w.assigneeId && !(await assignable(ctx, tx, w.tenantId, w.projectId, w.assigneeId))) throw badRequest('That person is not part of this project');
  if (w.entityId) {
    const e = await tx.selectFrom('entity').select('id').where('id', '=', w.entityId).where((eb) => eb.or([eb('project_id', '=', w.projectId), eb('project_id', 'is', null)])).executeTakeFirst();
    if (!e) throw badRequest('That place or thing is not in this project');
  }
  const now = ctx.now();
  const n = await tx.updateTable('work_type').set({ next_number: sql`next_number + 1` }).where('id', '=', type.id).returning(sql<number>`next_number - 1`.as('number')).executeTakeFirstOrThrow();
  const priority = w.priority ?? 'normal';
  // The next round of a task is opened well before it is due: its due date is its only deadline.
  const { respondBy, resolveBy } = deadlines(w.source === 'repeat' ? {} : (type.sla as Sla), priority, now);
  const id = uuidv7();
  await tx
    .insertInto('work_item')
    .values({
      id,
      tenant_id: w.tenantId,
      project_id: w.projectId,
      type_id: type.id,
      number: n.number,
      title: w.title,
      description: w.description ?? '',
      state: firstOf(type.states, 'open').key,
      priority,
      assignee_id: w.assigneeId ?? null,
      requester_id: w.requesterId ?? null,
      requester_name: w.requesterName ?? null,
      entity_id: w.entityId ?? null,
      submission_id: w.submissionId ?? null,
      due_at: w.dueAt ?? null,
      form_id: w.formId ?? null,
      repeat_every: w.repeat?.every ?? null,
      repeat_unit: w.repeat?.unit ?? null,
      repeat_until: w.repeat?.until ?? null,
      respond_by: respondBy,
      resolve_by: resolveBy,
      source: w.source,
      created_by: w.createdBy ?? null,
      created_at: now,
      updated_at: now,
    })
    .execute();
  await tx.insertInto('work_event').values({ id: uuidv7(), tenant_id: w.tenantId, item_id: id, actor_id: w.createdBy ?? null, kind: 'created', data: JSON.stringify({ source: w.source, ...(w.assigneeId && { assignee: w.assigneeId }) }), created_at: now }).execute();
  return { id, ref: `${type.prefix}-${n.number}` };
}

/**
 * Adds the next round of a task that repeats, once it is finished. The repeat moves on to the new task, so finishing the
 * old one again (after reopening it) adds nothing more.
 */
async function addNext(ctx: Pick<ServiceContext, 'db' | 'now'>, tx: Tx, tenantId: string, id: string, actorId: string) {
  const t = await tx.selectFrom('work_item as i').innerJoin('work_type as t', 't.id', 'i.type_id').selectAll('i').select('t.key as type_key').where('i.id', '=', id).executeTakeFirstOrThrow();
  const repeat = repeatOf(t);
  if (!repeat) return;
  const now = ctx.now();
  const dueAt = nextDue(t.due_at, repeat, now);
  // Past its last day, it stops repeating.
  if (repeat.until && dateOnly(dueAt)! > repeat.until) {
    await tx.updateTable('work_item').set({ repeat_every: null, repeat_unit: null, repeat_until: null }).where('id', '=', id).execute();
    await tx.insertInto('work_event').values({ id: uuidv7(), tenant_id: tenantId, item_id: id, actor_id: actorId, kind: 'repeat_end', data: JSON.stringify({ until: repeat.until }), created_at: now }).execute();
    return;
  }
  // Whoever had it has the next one too, unless they have left the project.
  const assigneeId = t.assignee_id && (await assignable(ctx, tx, tenantId, t.project_id, t.assignee_id)) ? t.assignee_id : null;
  const next = await insertWork(ctx, tx, {
    tenantId,
    projectId: t.project_id,
    type: t.type_key,
    title: t.title,
    description: t.description,
    priority: t.priority,
    assigneeId,
    entityId: t.entity_id,
    dueAt,
    requesterId: t.requester_id,
    requesterName: t.requester_name,
    createdBy: t.created_by,
    formId: t.form_id,
    repeat,
    source: 'repeat',
  });
  await tx.updateTable('work_item').set({ repeat_every: null, repeat_unit: null, repeat_until: null }).where('id', '=', id).execute();
  await tx.insertInto('work_event').values({ id: uuidv7(), tenant_id: tenantId, item_id: id, actor_id: actorId, kind: 'repeat', data: JSON.stringify({ next: next.id, ref: next.ref }), created_at: now }).execute();
}

/** A task finished just now, and who asked for it. */
export interface Finished {
  id: string;
  ref: string;
  title: string;
  requester: string | null;
}

/** Tells whoever asked for a task that it is finished, unless they finished it themselves. */
export async function tellFinished(ctx: ServiceContext, tenantId: string, projectKey: string, done: Finished, actorId: string) {
  if (!done.requester || done.requester === actorId) return;
  const to = (await ctx.db.selectFrom('user_identity').select('email').where('id', '=', done.requester).executeTakeFirst())?.email;
  if (!to) return;
  const link = `${ctx.workspaceUrl}/o/${tenantId}/p/${projectKey}/work?item=${done.id}`;
  void ctx.email.send('work_update', tenantId, { to, subject: `${done.ref} is completed`, text: `${done.ref}: ${done.title} has been completed.\n\n${link}` }).catch(() => undefined);
}

/**
 * The task a submission answers, when it is one this person may finish with this form: theirs, nobody's yet, or any for
 * a manager. Anything else gives null and the answers are still kept, as they may come from a phone that was offline
 * while the task changed.
 */
export async function taskToAnswer(tx: Tx, a: ProjectAccess, actorId: string, taskId: string, formId: string) {
  if (!canWork(a)) return null;
  const t = await tx
    .selectFrom('work_item as i')
    .innerJoin('work_type as t', 't.id', 'i.type_id')
    .select(['i.id', 'i.number', 'i.title', 'i.state', 'i.assignee_id', 'i.created_by', 'i.requester_id', 'i.first_response_at', 't.key as type_key', 't.prefix', 't.states'])
    .where('i.id', '=', taskId)
    .where('i.project_id', '=', a.project.id)
    .where('i.form_id', '=', formId)
    .where('i.resolved_at', 'is', null)
    .$if(!!a.roots, (q) => q.where(sql<boolean>`(i.entity_id is null or exists (select 1 from entity e where e.id = i.entity_id and e.path <@ any(${a.roots}::ltree[])))`))
    .forUpdate('i')
    .executeTakeFirst();
  if (!t) return null;
  const mine = !t.assignee_id || [t.assignee_id, t.created_by, t.requester_id].includes(actorId);
  return mine || a.role === 'manager' ? t : null;
}

/** Finishes a task with what was sent for it. Nobody's task becomes the sender's. */
export async function finishWithSubmission(ctx: Pick<ServiceContext, 'db' | 'now'>, tx: Tx, tenantId: string, actorId: string, t: NonNullable<Awaited<ReturnType<typeof taskToAnswer>>>, submissionId: string): Promise<Finished> {
  const now = ctx.now();
  const to = firstOf(t.states, 'done').key;
  await tx
    .updateTable('work_item')
    .set({ state: to, result_submission_id: submissionId, resolved_at: now, updated_at: now, assignee_id: t.assignee_id ?? actorId, first_response_at: t.first_response_at ?? (actorId !== t.requester_id ? now : null) })
    .where('id', '=', t.id)
    .execute();
  await tx.insertInto('work_event').values({ id: uuidv7(), tenant_id: tenantId, item_id: t.id, actor_id: actorId, kind: 'form', data: JSON.stringify({ from: t.state, to, submission: submissionId }), created_at: now }).execute();
  await addNext(ctx, tx, tenantId, t.id, actorId);
  return { id: t.id, ref: `${t.prefix}-${t.number}`, title: t.title, requester: t.requester_id };
}

/** What a form's submission turns into, when the form asks for work: filled from the answers. */
export async function openWorkFromSubmission(
  ctx: Pick<ServiceContext, 'db' | 'now'>,
  tx: Tx,
  s: { tenantId: string; projectId: string; formName: string; work: FormWork; answers: Record<string, unknown>; submissionId: string; entityId: string | null; requesterId: string | null; requesterName: string | null; source: 'form' | 'public' },
): Promise<{ id: string; ref: string } | null> {
  if (!s.work.type) return null;
  const exists = await tx.selectFrom('work_type').select('id').where('project_id', '=', s.projectId).where('key', '=', s.work.type).executeTakeFirst();
  if (!exists) return null; // the type was removed: the submission is still kept
  const title = interpolate(s.work.title, s.answers).trim() || s.formName;
  const description = interpolate(s.work.description, s.answers).trim();
  const assignee = s.work.assigneeId && (await assignable(ctx, tx, s.tenantId, s.projectId, s.work.assigneeId)) ? s.work.assigneeId : null;
  return insertWork(ctx, tx, {
    tenantId: s.tenantId,
    projectId: s.projectId,
    type: s.work.type,
    title: title.slice(0, 200),
    description,
    priority: (WORK_PRIORITIES as readonly string[]).includes(String(s.answers[s.work.priorityFrom ?? ''] ?? '').toLowerCase()) ? (String(s.answers[s.work.priorityFrom!]).toLowerCase() as WorkPriority) : s.work.priority,
    assigneeId: assignee,
    entityId: s.entityId,
    dueAt: s.work.dueInHours ? new Date(ctx.now().getTime() + s.work.dueInHours * HOUR) : null,
    requesterId: s.requesterId,
    requesterName: s.requesterName,
    submissionId: s.submissionId,
    createdBy: s.requesterId,
    source: s.source,
  });
}

/** Tickets, tasks, visits and maintenance jobs: who has what, by when, and what has been said about it. */
export class WorkService {
  constructor(
    private readonly ctx: ServiceContext,
    private readonly projects: ProjectService,
  ) {}

  // ---------- types ----------

  async types(actor: Actor, tenantId: string, project: string): Promise<WorkTypeDto[]> {
    const a = await this.projects.access(actor, tenantId, project);
    return this.projects.cellTx(tenantId, async (tx) => {
      const types = await this.typesIn(tx, a.project.id);
      if (types.some((t) => t.builtIn)) return types;
      // Every project has the built-in type; one that lost it gets it back.
      await insertBuiltInType(tx, { tenantId, projectId: a.project.id });
      return this.typesIn(tx, a.project.id);
    });
  }

  private async typesIn(tx: Tx, projectId: string): Promise<WorkTypeDto[]> {
    const rows = await tx
      .selectFrom('work_type as t')
      .selectAll('t')
      .select((eb) => eb.selectFrom('work_item as i').select((e) => e.fn.countAll<string>().as('n')).whereRef('i.type_id', '=', 't.id').where('i.resolved_at', 'is', null).as('open'))
      .select((eb) => eb.selectFrom('work_item as i').select((e) => e.fn.countAll<string>().as('n')).whereRef('i.type_id', '=', 't.id').where('i.resolved_at', 'is not', null).as('closed'))
      .where('t.project_id', '=', projectId)
      .orderBy('t.built_in', 'desc')
      .orderBy('t.created_at')
      .execute();
    // Upcoming: every round still to do, the open tasks and the rounds their repeats will add after them.
    const now = this.ctx.now();
    const repeating = await tx
      .selectFrom('work_item')
      .select(['type_id', 'due_at', 'repeat_every', 'repeat_unit', 'repeat_until'])
      .where('project_id', '=', projectId)
      .where('resolved_at', 'is', null)
      .where('repeat_every', 'is not', null)
      .execute();
    const later = new Map<string, number>();
    for (const r of repeating) {
      const repeat = repeatOf(r);
      if (repeat) later.set(r.type_id, (later.get(r.type_id) ?? 0) + roundsAfter(r.due_at, repeat, now));
    }
    return rows.map((t) => ({
      id: t.id,
      key: t.key,
      name: t.name,
      description: t.description,
      icon: t.icon,
      color: t.color,
      prefix: t.prefix,
      states: t.states,
      sla: { respondHours: (t.sla as Sla).respondHours ?? {}, resolveHours: (t.sla as Sla).resolveHours ?? {} },
      builtIn: t.built_in,
      openCount: Number(t.open ?? 0),
      upcomingCount: Number(t.open ?? 0) + (later.get(t.id) ?? 0),
      closedCount: Number(t.closed ?? 0),
    }));
  }

  async saveType(actor: Actor, tenantId: string, project: string, input: z.output<typeof WorkTypeInput>, existingKey?: string): Promise<WorkTypeDto[]> {
    const a = await this.projects.access(actor, tenantId, project, 'manager');
    await this.projects.cellTx(tenantId, async (tx) => {
      if (!existingKey) {
        try {
          await tx.insertInto('work_type').values({ id: uuidv7(), tenant_id: tenantId, project_id: a.project.id, key: input.key, name: input.name, description: input.description, icon: input.icon, color: input.color, prefix: input.prefix, states: JSON.stringify(input.states), sla: JSON.stringify(input.sla) }).execute();
        } catch (e) {
          if ((e as { code?: string }).code === '23505') throw conflict(`There is already a type "${input.key}"`);
          throw e;
        }
        return;
      }
      const cur = await tx.selectFrom('work_type').select(['id', 'states', 'built_in']).where('project_id', '=', a.project.id).where('key', '=', existingKey).executeTakeFirst();
      if (!cur) throw notFound('Task type');
      if (cur.built_in) throw conflict('The built-in type cannot be changed');
      // A state still in use cannot be taken away.
      const kept = new Set(input.states.map((s) => s.key));
      const used = await tx.selectFrom('work_item').select('state').distinct().where('type_id', '=', cur.id).execute();
      const gone = used.map((u) => u.state).filter((s) => !kept.has(s));
      if (gone.length) throw badRequest(`Tasks are still in ${gone.join(', ')}. Move them first, then take that state away.`);
      // A status that now counts as finished, or no longer does, takes its tasks with it.
      const turned = (done: boolean) => input.states.filter((s) => (s.kind === 'done') === done && cur.states.some((c) => c.key === s.key && (c.kind === 'done') !== done)).map((s) => s.key);
      const [finished, reopened] = [turned(true), turned(false)];
      if (finished.length) await tx.updateTable('work_item').set({ resolved_at: this.ctx.now() }).where('type_id', '=', cur.id).where('state', 'in', finished).where('resolved_at', 'is', null).execute();
      if (reopened.length) await tx.updateTable('work_item').set({ resolved_at: null }).where('type_id', '=', cur.id).where('state', 'in', reopened).execute();
      await tx.updateTable('work_type').set({ name: input.name, description: input.description, icon: input.icon, color: input.color, prefix: input.prefix, states: JSON.stringify(input.states), sla: JSON.stringify(input.sla) }).where('id', '=', cur.id).execute();
    });
    await audit(this.ctx, actor.id, tenantId, 'work.type_saved', { project, type: input.key });
    return this.types(actor, tenantId, project);
  }

  async deleteType(actor: Actor, tenantId: string, project: string, key: string): Promise<WorkTypeDto[]> {
    const a = await this.projects.access(actor, tenantId, project, 'manager');
    await this.projects.cellTx(tenantId, async (tx) => {
      const t = await tx.selectFrom('work_type').select(['id', 'built_in']).where('project_id', '=', a.project.id).where('key', '=', key).executeTakeFirst();
      if (!t) throw notFound('Task type');
      if (t.built_in) throw conflict('This type comes with the project and cannot be deleted.');
      const n = await tx.selectFrom('work_item').select((e) => e.fn.countAll<string>().as('n')).where('type_id', '=', t.id).executeTakeFirstOrThrow();
      if (Number(n.n) > 0) throw conflict('This type still has tasks. Delete or move them first.');
      await tx.deleteFrom('work_type').where('id', '=', t.id).execute();
    });
    return this.types(actor, tenantId, project);
  }

  // ---------- reading ----------

  private base(tx: Tx) {
    return tx
      .selectFrom('work_item as i')
      .innerJoin('work_type as t', 't.id', 'i.type_id')
      .leftJoin('entity as e', 'e.id', 'i.entity_id')
      .leftJoin('entity_type as et', 'et.id', 'e.type_id')
      .leftJoin('form as f', (j) => j.onRef('f.id', '=', 'i.form_id').on('f.archived_at', 'is', null))
      .leftJoin('entity_type as fs', 'fs.id', 'f.subject_type_id')
      .select([
        'i.repeat_every', 'i.repeat_unit', 'i.repeat_until',
        'i.id', 'i.number', 'i.title', 'i.description', 'i.state', 'i.priority', 'i.assignee_id', 'i.requester_id', 'i.requester_name', 'i.entity_id', 'i.submission_id', 'i.result_submission_id',
        'i.due_at', 'i.respond_by', 'i.resolve_by', 'i.first_response_at', 'i.resolved_at', 'i.source', 'i.created_at', 'i.updated_at', 'i.project_id',
        't.key as type_key', 't.name as type_name', 't.icon as type_icon', 't.color as type_color', 't.prefix', 't.states',
        'e.code as entity_code', 'e.name as entity_name', 'et.key as entity_type', 'f.key as form_key', 'f.name as form_name', 'fs.key as form_subject',
        (eb) => eb.selectFrom('work_event as v').select((x) => x.fn.countAll<string>().as('n')).whereRef('v.item_id', '=', 'i.id').where('v.kind', '=', 'comment').as('comments'),
      ]);
  }

  private async names(ids: (string | null)[]): Promise<Map<string, string>> {
    const set = [...new Set(ids.filter((x): x is string => !!x))];
    if (!set.length) return new Map();
    const rows = await this.ctx.db.selectFrom('user_identity').select(['id', 'display_name', 'email']).where('id', 'in', set).execute();
    return new Map(rows.map((r) => [r.id, r.display_name || r.email || 'Someone']));
  }

  private dto(r: Awaited<ReturnType<ReturnType<WorkService['base']>['execute']>>[number], names: Map<string, string>): WorkItemDto {
    const now = this.ctx.now();
    const kind = kindOf(r.states, r.state);
    const open = kind !== 'done';
    const state = r.states.find((s) => s.key === r.state);
    return {
      id: r.id,
      number: r.number,
      ref: `${r.prefix}-${r.number}`,
      type: { key: r.type_key, name: r.type_name, icon: r.type_icon, color: r.type_color },
      title: r.title,
      description: r.description,
      state: { key: r.state, label: state?.label ?? r.state, kind, ...(state?.icon && { icon: state.icon }), ...(state?.color && { color: state.color }) },
      priority: r.priority,
      assignee: r.assignee_id ? { id: r.assignee_id, name: names.get(r.assignee_id) ?? 'Someone' } : null,
      requester: { id: r.requester_id, name: r.requester_id ? (names.get(r.requester_id) ?? r.requester_name) : r.requester_name },
      entity: r.entity_id ? { id: r.entity_id, code: r.entity_code!, name: r.entity_name!, type: r.entity_type! } : null,
      submissionId: r.submission_id,
      form: r.form_key ? { key: r.form_key, name: r.form_name!, subjectType: r.form_subject } : null,
      resultSubmissionId: r.result_submission_id,
      repeat: repeatOf(r),
      dueAt: isoOrNull(r.due_at),
      respondBy: isoOrNull(r.respond_by),
      resolveBy: isoOrNull(r.resolve_by),
      firstResponseAt: isoOrNull(r.first_response_at),
      resolvedAt: isoOrNull(r.resolved_at),
      overdue: open && !!r.due_at && r.due_at < now,
      breached: open && ((!!r.resolve_by && r.resolve_by < now) || (!r.first_response_at && !!r.respond_by && r.respond_by < now)),
      source: r.source,
      createdAt: iso(r.created_at),
      updatedAt: iso(r.updated_at),
      commentCount: Number(r.comments ?? 0),
    };
  }

  async list(actor: Actor, tenantId: string, project: string, query: z.output<typeof WorkQuery>): Promise<WorkPageDto> {
    const a = await this.projects.access(actor, tenantId, project);
    if (!canWork(a)) throw forbidden('You are not part of this project.');
    const now = this.ctx.now();
    return this.projects.cellTx(tenantId, async (tx) => {
      let qb = this.base(tx).where('i.project_id', '=', a.project.id);
      let count = tx.selectFrom('work_item as i').innerJoin('work_type as t', 't.id', 'i.type_id').leftJoin('entity as e', 'e.id', 'i.entity_id').select((e) => e.fn.countAll<string>().as('n')).where('i.project_id', '=', a.project.id);
      const apply = (cond: ReturnType<typeof sql<boolean>>) => {
        qb = qb.where(cond);
        count = count.where(cond);
      };
      // Members limited to part of the project see work about that part, and work about nothing in particular.
      if (a.roots) apply(sql<boolean>`(i.entity_id is null or e.path <@ any(${a.roots}::ltree[]))`);
      const many = (v: string) => v.split(',');
      if (query.type) apply(sql<boolean>`t.key = any(${many(query.type)}::text[])`);
      if (query.state === 'open') apply(sql<boolean>`i.resolved_at is null`);
      else if (query.state === 'done') apply(sql<boolean>`i.resolved_at is not null`);
      else if (query.state) apply(sql<boolean>`i.state = ${query.state}`);
      if (query.stage) apply(sql<boolean>`i.state = any(${many(query.stage)}::text[])`);
      if (query.assignee) {
        const who = many(query.assignee);
        const ids = who.filter((x) => x !== 'none').map((x) => (x === 'me' ? actor.id : x));
        apply(sql<boolean>`(i.assignee_id = any(${ids}::uuid[]) or (${who.includes('none')}::boolean and i.assignee_id is null))`);
      }
      if (query.requester === 'me') apply(sql<boolean>`i.requester_id = ${actor.id}`);
      if (query.entityId) apply(sql<boolean>`i.entity_id = ${query.entityId}`);
      if (query.priority) apply(sql<boolean>`i.priority = any(${many(query.priority)}::text[])`);
      if (query.q) apply(sql<boolean>`(i.title ilike ${`%${query.q.replace(/[%_]/g, '\\$&')}%`} or (t.prefix || '-' || i.number::text) ilike ${`${query.q.replace(/[%_]/g, '\\$&')}%`})`);
      if (query.repeats) apply(sql<boolean>`i.repeat_every is not null`);
      if (query.overdue) apply(sql<boolean>`(i.resolved_at is null and i.due_at < ${now})`);
      const order = { updated: sql`i.updated_at desc`, created: sql`i.created_at desc`, due: sql`i.due_at asc nulls last, i.updated_at desc`, priority: sql`array_position(array['urgent','high','normal','low'], i.priority), i.updated_at desc` }[query.sort];
      const rows = await qb.orderBy(order).limit(query.pageSize).offset((query.page - 1) * query.pageSize).execute();
      const total = Number((await count.executeTakeFirstOrThrow()).n);
      const names = await this.names(rows.flatMap((r) => [r.assignee_id, r.requester_id]));
      return { items: rows.map((r) => this.dto(r, names)), total, page: query.page, pageSize: query.pageSize };
    });
  }

  async get(actor: Actor, tenantId: string, project: string, id: string): Promise<WorkDetailDto> {
    const a = await this.projects.access(actor, tenantId, project);
    if (!canWork(a)) throw forbidden('You are not part of this project.');
    return this.projects.cellTx(tenantId, async (tx) => {
      const r = await this.base(tx).where('i.id', '=', id).where('i.project_id', '=', a.project.id).executeTakeFirst();
      if (!r) throw notFound('Task');
      const events = await tx.selectFrom('work_event').selectAll().where('item_id', '=', id).orderBy('created_at').execute();
      const names = await this.names([r.assignee_id, r.requester_id, ...events.flatMap((e) => [e.actor_id, ...Object.values(e.reactions ?? {}).flat()])]);
      const ev: WorkEventDto[] = events.map((e) => ({
        id: e.id,
        kind: e.kind,
        actor: e.actor_id ? { id: e.actor_id, name: names.get(e.actor_id) ?? 'Someone' } : null,
        body: e.body,
        internal: e.internal,
        data: e.data,
        parentId: e.parent_id,
        attachments: e.attachments ?? [],
        reactions: Object.entries(e.reactions ?? {})
          .filter(([, who]) => who.length)
          .map(([emoji, who]) => ({ emoji, names: who.map((u) => names.get(u) ?? 'Someone'), mine: who.includes(actor.id) })),
        editedAt: isoOrNull(e.edited_at),
        createdAt: iso(e.created_at),
      }));
      // The tasks it is linked to, described as the list describes them.
      const links = await tx.selectFrom('work_link').select(['id', 'blocker_id', 'blocked_id']).where((eb) => eb.or([eb('blocker_id', '=', id), eb('blocked_id', '=', id)])).orderBy('created_at').execute();
      const others = links.length ? await this.base(tx).where('i.id', 'in', links.map((l) => (l.blocker_id === id ? l.blocked_id : l.blocker_id))).execute() : [];
      const byId = new Map(others.map((o) => [o.id, this.dto(o, names)]));
      const line = (linkId: string, otherId: string) => {
        const o = byId.get(otherId);
        return o ? [{ linkId, id: o.id, ref: o.ref, title: o.title, state: o.state, priority: o.priority }] : [];
      };
      return {
        ...this.dto(r, names),
        events: ev,
        links: {
          blocks: links.filter((l) => l.blocker_id === id).flatMap((l) => line(l.id, l.blocked_id)),
          blockedBy: links.filter((l) => l.blocked_id === id).flatMap((l) => line(l.id, l.blocker_id)),
        },
      };
    });
  }

  /** What is waiting on the caller, from every project. */
  async mine(actor: Actor, tenantId: string): Promise<WorkMineDto> {
    if (!(await workspacePolicy(this.ctx, actor, tenantId))) throw forbidden('You are not a member of this organisation.');
    return this.projects.cellTx(tenantId, async (tx) => {
      const rows = await this.base(tx)
        .innerJoin('project as p', 'p.id', 'i.project_id')
        .select(['p.key as project_key', 'p.name as project_name', 'p.color as project_color'])
        .where('i.assignee_id', '=', actor.id)
        .where('i.resolved_at', 'is', null)
        .where('p.archived_at', 'is', null)
        .orderBy(sql`i.due_at asc nulls last`)
        .orderBy('i.updated_at', 'desc')
        .limit(200)
        .execute();
      const names = await this.names(rows.flatMap((r) => [r.assignee_id, r.requester_id]));
      return rows.map((r) => ({ ...this.dto(r, names), project: { key: r.project_key, name: r.project_name, color: r.project_color } }));
    });
  }

  // ---------- changing ----------

  private notify(tenantId: string, projectKey: string, to: string | null, subject: string, text: string, itemId: string) {
    if (!to) return;
    const link = `${this.ctx.workspaceUrl}/o/${tenantId}/p/${projectKey}/work?item=${itemId}`;
    void this.ctx.email.send('work_update', tenantId, { to, subject, text: `${text}\n\n${link}` }).catch(() => undefined);
  }

  private async emailOf(userId: string | null): Promise<string | null> {
    if (!userId) return null;
    return (await this.ctx.db.selectFrom('user_identity').select('email').where('id', '=', userId).executeTakeFirst())?.email ?? null;
  }

  async create(actor: Actor, tenantId: string, project: string, input: z.output<typeof WorkItemInput>): Promise<WorkDetailDto> {
    const a = await this.projects.access(actor, tenantId, project);
    if (!canWork(a)) throw forbidden('You are not part of this project.');
    if (input.assigneeId && input.assigneeId !== actor.id && a.role !== 'manager') throw forbidden('Only a project manager can give tasks to someone else.');
    const made = await this.projects.cellTx(tenantId, async (tx) => {
      // A form submission task is done by sending a form, so it needs one.
      if ((await taskTypeOf(tx, { tenantId, projectId: a.project.id }, input.type)).built_in && !input.form) throw badRequest('Pick the form that completes this task.');
      return insertWork(this.ctx, tx, { tenantId, projectId: a.project.id, type: input.type, title: input.title, description: input.description, priority: input.priority, assigneeId: input.assigneeId, entityId: input.entityId, dueAt: input.dueAt ? new Date(input.dueAt) : null, requesterId: actor.id, createdBy: actor.id, formId: await taskFormId(tx, a.project.id, input.form), repeat: input.repeat, source: 'manual' });
    });
    if (input.assigneeId && input.assigneeId !== actor.id) this.notify(tenantId, a.project.key, await this.emailOf(input.assigneeId), `${made.ref}: ${input.title}`, `${actor.email ?? 'Someone'} gave you ${made.ref}: ${input.title}`, made.id);
    return this.get(actor, tenantId, project, made.id);
  }

  async update(actor: Actor, tenantId: string, project: string, id: string, patch: z.output<typeof WorkItemUpdate>): Promise<WorkDetailDto> {
    const a = await this.projects.access(actor, tenantId, project);
    if (!canWork(a)) throw forbidden('You are not part of this project.');
    const now = this.ctx.now();
    let assignedTo: string | null = null;
    let finished: Finished | null = null;
    await this.projects.cellTx(tenantId, async (tx) => {
      const cur = await tx.selectFrom('work_item as i').innerJoin('work_type as t', 't.id', 'i.type_id').selectAll('i').select(['t.states', 't.sla', 't.prefix', 't.built_in']).where('i.id', '=', id).where('i.project_id', '=', a.project.id).forUpdate('i').executeTakeFirst();
      if (!cur) throw notFound('Task');
      const mine = cur.assignee_id === actor.id || cur.created_by === actor.id || cur.requester_id === actor.id;
      // Anyone in the project can take a task nobody has.
      const taking = !cur.assignee_id && patch.assigneeId === actor.id;
      if (a.role !== 'manager' && !mine && !taking) throw forbidden('Only a project manager, or whoever it is assigned to or was asked by, can change it.');
      if (patch.assigneeId && patch.assigneeId !== actor.id && a.role !== 'manager') throw forbidden('Only a project manager can give tasks to someone else.');
      const set: Record<string, unknown> = { updated_at: now };
      const events: { kind: string; body?: string; data?: Record<string, unknown> }[] = [];
      if (patch.title !== undefined && patch.title !== cur.title) (set.title = patch.title), events.push({ kind: 'edited', data: { field: 'title', from: cur.title, to: patch.title } });
      if (patch.description !== undefined && patch.description !== cur.description) (set.description = patch.description), events.push({ kind: 'edited', data: { field: 'description' } });
      if (patch.entityId !== undefined && patch.entityId !== cur.entity_id) {
        if (patch.entityId) {
          const e = await tx.selectFrom('entity').select('id').where('id', '=', patch.entityId).where((eb) => eb.or([eb('project_id', '=', a.project.id), eb('project_id', 'is', null)])).executeTakeFirst();
          if (!e) throw badRequest('That place or thing is not in this project');
        }
        set.entity_id = patch.entityId;
        events.push({ kind: 'edited', data: { field: 'entity', to: patch.entityId } });
      }
      if (patch.dueAt !== undefined && (patch.dueAt ? new Date(patch.dueAt).getTime() : null) !== (cur.due_at?.getTime() ?? null)) (set.due_at = patch.dueAt ? new Date(patch.dueAt) : null), events.push({ kind: 'due', data: { from: isoOrNull(cur.due_at), to: patch.dueAt } });
      if (patch.form !== undefined) {
        if (cur.built_in && cur.form_id && !patch.form) throw badRequest('A form submission task keeps its form.');
        const formId = await taskFormId(tx, a.project.id, patch.form);
        if (formId !== cur.form_id) (set.form_id = formId), events.push({ kind: 'edited', data: { field: 'form', to: patch.form } });
      }
      if (patch.repeat !== undefined && (patch.repeat?.every !== repeatOf(cur)?.every || patch.repeat?.unit !== repeatOf(cur)?.unit || (patch.repeat?.until ?? null) !== (repeatOf(cur)?.until ?? null))) {
        set.repeat_every = patch.repeat?.every ?? null;
        set.repeat_unit = patch.repeat?.unit ?? null;
        set.repeat_until = patch.repeat?.until ?? null;
        events.push({ kind: 'edited', data: { field: 'repeat', to: patch.repeat } });
      }
      if (patch.priority && patch.priority !== cur.priority) {
        set.priority = patch.priority;
        // The deadlines follow the priority, counted from when it was opened.
        const d = deadlines(cur.source === 'repeat' ? {} : (cur.sla as Sla), patch.priority, cur.created_at);
        set.respond_by = d.respondBy;
        set.resolve_by = d.resolveBy;
        events.push({ kind: 'priority', data: { from: cur.priority, to: patch.priority } });
      }
      if (patch.assigneeId !== undefined && patch.assigneeId !== cur.assignee_id) {
        if (patch.assigneeId && !(await assignable(this.ctx, tx, tenantId, a.project.id, patch.assigneeId))) throw badRequest('That person is not part of this project');
        set.assignee_id = patch.assigneeId;
        events.push({ kind: 'assign', data: { from: cur.assignee_id, to: patch.assigneeId } });
        if (patch.assigneeId && patch.assigneeId !== actor.id) assignedTo = patch.assigneeId;
      }
      if (patch.state && patch.state !== cur.state) {
        if (!cur.states.some((s) => s.key === patch.state)) throw badRequest(`"${patch.state}" is not a state of this type`);
        // A task with a form is completed by sending it; it can still be cancelled.
        if (cur.form_id && kindOf(cur.states, patch.state) === 'done' && patch.state !== 'cancelled') throw badRequest('This task is completed by sending its form.');
        const from = kindOf(cur.states, cur.state);
        const to = kindOf(cur.states, patch.state);
        set.state = patch.state;
        if (to === 'done' && from !== 'done') set.resolved_at = now;
        if (to !== 'done' && from === 'done') set.resolved_at = null;
        // Taking it up counts as the first answer.
        if (!cur.first_response_at && from === 'open' && to !== 'open' && actor.id !== cur.requester_id) set.first_response_at = now;
        events.push({ kind: 'state', data: { from: cur.state, to: patch.state } });
        if (to === 'done' && from !== 'done') finished = { id, requester: cur.requester_id, ref: `${cur.prefix}-${cur.number}`, title: cur.title };
      }
      if (events.length) {
        await tx.updateTable('work_item').set(set as never).where('id', '=', id).execute();
        await tx.insertInto('work_event').values(events.map((e) => ({ id: uuidv7(), tenant_id: tenantId, item_id: id, actor_id: actor.id, kind: e.kind, body: e.body ?? '', data: JSON.stringify(e.data ?? {}), created_at: now }))).execute();
      }
      if (finished) await addNext(this.ctx, tx, tenantId, id, actor.id);
    });
    const detail = await this.get(actor, tenantId, project, id);
    if (assignedTo) this.notify(tenantId, a.project.key, await this.emailOf(assignedTo), `${detail.ref}: ${detail.title}`, `${actor.email ?? 'Someone'} gave you ${detail.ref}: ${detail.title}`, id);
    const done = finished as Finished | null;
    if (done) await tellFinished(this.ctx, tenantId, a.project.key, done, actor.id);
    return detail;
  }

  async comment(actor: Actor, tenantId: string, project: string, id: string, input: z.output<typeof WorkComment>): Promise<WorkDetailDto> {
    const a = await this.projects.access(actor, tenantId, project);
    if (!canWork(a)) throw forbidden('You are not part of this project.');
    const now = this.ctx.now();
    let tell: string | null = null;
    let ref = '';
    await this.projects.cellTx(tenantId, async (tx) => {
      const cur = await tx.selectFrom('work_item as i').innerJoin('work_type as t', 't.id', 'i.type_id').select(['i.id', 'i.requester_id', 'i.assignee_id', 'i.title', 'i.first_response_at', 't.prefix', 'i.number']).where('i.id', '=', id).where('i.project_id', '=', a.project.id).executeTakeFirst();
      if (!cur) throw notFound('Task');
      // An answer goes under a comment of this task (not under another answer), and is seen by whoever sees that comment.
      if (input.parentId) {
        const parent = await tx.selectFrom('work_event').select(['internal', 'parent_id', 'kind']).where('id', '=', input.parentId).where('item_id', '=', id).executeTakeFirst();
        if (!parent || parent.kind !== 'comment' || parent.parent_id) throw badRequest('That comment cannot be answered.');
        input = { ...input, internal: parent.internal };
      }
      const files = input.attachments.length
        ? await tx.selectFrom('work_file').select(['id', 'name', 'content_type', 'size']).where('id', 'in', input.attachments).where('item_id', 'is', null).where('created_by', '=', actor.id).execute()
        : [];
      if (files.length !== new Set(input.attachments).size) throw badRequest('One of the files was not found. Attach it again.');
      if (files.length) await tx.updateTable('work_file').set({ item_id: id }).where('id', 'in', input.attachments).execute();
      await tx
        .insertInto('work_event')
        .values({
          id: uuidv7(),
          tenant_id: tenantId,
          item_id: id,
          actor_id: actor.id,
          kind: 'comment',
          body: input.body,
          internal: input.internal,
          parent_id: input.parentId,
          attachments: JSON.stringify(files.map((f) => ({ id: f.id, name: f.name, contentType: f.content_type, size: f.size }))),
          created_at: now,
        })
        .execute();
      // The first reply from anyone but the person who asked counts as answering.
      const answers = !input.internal && actor.id !== cur.requester_id && !cur.first_response_at;
      await tx.updateTable('work_item').set({ updated_at: now, ...(answers && { first_response_at: now }) }).where('id', '=', id).execute();
      ref = `${cur.prefix}-${cur.number}`;
      // Tell the other side: the assignee hears from the requester, the requester hears from the team.
      const other = actor.id === cur.assignee_id ? (input.internal ? null : cur.requester_id) : cur.assignee_id;
      if (other && other !== actor.id) tell = other;
    });
    const detail = await this.get(actor, tenantId, project, id);
    if (tell) this.notify(tenantId, a.project.key, await this.emailOf(tell), `New comment on ${ref}`, `${actor.email ?? 'Someone'} wrote on ${ref}: ${detail.title}\n\n${input.body}`, id);
    return detail;
  }

  /** Links two tasks of the project: one has to be done before the other. */
  async link(actor: Actor, tenantId: string, project: string, id: string, input: WorkLinkInput): Promise<WorkDetailDto> {
    const a = await this.projects.access(actor, tenantId, project);
    if (!canWork(a)) throw forbidden('You are not part of this project.');
    if (input.taskId === id) throw badRequest('A task cannot block itself.');
    const [blocker, blocked] = input.kind === 'blocks' ? [id, input.taskId] : [input.taskId, id];
    await this.projects.cellTx(tenantId, async (tx) => {
      const both = await tx.selectFrom('work_item as i').innerJoin('work_type as t', 't.id', 'i.type_id').select(['i.id', 't.prefix', 'i.number']).where('i.id', 'in', [id, input.taskId]).where('i.project_id', '=', a.project.id).execute();
      if (both.length !== 2) throw notFound('Task');
      const there = await tx.selectFrom('work_link').select('id').where((eb) => eb.or([eb.and([eb('blocker_id', '=', blocker), eb('blocked_id', '=', blocked)]), eb.and([eb('blocker_id', '=', blocked), eb('blocked_id', '=', blocker)])])).executeTakeFirst();
      if (there) throw conflict('These tasks are already linked.');
      const now = this.ctx.now();
      await tx.insertInto('work_link').values({ id: uuidv7(), tenant_id: tenantId, blocker_id: blocker, blocked_id: blocked, created_by: actor.id, created_at: now }).execute();
      const refOf = (x: string) => {
        const t = both.find((b) => b.id === x)!;
        return `${t.prefix}-${t.number}`;
      };
      // Each task's activity says what happened, from its side.
      await tx
        .insertInto('work_event')
        .values([
          { id: uuidv7(), tenant_id: tenantId, item_id: blocker, actor_id: actor.id, kind: 'link', data: JSON.stringify({ blocks: refOf(blocked) }), created_at: now },
          { id: uuidv7(), tenant_id: tenantId, item_id: blocked, actor_id: actor.id, kind: 'link', data: JSON.stringify({ blockedBy: refOf(blocker) }), created_at: now },
        ])
        .execute();
    });
    return this.get(actor, tenantId, project, id);
  }

  async unlink(actor: Actor, tenantId: string, project: string, id: string, linkId: string): Promise<WorkDetailDto> {
    const a = await this.projects.access(actor, tenantId, project);
    if (!canWork(a)) throw forbidden('You are not part of this project.');
    await this.projects.cellTx(tenantId, async (tx) => {
      const l = await tx
        .selectFrom('work_link as l')
        .innerJoin('work_item as b', 'b.id', 'l.blocker_id')
        .innerJoin('work_type as bt', 'bt.id', 'b.type_id')
        .innerJoin('work_item as d', 'd.id', 'l.blocked_id')
        .innerJoin('work_type as dt', 'dt.id', 'd.type_id')
        .select(['l.blocker_id', 'l.blocked_id', 'b.project_id', 'bt.prefix as b_prefix', 'b.number as b_number', 'dt.prefix as d_prefix', 'd.number as d_number'])
        .where('l.id', '=', linkId)
        .executeTakeFirst();
      if (!l || l.project_id !== a.project.id || (l.blocker_id !== id && l.blocked_id !== id)) throw notFound('Link');
      await tx.deleteFrom('work_link').where('id', '=', linkId).execute();
      const now = this.ctx.now();
      await tx
        .insertInto('work_event')
        .values([
          { id: uuidv7(), tenant_id: tenantId, item_id: l.blocker_id, actor_id: actor.id, kind: 'unlink', data: JSON.stringify({ blocks: `${l.d_prefix}-${l.d_number}` }), created_at: now },
          { id: uuidv7(), tenant_id: tenantId, item_id: l.blocked_id, actor_id: actor.id, kind: 'unlink', data: JSON.stringify({ blockedBy: `${l.b_prefix}-${l.b_number}` }), created_at: now },
        ])
        .execute();
    });
    return this.get(actor, tenantId, project, id);
  }

  /** A comment, reworded by whoever wrote it. */
  async editComment(actor: Actor, tenantId: string, project: string, id: string, eventId: string, body: string): Promise<WorkDetailDto> {
    const a = await this.projects.access(actor, tenantId, project);
    if (!canWork(a)) throw forbidden('You are not part of this project.');
    await this.projects.cellTx(tenantId, async (tx) => {
      const e = await tx.selectFrom('work_event as e').innerJoin('work_item as i', 'i.id', 'e.item_id').select(['e.actor_id', 'e.kind']).where('e.id', '=', eventId).where('e.item_id', '=', id).where('i.project_id', '=', a.project.id).executeTakeFirst();
      if (!e || e.kind !== 'comment') throw notFound('Comment');
      if (e.actor_id !== actor.id) throw forbidden('Only whoever wrote a comment can change it.');
      await tx.updateTable('work_event').set({ body, edited_at: this.ctx.now() }).where('id', '=', eventId).execute();
    });
    return this.get(actor, tenantId, project, id);
  }

  /** Adds or takes off the caller's reaction to a comment. */
  async react(actor: Actor, tenantId: string, project: string, id: string, eventId: string, emoji: string, on: boolean): Promise<WorkDetailDto> {
    const a = await this.projects.access(actor, tenantId, project);
    if (!canWork(a)) throw forbidden('You are not part of this project.');
    await this.projects.cellTx(tenantId, async (tx) => {
      const e = await tx.selectFrom('work_event as e').innerJoin('work_item as i', 'i.id', 'e.item_id').select(['e.reactions', 'e.kind']).where('e.id', '=', eventId).where('e.item_id', '=', id).where('i.project_id', '=', a.project.id).forUpdate().executeTakeFirst();
      if (!e || e.kind !== 'comment') throw notFound('Comment');
      const all = { ...(e.reactions ?? {}) };
      const who = (all[emoji] ?? []).filter((u) => u !== actor.id);
      if (on) who.push(actor.id);
      if (who.length) all[emoji] = who;
      else delete all[emoji];
      if (Object.keys(all).length > 20) throw badRequest('That comment has enough reactions.');
      await tx.updateTable('work_event').set({ reactions: JSON.stringify(all) }).where('id', '=', eventId).execute();
    });
    return this.get(actor, tenantId, project, id);
  }

  /** A file for a comment, kept until the comment is sent. */
  async uploadFile(actor: Actor, tenantId: string, project: string, file: { name: string; contentType: string; content: Buffer }): Promise<WorkFileDto> {
    const a = await this.projects.access(actor, tenantId, project);
    if (!canWork(a)) throw forbidden('You are not part of this project.');
    if (!ATTACHMENT_TYPES.test(file.contentType)) throw badRequest('Only pictures (JPEG, PNG, WebP, GIF), PDF, Word, Excel, PowerPoint, CSV or text files can be attached');
    if (!file.content.length) throw badRequest('That file is empty');
    if (file.content.length > WORK_FILE_MAX_BYTES) throw badRequest(`Files are limited to ${WORK_FILE_MAX_BYTES / 1024 / 1024} MB`);
    const id = uuidv7();
    const name = [...file.name].filter((ch) => ch >= ' ' && ch !== '/' && ch !== '\\').join('').slice(0, 200) || 'file';
    await this.projects.cellTx(tenantId, (tx) => tx.insertInto('work_file').values({ id, tenant_id: tenantId, created_by: actor.id, name, content_type: file.contentType, size: file.content.length, content: file.content }).execute());
    return { id, name, contentType: file.contentType, size: file.content.length };
  }

  /** A file sent with a comment on a task of this project; or one the caller has just uploaded. */
  async file(actor: Actor, tenantId: string, project: string, fileId: string): Promise<{ name: string; contentType: string; content: Buffer }> {
    const a = await this.projects.access(actor, tenantId, project);
    if (!canWork(a)) throw forbidden('You are not part of this project.');
    return this.projects.cellTx(tenantId, async (tx) => {
      const f = await tx
        .selectFrom('work_file as f')
        .leftJoin('work_item as i', 'i.id', 'f.item_id')
        .select(['f.name', 'f.content_type', 'f.content', 'f.item_id', 'f.created_by', 'i.project_id'])
        .where('f.id', '=', fileId)
        .executeTakeFirst();
      if (!f || (f.item_id ? f.project_id !== a.project.id : f.created_by !== actor.id)) throw notFound('File');
      return { name: f.name, contentType: f.content_type, content: f.content };
    });
  }
}

export { DEFAULT_WORK_STATES };
