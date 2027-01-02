import { NEVER_SAY, S } from '@kbbf/shared';
import { MKENYA_LINES } from '@kbbf/shared/src/mkenya.js';
import type { Row } from '../db.js';
import { Fail, route } from '../http.js';

/** What Mkenya may say (D35). Suggestions live in the code; a line is heard only once a KBBF administrator approves it, and only in the words approved.
 *  Approved lines sit in bms.settings under "mkenya", so the audit record keeps who changed what and when. */
type Said = Record<string, { en: string; sheng: string; by: string; at: string; from: string }>;
const known = new Map(MKENYA_LINES.map((l) => [l.id, l])), suggestion = (id: string) => { const l = known.get(id)!; return `${l.en}|${l.sheng}`; };
const said = async (tx: Row): Promise<Said> => ((await (tx as any)`select value from bms.settings where key='mkenya'`)[0]?.value ?? {}) as Said;

/** Everyone reads this, so it holds approved words and nothing else. */
route({ method: 'GET', url: '/public/mkenya', perm: 'public', door: 'system', handler: async ({ tx }) => ({ lines: Object.fromEntries(Object.entries(await said(tx)).filter(([id]) => known.has(id)).map(([id, l]) => [id, { en: l.en, sheng: l.sheng }])) }) });
route({ method: 'GET', url: '/admin/mkenya', perm: 'admin.setup', handler: async ({ tx }) => { const now = await said(tx); return { lines: MKENYA_LINES.map((l) => { const a = now[l.id]; return { ...l, approved: a ? { en: a.en, sheng: a.sheng, by: a.by, at: a.at } : null, newer: !!a && a.from !== suggestion(l.id) }; }) }; } });
route({ method: 'POST', url: '/admin/mkenya/approve', perm: 'admin.setup', reauth: true, body: S.mkenyaApprove, handler: async ({ tx, body, user }) => {
  const lost = body.lines.find((l) => !known.has(l.id)); if (lost) throw new Fail('NOT_FOUND');
  const bad = body.lines.find((l) => NEVER_SAY.test(l.en) || NEVER_SAY.test(l.sheng)); if (bad) throw new Fail('INVALID', { id: bad.id, problems: ['Mkenya may never name a test or a disease.'] });
  const at = new Date().toISOString(), add = Object.fromEntries(body.lines.map((l) => [l.id, { en: l.en, sheng: l.sheng, by: user.full_name, at, from: suggestion(l.id) }]));
  await tx`insert into bms.settings(key,value,updated_by) values ('mkenya',${tx.json(add)},${user.user_id}) on conflict (key) do update set value=settings.value||excluded.value, updated_by=excluded.updated_by, updated_at=now()`; return { approved: body.lines.length };
} });
/** Taking a line back is quick on purpose: a wrong word should be gone at once. */
route({ method: 'POST', url: '/admin/mkenya/stop', perm: 'admin.setup', body: S.mkenyaStop, handler: async ({ tx, body, user }) => { await tx`update bms.settings set value=value-${body.ids}::text[], updated_by=${user.user_id}, updated_at=now() where key='mkenya'`; } });
