import { uuidv7 } from '@grids/schema';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startHarness } from './harness.js';

// A form that opens work for each submission.
let h: Awaited<ReturnType<typeof startHarness>>;
let tenantId: string;
let admin: string;
let ed: string;
let edId: string;
let key: string;
let facility: { id: string; name: string };
let form: { key: string; name: string; draft: unknown; groupId: string | null };

const api = (who: string) => {
  const base = `/tenants/${tenantId}/projects/${key}`;
  return { get: (url = '') => h.call(who, 'GET', `${base}${url}`), post: (url: string, body?: unknown) => h.call(who, 'POST', `${base}${url}`, body), put: (url: string, body?: unknown) => h.call(who, 'PUT', `${base}${url}`, body) };
};
const save = (settings: object) => api(admin).put('/forms/weekly_report', { key: form.key, name: form.name, subjectType: 'facility', definition: form.draft, groupId: form.groupId, settings });

beforeAll(async () => {
  h = await startHarness();
  tenantId = await h.activeTenant('Island Forms Work', 'business');
  admin = await h.join(tenantId, 'admin@fw.org', { role: 'org_admin' });
  ed = await h.join(tenantId, 'ed@fw.org');
  edId = await h.userId(tenantId, 'ed@fw.org');
  key = (await h.call(admin, 'POST', `/tenants/${tenantId}/projects`, { name: 'Surveillance', template: 'health-surveillance' })).body.key;
  await api(admin).put('/members', { userId: edId });
  facility = (await api(ed).get('/entities?type=facility&pageSize=5')).body.items[0];
  form = (await api(admin).get('/forms')).body.find((f: { key: string }) => f.key === 'weekly_report');
}, 180_000);
afterAll(async () => h?.stop());

describe('a form that opens work', () => {
  it('needs a work type the project has', async () => {
    expect((await save({ work: { type: 'followup', title: 'x' } })).status).toBe(400);
    expect((await api(admin).post('/work/types', { key: 'followup', name: 'Follow-up', prefix: 'FU' })).status).toBe(200);
    expect((await save({ work: { type: 'followup', title: 'Report from ${malaria} cases', description: 'Check on ${malaria} cases', priority: 'high', assigneeId: edId, dueInHours: 48 } })).status).toBe(200);
  });

  it('opens an item for each submission, filled from its answers, about the place, and tied to the submission', async () => {
    const id = uuidv7();
    const sent = await api(ed).post('/forms/weekly_report/submissions', { id, version: 1, entityId: facility.id, collectedAt: new Date().toISOString(), answers: { malaria: 7, ili: 2, diarrhoea: 0, measles: 0, deaths: 0, outbreak: false, stockout: 0 } });
    expect(sent.status).toBe(201);
    const items = (await api(admin).get('/work')).body.items;
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ ref: 'FU-1', title: 'Report from 7 cases', description: 'Check on 7 cases', priority: 'high', source: 'form', submissionId: id, entity: { id: facility.id }, assignee: { id: edId }, requester: { id: edId } });
    const due = new Date(items[0].dueAt).getTime() - new Date(items[0].createdAt).getTime();
    expect(due / 3_600_000).toBeCloseTo(48, 0);
  });

  it('does nothing when the form does not ask for it', async () => {
    expect((await save({})).status).toBe(200);
    await api(ed).post('/forms/weekly_report/submissions', { id: uuidv7(), version: 1, entityId: facility.id, collectedAt: new Date().toISOString(), answers: { malaria: 1, ili: 1, diarrhoea: 0, measles: 0, deaths: 0, outbreak: false, stockout: 0 } });
    expect((await api(admin).get('/work')).body.total).toBe(1);
  });
});

describe('a task that asks for a form', () => {
  const answers = { malaria: 1, ili: 1, diarrhoea: 0, measles: 0, deaths: 0, outbreak: false, stockout: 0 };
  const send = (who: string, taskId: string, id = uuidv7()) => api(who).post('/forms/weekly_report/submissions', { id, version: 1, entityId: facility.id, collectedAt: new Date().toISOString(), answers, taskId });
  const open = async (who: string, more: object = {}) => (await api(who).post('/work', { type: 'visit', title: 'Visit the clinic', entityId: facility.id, form: 'weekly_report', ...more })).body.id as string;
  const task = async (id: string) => (await api(admin).get(`/work/${id}`)).body;

  it('is linked to the task, whatever its type, and must be a form of the project', async () => {
    expect((await api(admin).post('/work/types', { key: 'visit', name: 'Visit', prefix: 'VIS' })).status).toBe(200);
    expect((await api(admin).post('/work', { type: 'visit', title: 'Visit', form: 'nonsense' })).status).toBe(400);
    expect(await task(await open(admin))).toMatchObject({ form: { key: 'weekly_report', subjectType: 'facility' }, entity: { type: 'facility' }, resultSubmissionId: null });
  });

  it('is finished by sending the form, once, and keeps what was sent', async () => {
    const id = await open(admin, { assigneeId: edId });
    const sub = uuidv7();
    expect((await send(ed, id, sub)).status).toBe(201);
    const done = await task(id);
    expect(done).toMatchObject({ state: { kind: 'done' }, resultSubmissionId: sub });
    expect(done.resolvedAt).not.toBeNull();
    expect(done.events.at(-1)).toMatchObject({ kind: 'form', actor: { id: edId }, data: { submission: sub } });
    // The same again (a retry), and a second one for a finished task: kept, but the task stays as it is.
    expect((await send(ed, id, sub)).status).toBe(201);
    expect((await send(ed, id)).status).toBe(201);
    expect((await task(id)).resultSubmissionId).toBe(sub);
  });

  it('becomes the sender’s when it was nobody’s, and is left alone when it is someone else’s', async () => {
    const free = await open(admin);
    expect((await send(ed, free)).status).toBe(201);
    expect(await task(free)).toMatchObject({ state: { kind: 'done' }, assignee: { id: edId } });
    const theirs = await open(admin, { assigneeId: await h.userId(tenantId, 'admin@fw.org') });
    expect((await send(ed, theirs)).status).toBe(201);
    expect(await task(theirs)).toMatchObject({ state: { kind: 'open' }, resultSubmissionId: null });
  });

  it('is not asked for again by the task its sending opens', async () => {
    expect((await save({ work: { type: 'visit', title: 'Follow up' } })).status).toBe(200);
    const id = await open(admin, { assigneeId: edId });
    expect((await send(ed, id)).status).toBe(201);
    const next = (await api(admin).get('/work?type=visit&q=Follow')).body.items;
    expect(next).toHaveLength(1);
    expect(next[0].form).toBeNull();
  });

  it('can be chosen for one task, of the built-in type too, and comes with each repeat', async () => {
    expect((await api(admin).post('/work', { title: 'Send the report', form: 'nonsense' })).status).toBe(400);
    const made = (await api(admin).post('/work', { title: 'Send the report', form: 'weekly_report', entityId: facility.id, assigneeId: edId, repeat: { every: 1, unit: 'week' } })).body;
    expect(made).toMatchObject({ type: { key: 'task' }, form: { key: 'weekly_report' } });
    expect((await send(ed, made.id)).status).toBe(201);
    expect((await task(made.id)).state.kind).toBe('done');
    const open = (await api(admin).get('/work?type=task&state=open')).body.items;
    expect(open).toHaveLength(1);
    expect(open[0]).toMatchObject({ title: 'Send the report', form: { key: 'weekly_report' }, repeat: { every: 1, unit: 'week' }, assignee: { id: edId } });
  });
});
