import { withTenant } from '@grids/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { nextDue } from '../src/services/work.js';
import { startHarness } from './harness.js';

// Work: tickets, tasks and the like. Who can open, take, change and say things about them.
let h: Awaited<ReturnType<typeof startHarness>>;
let tenantId: string;
let admin: string;
let ana: string;
let ben: string;
let outsider: string;
let anaId: string;
let benId: string;
let key: string;

const api = (who: string) => {
  const base = `/tenants/${tenantId}/projects/${key}/work`;
  return {
    get: (url = '') => h.call(who, 'GET', `${base}${url}`),
    post: (url: string, body?: unknown) => h.call(who, 'POST', `${base}${url}`, body),
    put: (url: string, body?: unknown) => h.call(who, 'PUT', `${base}${url}`, body),
    patch: (url: string, body?: unknown) => h.call(who, 'PATCH', `${base}${url}`, body),
    del: (url: string) => h.call(who, 'DELETE', `${base}${url}`),
  };
};

beforeAll(async () => {
  h = await startHarness();
  tenantId = await h.activeTenant('Island Desk', 'business');
  admin = await h.join(tenantId, 'admin@id.org', { role: 'org_admin' });
  ana = await h.join(tenantId, 'ana@id.org');
  ben = await h.join(tenantId, 'ben@id.org');
  outsider = await h.join(tenantId, 'out@id.org');
  key = (await h.call(admin, 'POST', `/tenants/${tenantId}/projects`, { name: 'Helpdesk' })).body.key;
  anaId = await h.userId(tenantId, 'ana@id.org');
  benId = await h.userId(tenantId, 'ben@id.org');
  for (const id of [anaId, benId]) await h.call(admin, 'PUT', `/tenants/${tenantId}/projects/${key}/members`, { userId: id });
}, 180_000);
afterAll(async () => h?.stop());

const ticketType = { key: 'ticket', name: 'Ticket', prefix: 'tkt', sla: { respondHours: { urgent: 1, normal: 8 }, resolveHours: { urgent: 4, normal: 72 } } };

const typeIn = (list: { key: string; name: string; states: { key: string }[] }[], k: string) => list.find((t) => t.key === k)!;

describe('types', () => {
  it('start with a built-in Task, which can be changed but not deleted', async () => {
    const types = (await api(ana).get('/types')).body;
    expect(types).toHaveLength(1);
    expect(types[0]).toMatchObject({ key: 'task', name: 'Form Submission', prefix: 'TSK', builtIn: true });
    expect(types[0].states.map((s: { label: string }) => s.label)).toEqual(['To do', 'Completed', 'Cancelled']);
    expect((await api(admin).del('/types/task')).status).toBe(409);
    expect((await api(admin).put('/types/task', { key: 'task', name: 'Renamed' })).status).toBe(409);
  });

  it('can give a status an icon and colour of its own, which its tasks show', async () => {
    const other = (await h.call(admin, 'POST', `/tenants/${tenantId}/projects`, { name: 'Icons' })).body;
    const url = `/tenants/${tenantId}/projects/${other.key}/work`;
    const states = [{ key: 'new', label: 'New', kind: 'open', icon: 'pie-1', color: '#0ea5e9' }, { key: 'done', label: 'Done', kind: 'done' }];
    expect(typeIn((await h.call(admin, 'POST', `${url}/types`, { key: 'trip', name: 'Trip', states })).body, 'trip').states).toEqual(states);
    expect((await h.call(admin, 'POST', url, { type: 'trip', title: 'Fly' })).body.state).toEqual(states[0]);
  });

  it('finish or reopen their tasks when a status starts or stops counting as finished', async () => {
    const other = (await h.call(admin, 'POST', `/tenants/${tenantId}/projects`, { name: 'Reorder' })).body;
    const url = `/tenants/${tenantId}/projects/${other.key}/work`;
    const [a, b, c] = [{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }, { key: 'c', label: 'C' }];
    const save = (kind: string) => ({ key: 'trip', name: 'Trip', states: [{ ...a, kind: 'open' }, { ...b, kind }, { ...c, kind: 'done' }] });
    await h.call(admin, 'POST', `${url}/types`, save('active'));
    const id = (await h.call(admin, 'POST', url, { type: 'trip', title: 'Go' })).body.id;
    await h.call(admin, 'PATCH', `${url}/${id}`, { state: 'b' });
    const resolved = async () => (await h.call(admin, 'GET', `${url}/${id}`)).body.resolvedAt;
    expect(await resolved()).toBeNull();
    expect((await h.call(admin, 'PUT', `${url}/types/trip`, save('done'))).status).toBe(200);
    expect(await resolved()).not.toBeNull();
    await h.call(admin, 'PUT', `${url}/types/trip`, save('active'));
    expect(await resolved()).toBeNull();
  });

  it('always include the built-in Task, which comes back if the project lost it', async () => {
    const other = (await h.call(admin, 'POST', `/tenants/${tenantId}/projects`, { name: 'No types' })).body;
    const url = `/tenants/${tenantId}/projects/${other.key}/work`;
    const lose = () => withTenant(h.dbs.cellApp, tenantId, (tx) => tx.deleteFrom('work_type').where('project_id', '=', other.id).where('key', '=', 'task').execute());
    await h.call(admin, 'POST', `${url}/types`, { key: 'visit', name: 'Visit' });
    await lose();
    expect((await h.call(admin, 'GET', `${url}/types`)).body.map((t: { key: string }) => t.key)).toEqual(['task', 'visit']);
    await lose();
    // Asking for one (it needs its form) brings it back too.
    expect((await h.call(admin, 'POST', url, { title: 'Still works' })).status).toBe(400);
    expect((await h.call(admin, 'GET', `${url}/types`)).body.map((t: { key: string }) => t.key)).toEqual(['task', 'visit']);
  });

  it('are set up by managers, with sensible states and an upper-case prefix', async () => {
    expect((await api(ana).post('/types', ticketType)).status).toBe(403);
    const made = await api(admin).post('/types', ticketType);
    expect(made.status).toBe(200);
    const ticket = typeIn(made.body, 'ticket');
    expect(ticket).toMatchObject({ key: 'ticket', prefix: 'TKT', openCount: 0 });
    expect(ticket.states.map((s: { key: string }) => s.key)).toEqual(['new', 'in_progress', 'waiting', 'resolved', 'closed']);
    expect((await api(admin).post('/types', ticketType)).status).toBe(409);
  });

  it('need a state for new work and one for finished work', async () => {
    const bad = await api(admin).post('/types', { key: 'odd', name: 'Odd', states: [{ key: 'a', label: 'A', kind: 'active' }, { key: 'b', label: 'B', kind: 'active' }] });
    expect(bad.status).toBe(400);
  });
});

describe('work', () => {
  let id: string;

  it('is opened by a project member, numbered, and given its service deadlines', async () => {
    const r = await api(ana).post('', { type: 'ticket', title: 'Printer is jammed', description: 'Paper everywhere', priority: 'urgent' });
    expect(r.status).toBe(201);
    id = r.body.id;
    expect(r.body).toMatchObject({ ref: 'TKT-1', number: 1, title: 'Printer is jammed', priority: 'urgent', state: { key: 'new', kind: 'open' }, assignee: null, overdue: false, breached: false });
    expect(r.body.requester.id).toBe(anaId);
    expect(r.body.events.map((e: { kind: string }) => e.kind)).toEqual(['created']);
    const hours = (a: string, b: string) => (new Date(b).getTime() - new Date(a).getTime()) / 3_600_000;
    expect(hours(r.body.createdAt, r.body.respondBy)).toBeCloseTo(1, 1);
    expect(hours(r.body.createdAt, r.body.resolveBy)).toBeCloseTo(4, 1);
    expect((await api(ana).post('', { type: 'ticket', title: 'Second' })).body.ref).toBe('TKT-2');
  });

  it('cannot be opened by someone outside the project', async () => {
    // A person who is not in the project cannot even tell that it exists.
    expect((await api(outsider).post('', { type: 'ticket', title: 'Hi' })).status).toBe(404);
    expect((await api(outsider).get()).status).toBe(404);
  });

  it('is given to someone by a manager, but members only take it themselves', async () => {
    expect((await api(ana).patch(`/${id}`, { assigneeId: benId })).status).toBe(403);
    const taken = await api(ana).patch(`/${id}`, { assigneeId: anaId });
    expect(taken.status).toBe(200);
    expect(taken.body.assignee).toMatchObject({ id: anaId });
    const given = await api(admin).patch(`/${id}`, { assigneeId: benId });
    expect(given.body.assignee).toMatchObject({ id: benId });
    expect((await api(admin).patch(`/${id}`, { assigneeId: (await h.userId(tenantId, 'out@id.org')) })).status).toBe(400); // not in the project
  });

  it('shows up for the person it is assigned to, across projects', async () => {
    const mine = await h.call(ben, 'GET', `/tenants/${tenantId}/work/mine`);
    expect(mine.status).toBe(200);
    expect(mine.body.map((w: { ref: string }) => w.ref)).toEqual(['TKT-1']);
    expect(mine.body[0].project.key).toBe(key);
  });

  it('can be taken by any member while nobody has it, but not changed or taken from someone', async () => {
    const other = (await h.call(admin, 'POST', `/tenants/${tenantId}/projects`, { name: 'Up for grabs' })).body;
    for (const userId of [anaId, benId]) await h.call(admin, 'PUT', `/tenants/${tenantId}/projects/${other.key}/members`, { userId });
    const url = `/tenants/${tenantId}/projects/${other.key}/work`;
    await h.call(admin, 'POST', `${url}/types`, { key: 'job', name: 'Job' });
    const free = (await h.call(admin, 'POST', url, { type: 'job', title: 'Anyone' })).body.id;
    expect((await h.call(ana, 'PATCH', `${url}/${free}`, { title: 'Mine now' })).status).toBe(403);
    expect((await h.call(ana, 'PATCH', `${url}/${free}`, { assigneeId: anaId })).body.assignee).toMatchObject({ id: anaId });
    expect((await h.call(ben, 'PATCH', `${url}/${free}`, { assigneeId: benId })).status).toBe(403);
  });

  it('moves through its states, which stamps when it was taken up and finished', async () => {
    expect((await api(ana).patch(`/${id}`, { state: 'nonsense' })).status).toBe(400);
    const start = await api(ben).patch(`/${id}`, { state: 'in_progress' });
    expect(start.body.state).toMatchObject({ key: 'in_progress', kind: 'active' });
    expect(start.body.firstResponseAt).not.toBeNull();
    expect(start.body.resolvedAt).toBeNull();
    const done = await api(ben).patch(`/${id}`, { state: 'resolved' });
    expect(done.body.resolvedAt).not.toBeNull();
    const reopened = await api(ben).patch(`/${id}`, { state: 'new' });
    expect(reopened.body.resolvedAt).toBeNull();
    expect(reopened.body.events.filter((e: { kind: string }) => e.kind === 'state')).toHaveLength(3);
  });

  it('keeps a conversation, with notes the person who asked does not see marked internal', async () => {
    const a = await api(ben).post(`/${id}/comments`, { body: 'Looking at it now' });
    expect(a.status).toBe(200);
    const b = await api(ben).post(`/${id}/comments`, { body: 'Probably the roller', internal: true });
    const comments = b.body.events.filter((e: { kind: string }) => e.kind === 'comment');
    expect(comments.map((c: { body: string; internal: boolean }) => [c.body, c.internal])).toEqual([['Looking at it now', false], ['Probably the roller', true]]);
    expect(b.body.commentCount).toBe(2);
  });

  it('can be changed only by managers, or whoever it is assigned to or came from', async () => {
    const other = (await api(ana).post('', { type: 'ticket', title: 'Mine' })).body.id;
    expect((await api(ben).patch(`/${other}`, { title: 'Hijacked' })).status).toBe(403);
    expect((await api(ana).patch(`/${other}`, { title: 'Still mine', priority: 'high' })).body).toMatchObject({ title: 'Still mine', priority: 'high' });
    expect((await api(admin).patch(`/${other}`, { dueAt: '2020-01-01T00:00:00Z' })).body.overdue).toBe(true);
  });

  it('is found by filters: mine, unassigned, overdue, open or finished, and words or its number', async () => {
    const ids = async (qs: string) => ((await api(admin).get(qs)).body.items as { ref: string }[]).map((i) => i.ref).sort();
    expect(await ids('')).toEqual(['TKT-1', 'TKT-2', 'TKT-3']);
    expect(await ids(`?assignee=${benId}`)).toEqual(['TKT-1']);
    expect(await ids('?assignee=none')).toEqual(['TKT-2', 'TKT-3']);
    expect(await ids('?overdue=true')).toEqual(['TKT-3']);
    expect(await ids('?q=printer')).toEqual(['TKT-1']);
    expect(await ids('?q=tkt-2')).toEqual(['TKT-2']);
    expect(await ids('?priority=high')).toEqual(['TKT-3']);
    // Several values at once: any of them.
    expect(await ids(`?assignee=none,${benId}`)).toEqual(['TKT-1', 'TKT-2', 'TKT-3']);
    expect(await ids('?priority=high,low')).toEqual(['TKT-3']);
    expect((await api(admin).get('?priority=high,nonsense')).status).toBe(400);
    await api(admin).patch(`/${(await api(admin).get('?q=tkt-2')).body.items[0].id}`, { state: 'closed' });
    expect(await ids('?state=done')).toEqual(['TKT-2']);
    expect(await ids('?state=open')).toEqual(['TKT-1', 'TKT-3']);
    expect(await ids('?stage=closed,resolved')).toEqual(['TKT-2']);
    expect(await ids('?state=open&stage=closed')).toEqual([]);
    expect((await api(ana).get('?requester=me')).body.total).toBe(3);
  });
});

describe('types in use', () => {
  it('cannot lose a state that work is in, or be deleted while it has work', async () => {
    const states = [{ key: 'new', label: 'New', kind: 'open' }, { key: 'resolved', label: 'Resolved', kind: 'done' }];
    const r = await api(admin).put('/types/ticket', { ...ticketType, states });
    expect(r.status).toBe(400); // TKT-2 is still in "closed"
    expect(typeIn((await api(admin).put('/types/ticket', { ...ticketType, name: 'Support ticket' })).body, 'ticket').name).toBe('Support ticket');
    expect((await api(admin).del('/types/ticket')).status).toBe(409);
  });
});

describe('reporting', () => {
  const run = (spec: Record<string, unknown>) => h.call(admin, 'POST', `/tenants/${tenantId}/projects/${key}/query`, spec);

  it('counts, splits and times work for dashboards', async () => {
    const total = await run({ kind: 'work', measure: 'count', type: 'ticket' });
    expect(total.status).toBe(200);
    expect(total.body.kind).toBe('kpi');
    expect(total.body.rows[0].value).toBe(3);
    expect((await run({ kind: 'work', measure: 'count', state: 'done' })).body.rows[0].value).toBe(1);
    const byState = await run({ kind: 'work', measure: 'count', by: 'state' });
    expect(byState.body.kind).toBe('breakdown');
    expect(byState.body.rows.reduce((n: number, r: { value: number }) => n + r.value, 0)).toBe(3);
    const daily = await run({ kind: 'work', measure: 'count', by: 'day' });
    expect(daily.body.kind).toBe('series');
    expect(daily.body.rows.reduce((n: number, r: { value: number }) => n + r.value, 0)).toBe(3);
  });
});

describe('recurring work', () => {
  const base = () => `/tenants/${tenantId}/projects/${key}`;
  const sched = (body: unknown, who = admin) => h.call(who, 'POST', `${base()}/work/schedules`, body);
  let truck: string;

  it('is set up by managers, for a thing or every thing of a type, and needs a rhythm', async () => {
    await h.call(admin, 'POST', `${base()}/types`, { key: 'vehicle', name: 'Vehicle', plural: 'Vehicles', attributes: [{ key: 'odometer', label: 'Odometer', type: 'number' }] });
    truck = (await h.call(admin, 'POST', `${base()}/entities`, { typeKey: 'vehicle', code: 'V1', name: 'Truck 1', attributes: { odometer: 1000 } })).body.id;
    await api(admin).post('/types', { key: 'maintenance', name: 'Maintenance', prefix: 'MNT' });
    const body = { key: 'service', name: 'Service', type: 'maintenance', title: 'Service ${name}', entityType: 'vehicle', everyDays: 1, leadDays: 1 };
    expect((await sched(body, ana)).status).toBe(403);
    expect((await sched({ ...body, everyDays: null })).status).toBe(400);
    expect((await sched({ ...body, entityType: null })).status).toBe(400);
    const made = await sched(body);
    expect(made.status).toBe(200);
    expect(made.body[0]).toMatchObject({ key: 'service', type: 'maintenance', entityType: 'vehicle', everyDays: 1, targets: 0 });
    expect((await sched(body)).status).toBe(409);
  });

  it('opens work when it falls due, once, and again after the work is finished', async () => {
    const run = () => h.services.workSchedules.run(tenantId);
    expect(await run()).toBe(1); // the first round is due at once
    expect(await run()).toBe(0); // already open
    const items = (await api(admin).get('?type=maintenance')).body.items;
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ title: 'Service Truck 1', ref: expect.stringMatching(/^MNT-/), source: 'schedule' });
    await api(admin).patch(`/${items[0].id}`, { state: 'resolved' });
    expect(await run()).toBe(1); // re-armed a day on from when the last was due; the 1-day lead makes it due at once
    expect(await run()).toBe(0);
    expect((await api(admin).get('?type=maintenance')).body.total).toBe(2);
  });

  it('opens work by use, when a meter has run far enough', async () => {
    await sched({ key: 'oil', name: 'Oil change', type: 'maintenance', title: 'Oil ${code}', entityId: truck, meterAttribute: 'odometer', meterEvery: 500 });
    const run = () => h.services.workSchedules.run(tenantId);
    await run();
    expect((await api(admin).get('?q=Oil')).body.total).toBe(0);
    await h.call(admin, 'PATCH', `${base()}/entities/${truck}`, { attributes: { odometer: 1600 }, version: 1 });
    await run();
    expect((await api(admin).get('?q=Oil')).body.items.map((i: { title: string }) => i.title)).toEqual(['Oil V1']);
  });
});

describe('repeating tasks', () => {
  // The built-in type is completed by its form; a type of the project's own is finished by hand.
  const chore = { key: 'chore', name: 'Chore', prefix: 'chr', states: [{ key: 'new', label: 'To do', kind: 'open' }, { key: 'done', label: 'Completed', kind: 'done' }, { key: 'cancelled', label: 'Cancelled', kind: 'done', icon: 'cross' }] };
  const tasks = async () => (await api(admin).get('?type=chore')).body.items as { id: string; title: string; dueAt: string; repeat: unknown; source: string; assignee: { id: string } | null; state: { kind: string } }[];

  it('add the next one when finished, once, and carry the repeat on', async () => {
    const dueAt = new Date(Date.now() + 86_400_000).toISOString();
    await api(admin).post('/types', chore);
    const made = await api(admin).post('', { type: 'chore', title: 'Check the pump', assigneeId: anaId, dueAt, repeat: { every: 1, unit: 'week' } });
    expect(made.status).toBe(201);
    expect(made.body).toMatchObject({ ref: 'CHR-1', type: { key: 'chore' }, repeat: { every: 1, unit: 'week' } });
    const done = await api(ana).patch(`/${made.body.id}`, { state: 'done' });
    expect(done.body.repeat).toBeNull();
    expect(done.body.events.find((e: { kind: string }) => e.kind === 'repeat').data.ref).toBe('CHR-2');
    const next = (await tasks()).find((t) => t.id !== made.body.id)!;
    expect((await api(admin).get('?repeats=true&state=open')).body.items.map((t: { id: string }) => t.id)).toEqual([next.id]);
    expect(next).toMatchObject({ title: 'Check the pump', source: 'repeat', state: { kind: 'open' }, assignee: { id: anaId }, repeat: { every: 1, unit: 'week' } });
    expect(new Date(next.dueAt).getTime() - new Date(dueAt).getTime()).toBe(7 * 86_400_000);
    // Reopened and finished again: the next one is already there.
    await api(ana).patch(`/${made.body.id}`, { state: 'new' });
    await api(ana).patch(`/${made.body.id}`, { state: 'done' });
    expect(await tasks()).toHaveLength(2);
    // Turned off on the next one: finishing that adds nothing.
    expect((await api(admin).patch(`/${next.id}`, { repeat: null })).body.repeat).toBeNull();
    await api(ana).patch(`/${next.id}`, { state: 'done' });
    expect(await tasks()).toHaveLength(2);
  });

  it('can be cancelled for this round only, or for good', async () => {
    const dueAt = new Date(Date.now() + 86_400_000).toISOString();
    const add = async () => (await api(admin).post('', { type: 'chore', title: 'Sweep the yard', dueAt, repeat: { every: 1, unit: 'day' } })).body.id as string;
    const sweeps = async () => (await tasks()).filter((t) => t.title === 'Sweep the yard');
    const one = await add();
    await api(admin).patch(`/${one}`, { state: 'cancelled' }); // this round only: the next is added
    expect(await sweeps()).toHaveLength(2);
    const next = (await sweeps()).find((t) => t.id !== one)!;
    const stopped = await api(admin).patch(`/${next.id}`, { state: 'cancelled', repeat: null }); // the whole series
    expect(stopped.body.repeat).toBeNull();
    expect(await sweeps()).toHaveLength(2);
    const counts = (await api(admin).get('/types')).body.find((t: { key: string }) => t.key === 'chore');
    expect(counts.closedCount).toBeGreaterThanOrEqual(3);
    expect(counts.upcomingCount).toBe(0); // nothing left to do
    // Daily from tomorrow, to the fifth day: this one and the four rounds after it.
    const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();
    await api(admin).post('', { type: 'chore', title: 'Feed the fish', dueAt: day(1), repeat: { every: 1, unit: 'day', until: day(5).slice(0, 10) } });
    expect((await api(admin).get('/types')).body.find((t: { key: string }) => t.key === 'chore').upcomingCount).toBe(5);
  });

  it('keep to the rhythm of the due date, skipping rounds already missed', () => {
    const at = (due: string | null, every: number, unit: 'day' | 'week' | 'month' | 'year', now: string) => nextDue(due ? new Date(due) : null, { every, unit }, new Date(now)).toISOString().slice(0, 10);
    expect(at('2026-03-10T09:00:00Z', 1, 'week', '2026-03-08T00:00:00Z')).toBe('2026-03-17'); // finished early
    expect(at('2026-03-10T09:00:00Z', 1, 'week', '2026-04-01T00:00:00Z')).toBe('2026-04-07'); // three weeks late
    expect(at('2026-01-31T09:00:00Z', 1, 'month', '2026-01-31T10:00:00Z')).toBe('2026-02-28');
    expect(at('2026-01-31T09:00:00Z', 1, 'month', '2026-03-01T10:00:00Z')).toBe('2026-03-31');
    expect(at('2024-02-29T09:00:00Z', 1, 'year', '2024-03-01T00:00:00Z')).toBe('2025-02-28');
    expect(at(null, 2, 'day', '2026-03-08T00:00:00Z')).toBe('2026-03-10');
  });
});
