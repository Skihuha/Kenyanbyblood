import writeXlsx from 'write-excel-file/node';
import { BAG_LABEL, BLOOD_TYPES, type BagStatus, S, addDays, nairobiDate } from '@kbbf/shared';
import type { FastifyInstance } from 'fastify';
import { Fail, limit, route } from '../http.js';
import { type Row, type Tx, asSystem, withCtx } from '../db.js';
import { sha } from '../crypto.js';
import { env } from '../env.js';
import { reportPdf } from '../pdf.js';
import { niceDate } from '../notify.js';

/** Drives side by side, with the same dates a year earlier. */
route({ method: 'GET', url: '/oversight/drives', perm: 'oversight.view', door: 'knbts', handler: async ({ tx, q }) => {
  const v = S.statistics.safeParse({ from: q.from, to: q.to, ...(q.county && { county: q.county }) }); if (!v.success) throw new Fail('INVALID');
  return (await tx`select knbts_api.drive_comparison(${v.data.from}::date,${v.data.to}::date,${v.data.county ?? null},${q.county && q.sub ? String(q.sub).slice(0, 100) : null}) r`)[0]!.r;
} });

/** Groups under five people are not shown exactly, so nobody can be picked out of a small county. */
const small = (n: number) => (n > 0 && n < 5 ? '<5' : n);
export async function national(tx: Tx) {
  const s = Object.fromEntries((await tx`select key,value from knbts_api.settings`).map((r) => [r.key, r.value])) as Row, weekly = s.planning.weekly_units as Record<string, number>;
  const inventory = await tx`select * from knbts_api.inventory_summary`, available = inventory.filter((r) => r.status === 'AVAILABLE');
  const types = BLOOD_TYPES.map((t) => { const u = available.filter((r) => r.blood_type === t).reduce((a, r) => a + r.units, 0), soon = available.filter((r) => r.blood_type === t).reduce((a, r) => a + r.expiring_within_3_days, 0), w = weekly[t] ?? 0; return { blood_type: t, units: u, expiring: soon, days_left: w ? Math.round((u / w) * 70) / 10 : null, weekly: w }; });
  const outcomes = await tx`select test_type, result, sum(n)::int n from knbts_api.test_outcomes where day>=now()-interval '90 days' group by 1,2`;
  const counties: Record<string, Row> = {}; const at = (c: string) => (counties[c] ??= { county: c, units: 0, drives: 0, upcoming: 0, bags: 0 });
  for (const r of available) at(r.county).units += r.units;
  const drives = await tx`select * from knbts_api.drive_performance where event_date>=bms.today()-365 order by event_date desc`, today = nairobiDate();
  for (const d of drives) { at(d.county).drives++; at(d.county).bags += d.actual_bag_count; if (d.status === 'ACTIVE' && d.event_date >= today) at(d.county).upcoming++; }
  return { as_of: new Date().toISOString(), national_service: s.display.national_service, types, counties: Object.values(counties), inventory: inventory.map((r) => ({ ...r })),
    totals: { available: available.reduce((a, r) => a + r.units, 0), expiring: available.reduce((a, r) => a + r.expiring_within_3_days, 0), drives_12m: drives.filter((d) => d.status === 'COMPLETE').length, bags_12m: drives.reduce((a, d) => a + d.actual_bag_count, 0), upcoming: drives.filter((d) => d.status === 'ACTIVE' && d.event_date >= today).length },
    stages: await tx`select status, sum(n)::int n from knbts_api.bags_by_stage group by 1`, monthly: (await tx`select * from knbts_api.monthly order by month desc limit 12`).reverse(),
    drives: drives.slice(0, 200), outcomes: outcomes.map((r) => ({ ...r, n: r.result === 'PASS' ? r.n : small(r.n) })), compliance: await tx`select * from knbts_api.centre_compliance order by centre_type, name`,
    overrides: await tx`select * from knbts_api.overrides order by month desc, n desc limit 60`, donors: (await tx`select * from knbts_api.donors_by_county order by n desc`).map((r) => ({ county: r.county, n: small(r.n) })), centres: await tx`select * from knbts_api.centres` };
}
route({ method: 'GET', url: '/oversight', perm: 'oversight.view', door: 'knbts', handler: ({ tx }) => national(tx) });

/** One answer feeds every chart: people, places, times and steps, as totals. */
export const statistics = async (tx: Tx, from: string, to: string, county: string | null) => (await tx`select knbts_api.statistics(${from}::date,${to}::date,${county}) s`)[0]!.s as Row;
route({ method: 'GET', url: '/oversight/statistics', perm: 'oversight.view', door: 'knbts', handler: async ({ tx, q }) => {
  const v = S.statistics.safeParse(q.to ? q : { ...q, to: nairobiDate(), from: addDays(nairobiDate(), -(Math.min(Math.max(Number(q.days) || 90, 1), 366) - 1)) }); if (!v.success) throw new Fail('INVALID', { fields: { to: 'range' } });
  return statistics(tx, v.data.from, v.data.to, v.data.county ?? null);
} });

/** Every drive KBBF has held, for the drive dashboards. The database leaves money out for everyone but KBBF. */
route({ method: 'GET', url: '/oversight/record', perm: 'oversight.view', door: 'knbts', handler: async ({ tx }) => ({ ...(await tx`select knbts_api.drive_record(${!env.testSystem}) r`)[0]!.r as Row, practice: env.testSystem }) });

const TEST: Record<string, string> = { HIV: 'HIV Ag/Ab', HEP_B: 'Hepatitis B', HEP_C: 'Hepatitis C', SYPHILIS: 'Syphilis', BLOOD_GROUP: 'Blood group', CROSSMATCH: 'Crossmatch' };
const year = (tx: Tx) => statistics(tx, addDays(nairobiDate(), -364), nairobiDate(), null);
const SEX: Record<string, string> = { M: 'Men', F: 'Women', O: 'Other' }, few = (n: number | null) => n ?? 'under 5';
/** KBBF's own record of drives, for the reports. Never a cost: the same file goes to the ministry. */
const record = async (tx: Tx) => (await tx`select knbts_api.drive_record(${!env.testSystem}) r`)[0]!.r.drives as Row[];
function sections(d: Awaited<ReturnType<typeof national>>, s: Row, r: Row[]) {
  const total = (key: (x: Row) => string) => { const m = new Map<string, [number, number]>(); for (const x of r) { const [n, u] = m.get(key(x)) ?? [0, 0]; m.set(key(x), [n + 1, u + x.units]); } return m; }, years = [...total((x) => x.date.slice(0, 4))].sort(), places = [...total((x) => x.county)].sort((a, b) => b[1][1] - a[1][1]);
  return [
    ...(r.length ? [
      { name: 'KBBF drives, year by year', head: ['Year', 'Drives', 'Units'], rows: [...years.map(([k, [n, u]]) => [k, n, u]), ['All', r.length, r.reduce((a, x) => a + x.units, 0)]] },
      { name: 'KBBF drives, by county', head: ['County', 'Drives', 'Units'], rows: places.map(([k, [n, u]]) => [k, n, u]) },
      { name: 'KBBF drives, every one', head: ['Date', 'Drive', 'Venue', 'County', 'Units'], rows: [...r].reverse().map((x) => [x.date, x.name, x.venue ?? '-', x.county, x.units]) }] : []),
    { name: 'Blood in stock', head: ['Blood type', 'Units', 'Expiring in 3 days', 'Days left (planning rate)'], rows: d.types.map((t) => [t.blood_type, t.units, t.expiring, t.days_left ?? 'no rate set']) },
    { name: 'Where the blood is', head: ['Stage', 'Units'], rows: d.stages.map((s) => [BAG_LABEL[s.status as BagStatus], s.n]) },
    { name: 'By month', head: ['Month', 'Drives', 'Donors', 'Units', 'Litres'], rows: d.monthly.map((m) => [String(m.month).slice(0, 7), m.drives, m.donors, m.bags, Math.round(m.volume_ml / 100) / 10]) },
    { name: 'Drives', head: ['Date', 'Drive', 'County', 'Status', 'Target', 'Units'], rows: d.drives.map((e) => [e.event_date, e.event_name, e.county, e.status.toLowerCase(), e.target_bag_count ?? '-', e.actual_bag_count]) },
    { name: 'Men and women, last 12 months', head: ['Group', 'Units'], rows: s.sex.map((x: Row) => [SEX[x.k], few(x.n)]) },
    { name: 'Age and sex, last 12 months', head: ['Age', 'Group', 'Units'], rows: s.age_sex.map((x: Row) => [x.band, SEX[x.sex], few(x.n)]) },
    { name: 'By sub-county, last 12 months', head: ['County', 'Sub-county', 'Units'], rows: s.sub_counties.slice(0, 60).map((x: Row) => [x.county, x.k, few(x.n)]) },
    { name: 'Test outcomes, last 90 days (totals)', head: ['Test', 'Pass', 'Fail', 'Inconclusive'], rows: Object.keys(TEST).map((t) => [TEST[t]!, ...['PASS', 'FAIL', 'INCONCLUSIVE'].map((r) => d.outcomes.find((o: Row) => o.test_type === t && o.result === r)?.n ?? 0)] as (string | number)[]) },
    { name: 'Centres', head: ['Centre', 'Open issues', 'Unsigned 24h+', 'Disposal 48h+', 'Expired', 'Hours to receive'], rows: d.compliance.map((c) => [c.name, c.open_discrepancies, c.unsigned_over_24h, c.disposal_over_48h, c.expired, c.avg_hours_to_receive ?? '-']) },
    { name: 'Corrections made by administrators', head: ['Month', 'Record', 'Number'], rows: d.overrides.map((o) => [String(o.month).slice(0, 7), o.entity_type.replace(/_/g, ' '), o.n]) },
  ];
}
route({ method: 'GET', url: '/oversight/report.pdf', perm: 'oversight.view', door: 'knbts', handler: async ({ tx, reply }) => { const d = await national(tx); return reply.header('content-type', 'application/pdf').header('content-disposition', `attachment; filename="KBBF-report-${nairobiDate()}.pdf"`).send(await reportPdf('National blood report', `As of ${niceDate(nairobiDate())}. Prepared for ${d.national_service} and the Ministry of Health.`, sections(d, await year(tx), await record(tx)))); } });
route({ method: 'GET', url: '/oversight/report.xlsx', perm: 'oversight.view', door: 'knbts', handler: async ({ tx, reply }) => {
  const sec = sections(await national(tx), await year(tx), await record(tx)); const sheets = sec.map((s) => ({ sheet: s.name.replace(/[\\/?*[\]:]/g, '').slice(0, 31), data: [s.head.map((value) => ({ value, fontWeight: 'bold' as const })), ...s.rows.map((r: (string | number)[]) => r.map((value) => ({ value })))] }));
  const buf = await (writeXlsx as any)(sheets).toBuffer(); return reply.header('content-type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').header('content-disposition', `attachment; filename="KBBF-report-${nairobiDate()}.xlsx"`).send(buf);
} });

/** For the national service's own systems. Every other method is refused before any route is looked up. */
export function knbtsApi(app: FastifyInstance) {
  app.addHook('onRequest', async (req, reply) => { if (req.url.startsWith('/api/v1/knbts/') && req.method !== 'GET') { await asSystem((tx) => tx`insert into bms.access_refusals(role,method,route) values ('KNBTS_API',${req.method},${req.url.split('?')[0]!.slice(0, 200)})`); return reply.code(403).send({ code: 'FORBIDDEN', message: 'This interface is read-only.', action: 'Use GET.' }); } });
  const door = (url: string, q: (tx: Tx, x: Row) => Promise<unknown>) => app.get('/api/v1/knbts/v1' + url, async (req, reply) => {
    try { limit('knbts:' + req.ip, 600); } catch { return reply.code(429).send({ code: 'RATE_LIMITED', message: 'Too many requests.', action: 'Slow down.' }); }
    const key = String(req.headers['x-api-key'] ?? ''); const ok = key && (await asSystem((tx) => tx`update bms.api_keys set last_used_at=now() where key_hash=${sha(key)} and revoked_at is null returning 1`)).length; if (!ok) return reply.code(401).send({ code: 'UNAUTHENTICATED', message: 'A valid X-Api-Key is needed.', action: 'Ask KBBF for a key.' });
    return { as_of: new Date().toISOString(), data: await withCtx('bms_knbts', { ip: req.ip }, (tx) => q(tx, req.query as Row)) };
  });
  door('/inventory', (tx, q) => tx`select * from knbts_api.inventory_summary where (${q.blood_type ?? ''}='' or blood_type::text=${q.blood_type ?? ''}) and (${q.centre ?? ''}='' or centre_id::text=${q.centre ?? ''}) and (${q.status ?? ''}='' or status::text=${q.status ?? ''})`);
  door('/drives', (tx) => tx`select * from knbts_api.drive_performance order by event_date desc limit 1000`);
  door('/test-outcomes', async (tx) => (await tx`select * from knbts_api.test_outcomes order by day desc limit 5000`).map((r) => ({ ...r, n: r.result === 'PASS' ? r.n : small(r.n) })));
}
