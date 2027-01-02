import { afterAll, beforeAll, expect, it } from 'vitest';
import { MKENYA_LINES } from '@kbbf/shared/src/mkenya.js';
import { type Kit, boot } from './kit.js';
let k: Kit, admin: Awaited<ReturnType<Kit['as']>>; beforeAll(async () => { k = await boot(); admin = await k.as('KBBF_ADMIN', null, 'Approver One'); }); afterAll(() => k.close());
const heard = async () => (await k.client().call('GET', '/public/mkenya')).body.lines, L = MKENYA_LINES[0]!, M = MKENYA_LINES[1]!, of = (l: typeof L, o = {}) => ({ id: l.id, en: l.en, sheng: l.sheng, ...o });
it('says nothing until KBBF approves it, then only the approved words, without the name of the approver', async () => {
  expect(await heard()).toEqual({}); const before = (await admin.call('GET', '/admin/mkenya')).body.lines; expect(before).toHaveLength(MKENYA_LINES.length); expect(before.every((l: any) => l.approved === null)).toBe(true);
  expect((await admin.call('POST', '/admin/mkenya/approve', { lines: [of(L, { en: 'Karibu, my friend.' })] })).body).toEqual({ approved: 1 }); expect(await heard()).toEqual({ [L.id]: { en: 'Karibu, my friend.', sheng: L.sheng } });
  const [a] = (await admin.call('GET', '/admin/mkenya')).body.lines; expect(a.approved).toMatchObject({ en: 'Karibu, my friend.', by: 'Approver One' }); expect(a.newer).toBe(false);
});
it('keeps the approved words when our suggestion changes, and asks again', async () => { await k.sys((tx) => tx`update bms.settings set value=jsonb_set(value, array[${L.id},'from'], '"an older suggestion"') where key='mkenya'`); expect((await heard())[L.id].en).toBe('Karibu, my friend.'); expect((await admin.call('GET', '/admin/mkenya')).body.lines[0].newer).toBe(true); });
it('approves many at once, adds to what is there, and takes a line back', async () => {
  await admin.call('POST', '/admin/mkenya/approve', { lines: MKENYA_LINES.slice(1).map((l) => of(l)) }); expect(Object.keys(await heard())).toHaveLength(MKENYA_LINES.length); expect((await heard())[L.id].en).toBe('Karibu, my friend.');
  expect((await admin.call('POST', '/admin/mkenya/stop', { ids: [L.id] })).status).toBe(200); expect((await heard())[L.id]).toBeUndefined(); expect((await heard())[M.id].en).toBe(M.en);
});
it('refuses a test, a disease or a line that does not exist, and saves none of that request', async () => {
  const was = await heard(); for (const o of [{ en: 'We check for HIV.' }, { sheng: 'Tuna-check kaswende.' }]) expect((await admin.call('POST', '/admin/mkenya/approve', { lines: [of(M, { en: 'Changed words.' }), of(L, o)] })).body.code).toBe('INVALID');
  expect((await admin.call('POST', '/admin/mkenya/approve', { lines: [of(M, { id: 'not.hers' })] })).body.code).toBe('NOT_FOUND'); expect(await heard()).toEqual(was);
});
it('asks for the password again, and two approvals at the same moment both count', async () => {
  await admin.call('POST', '/admin/mkenya/stop', { ids: [L.id, M.id] }); await Promise.all([L, M].map((l) => admin.call('POST', '/admin/mkenya/approve', { lines: [of(l)] }))); const now = await heard(); expect(now[L.id] && now[M.id]).toBeTruthy();
  await k.sys((tx) => tx`update bms.app_sessions set reauth_at=now()-interval '1 day' where user_id=${admin.user_id}`); expect((await admin.call('POST', '/admin/mkenya/approve', { lines: [of(L)] })).body.code).toBe('REAUTH');
});
it('keeps every change in the audit record, with who made it', async () => { const l = (await k.sys((tx) => tx`select user_id, user_role from bms.audit_log where entity_type='settings' and entity_id='mkenya'`)) as any[]; expect(l.filter((x) => x.user_id === admin.user_id && x.user_role === 'KBBF_ADMIN').length).toBeGreaterThan(4); });
