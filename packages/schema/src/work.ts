import { z } from 'zod';
import { Key } from './common.js';

// ---------------------------------------------------------------- work: tickets, tasks, visits, maintenance

export const WORK_PRIORITIES = ['low', 'normal', 'high', 'urgent'] as const;
export const WorkPriority = z.enum(WORK_PRIORITIES);
export type WorkPriority = z.infer<typeof WorkPriority>;
export const WORK_PRIORITY_LABEL: Record<WorkPriority, string> = { low: 'Low', normal: 'Normal', high: 'High', urgent: 'Urgent' };

/** Where a state sits in a piece of work's life: waiting to be picked up, being worked on, or finished. */
export const WORK_STATE_KINDS = ['open', 'active', 'done'] as const;
export const WorkState = z.object({
  key: Key,
  label: z.string().trim().min(1).max(40),
  kind: z.enum(WORK_STATE_KINDS),
  /** The mark drawn for it (a ring, a part-filled circle, a tick…); left out, it follows from the kind. */
  icon: z.string().trim().min(1).max(40).optional(),
  /** The colour of that mark; left out, the usual one for it. */
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
});
export type WorkState = z.infer<typeof WorkState>;
export const DEFAULT_WORK_STATES: WorkState[] = [
  { key: 'new', label: 'New', kind: 'open' },
  { key: 'in_progress', label: 'In progress', kind: 'active' },
  { key: 'waiting', label: 'Waiting', kind: 'active' },
  { key: 'resolved', label: 'Completed', kind: 'done' },
  { key: 'closed', label: 'Closed', kind: 'done' },
];

/** The type every project starts with, so that tasks can be added without setting anything up. */
export const BUILT_IN_WORK_TYPE = {
  key: 'task',
  name: 'Form Submission',
  description: 'Task to track form submission',
  icon: 'list-checks',
  color: '#0f62fe',
  prefix: 'TSK',
  states: [
    { key: 'new', label: 'To do', kind: 'open' },
    { key: 'done', label: 'Completed', kind: 'done' },
    // Finished without being done; a repeating task still moves on to its next round.
    { key: 'cancelled', label: 'Cancelled', kind: 'done', icon: 'cross' },
  ] satisfies WorkState[],
};

/** How often a task comes round again: finishing it adds the next one. */
export const WORK_REPEAT_UNITS = ['day', 'week', 'month', 'year'] as const;
export const WorkRepeat = z.object({
  every: z.number().int().min(1).max(365),
  unit: z.enum(WORK_REPEAT_UNITS),
  /** The last day a round may fall on; none repeats for good. */
  until: z.iso.date().nullable().optional(),
});
export type WorkRepeat = z.infer<typeof WorkRepeat>;

/** How long, in hours, a type allows for a first reply and for finishing, for each priority. A priority left out has no deadline. */
const Hours = z.partialRecord(WorkPriority, z.number().min(0.25).max(24 * 365));
export const WorkSla = z.object({ respondHours: Hours.default({}), resolveHours: Hours.default({}) });
export type WorkSla = z.infer<typeof WorkSla>;

export const WorkTypeInput = z.object({
  key: Key,
  name: z.string().trim().min(1).max(60),
  description: z.string().trim().max(300).default(''),
  icon: z.string().trim().max(40).default('list-checks'),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#0f62fe'),
  /** The letters before the number: TKT-12. */
  prefix: z.string().trim().toUpperCase().regex(/^[A-Z][A-Z0-9]{0,5}$/, 'One to six letters or digits, starting with a letter').default('W'),
  states: z
    .array(WorkState)
    .min(2)
    .max(10)
    .default(DEFAULT_WORK_STATES)
    .superRefine((states, ctx) => {
      if (new Set(states.map((s) => s.key)).size !== states.length) ctx.addIssue({ code: 'custom', message: 'Two states share a key' });
      if (!states.some((s) => s.kind === 'open')) ctx.addIssue({ code: 'custom', message: 'Needs a state for new tasks (kind "open")' });
      if (!states.some((s) => s.kind === 'done')) ctx.addIssue({ code: 'custom', message: 'Needs a state for finished tasks (kind "done")' });
    }),
  sla: WorkSla.default({ respondHours: {}, resolveHours: {} }),
});
export type WorkTypeInput = z.input<typeof WorkTypeInput>;

/** The form a task asks for, and the type of place it is about (so the task's own place can be filled in). */
const TaskForm = z.object({ key: z.string(), name: z.string(), subjectType: z.string().nullable() });

export const WorkTypeDto = z.object({
  id: z.string(),
  key: z.string(),
  name: z.string(),
  description: z.string(),
  icon: z.string(),
  color: z.string(),
  prefix: z.string(),
  states: z.array(WorkState),
  sla: WorkSla,
  /** The type every project starts with; it cannot be deleted. */
  builtIn: z.boolean(),
  /** Items not yet finished. */
  openCount: z.number().int(),
  /** Every round still to do: the open tasks, and the rounds their repeats add after them (to their last day, or for a year). */
  upcomingCount: z.number().int(),
  /** Items finished: completed or cancelled. */
  closedCount: z.number().int(),
});
export type WorkTypeDto = z.infer<typeof WorkTypeDto>;

export const WorkItemInput = z.object({
  type: Key.default(BUILT_IN_WORK_TYPE.key),
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(8000).default(''),
  priority: WorkPriority.default('normal'),
  assigneeId: z.uuid().nullable().default(null),
  entityId: z.uuid().nullable().default(null),
  dueAt: z.iso.datetime({ offset: true }).nullable().default(null),
  /** The form to fill in; sending it finishes the task. */
  form: Key.nullable().default(null),
  repeat: WorkRepeat.nullable().default(null),
});
export type WorkItemInput = z.input<typeof WorkItemInput>;

/** Changes to an item; only what is sent changes. */
export const WorkItemUpdate = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().max(8000).optional(),
  state: Key.optional(),
  priority: WorkPriority.optional(),
  assigneeId: z.uuid().nullable().optional(),
  entityId: z.uuid().nullable().optional(),
  dueAt: z.iso.datetime({ offset: true }).nullable().optional(),
  form: Key.nullable().optional(),
  repeat: WorkRepeat.nullable().optional(),
});
export type WorkItemUpdate = z.input<typeof WorkItemUpdate>;

export const WorkComment = z
  .object({
    body: z.string().trim().max(8000).default(''),
    /** Kept among the team: not shown to the person who asked. An answer takes its comment's. */
    internal: z.boolean().default(false),
    /** The comment this answers. */
    parentId: z.uuid().nullable().default(null),
    /** Files uploaded for it. */
    attachments: z.array(z.uuid()).max(5).default([]),
  })
  .refine((c) => c.body || c.attachments.length, { message: 'Write something or attach a file', path: ['body'] });

/** Links another task: this one blocks it, or it blocks this one. */
export const WorkLinkInput = z.object({ kind: z.enum(['blocks', 'blocked_by']), taskId: z.uuid() });
export type WorkLinkInput = z.infer<typeof WorkLinkInput>;

export const WorkCommentEdit = z.object({ body: z.string().trim().min(1).max(8000) });
export const WorkReaction = z.object({ emoji: z.string().min(1).max(16), on: z.boolean() });
export const WORK_FILE_MAX_BYTES = 8 * 1024 * 1024;
export const WorkFileDto = z.object({ id: z.uuid(), name: z.string(), contentType: z.string(), size: z.number().int() });
export type WorkFileDto = z.infer<typeof WorkFileDto>;
export type WorkComment = z.input<typeof WorkComment>;

export const WORK_SORTS = ['updated', 'created', 'due', 'priority'] as const;
/** One value, or several separated by commas (any of them). */
const anyOf = (item: z.ZodType) =>
  z
    .string()
    .max(1000)
    .refine((v) => v.split(',').every((x) => item.safeParse(x).success), 'Not a value this can be filtered by')
    .optional();
export const WorkQuery = z.object({
  type: anyOf(Key),
  /** A state's key, or `open` (not finished) or `done` (finished). */
  state: z.string().max(40).optional(),
  /** States' keys; narrows `state` further. */
  stage: anyOf(Key),
  /** `me`, `none` (unassigned), or people's ids. */
  assignee: anyOf(z.union([z.literal('me'), z.literal('none'), z.uuid()])),
  /** `me`: what I asked for. */
  requester: z.literal('me').optional(),
  entityId: z.uuid().optional(),
  priority: anyOf(WorkPriority),
  q: z.string().trim().max(100).optional(),
  /** Past its due date or its deadline, and not finished. */
  overdue: z.stringbool().optional(),
  /** Only tasks that come round again. */
  repeats: z.stringbool().optional(),
  sort: z.enum(WORK_SORTS).default('updated'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(5).max(100).default(25),
});
export type WorkQuery = z.infer<typeof WorkQuery>;

const Person = z.object({ id: z.string(), name: z.string() });
export const WorkItemDto = z.object({
  id: z.string(),
  number: z.number().int(),
  /** TKT-12 */
  ref: z.string(),
  type: z.object({ key: z.string(), name: z.string(), icon: z.string(), color: z.string() }),
  title: z.string(),
  description: z.string(),
  state: WorkState,
  priority: WorkPriority,
  assignee: Person.nullable(),
  requester: z.object({ id: z.string().nullable(), name: z.string().nullable() }),
  entity: z.object({ id: z.string(), code: z.string(), name: z.string(), type: z.string() }).nullable(),
  /** The submission it was opened from. */
  submissionId: z.string().nullable(),
  /** The form to fill in to finish it, and what was sent. */
  form: TaskForm.nullable(),
  resultSubmissionId: z.string().nullable(),
  repeat: WorkRepeat.nullable(),
  dueAt: z.string().nullable(),
  respondBy: z.string().nullable(),
  resolveBy: z.string().nullable(),
  firstResponseAt: z.string().nullable(),
  resolvedAt: z.string().nullable(),
  /** Past its due date, and not finished. */
  overdue: z.boolean(),
  /** Past a service deadline (first reply or finishing), and not met. */
  breached: z.boolean(),
  source: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  commentCount: z.number().int(),
});
export type WorkItemDto = z.infer<typeof WorkItemDto>;

export const WorkEventDto = z.object({
  id: z.string(),
  kind: z.string(),
  actor: Person.nullable(),
  body: z.string(),
  internal: z.boolean(),
  data: z.record(z.string(), z.unknown()),
  parentId: z.string().nullable(),
  attachments: z.array(WorkFileDto),
  reactions: z.array(z.object({ emoji: z.string(), names: z.array(z.string()), mine: z.boolean() })),
  editedAt: z.string().nullable(),
  createdAt: z.string(),
});
export type WorkEventDto = z.infer<typeof WorkEventDto>;
/** Another task this one is linked to, as one line. */
export const WorkLinkedTask = z.object({ linkId: z.string(), id: z.string(), ref: z.string(), title: z.string(), state: WorkState, priority: WorkPriority });
export type WorkLinkedTask = z.infer<typeof WorkLinkedTask>;
export const WorkDetailDto = WorkItemDto.extend({
  events: z.array(WorkEventDto),
  /** Tasks this one holds up, and tasks holding it up. */
  links: z.object({ blocks: z.array(WorkLinkedTask), blockedBy: z.array(WorkLinkedTask) }),
});
export type WorkDetailDto = z.infer<typeof WorkDetailDto>;

export const WorkPageDto = z.object({ items: z.array(WorkItemDto), total: z.number().int(), page: z.number().int(), pageSize: z.number().int() });
export type WorkPageDto = z.infer<typeof WorkPageDto>;

/** Work assigned to the caller, from every project. */
export const WorkMineDto = z.array(WorkItemDto.extend({ project: z.object({ key: z.string(), name: z.string(), color: z.string() }) }));
export type WorkMineDto = z.infer<typeof WorkMineDto>;

/** What a form does with each submission: opens a piece of work for it. */
export const FormWork = z.object({
  /** The work type's key; none leaves the form as it is. */
  type: Key.nullable().default(null),
  /** May use `${question}`. Blank: the form's name. */
  title: z.string().trim().max(200).default(''),
  description: z.string().trim().max(2000).default(''),
  priority: WorkPriority.default('normal'),
  /** A question whose answer (low, normal, high or urgent) sets the priority; otherwise `priority` is used. */
  priorityFrom: Key.nullable().default(null),
  assigneeId: z.uuid().nullable().default(null),
  /** Due this many hours after it arrives. */
  dueInHours: z.number().int().min(1).max(24 * 365).nullable().default(null),
});
export type FormWork = z.infer<typeof FormWork>;
export const DEFAULT_FORM_WORK: FormWork = { type: null, title: '', description: '', priority: 'normal', priorityFrom: null, assigneeId: null, dueInHours: null };

// ---------------------------------------------------------------- recurring work

/** Work that comes round again: by the calendar, by use (an odometer, hours run), or both. */
export const WorkScheduleInput = z
  .object({
    key: Key,
    name: z.string().trim().min(1).max(80),
    /** The work type to open, e.g. "maintenance". */
    type: Key,
    /** The title of each piece of work; ${name} and ${code} are the place or thing it is for. */
    title: z.string().trim().min(1).max(200),
    description: z.string().trim().max(2000).default(''),
    priority: WorkPriority.default('normal'),
    assigneeId: z.string().uuid().nullable().default(null),
    /** One place or thing... */
    entityId: z.string().uuid().nullable().default(null),
    /** ...or every one of a type. */
    entityType: Key.nullable().default(null),
    everyDays: z.number().int().min(1).max(3650).nullable().default(null),
    meterAttribute: Key.nullable().default(null),
    meterEvery: z.number().positive().nullable().default(null),
    leadDays: z.number().int().min(0).max(365).default(0),
    /** The form each task asks for. */
    form: Key.nullable().default(null),
    /** No round falls due after this day; none goes on for good. */
    endsOn: z.iso.date().nullable().default(null),
    active: z.boolean().default(true),
  })
  .superRefine((v, ctx) => {
    if (!v.entityId && !v.entityType) ctx.addIssue({ code: 'custom', path: ['entityType'], message: 'Say what this is for: one thing, or every thing of a type' });
    if (v.entityId && v.entityType) ctx.addIssue({ code: 'custom', path: ['entityType'], message: 'Choose one thing or a type, not both' });
    if (!v.everyDays && !(v.meterAttribute && v.meterEvery)) ctx.addIssue({ code: 'custom', path: ['everyDays'], message: 'Say how often: in days, or by use' });
    if (!!v.meterAttribute !== !!v.meterEvery) ctx.addIssue({ code: 'custom', path: ['meterEvery'], message: 'A meter needs an attribute and an interval' });
  });
export type WorkScheduleInput = z.input<typeof WorkScheduleInput>;

export const WorkScheduleDto = z.object({
  id: z.string(),
  key: z.string(),
  name: z.string(),
  type: z.string(),
  title: z.string(),
  description: z.string(),
  priority: WorkPriority,
  assigneeId: z.string().nullable(),
  entityId: z.string().nullable(),
  entityName: z.string().nullable(),
  entityType: z.string().nullable(),
  everyDays: z.number().nullable(),
  meterAttribute: z.string().nullable(),
  meterEvery: z.number().nullable(),
  leadDays: z.number(),
  form: z.object({ key: z.string(), name: z.string() }).nullable(),
  endsOn: z.string().nullable(),
  active: z.boolean(),
  /** How many places or things it is tracking, and the soonest date one falls due. */
  targets: z.number().int(),
  nextDueAt: z.string().nullable(),
});
export type WorkScheduleDto = z.infer<typeof WorkScheduleDto>;
