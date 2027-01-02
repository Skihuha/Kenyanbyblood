import { afterAll, beforeAll, expect, it } from 'vitest';
import { ROLES, type Role } from '@kbbf/shared';
import { type Kit, boot, uuid } from './kit.js';

/** Written out by hand from PRD Tables C to H and KBBF's decisions, not derived from the code it checks. */
const N = 'NURSE', H = 'PHLEBOTOMIST', S = 'SRBTC', L = 'RBTC', A = 'KBBF_ADMIN', K = 'KNBTS', P = 'PS_OVERSIGHT', D = 'DONOR';
const MATRIX: [RegExp, Role[]][] = [
  [/^\S+ \/donor\//, [D]], [/^(GET|POST) \/me\/|^POST \/auth\/password\/(change|set)$/, [D, N, H, S, L, A, K, P]],
  [/^GET \/nurse\/records$/, [N]], [/^GET \/phlebotomy\/records$/, [H]], [/^GET \/nurse\//, [N, H, A]], [/^POST \/nurse\/events\/:id\/join$/, [N, H]], [/^POST \/nurse\/events\/:id\/(check-ins|walk-ins)$/, [N]], [/^POST \/nurse\/events\/:id\/link$/, [N, A]], [/^POST \/nurse\/events\/:id\/reactions$/, [N, H, A]],
  [/^\S+ \/nurse\/events\/:id\/queue\//, [N, A]], [/^\S+ \/nurse\/events\/:id\/bags/, [H, A]], [/^POST \/nurse\/events\/:id\/(close|handovers)$/, [N, H, A]], [/^POST \/bags\/next-id$/, [H, A]], [/^GET \/bags\//, [N, H, S, L, A]],
  [/^\S+ \/srbtc\//, [S]], [/^\S+ \/rbtc\//, [L]], [/^\S+ \/drives/, [A, K]], [/^GET \/oversight/, [A, K, P]], [/^\S+ \/admin\//, [A]],
];
// Loaded after boot: importing the server earlier would connect it to the shared template database
let k: Kit, routes: (typeof import('../src/http.js'))['routes']; beforeAll(async () => { k = await boot(); ({ routes } = await import('../src/http.js')); }); afterAll(() => k.close());
const fill = (u: string) => u.replace(/:bag/, 'NOBAG001').replace(/:lang/, 'en').replace(/:version/, '1').replace(/:key/, 'x').replace(/:token/, 'x').replace(/:\w+/g, uuid());

it('has a rule for every route', () => { const open = routes.filter((r) => r.perm === 'public' || r.perm === 'session').map((r) => `${r.method} ${r.url}`); expect(open.every((u) => /\/(auth|public)\/|^GET \/me$/.test(u))).toBe(true); expect(routes.length).toBeGreaterThan(110); for (const r of routes.filter((x) => x.perm !== 'public' && x.perm !== 'session')) expect(MATRIX.some(([m]) => m.test(`${r.method} ${r.url}`)), `${r.method} ${r.url}`).toBe(true); });
for (const role of ROLES) it(`every route as ${role}`, async () => {
  const c = await k.as(role, role === S || role === L ? await k.centre(role, 'C ' + role) : null); let no = 0;
  for (const r of routes.filter((x) => x.perm !== 'public' && x.perm !== 'session')) {
    const name = `${r.method} ${r.url}`, allowed = MATRIX.find(([m]) => m.test(name))![1].includes(role), res = await c.call(r.method, fill(r.url), r.method === 'GET' ? undefined : {});
    if (allowed) expect(res.body?.code, name).not.toBe('FORBIDDEN'); else { expect([res.status, res.body?.code], name).toEqual([403, 'FORBIDDEN']); no++; } expect(res.status, name).not.toBe(500);
  }
  const [n] = await k.sys((tx) => tx`select count(*)::int n from bms.access_refusals where user_id=${c.user_id} and method<>'VIEW'`); expect(n!.n).toBe(no);
});
it('refuses every private route to a visitor, and every write without our header', async () => {
  for (const r of routes.filter((x) => x.perm !== 'public')) expect((await k.client().call(r.method, fill(r.url), r.method === 'GET' ? undefined : {})).status, r.url).toBe(401);
  for (const r of routes.filter((x) => x.method !== 'GET')) expect((await k.app.inject({ method: r.method, url: '/api/v1' + fill(r.url), payload: {} })).statusCode, r.url).toBe(403);
});
it('oversight writes nothing: the Permanent Secretary only has reads', () => { for (const r of routes) if (r.method !== 'GET' && MATRIX.find(([m]) => m.test(`${r.method} ${r.url}`))?.[1].includes(P)) expect(r.url).toMatch(/^\/(me|auth)\//); });
