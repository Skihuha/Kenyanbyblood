import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays } from '@kbbf/shared';
import { ANSWERS, GOOD, type Kit, TESTS, boot, uuid, world } from './kit.js';
/** Busy drives with many hands at once: everyone presses twice, two people reach for the same donor, phones send the same thing again, and labels get mixed up. At the end every donor and every bag must be accounted for. */
let k: Kit, w: Awaited<ReturnType<typeof world>>; beforeAll(async () => { k = await boot(); w = await world(k); }); afterAll(() => k.close());
type Client = Kit extends { client: (...a: any) => infer C } ? C : never; type R = Awaited<ReturnType<Client['call']>>;
const DRIVES = 3, PEOPLE = 40, ok = (r: R[]) => r.filter((x) => x.status === 200), codes = (r: R[]) => [...new Set(r.map((x) => (x.status === 200 ? 'OK' : x.body?.code)))].sort(), pick = <T>(l: T[], i: number) => l[i % l.length]!;
const all = <T, U>(l: T[], f: (x: T, i: number) => Promise<U>) => Promise.all(l.map(f)), sql = <T = any>(f: (tx: any) => Promise<T>) => k.sys(f);
/** Fires both at the same moment and says that exactly one of them counted. */
const race = async (a: Promise<R>, b: Promise<R>, lost: string[], what: string) => { const [x, y] = await Promise.all([a, b]), won = ok([x, y]); expect(won.length, `${what}: ${JSON.stringify([x.status, x.body, y.status, y.body]).slice(0, 400)}`).toBe(1); expect(lost, what).toContain((x.status === 200 ? y : x).body.code); return x.status === 200 ? 0 : 1; };

describe('three drives on one day, 120 people', () => {
  interface Unit { ev: string; q: string; donor: string; bag: string }
  const nurses: Client[] = [], phlebs: Client[] = [], evs: string[] = [], units: Unit[] = []; let deferred = 0, extra = 0; const hand: { ev: string; h: string; bags: string[] }[] = []; let stored: string[] = [], atLab: string[] = [], n = 0;
  const at = (ev: string, p: string) => `/nurse/events/${ev}${p}`;
  beforeAll(async () => { for (let i = 0; i < 6; i++) { nurses.push(await k.as('NURSE')); phlebs.push(await k.as('PHLEBOTOMIST')); } for (let i = 0; i < DRIVES; i++) evs.push(await w.drive({ event_name: `Busy drive ${i + 1}`, nurse_ids: nurses.map((x) => x.user_id), phlebotomist_ids: phlebs.map((x) => x.user_id) })); });

  it('nurses: two check in the same person, two start the same screening, and everyone presses twice', async () => {
    const people = await all(Array.from({ length: DRIVES * PEOPLE }, (_, i) => i), async (i) => ({ i, ev: evs[i % DRIVES]!, d: await k.donor({ sex: i % 2 ? 'M' : 'F' }) }));
    await all(people, async ({ i, ev, d }) => {
      const a = pick(nurses, i), b = pick(nurses, i + 1), into = () => ({ queue_entry_id: uuid(), donor_ref: d.ref });
      await race(a.call('POST', at(ev, '/check-ins'), into()), b.call('POST', at(ev, '/check-ins'), into()), ['IN_QUEUE'], 'check-in'); const [e] = await sql((tx) => tx`select queue_entry_id from bms.donor_queue_entries where donor_id=${d.id}`), q = e.queue_entry_id as string;
      const won = await race(a.call('POST', at(ev, `/queue/${q}/start`)), b.call('POST', at(ev, `/queue/${q}/start`)), ['TAKEN'], 'start'), mine = won ? b : a, other = won ? a : b;
      expect((await other.call('POST', at(ev, `/queue/${q}/outcome`), GOOD)).status, 'a nurse finished a screening another nurse is holding').not.toBe(200);
      expect((await pick(phlebs, i).call('POST', at(ev, '/bags'), { bag_id: `EARLY${String(i).padStart(4, '0')}`, queue_entry_id: q, volume_ml: 450, collection_time: new Date().toISOString(), blood_type: null, entry_method: 'SCANNED' })).body.code).toBe('NOT_CLEARED');
      const off = i % 8 === 3, key = uuid(), out = off ? { ...GOOD, hb: 11, outcome: 'DEFERRED', reason: 'Low haemoglobin', until: addDays(w.today, 30) } : GOOD, r = await Promise.all([1, 2, 3].map(() => mine.call('POST', at(ev, `/queue/${q}/outcome`), out, { key }))); expect(codes(r), 'three presses of one outcome').toEqual(['OK']);
      if (off) deferred++; else units.push({ ev, q, donor: d.id, bag: `PRESS${String(++n).padStart(5, '0')}` });
    });
    const c = await sql((tx) => tx`select screening_status s, count(*)::int n from bms.donor_queue_entries where event_id = any(${evs}::uuid[]) group by 1`); expect(Object.fromEntries(c.map((x: any) => [x.s, x.n]))).toEqual({ CLEARED: units.length, DEFERRED: deferred }); expect(units.length + deferred).toBe(DRIVES * PEOPLE); expect((await told('donor.deferred'))).toBe(deferred);
  }, 90_000);

  it('phlebotomists: one bag for one person, one person for one bag, whoever is quickest', async () => {
    const body = (u: Unit, bag = u.bag) => ({ bag_id: bag, queue_entry_id: u.q, volume_ml: 450, collection_time: new Date().toISOString(), blood_type: null, entry_method: 'SCANNED' });
    expect((await nurses[0]!.call('POST', at(units[0]!.ev, '/bags'), body(units[0]!))).body.code, 'a nurse collected blood').toBe('FORBIDDEN');
    // every pair of neighbours first tries to use one label for two people
    const pairs = units.map((u, i) => [u, units[i + 1]] as const).filter((_, i) => i % 2 === 0);
    await all(pairs, async ([a, b], i) => { const p = pick(phlebs, i), o = pick(phlebs, i + 1); if (!b) { expect((await p.call('POST', at(a.ev, '/bags'), body(a))).status).toBe(200); return; }
      const won = await race(p.call('POST', at(a.ev, '/bags'), body(a)), o.call('POST', at(b.ev, '/bags'), body(b, a.bag)), ['BAG_DUPLICATE'], 'one label, two people'); if (won) { const x = a.bag; a.bag = b.bag; b.bag = x; } const left = won ? a : b, key = uuid(), sent = body(left);
      const r = await Promise.all([1, 2, 3].map(() => p.call('POST', at(left.ev, '/bags'), sent, { key, offline: true }))); expect(codes(r), 'one bag sent three times').toEqual(['OK']); });
    const again = await all(units.slice(0, 30), (u, i) => pick(phlebs, i).call('POST', at(u.ev, '/bags'), body(u, `TWICE${String(i).padStart(4, '0')}`))); expect(ok(again), 'a second bag from one person').toHaveLength(0);
    const rows = await sql((tx) => tx`select bag_id, donor_id, event_id from bms.blood_bags`); expect(rows).toHaveLength(units.length); expect(new Map(rows.map((x: any) => [x.bag_id, x.donor_id]))).toEqual(new Map(units.map((u) => [u.bag, u.donor])));
    for (const ev of evs) { const [e] = await sql((tx) => tx`select actual_bag_count n from bms.drive_events where event_id=${ev}`); expect(e.n).toBe(units.filter((u) => u.ev === ev).length); }
  }, 90_000);

  it('a donor whose blood was taken today cannot be taken again at the next drive', async () => { const u = units[0]!, ev = evs.find((x) => x !== u.ev)!, [d] = await sql((tx) => tx`select donor_ref from bms.donors where donor_id=${u.donor}`), c = await nurses[0]!.call('POST', at(ev, '/check-ins'), { queue_entry_id: uuid(), donor_ref: d.donor_ref }); expect(c.status).toBe(200); { const q = c.body.queue_entry_id; await nurses[0]!.call('POST', at(ev, `/queue/${q}/start`), { acknowledge_note: 'Pressed on anyway' }); expect((await nurses[0]!.call('POST', at(ev, `/queue/${q}/outcome`), GOOD)).body.code).toBe('NOT_CLEARABLE'); expect((await nurses[0]!.call('POST', at(ev, `/queue/${q}/outcome`), { ...GOOD, outcome: 'DEFERRED', reason: 'Gave blood today', until: addDays(w.today, 90) })).status).toBe(200); } });

  it('someone cleared at two drives before either took blood is recorded twice, and KBBF is told', async () => {
    const d = await k.donor({ sex: 'M' }), a = await w.drive(), b = await w.drive(), qs: string[] = []; for (const ev of [a, b]) { const q = (await w.nurse.call('POST', at(ev, '/check-ins'), { queue_entry_id: uuid(), donor_ref: d.ref })).body.queue_entry_id; expect((await w.nurse.call('POST', at(ev, `/queue/${q}/outcome`), GOOD)).status).toBe(200); qs.push(q); }
    for (const [i, ev] of [a, b].entries()) expect((await w.phleb.call('POST', at(ev, '/bags'), { bag_id: `BOTH0000${i}`, queue_entry_id: qs[i], volume_ml: 450, collection_time: new Date().toISOString(), blood_type: null, entry_method: 'SCANNED' })).status).toBe(200); expect(await told('admin.rest_period')).toBe(1); extra = 2;
  });

  it('closing and handing over: two nurses finish at once, and nothing goes twice', async () => {
    await all(evs, async (ev, i) => { const bags = units.filter((u) => u.ev === ev).map((u) => u.bag), a = pick(nurses, i), b = pick(nurses, i + 1); const c = await Promise.all([a, b].map((x) => x.call('POST', at(ev, '/close'), { bags: bags.length }))); expect(ok(c).length).toBeGreaterThan(0);
      expect((await a.call('POST', at(ev, '/check-ins'), { queue_entry_id: uuid(), donor_ref: 'don_AAAAAAAA' })).body.code).toBe('DRIVE_CLOSED'); const ids = [uuid(), uuid()] as const, go = (x: Client, h: string) => x.call('POST', at(ev, '/handovers'), { handover_id: h, destination_id: w.sub, bag_ids: bags }), r = await Promise.all([go(a, ids[0]), go(b, ids[1])]); expect(ok(r), JSON.stringify(r.map((x) => x.body))).toHaveLength(1); hand.push({ ev, h: ids[r[0]!.status === 200 ? 0 : 1], bags }); });
    const [x] = await sql((tx) => tx`select count(*)::int n, count(distinct bag_id)::int d from bms.drive_handover_bags`); expect(x).toEqual({ n: units.length, d: units.length });
  }, 60_000);

  it('the centre: a lost bag and a stranger are caught, and the rest is stored once', async () => {
    for (const [i, { h, bags }] of hand.entries()) { const url = `/srbtc/handovers/${h}/receipt`; if (i === 0) { const seen = [...bags.slice(1), 'STRANGER01'], r = await w.srbtc.call('POST', url, { bag_ids: seen }); expect(r.body).toMatchObject({ matched: false, missing: [bags[0]], extra: ['STRANGER01'] }); await w.srbtc.call('POST', url, { bag_ids: seen, report: true, note: 'One missing, one unknown' }); expect((await w.srbtc.call('POST', url, { bag_ids: bags })).body.code).toBe('HELD');
        const d = (await w.admin.call('GET', '/admin/discrepancies')).body.find((x: any) => x.handover_id === h), fix = { resolution: 'MARKED_LOST', justification: 'The courier confirmed that one bag was lost on the road' }, z = await Promise.all([1, 2].map(() => w.admin.call('POST', `/admin/discrepancies/${d.discrepancy_id}/resolve`, fix))); expect(ok(z), 'one problem solved twice').toHaveLength(1); bags.shift(); }
      const r = await Promise.all([1, 2, 3].map(() => w.srbtc.call('POST', url, { bag_ids: bags }))); expect(ok(r).filter((x) => x.body.matched), 'one box received three times').toHaveLength(1); }
    stored = hand.flatMap((x) => x.bags); const half = Math.ceil(stored.length / 2), put = (l: string[]) => w.srbtc.call('POST', '/srbtc/storage', { bag_ids: l, fridge_unit_id: 'FRIDGE-01', temperature: 4 }); await k.sys((tx) => tx`update bms.fridge_units set slots=500 where fridge_unit_id='FRIDGE-01'`); const s = await Promise.all([put(stored.slice(0, half)), put(stored.slice(0, half)), put(stored.slice(half))]); expect(ok(s), JSON.stringify(s.map((x) => x.body)).slice(0, 300)).toHaveLength(2);
  }, 60_000);

  it('dispatch: a bag cannot be on two vans', async () => { const send = () => { const id = uuid(); return w.srbtc.call('POST', '/srbtc/transfers', { transfer_id: id, request_id: null, rbtc_centre_id: w.lab, bag_ids: stored, expected_arrival: null, confirm_skip: true }).then((r) => ({ ...r, id })); }; const r = await Promise.all([send(), send()]), won = r.filter((x) => x.status === 200); expect(won, JSON.stringify(r.map((x) => x.body)).slice(0, 300)).toHaveLength(1); const got = await Promise.all([1, 2].map(() => w.rbtc.call('POST', `/rbtc/transfers/${won[0]!.id}/receipt`, { bag_ids: stored }))); expect(ok(got).filter((x) => x.body.matched)).toHaveLength(1); atLab = stored; expect((await w.rbtc.call('POST', '/rbtc/queue', { bag_ids: atLab })).status).toBe(200); }, 60_000);

  it('the laboratory: 105 bags tested side by side, and only clean ones reach the stock', async () => {
    const bad = new Set(atLab.filter((_, i) => i % 12 === 5)); await all(atLab, async (bag, i) => { const by = i % 2 ? w.rbtc : w.rbtc2, not = i % 2 ? w.rbtc2 : w.rbtc, ids: string[] = []; for (const t of TESTS) { const body = { test_type: t, result: bad.has(bag) && t === TESTS[i % 4] ? 'FAIL' : 'PASS', ...(t === 'BLOOD_GROUP' ? { lab_blood_type: pick(['O+', 'A+', 'B+', 'O-'], i) } : {}) }, r = await Promise.all([1, 2].map(() => by.call('POST', `/rbtc/bags/${bag}/results`, body))); expect(ok(r), `${t} saved twice: ${JSON.stringify(r.map((x) => x.body))}`).toHaveLength(1); ids.push(ok(r)[0]!.body.result_id); if (t === 'HIV') expect((await by.call('POST', `/rbtc/bags/${bag}/sign-off`, { result_ids: ids })).body?.status, 'published after one test').not.toBe('IN_INVENTORY'); }
      const rest = ids.slice(1); expect((await not.call('POST', `/rbtc/bags/${bag}/sign-off`, { result_ids: rest })).body.code).toBe('WRONG_SIGNER'); await Promise.all([1, 2].map(() => by.call('POST', `/rbtc/bags/${bag}/sign-off`, { result_ids: rest }))); });
    const s = await sql((tx) => tx`select bag_id, status from bms.blood_bags where bag_id = any(${atLab})`); for (const x of s) expect(x.status, x.bag_id).toBe(bad.has(x.bag_id) ? 'REJECTED' : 'IN_INVENTORY');
    // the same total, seen from every side
    const good = atLab.length - bad.size, ps = (await w.ps.call('GET', '/oversight')).body; expect(ps.totals.available).toBe(good); expect((await told('donor.unit_cleared'))).toBe(good); const [t] = await sql((tx) => tx`select count(*)::int n, count(*) filter (where status='DISCARDED')::int lost from bms.blood_bags`); expect(t).toEqual({ n: units.length + extra, lost: 1 }); expect(good + bad.size + 1).toBe(units.length);
    for (const bag of atLab.slice(0, 5)) { const log = (await w.admin.call('GET', `/admin/bags/${bag}/trace`)).body.log.map((x: any) => x.to_status); expect(new Set(log).size, 'a step written twice in the history').toBe(log.length); }
  }, 120_000);
});
const told = async (key: string) => (await k.sys((tx) => tx`select count(*)::int n from bms.notifications where template_key=${key}`))[0].n as number;

it('a hundred people book the last ten places, and only ten get one', async () => {
  const ev = await w.drive({ event_date: addDays(w.today, 12), start_time: '08:00', end_time: '09:00', slot_minutes: 60, slot_capacity: 10 }), [s] = await k.sys((tx) => tx`select slot_id from bms.drive_slots where event_id=${ev}`), d = await all(Array.from({ length: 100 }), () => k.donor({ account: true }));
  const r = await all(d, (x) => x.me.call('POST', '/donor/bookings', { event_id: ev, slot_id: s.slot_id, answers: ANSWERS })); expect(ok(r), codes(r).join()).toHaveLength(10); const [b] = await k.sys((tx) => tx`select booked from bms.drive_slots where slot_id=${s.slot_id}`); expect(b.booked).toBe(10);
}, 60_000);
