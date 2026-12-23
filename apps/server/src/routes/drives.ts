import { S, nairobiDate } from '@kbbf/shared';
import { type C, Fail, route } from '../http.js';
import { type Row, type Tx, annotate, publish } from '../db.js';
import { link, niceDate, tellAdmin, tellDonor, tellStaff } from '../notify.js';
import { handOver, saveBag } from './nurse.js';

/** KBBF runs every drive. The national service creates drives too, and manages the ones its own team created. */
async function mine(c: C, lock = true): Promise<Row> {
  const [e] = lock ? await c.tx`select e.*, u.role as owner_role from bms.drive_events e join bms.users u on u.user_id=e.created_by where event_id=${c.p.id} for update of e` : await c.tx`select e.*, u.role as owner_role from bms.drive_events e join bms.users u on u.user_id=e.created_by where event_id=${c.p.id}`;
  if (!e) throw new Fail('NOT_FOUND'); if (lock && c.user.role === 'KNBTS' && e.owner_role !== 'KNBTS') throw new Fail('NOT_YOUR_DRIVE'); return e;
}
async function centre(tx: Tx, id: string) { const [x] = await tx`select centre_id, centre_type, name from bms.centres where centre_id=${id} and is_active`; if (!x) throw new Fail('INVALID', { fields: { centre_id: 'unknown' } }); return x; }
/** Rebuilds the arrival times. A time people have booked is closed to new bookings, never deleted. */
async function slots(tx: Tx, id: string, date: string, from: string, to: string, minutes: number, cap: number) {
  await tx`update bms.drive_slots set closed=true where event_id=${id}`;
  await tx`insert into bms.drive_slots(event_id,starts_at,ends_at,capacity)
    select ${id}, t, least(t+make_interval(mins=>${minutes}), (${date + ' ' + to}::timestamp at time zone 'Africa/Nairobi')), ${cap}
    from generate_series(${date + ' ' + from}::timestamp at time zone 'Africa/Nairobi', (${date + ' ' + to}::timestamp at time zone 'Africa/Nairobi') - interval '1 minute', make_interval(mins=>${minutes})) t
    on conflict (event_id,starts_at) do update set closed=false, ends_at=excluded.ends_at, capacity=greatest(excluded.capacity, bms.drive_slots.booked)`;
}
const TEAM = [['nurse_ids', 'NURSE'], ['phlebotomist_ids', 'PHLEBOTOMIST']] as const;
async function setTeam(c: C, id: string, b: Row) {
  const { tx } = c; for (const [field, role] of TEAM) { const want = b[field] as string[], ok = want.length ? await tx`select user_id from bms.users where user_id in ${tx(want)} and role::text=${role} and is_active` : []; if (ok.length !== new Set(want).size) throw new Fail('INVALID', { fields: { [field]: 'unknown' } }); }
  const ids: string[] = [...new Set<string>([...b.nurse_ids, ...b.phlebotomist_ids])];
  const before = new Set((await tx`select nurse_id from bms.drive_event_nurses where event_id=${id} and removed_at is null`).map((r) => r.nurse_id));
  await tx`update bms.drive_event_nurses set removed_at=now() where event_id=${id} and removed_at is null and not (nurse_id=any(${ids}::uuid[]))`;
  for (const n of ids) await tx`insert into bms.drive_event_nurses(event_id,nurse_id) values (${id},${n}) on conflict (event_id,nurse_id) do update set removed_at=null, joined_at=case when bms.drive_event_nurses.removed_at is null then bms.drive_event_nurses.joined_at end`;
  const [e] = await tx`select event_name, event_date, venue_name, status from bms.drive_events where event_id=${id}`;
  if (e!.status === 'ACTIVE') for (const n of ids.filter((x) => !before.has(x))) await tellStaff(tx, [{ user_id: n }], 'staff.assigned', `asg:${id}:${n}:${Date.now()}`, `You are on the team for ${e!.event_name}, ${niceDate(e!.event_date)}, ${e!.venue_name}. Open it and press Join.`, '/nurse', true);
}
const tellBooked = async (tx: Tx, e: Row, change: string, key: string) => { for (const q of await tx`select donor_id, queue_entry_id from bms.donor_queue_entries where event_id=${e.event_id} and screening_status='PENDING'`) await tellDonor(tx, q.donor_id, 'donor.drive_changed', `${key}:${q.queue_entry_id}`, { event_name: e.event_name, change, link: link('/me/events') }, '/me/events'); };
const columns = (b: Row) => ({ event_name: b.event_name, event_kind: b.event_kind, description: b.description || null, image_path: b.image, event_date: b.event_date, start_time: b.start_time, end_time: b.end_time, venue_name: b.venue_name, venue_address: b.venue_address, county: b.county, sub_county: b.sub_county || null, venue_latitude: b.latitude ?? null, venue_longitude: b.longitude ?? null, target_bag_count: b.target_bag_count ?? null });

route({ method: 'GET', url: '/drives', perm: 'drives.view', handler: async ({ tx }) => tx`
  select e.*, c.name as centre_name, u.full_name as created_by_name, u.role as owner_role, (select count(*)::int from bms.donor_queue_entries q where q.event_id=e.event_id and q.screening_status not in ('WITHDRAWN','NO_SHOW')) as donors_booked,
    (select count(*)::int from bms.drive_event_nurses n where n.event_id=e.event_id and removed_at is null) as team
  from bms.drive_events e join bms.centres c on c.centre_id=e.nearest_centre_id join bms.users u on u.user_id=e.created_by where e.event_date>=bms.today()-400 order by e.event_date desc limit 1000` });
route({ method: 'GET', url: '/drives/options', perm: 'drives.view', handler: async ({ tx }) => ({ centres: await tx`select centre_id, name, centre_type, county, latitude, longitude from bms.centres where is_active order by name`, nurses: await tx`select user_id, full_name from bms.users where role='NURSE' and is_active order by full_name`, phlebotomists: await tx`select user_id, full_name from bms.users where role='PHLEBOTOMIST' and is_active order by full_name` }) });
route({ method: 'GET', url: '/drives/:id', perm: 'drives.view', handler: async (c) => { const e = await mine(c, false), { tx } = c; return { ...e, can_edit: c.user.role === 'KBBF_ADMIN' || e.owner_role === 'KNBTS',
  centre: (await tx`select centre_id, name, centre_type, county from bms.centres where centre_id=${e.nearest_centre_id}`)[0],
  team: await tx`select u.user_id, u.full_name, u.role, n.joined_at from bms.drive_event_nurses n join bms.users u on u.user_id=n.nurse_id where n.event_id=${e.event_id} and removed_at is null order by u.role, u.full_name`,
  slots: await tx`select slot_id, starts_at, ends_at, capacity, booked from bms.drive_slots where event_id=${e.event_id} and not closed order by starts_at`,
  counts: Object.fromEntries((await tx`select case when screening_status='PENDING' and arrived_at is null then 'EXPECTED' else screening_status::text end as s, count(*)::int n from bms.donor_queue_entries where event_id=${e.event_id} group by 1`).map((r) => [r.s, r.n])),
  handovers: await tx`select h.handover_id, h.bag_count_logged, h.handover_time, h.receipt_confirmed, h.bag_count_received, h.discrepancy_flagged, c.name as destination from bms.drive_handovers h join bms.centres c on c.centre_id=h.destination_id where event_id=${e.event_id}` }; } });
route({ method: 'POST', url: '/drives', perm: 'drives.manage', body: S.drive, handler: async (c) => {
  const { tx, body: b } = c; if (b.event_date < nairobiDate()) throw new Fail('INVALID', { fields: { event_date: 'past' } }); const cn = await centre(tx, b.centre_id);
  const [e] = await tx`insert into bms.drive_events ${tx({ ...columns(b), nearest_centre_id: cn.centre_id, nearest_centre_type: cn.centre_type } as any)} returning event_id`;
  if (b.blood_types_needed.length) await tx`update bms.drive_events set blood_types_needed=${b.blood_types_needed}::text[]::bms.abo_rh[] where event_id=${e!.event_id}`;
  await slots(tx, e!.event_id, b.event_date, b.start_time, b.end_time, b.slot_minutes, b.slot_capacity); await setTeam(c, e!.event_id, b); return { event_id: e!.event_id };
} });
route({ method: 'PUT', url: '/drives/:id', perm: 'drives.manage', body: S.drive, handler: async (c) => {
  const e = await mine(c), { tx, body: b } = c; if (e.status !== 'DRAFT') throw new Fail('LOCKED_RECORD'); if (b.event_date < nairobiDate()) throw new Fail('INVALID', { fields: { event_date: 'past' } }); const cn = await centre(tx, b.centre_id);
  await tx`update bms.drive_events set ${tx({ ...columns(b), nearest_centre_id: cn.centre_id, nearest_centre_type: cn.centre_type } as any)}, blood_types_needed=${b.blood_types_needed}::text[]::bms.abo_rh[] where event_id=${e.event_id}`;
  await slots(tx, e.event_id, b.event_date, b.start_time, b.end_time, b.slot_minutes, b.slot_capacity); await setTeam(c, e.event_id, b);
} });
route({ method: 'POST', url: '/drives/:id/activate', perm: 'drives.manage', body: S.empty, handler: async (c) => {
  const e = await mine(c), { tx } = c; if (e.event_date < nairobiDate()) throw new Fail('INVALID', { fields: { event_date: 'past' } }); await tx`update bms.drive_events set status='ACTIVE' where event_id=${e.event_id}`;
  for (const n of await tx`select nurse_id from bms.drive_event_nurses where event_id=${e.event_id} and removed_at is null`) await tellStaff(tx, [{ user_id: n.nurse_id }], 'staff.assigned', `asg:${e.event_id}:${n.nurse_id}`, `You are on the team for ${e.event_name}, ${niceDate(e.event_date)}, ${e.venue_name}. Open it and press Join.`, '/nurse', true);
  if (c.user.role === 'KNBTS') await tellAdmin(tx, 'admin.drive_published', 'pub:' + e.event_id, `The national service published a drive: ${e.event_name}, ${niceDate(e.event_date)}.`, '/admin/drives/' + e.event_id);
} });
route({ method: 'PUT', url: '/drives/:id/nurses', perm: 'drives.manage', body: S.nurses, handler: async (c) => { const e = await mine(c); if (!['DRAFT', 'ACTIVE'].includes(e.status)) throw new Fail('LOCKED_RECORD'); await setTeam(c, e.event_id, c.body); } });
route({ method: 'POST', url: '/drives/:id/cancel', perm: 'drives.manage', body: S.cancel, handler: async (c) => {
  const e = await mine(c), { tx } = c; await annotate(tx, c.body.reason); await tx`update bms.drive_events set status='CANCELLED' where event_id=${e.event_id}`; await tellBooked(tx, e, 'it has been cancelled', 'cancel');
  for (const n of await tx`select nurse_id from bms.drive_event_nurses where event_id=${e.event_id} and removed_at is null`) await tellStaff(tx, [{ user_id: n.nurse_id }], 'staff.cancelled', `can:${e.event_id}`, `${e.event_name} on ${niceDate(e.event_date)} is cancelled.`, '/nurse', true);
} });
route({ method: 'POST', url: '/drives/:id/reschedule', perm: 'drives.manage', body: S.reschedule, handler: async (c) => {
  const e = await mine(c), { tx, body: b } = c; if (!['DRAFT', 'ACTIVE'].includes(e.status)) throw new Fail('LOCKED_RECORD'); if (e.actual_bag_count) throw new Fail('HAS_BAGS'); if (b.event_date < nairobiDate()) throw new Fail('INVALID', { fields: { event_date: 'past' } });
  const [s] = await tx`select extract(epoch from min(ends_at-starts_at))::int/60 as m, max(capacity) as cap from bms.drive_slots where event_id=${e.event_id} and not closed`;
  await annotate(tx, b.reason); await tx`update bms.drive_events set event_date=${b.event_date}, start_time=${b.start_time}, end_time=${b.end_time} where event_id=${e.event_id}`;
  // Bookings stay; their old arrival time no longer exists, so donors choose again or simply come
  await tx`update bms.donor_queue_entries set slot_id=null where event_id=${e.event_id} and screening_status='PENDING'`; await tx`update bms.drive_slots set booked=0 where event_id=${e.event_id}`;
  await slots(tx, e.event_id, b.event_date, b.start_time, b.end_time, Math.max(10, s!.m || 60), s!.cap || 10); await tellBooked(tx, e, `it is now on ${niceDate(b.event_date)} from ${b.start_time}`, 'move:' + b.event_date);
} });
route({ method: 'POST', url: '/drives/:id/destination', perm: 'drives.manage', body: S.destination, handler: async (c) => {
  const e = await mine(c), { tx } = c, cn = await centre(tx, c.body.centre_id); if (e.status === 'CANCELLED') throw new Fail('LOCKED_RECORD'); await annotate(tx, c.body.justification, 'OVERRIDE'); await tx`update bms.drive_events set nearest_centre_id=${cn.centre_id}, nearest_centre_type=${cn.centre_type} where event_id=${e.event_id}`; await publish(tx, 'queue:' + e.event_id); await publish(tx, 'inbound:' + e.nearest_centre_id); await publish(tx, 'inbound:' + cn.centre_id);
} });
route({ method: 'POST', url: '/admin/drives/:id/correct-bag', perm: 'admin.override', reauth: true, body: S.bag.extend({ justification: S.justify.shape.justification }), handler: async (c) => { const e = await mine(c); await annotate(c.tx, c.body.justification, 'OVERRIDE'); await saveBag(c, e, { ...c.body, entry_method: 'SCANNED' }); return { bag_id: c.body.bag_id }; } });
route({ method: 'POST', url: '/admin/drives/:id/supplementary-handover', perm: 'admin.override', reauth: true, body: S.handover.extend({ justification: S.justify.shape.justification }), handler: async (c) => {
  const e = await mine(c), { tx } = c; if (e.status !== 'COMPLETE') throw new Fail('STATE'); const [first] = await tx`select handover_id from bms.drive_handovers where event_id=${e.event_id} order by created_at limit 1`; await annotate(tx, c.body.justification, 'OVERRIDE'); return handOver(c, e, c.body, first?.handover_id ?? null);
} });
