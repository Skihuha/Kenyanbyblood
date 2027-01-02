import { type Clinical, S, ageOn, clearanceBlocks, nairobiDate, restBlock, FORM_VERSION, type VisitForm, formLeft, questionnaireFlags } from '@kbbf/shared';
import { type C, Fail, limit, route } from '../http.js';
import { type Row, type Tx, annotate, elevated, publish, settings } from '../db.js';
import { encrypt, idHash, pepper } from '../crypto.js';
import { link, niceDate, render, tellAdmin, tellDonor, tellStaff, templateFor } from '../notify.js';

/** A nurse or phlebotomist may work a drive they are assigned to while it is active, or afterwards until its bags are handed over. */
async function drive(c: C, id = c.p.id): Promise<Row> {
  const [e] = await c.tx`select e.*, cn.name as centre_name, cn.address as centre_address, cn.phone as centre_phone from bms.drive_events e join bms.centres cn on cn.centre_id=e.nearest_centre_id
    where e.event_id=${id} and (${c.user.role}='KBBF_ADMIN' or bms.is_my_event(e.event_id))`;
  if (!e || (c.user.role !== 'KBBF_ADMIN' && e.status === 'DRAFT')) throw new Fail('NOT_FOUND'); return e;
}
const open = (e: Row) => { if (e.status !== 'ACTIVE') throw new Fail('DRIVE_CLOSED'); };
async function entry(c: C, lock = true) {
  const [q] = lock ? await c.tx`select * from bms.donor_queue_entries where queue_entry_id=${c.p.q} and event_id=${c.p.id} for update` : await c.tx`select * from bms.donor_queue_entries where queue_entry_id=${c.p.q} and event_id=${c.p.id}`;
  if (!q) throw new Fail('NOT_FOUND'); return q;
}
const clinical = async (tx: Tx) => (await settings(tx)).clinical as Clinical;
const ping = (c: C) => publish(c.tx, 'queue:' + c.p.id);

route({ method: 'GET', url: '/nurse/events', perm: 'nurse.view', handler: async ({ tx, user }) => tx`
  select e.event_id, e.event_name, e.event_date, e.start_time, e.end_time, e.venue_name, e.county, e.status, e.image_path, e.actual_bag_count, e.target_bag_count,
    (select count(*)::int from bms.blood_bags b where b.event_id=e.event_id and b.status='COLLECTED') as bags_to_hand_over, (select name from bms.centres c where c.centre_id=e.nearest_centre_id) as centre_name,
    (select n.joined_at from bms.drive_event_nurses n where n.event_id=e.event_id and n.nurse_id=${user.user_id} and n.removed_at is null) as joined_at, (select count(*)::int from bms.donor_queue_entries q where q.event_id=e.event_id and q.screening_status not in ('WITHDRAWN','NO_SHOW')) as registered
  from bms.drive_events e where (${user.role}='KBBF_ADMIN' or bms.is_my_event(e.event_id)) and (e.status='ACTIVE' or (e.status='COMPLETE' and (e.event_date>=bms.today()-14
    or exists(select 1 from bms.blood_bags b where b.event_id=e.event_id and b.status='COLLECTED')))) order by (e.event_date=bms.today()) desc, (e.status='ACTIVE') desc, e.event_date limit 40` });

/** The donor's own words, written down by the nurse who asked. */
const signed = (f: VisitForm, by: string) => ({ ...f, signed: { at: new Date().toISOString(), by } }) as VisitForm;
/** Everything one drive needs, also the offline pack: names, references and flags. No ID number, phone or email. */
route({ method: 'GET', url: '/nurse/events/:id/state', perm: 'nurse.view', handler: async (c) => {
  const e = await drive(c), { tx } = c, s = await settings(tx), collector = c.user.role === 'PHLEBOTOMIST';
  const [n] = await tx`select count(*) filter (where screening_status='PENDING' and arrived_at is null)::int expected, count(*) filter (where screening_status='PENDING' and arrived_at is not null)::int waiting, count(*) filter (where screening_status='IN_SCREENING')::int with_nurse, count(*) filter (where screening_status='CLEARED')::int cleared from bms.donor_queue_entries where event_id=${e.event_id}`;
  return { event: e, counts: n, team: await tx`select u.user_id, u.full_name, u.role, n.joined_at from bms.drive_event_nurses n join bms.users u on u.user_id=n.nurse_id where n.event_id=${e.event_id} and n.removed_at is null order by u.role, u.full_name`, clinical: s.clinical, support_phone: s.display.support_phone, server_time: new Date().toISOString(),
    entries: await tx`select q.queue_entry_id, q.donor_id, q.source, q.self_arrived, q.queue_number, q.arrived_at, q.nurse_id, u.full_name as nurse_name, q.screening_status, q.screening_started_at, q.cleared_at, sl.starts_at as slot_at,
        case when q.nurse_id=${c.user.user_id} or ${c.user.role}='KBBF_ADMIN' then q.deferral_reason end as deferral_reason, case when not ${collector} then q.deferral_until end as deferred_to,
        d.donor_ref, d.first_name, d.last_name, d.sex, d.age, d.blood_type, d.blood_type_confirmed, case when not ${collector} then coalesce(q.answers,d.questionnaire_json->'answers') end as answers, case when ${collector} then '{}' when q.answers is not null then q.answer_flags else d.questionnaire_flags end as flags, q.answers_at, d.deferral_until, d.medical_hold, d.donations, d.last_donation
      from bms.donor_queue_entries q join bms.staff_donor_card d using(donor_id) left join bms.drive_slots sl on sl.slot_id=q.slot_id left join bms.users u on u.user_id=q.nurse_id
      where q.event_id=${e.event_id} and (not ${collector} or q.screening_status in ('CLEARED','COLLECTED')) order by q.queue_number nulls last, sl.starts_at nulls last, q.created_at`,
    bags: await tx`select b.bag_id, b.queue_entry_id, b.volume_ml, b.volume_confirmed, b.collection_time, case when b.status in ('COLLECTED','IN_TRANSIT') then b.status::text else 'RECEIVED' end as status, b.handover_id, b.notes, b.onsite_tests, u.full_name as nurse_name from bms.blood_bags b join bms.users u on u.user_id=b.nurse_id where b.event_id=${e.event_id} order by b.created_at`,
    handovers: await tx`select h.handover_id, h.bag_count_logged, h.handover_time, h.receipt_confirmed, h.receipt_confirmed_at, h.bag_count_received, h.discrepancy_flagged, h.deposited_note, cn.name as destination from bms.drive_handovers h join bms.centres cn on cn.centre_id=h.destination_id where h.event_id=${e.event_id} order by h.handover_time` };
} });

/** "Join this drive": KBBF sees who on the team is taking part. */
route({ method: 'POST', url: '/nurse/events/:id/join', perm: 'nurse.join', body: S.empty, handler: async (c) => {
  const e = await drive(c); if (e.status !== 'ACTIVE') throw new Fail('DRIVE_CLOSED');
  await elevated(c.tx, () => c.tx`update bms.drive_event_nurses set joined_at=coalesce(joined_at,now()) where event_id=${e.event_id} and nurse_id=${c.user.user_id} and removed_at is null`); await ping(c);
} });
/** Nobody has to scan anything to join a drive (D39). The team types a phone number or an email, and the person gets the link. */
route({ method: 'POST', url: '/nurse/events/:id/link', perm: 'nurse.link', body: S.driveLink, handler: async (c) => {
  const e = await drive(c), { tx, body: b, user } = c; if (e.status !== 'ACTIVE') throw new Fail('DRIVE_CLOSED'); if (e.event_date !== nairobiDate()) throw new Fail('NOT_TODAY'); limit('link:' + user.user_id, 200, 60);
  const to = 'phone' in b ? b.phone : b.email, near = pepper(`${e.event_id}:${to}`).toString('hex').slice(0, 24); // only a keyed fingerprint, never the address; the worker clears the address after sending
  return elevated(tx, async () => {
    const [twice] = await tx`select count(*)::int n, max(created_at)>now()-interval '1 minute' as just from bms.notifications where dedupe_key like ${'link:' + near + ':%'}`; if (twice!.just) throw new Fail('CODE_WAIT'); if (twice!.n >= 3) throw new Fail('RATE_LIMITED');
    const text = render((await templateFor(tx, 'drive.link', b.language))!, { event_name: e.event_name, link: link('/at/' + e.event_id) });
    await tx`insert into bms.notifications(dedupe_key,channel,template_key,params,entity_type,entity_id) values (${`link:${near}:${twice!.n}`},${'phone' in b ? 'SMS' : 'EMAIL'},'drive.link',${tx.json({ text, to, subject: 'Register to give blood at ' + e.event_name })},'drive',${e.event_id})`; return { sent: true };
  });
} });
/** A donor who felt unwell. Written once by someone who was there; KBBF is told and calls the donor. */
route({ method: 'POST', url: '/nurse/events/:id/reactions', perm: 'nurse.reaction', body: S.reaction, handler: async (c) => {
  const { tx, body: b, user } = c; await drive(c); const [bag] = await tx`select 1 from bms.blood_bags where bag_id=${b.bag_id} and event_id=${c.p.id}`; if (!bag) throw new Fail('BAG_UNKNOWN');
  await tx`insert into bms.donor_reactions(reaction_id,event_id,bag_id,what,care,recorded_by) values (${b.reaction_id},${c.p.id},${b.bag_id},${b.what},${b.care},${user.user_id})`; await tellAdmin(tx, 'admin.reaction', 'react:' + b.reaction_id, `A donor felt unwell after giving bag ${b.bag_id}. Open it and call the donor.`, '/admin/trace?bag=' + b.bag_id);
} });
async function numberFor(tx: Tx, event: string) { const [n] = await tx`update bms.drive_events set next_queue_number=next_queue_number+1 where event_id=${event} returning next_queue_number-1 as n`; return n!.n as number; }
/** Adds a known donor to the queue. A device working offline may have invented an ID for someone already booked, so the real one is returned. */
async function join(c: C, donor_id: string, wanted: string, source: 'PRE_REGISTERED' | 'WALK_IN') {
  const { tx, p } = c, [q] = await tx`select * from bms.donor_queue_entries where event_id=${p.id} and donor_id=${donor_id} for update`;
  if (q?.arrived_at) { // the same person checked in on two devices without signal is one person, not a problem
    if (c.req.headers['x-offline'] === '1') return { queue_entry_id: q.queue_entry_id, queue_number: q.queue_number, remap: { from: wanted, to: q.queue_entry_id } };
    throw new Fail('IN_QUEUE', { queue_entry_id: q.queue_entry_id });
  }
  const n = await numberFor(tx, p.id);
  if (q) { if (q.screening_status === 'WITHDRAWN') await tx`update bms.donor_queue_entries set screening_status='PENDING' where queue_entry_id=${q.queue_entry_id}`; await tx`update bms.donor_queue_entries set queue_number=${n}, arrived_at=now() where queue_entry_id=${q.queue_entry_id}`; }
  else await tx`insert into bms.donor_queue_entries(queue_entry_id,donor_id,event_id,source,queue_number,arrived_at) values (${wanted},${donor_id},${p.id},${source},${n},now())`;
  await ping(c); return { queue_entry_id: q?.queue_entry_id ?? wanted, queue_number: n, ...(q && q.queue_entry_id !== wanted ? { remap: { from: wanted, to: q.queue_entry_id } } : {}) };
}
route({ method: 'POST', url: '/nurse/events/:id/check-ins', perm: 'nurse.checkin', body: S.checkIn, handler: async (c) => {
  open(await drive(c)); const { tx, body } = c;
  const ids = body.id_number ? [idHash('NATIONAL_ID', body.id_number), idHash('PASSPORT', body.id_number)] : [null];
  let donor: string | null = null; for (const h of ids) donor ??= (await tx`select bms.find_donor(${body.donor_ref ?? null},${h}) as id`)[0]!.id;
  if (!donor) throw new Fail('DONOR_UNKNOWN'); return join(c, donor, body.queue_entry_id, 'WALK_IN');
} });
route({ method: 'POST', url: '/nurse/events/:id/walk-ins', perm: 'nurse.walkin', body: S.walkIn, handler: async (c) => {
  open(await drive(c)); const { tx, body: b, user } = c; if (ageOn(b.date_of_birth) < 16) throw new Fail('UNDER_16'); if (formLeft(b.answers, b.sex).length) throw new Fail('ANSWERS_NEEDED');
  const form = signed(b.answers, user.user_id), flags = questionnaireFlags(form, b.sex);
  const hash = idHash(b.id_type, b.id_number), known = (await tx`select bms.find_donor(null,${hash}) as id`)[0]!.id;
  if (known) return join(c, known, b.queue_entry_id, 'WALK_IN');
  const now = new Date().toISOString();
  await tx`insert into bms.donors(donor_id,id_type,national_id_hash,national_id_enc,first_name,last_name,date_of_birth,sex,phone_number,county,sub_county,language,questionnaire_json,questionnaire_flags,consents)
    values (${b.donor_id},${b.id_type},${hash},${encrypt(b.id_number)},${b.first_name},${b.last_name},${b.date_of_birth},${b.sex},${b.phone},${b.county},${b.sub_county ?? null},${b.language},
      ${tx.json({ form: FORM_VERSION, questionnaire_version: 1, completed: true, answers: form as any, at: now, by: user.user_id })},${flags},${tx.json({ version: 1, at: now, processing: true, abroad: true, messages: false, spoken_to: user.user_id })})`;
  const r = await join(c, b.donor_id, b.queue_entry_id, 'WALK_IN'); await tx`update bms.donor_queue_entries set answers=${tx.json(form as any)}, answer_flags=${flags}, answers_at=now() where queue_entry_id=${r.queue_entry_id}`;
  const ref = await elevated(tx, async () => (await tx`select donor_ref from bms.donors where donor_id=${b.donor_id}`)[0]!.donor_ref as string);
  await tellDonor(tx, b.donor_id, 'donor.registered', 'reg:' + b.donor_id, { donor_ref: ref, link: link('/register') }, '/me/card'); return { ...r, donor_ref: ref };
} });
route({ method: 'POST', url: '/nurse/events/:id/queue/:q/start', perm: 'nurse.screen', body: S.start, handler: async (c) => {
  open(await drive(c)); const q = await entry(c), { tx, user, body } = c;
  if (q.screening_status === 'IN_SCREENING') { if (q.nurse_id !== user.user_id) throw new Fail('TAKEN'); return; }
  if (q.screening_status !== 'PENDING') throw new Fail('STATE'); if (!q.arrived_at) throw new Fail('STATE');
  const [d] = await tx`select deferral_until from bms.staff_donor_card where donor_id=${q.donor_id}`;
  if (d!.deferral_until && d!.deferral_until > nairobiDate() && !body.acknowledge_note) throw new Fail('DEFERRAL_ACK', { until: d!.deferral_until });
  await tx`update bms.donor_queue_entries set screening_status='IN_SCREENING', nurse_id=${user.user_id}, screening_started_at=now(), deferral_override_note=${body.acknowledge_note ?? null} where queue_entry_id=${q.queue_entry_id}`; await ping(c);
} });
route({ method: 'POST', url: '/nurse/events/:id/queue/:q/keep', perm: 'nurse.screen', idempotent: false, body: S.empty, handler: async (c) => { await c.tx`update bms.donor_queue_entries set screening_started_at=now() where queue_entry_id=${c.p.q} and nurse_id=${c.user.user_id} and screening_status='IN_SCREENING'`; } });
route({ method: 'POST', url: '/nurse/events/:id/queue/:q/release', perm: 'nurse.screen', body: S.empty, handler: async (c) => {
  await drive(c); const q = await entry(c); if (q.screening_status === 'PENDING') return; if (q.screening_status !== 'IN_SCREENING') throw new Fail('STATE');
  await c.tx`update bms.donor_queue_entries set screening_status='PENDING', nurse_id=null, screening_started_at=null where queue_entry_id=${q.queue_entry_id}`; await ping(c);
} });
/** For someone who registered from their phone but is not at the venue. They go back to "expected" and get a new number when they come. */
route({ method: 'POST', url: '/nurse/events/:id/queue/:q/not-here', perm: 'nurse.screen', body: S.empty, handler: async (c) => {
  open(await drive(c)); const q = await entry(c); if (q.screening_status !== 'PENDING') throw new Fail('STATE');
  await c.tx`update bms.donor_queue_entries set arrived_at=null, queue_number=null, self_arrived=false where queue_entry_id=${q.queue_entry_id}`; await ping(c);
} });
route({ method: 'POST', url: '/nurse/events/:id/queue/:q/answers', perm: 'nurse.screen', body: S.answers, handler: async (c) => {
  open(await drive(c)); const q = await entry(c), { tx, user, body } = c, [d] = await tx`select questionnaire_json j, sex from bms.staff_donor_card where donor_id=${q.donor_id}`;
  if (formLeft(body.answers, d!.sex).length) throw new Fail('ANSWERS_NEEDED'); const form = signed(body.answers, user.user_id), flags = questionnaireFlags(form, d!.sex);
  await tx`select bms.staff_questionnaire(${q.donor_id},${tx.json({ form: FORM_VERSION, questionnaire_version: Number(d!.j.questionnaire_version ?? 0) + 1, completed: true, answers: form as any, at: new Date().toISOString(), by: user.user_id })},${flags})`;
  await tx`update bms.donor_queue_entries set answers=${tx.json(form as any)}, answer_flags=${flags}, answers_at=now() where queue_entry_id=${q.queue_entry_id}`; await ping(c);
} });
route({ method: 'POST', url: '/nurse/events/:id/queue/:q/outcome', perm: 'nurse.screen', body: S.outcome, handler: async (c) => {
  const e = await drive(c); open(e); const q = await entry(c), { tx, user, body: b } = c;
  if (!q.arrived_at || !['PENDING', 'IN_SCREENING'].includes(q.screening_status)) throw new Fail('STATE');
  if (q.screening_status === 'IN_SCREENING' && q.nurse_id !== user.user_id && user.role === 'NURSE') throw new Fail('TAKEN');
  // The idle timer may have returned the donor to the queue while this nurse was still working
  if (q.screening_status === 'PENDING') await tx`update bms.donor_queue_entries set screening_status='IN_SCREENING', nurse_id=${user.user_id}, screening_started_at=now() where queue_entry_id=${q.queue_entry_id}`;
  const [d] = await tx`select sex, medical_hold, first_name, last_donation from bms.staff_donor_card where donor_id=${q.donor_id}`;
  if (b.outcome === 'CLEARED') { const why = clearanceBlocks(b, d!.sex, b.questionnaire_ok, await clinical(tx), d!.medical_hold, d!.last_donation); if (why.length) throw new Fail('NOT_CLEARABLE', { reasons: why }); }
  else if (b.until! <= nairobiDate()) throw new Fail('INVALID', { fields: { until: 'future' } });
  await tx`insert into bms.fitness_checks(queue_entry_id,nurse_id,haemoglobin_g_dl,hb_not_measured_reason,blood_pressure_sys,blood_pressure_dia,pulse_bpm,weight_kg,questionnaire_ok,overall_outcome)
    values (${q.queue_entry_id},${user.user_id},${b.hb},${b.hb_not_measured_reason ?? null},${b.sys},${b.dia},${b.pulse},${b.weight},${b.questionnaire_ok},${b.outcome})`;
  if (b.outcome === 'CLEARED') {
    await tx`update bms.donor_queue_entries set screening_status='CLEARED', cleared_at=now(), notified_at=now() where queue_entry_id=${q.queue_entry_id}`;
    await tellDonor(tx, q.donor_id, 'donor.cleared_to_donate', 'clr:' + q.queue_entry_id, {}, '/me/events');
  } else await defer(c, q, b.reason!, b.until!);
  if (b.hb === null) await tellAdmin(tx, 'admin.hb_device', 'hb:' + q.queue_entry_id, `Haemoglobin could not be measured at ${e.event_name}: ${b.hb_not_measured_reason}`, '/admin/drives/' + e.event_id);
  await ping(c);
} });
export async function defer(c: C, q: Row, reason: string, until: string) {
  await c.tx`update bms.donor_queue_entries set screening_status='DEFERRED', deferral_reason=${reason}, deferral_until=${until}, notified_at=now() where queue_entry_id=${q.queue_entry_id}`;
  await c.tx`select bms.set_deferral(${q.donor_id},${until})`;
  await tellDonor(c.tx, q.donor_id, 'donor.deferred', `def:${q.queue_entry_id}`, { date: niceDate(until) }, '/me');
}
route({ method: 'POST', url: '/nurse/events/:id/queue/:q/reverse', perm: 'nurse.screen', body: S.reverse, handler: async (c) => {
  open(await drive(c)); const q = await entry(c); if (q.screening_status !== 'CLEARED') throw new Fail('STATE'); if (c.body.until <= nairobiDate()) throw new Fail('INVALID', { fields: { until: 'future' } }); await defer(c, q, c.body.reason, c.body.until); await ping(c);
} });

route({ method: 'GET', url: '/bags/:bag/availability', perm: 'bag.lookup', handler: async ({ tx, p }) => ({ available: !(await tx`select bms.bag_taken(${String(p.bag).toUpperCase()}) as t`)[0]!.t }) });
route({ method: 'POST', url: '/bags/next-id', perm: 'nurse.collect', body: S.empty, handler: async ({ tx }) => ({ bag_id: (await tx`select bms.next_bag_id() as id`)[0]!.id }) });
export async function saveBag(c: C, e: Row, b: Row) {
  const { tx, user } = c;
  if ((b.volume_ml < 300 || b.volume_ml > 500) && !b.volume_confirmed) throw new Fail('VOLUME_CHECK');
  if (nairobiDate(b.collection_time) < e.event_date) throw new Fail('TIME_BEFORE');
  const [q] = await tx`select donor_id from bms.donor_queue_entries where queue_entry_id=${b.queue_entry_id} and event_id=${e.event_id}`; if (!q) throw new Fail('NOT_FOUND');
  if ((await tx`select bms.bag_taken(${b.bag_id}) as t`)[0]!.t) throw new Fail('BAG_DUPLICATE');
  // Cleared at two drives before either took blood: the blood exists, so it is recorded, and KBBF is told at once
  const [before] = await tx`select sex, last_donation from bms.staff_donor_card where donor_id=${q.donor_id}`, rest = before && restBlock(before.sex, before.last_donation, await clinical(tx), nairobiDate(b.collection_time));
  const manual = b.entry_method === 'MANUAL'; if (manual) await annotate(tx, 'Bag number typed by hand, not scanned');
  await tx`insert into bms.blood_bags(bag_id,donor_id,queue_entry_id,event_id,nurse_id,volume_ml,volume_confirmed,collection_time,expiry_date,id_entry_method,onsite_tests,notes)
    values (${b.bag_id},${q.donor_id},${b.queue_entry_id},${e.event_id},${user.user_id},${b.volume_ml},${b.volume_confirmed},${b.collection_time},${e.event_date},${b.entry_method},${tx.json(b.onsite_tests)},${b.notes ?? null})`;
  if (manual) await annotate(tx, ''); if (rest) await tellAdmin(tx, 'admin.rest_period', 'rest:' + b.bag_id, `Bag ${b.bag_id} was taken before the donor's rest period was over. ${rest}. Please call the donor and check they are well.`, '/admin/trace?bag=' + b.bag_id);
  await tellDonor(tx, q.donor_id, 'donor.card', 'card:' + b.bag_id, { event_name: e.event_name }, '/me/card'); await publish(tx, 'inbound:' + e.nearest_centre_id);
}
route({ method: 'POST', url: '/nurse/events/:id/bags', perm: 'nurse.collect', body: S.bag, handler: async (c) => {
  const e = await drive(c); open(e); await saveBag(c, e, c.body);
  const [n] = await c.tx`select actual_bag_count from bms.drive_events where event_id=${e.event_id}`; await ping(c); return { bag_id: c.body.bag_id, bags: n!.actual_bag_count };
} });
route({ method: 'PATCH', url: '/nurse/events/:id/bags/:bag', perm: 'nurse.collect', body: S.bagEdit, handler: async (c) => {
  open(await drive(c)); const b = c.body; if ((b.volume_ml < 300 || b.volume_ml > 500) && !b.volume_confirmed) throw new Fail('VOLUME_CHECK');
  const r = await c.tx`update bms.blood_bags set volume_ml=${b.volume_ml}, volume_confirmed=${b.volume_confirmed}, notes=${b.notes ?? null} where bag_id=${c.p.bag} and event_id=${c.p.id} and status='COLLECTED'`; if (!r.count) throw new Fail('BAG_UNKNOWN'); await ping(c);
} });
route({ method: 'POST', url: '/nurse/events/:id/close', perm: 'nurse.close', body: S.close, handler: async (c) => {
  const e = await drive(c), { tx, user, body } = c; open(e); const [l] = await tx`select actual_bag_count n from bms.drive_events where event_id=${e.event_id} for update`; if (l!.n !== c.body.bags) throw new Fail('COUNT_CHANGED', { bags: l!.n });
  await tx`update bms.drive_events set status='COMPLETE', collection_closed_at=now(), collection_closed_by=${user.user_id} where event_id=${e.event_id}`;
  await tx`update bms.donor_queue_entries set screening_status='PENDING', nurse_id=null where event_id=${e.event_id} and screening_status='IN_SCREENING'`;
  await tx`update bms.donor_queue_entries set screening_status='NO_SHOW' where event_id=${e.event_id} and screening_status='PENDING'`;
  await tellAdmin(tx, 'admin.drive_closed', 'closed:' + e.event_id, `Drive ${e.event_name} collection closed. ${l!.n} bags recorded.`, '/admin/drives/' + e.event_id); await ping(c);
  if (!body.handover_id) return; const bags = (await tx`select bag_id from bms.blood_bags where event_id=${e.event_id} and status='COLLECTED'`).map((b) => b.bag_id as string);
  if (bags.length) return handOver(c, e, { handover_id: body.handover_id, destination_id: e.nearest_centre_id, bag_ids: bags, deposited_note: body.deposited_note });
} });
export async function handOver(c: C, e: Row, b: Row, supplements: string | null = null) {
  const { tx, user } = c, ids = [...new Set<string>(b.bag_ids)];
  const [cn] = await tx`select centre_id, name, centre_type from bms.centres where centre_id=${b.destination_id} and is_active`; if (!cn) throw new Fail('NOT_FOUND');
  const bags = await tx`select bag_id from bms.blood_bags where bag_id in ${tx(ids)} and event_id=${e.event_id} and status='COLLECTED' for update`; if (bags.length !== ids.length) throw new Fail('STATE');
  await tx`insert into bms.drive_handovers(handover_id,event_id,nurse_id,destination_type,destination_id,bag_count_logged,deposited_note,supplements_id) values (${b.handover_id},${e.event_id},${user.user_id},${cn.centre_type},${cn.centre_id},${ids.length},${b.deposited_note || null},${supplements})`;
  await tx`insert into bms.drive_handover_bags ${tx(ids.map((bag_id) => ({ handover_id: b.handover_id, bag_id })))}`;
  await tx`update bms.blood_bags set status='IN_TRANSIT', handover_id=${b.handover_id}, custody_centre_id=${cn.centre_id} where bag_id in ${tx(ids)}`;
  await tellStaff(tx, [{ role: cn.centre_type, centre_id: cn.centre_id }], 'staff.inbound', 'in:' + b.handover_id, `${ids.length} bags inbound from ${e.event_name}. Please confirm receipt.`, `/${cn.centre_type.toLowerCase()}/receive/handover/${b.handover_id}`, true);
  await publish(tx, 'inbound:' + cn.centre_id); await publish(tx, 'queue:' + e.event_id); return { handover_id: b.handover_id, bags: ids.length, destination: cn.name };
}
route({ method: 'POST', url: '/nurse/events/:id/handovers', perm: 'nurse.handover', body: S.handover, handler: async (c) => {
  const e = await drive(c); if (e.status !== 'COMPLETE') throw new Fail('STATE'); if (c.body.destination_id !== e.nearest_centre_id) throw new Fail('STATE'); return handOver(c, e, c.body);
} });

// ── My records ──
/** The people this nurse served. The reason for a rest is theirs to see because they wrote it. */
route({ method: 'GET', url: '/nurse/records', perm: 'nurse.records', handler: ({ tx, user }) => elevated(tx, async () => ({
  totals: (await tx`select count(*)::int served, count(*) filter (where overall_outcome='CLEARED')::int cleared, count(*) filter (where overall_outcome='DEFERRED')::int rested, count(*) filter (where (recorded_at at time zone 'Africa/Nairobi')::date=bms.today())::int today,
      count(*) filter (where (recorded_at at time zone 'Africa/Nairobi')::date>=date_trunc('month',bms.today())::date)::int as month, (select count(distinct q.event_id)::int from bms.fitness_checks f join bms.donor_queue_entries q using(queue_entry_id) where f.nurse_id=${user.user_id}) drives from bms.fitness_checks where nurse_id=${user.user_id}`)[0],
  rows: await tx`select f.queue_entry_id, f.recorded_at, f.overall_outcome as outcome, f.haemoglobin_g_dl as hb, f.blood_pressure_sys as sys, f.blood_pressure_dia as dia, f.pulse_bpm as pulse, f.weight_kg as weight, d.first_name, d.last_name, d.donor_ref, d.sex, q.deferral_reason, q.deferral_until, (q.screening_status='COLLECTED') as gave, e.event_id, e.event_name, e.event_date, e.county
      from bms.fitness_checks f join bms.donor_queue_entries q using(queue_entry_id) join bms.donors d using(donor_id) join bms.drive_events e using(event_id) where f.nurse_id=${user.user_id} order by f.recorded_at desc limit 1000` })) });
/** Every unit this phlebotomist collected and how far it has travelled. Laboratory results are never part of it. */
route({ method: 'GET', url: '/phlebotomy/records', perm: 'collect.records', handler: ({ tx, user }) => elevated(tx, async () => ({
  totals: (await tx`select count(*)::int units, coalesce(sum(volume_ml),0)::int ml, count(distinct event_id)::int drives, count(*) filter (where (collection_time at time zone 'Africa/Nairobi')::date=bms.today())::int today, count(*) filter (where (collection_time at time zone 'Africa/Nairobi')::date>=date_trunc('month',bms.today())::date)::int as month from bms.blood_bags where nurse_id=${user.user_id}`)[0],
  rows: await tx`select b.bag_id, b.volume_ml, b.collection_time, b.expiry_date, b.notes, d.donor_ref, d.first_name, d.last_name, e.event_id, e.event_name, e.event_date, e.county, c.name as destination, h.receipt_confirmed_at,
      case when b.status='COLLECTED' then 'COLLECTED' when b.status='IN_TRANSIT' then 'IN_TRANSIT' when c.centre_type='RBTC' then 'AT_LAB' else 'RECEIVED' end as stage
    from bms.blood_bags b join bms.donors d using(donor_id) join bms.drive_events e using(event_id) left join bms.centres c on c.centre_id=b.custody_centre_id left join bms.drive_handovers h on h.handover_id=b.handover_id where b.nurse_id=${user.user_id} order by b.collection_time desc limit 1000` })) });
