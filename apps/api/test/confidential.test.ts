import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startHarness } from './harness.js';

// Confidential attribute values are withheld by the server, and attribute limits are enforced by it.
let h: Awaited<ReturnType<typeof startHarness>>;
let tenantId: string;
let admin: string;
let nurse: string;
let clerk: string;

beforeAll(async () => {
  h = await startHarness();
  tenantId = await h.activeTenant('Island Clinics', 'business');
  admin = await h.join(tenantId, 'admin@ic.org', { role: 'org_admin' });
  nurse = await h.join(tenantId, 'nurse@ic.org');
  clerk = await h.join(tenantId, 'clerk@ic.org');
}, 180_000);
afterAll(async () => h?.stop());

const call = (who: string, method: 'GET' | 'POST' | 'PUT' | 'PATCH', url: string, body?: unknown) => h.call(who, method, `/tenants/${tenantId}/projects${url}`, body);

describe('confidential attributes and attribute limits', () => {
  let id: string;

  it('sends a confidential value only to admins and the chosen permissions', async () => {
    await call(admin, 'POST', '', { name: 'Clinics', visibility: 'private' });
    const groups = (await call(admin, 'POST', '/clinics/permission-groups', { name: 'Medical', parent: null })).body;
    const medical = groups.find((g: { name: string }) => g.name === 'Medical').id;
    await call(admin, 'PUT', '/clinics/members', { userId: await h.userId(tenantId, 'nurse@ic.org'), permissionGroups: [medical] });
    await call(admin, 'PUT', '/clinics/members', { userId: await h.userId(tenantId, 'clerk@ic.org'), permissionGroups: [] });
    const type = await call(admin, 'POST', '/clinics/types', {
      key: 'clinic',
      name: 'Clinic',
      plural: 'Clinics',
      attributes: [
        { key: 'beds', label: 'Beds', type: 'integer', min: 1, max: 50 },
        { key: 'notes', label: 'Notes', type: 'text', sensitive: true, access: [medical] },
        { key: 'budget', label: 'Budget', type: 'number', sensitive: true },
      ],
    });
    expect(type.status).toBeLessThan(300);
    id = (await call(admin, 'POST', '/clinics/entities', { typeKey: 'clinic', code: 'C1', name: 'Central', attributes: { beds: 10, notes: 'private note', budget: 500 } })).body.id;

    const seen = async (who: string) => (await call(who, 'GET', `/clinics/entities/${id}`)).body;
    expect((await seen(admin)).attributes).toEqual({ beds: 10, notes: 'private note', budget: 500 });
    expect((await seen(nurse)).attributes).toEqual({ beds: 10, notes: 'private note' });
    const other = await seen(clerk);
    expect(other.attributes).toEqual({ beds: 10 });
    expect(JSON.stringify(other.history)).not.toContain('private note');
    expect((await call(clerk, 'GET', '/clinics/entities')).body.items[0].attributes).toEqual({ beds: 10 });
    const defs = (await call(clerk, 'GET', '/clinics/types')).body[0].attributes;
    expect(defs.filter((d: { hidden?: boolean }) => d.hidden).map((d: { key: string }) => d.key)).toEqual(['notes', 'budget']);
  });

  it('holds new and changed values to the limits', async () => {
    const make = (beds: number) => call(admin, 'POST', '/clinics/entities', { typeKey: 'clinic', code: `B${beds}`, name: 'B', attributes: { beds } });
    expect((await make(0)).status).toBe(400);
    expect((await make(51)).status).toBe(400);
    expect((await call(admin, 'PATCH', `/clinics/entities/${id}`, { attributes: { beds: 99 } })).status).toBe(400);
    expect((await call(admin, 'PATCH', `/clinics/entities/${id}`, { attributes: { beds: 20 } })).status).toBe(200);
    const bad = await call(admin, 'POST', '/clinics/types', { key: 'x', name: 'X', plural: 'X', attributes: [{ key: 'n', label: 'N', type: 'number', min: 5, max: 1 }] });
    expect(bad.status).toBe(400);
  });
});
