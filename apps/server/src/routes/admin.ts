import { type BagStatus, COUNTIES, MFA_ROLES, S, cleanPhone, nairobiDate } from '@kbbf/shared';
import { z } from 'zod';
import { type C, Fail, route } from '../http.js';
import { type Row, annotate, publish, settings } from '../db.js';
import { afterOutcome } from '../flow.js';
import { decrypt, idHash, sha, token } from '../crypto.js';
import { niceDate, render, tellStaff } from '../notify.js';
import { defer } from './nurse.js';
import { endSessions, invite } from './auth.js';

route({ method: 'GET', url: '/admin/overview', perm: 'admin.overview', handler: async ({ tx }) => {
  const s = await settings(tx);
  return { planning: s.planning, near_expiry_days: s.clinical.near_expiry_days, clinical_approved: s.clinical.approved_by_medical_advisor,
    today: await tx`select e.event_id, e.event_name, e.venue_name, e.county, e.status, e.target_bag_count, e.actual_bag_count, e.start_time, e.end_time, e.image_path,
        (select count(*)::int from bms.donor_queue_entries q where q.event_id=e.event_id and q.arrived_at is not null) as arrived, (select count(*)::int from bms.donor_queue_entries q where q.event_id=e.event_id and q.screening_status='PENDING' and q.arrived_at is not null) as waiting
      from bms.drive_events e where e.event_date=bms.today() and e.status in ('ACTIVE','COMPLETE') order by e.start_time`,
    stages: await tx`select b.status, count(*)::int n from bms.blood_bags b left join bms.blood_inventory i using(bag_id) where b.status<>'DISCARDED' and (b.status<>'IN_INVENTORY' or i.status='AVAILABLE') group by 1`,
    alerts: { discrepancies: await tx`select discrepancy_id, kind, bag_id, payload->>'centre' as centre, raised_at from bms.discrepancies where status<>'RESOLVED' order by raised_at limit 20`,
      unsigned: await tx`select distinct b.bag_id from bms.lab_test_results r join bms.blood_bags b using(bag_id) where b.status='IN_TESTING' and r.is_current and not r.signed_off and r.recorded_at<now()-interval '24 hours' limit 20`,
      disposal: await tx`select bag_id from bms.blood_bags where status='REJECTED' and status_updated_at<now()-interval '48 hours' limit 20`,
      messages: (await tx`select count(*) filter (where status='FAILED')::int failed, count(*) filter (where status='HELD')::int held from bms.notifications where created_at>now()-interval '7 days'`)[0],
      requests: (await tx`select count(*)::int n from bms.data_requests where status='OPEN'`)[0]!.n,
      follow_up: (await tx`select count(*)::int n from bms.donors where medical_hold`)[0]!.n } };
} });

// ── Discrepancies ──
route({ method: 'GET', url: '/admin/discrepancies', perm: 'admin.discrepancies', handler: ({ tx }) => tx`
  select d.*, r.full_name as raised_by_name, r.phone_number as raised_by_phone, x.full_name as resolved_by_name, h.bag_count_logged, h.handover_time as sent_at, e.event_name as drive, e.event_id, n.full_name as sender, n.phone_number as sender_phone, coalesce(cd.name,ct.name) as destination, b.status as bag_status,
    coalesce((select array_agg(bag_id order by bag_id) from bms.drive_handover_bags hb where hb.handover_id=d.handover_id),(select array_agg(bag_id order by bag_id) from bms.srbtc_transfer_bags tb where tb.transfer_id=d.transfer_id)) as sent_bags
  from bms.discrepancies d join bms.users r on r.user_id=d.raised_by left join bms.users x on x.user_id=d.resolved_by left join bms.drive_handovers h on h.handover_id=d.handover_id left join bms.drive_events e on e.event_id=h.event_id
    left join bms.srbtc_transfers t on t.transfer_id=d.transfer_id left join bms.users n on n.user_id=coalesce(h.nurse_id,t.transfer_agent_id) left join bms.centres cd on cd.centre_id=h.destination_id left join bms.centres ct on ct.centre_id=t.rbtc_centre_id left join bms.blood_bags b on b.bag_id=d.bag_id
  order by (d.status='RESOLVED'), case when d.status='RESOLVED' then d.resolved_at end desc, d.raised_at limit 200` });
route({ method: 'POST', url: '/admin/discrepancies/:id/investigate', perm: 'admin.discrepancies', body: S.empty, handler: async ({ tx, p }) => { const r = await tx`update bms.discrepancies set status='INVESTIGATING' where discrepancy_id=${p.id} and status='OPEN'`; if (!r.count) throw new Fail('STATE'); } });
const ALLOWED: Record<string, string[]> = { COUNT_MISMATCH: ['COUNT_CORRECTED', 'MARKED_LOST'], ID_MISMATCH: ['COUNT_CORRECTED', 'MARKED_LOST'], CONDITION: ['RELEASED', 'DISCARDED'], BLOOD_TYPE: ['ACCEPTED'], SYNC_CONFLICT: ['VOIDED', 'ACCEPTED'], UNKNOWN_BAG: ['VOIDED'] };
route({ method: 'POST', url: '/admin/discrepancies/:id/resolve', perm: 'admin.discrepancies', reauth: true, body: S.resolve, handler: async (c) => {
  const { tx, user, body: b, p } = c, [d] = await tx`select * from bms.discrepancies where discrepancy_id=${p.id} for update`; if (!d) throw new Fail('NOT_FOUND'); if (d.status === 'RESOLVED' || !ALLOWED[d.kind]!.includes(b.resolution)) throw new Fail('STATE');
  await annotate(tx, b.justification, 'OVERRIDE');
  await tx`update bms.discrepancies set status='RESOLVED', resolution=${b.resolution}, justification=${b.justification}, resolved_by=${user.user_id}, resolved_at=now() where discrepancy_id=${d.discrepancy_id}`;
  if (b.resolution === 'MARKED_LOST') {
    const lost = await tx`update bms.blood_bags set status='DISCARDED', discard_reason='Lost in transit — unrecovered', discarded_at=now(), discarded_by=${user.user_id} where bag_id=any(${d.missing_bag_ids}::text[]) and status in ('IN_TRANSIT','IN_TRANSIT_TO_RBTC') returning bag_id`; if (!lost.length) throw new Fail('STATE');
    const left = d.handover_id ? await tx`select count(*)::int n from bms.drive_handover_bags x join bms.blood_bags b using(bag_id) where x.handover_id=${d.handover_id} and b.status='IN_TRANSIT'` : await tx`select count(*)::int n from bms.srbtc_transfer_bags x join bms.blood_bags b using(bag_id) where x.transfer_id=${d.transfer_id} and b.status='IN_TRANSIT_TO_RBTC'`;
    if (!left[0]!.n) d.handover_id ? await tx`update bms.drive_handovers set receipt_confirmed=true, receipt_confirmed_at=now(), receipt_agent_id=${user.user_id}, bag_count_received=0 where handover_id=${d.handover_id}` : await tx`update bms.srbtc_transfers set receipt_confirmed=true, receipt_confirmed_at=now(), rbtc_agent_id=${user.user_id}, bag_count_received=0 where transfer_id=${d.transfer_id}`;
  }
  if (d.kind === 'CONDITION') {
    const [bag] = await tx`select b.status, c.centre_type from bms.blood_bags b join bms.centres c on c.centre_id=b.custody_centre_id where bag_id=${d.bag_id} for update of b`; if (bag?.status !== 'QUARANTINED') throw new Fail('STATE');
    if (b.resolution === 'RELEASED') await tx`update bms.blood_bags set status=${bag.centre_type === 'SRBTC' ? 'RECEIVED_SRBTC' : 'RECEIVED_RBTC'}, quarantine_resolution=${b.justification} where bag_id=${d.bag_id}`;
    else await tx`update bms.blood_bags set status='DISCARDED', quarantine_resolution=${b.justification}, discard_reason='Condition at receipt', discarded_at=now(), discarded_by=${user.user_id} where bag_id=${d.bag_id}`;
  }
  if (d.kind === 'BLOOD_TYPE') { const [bag] = await tx`update bms.blood_bags set mismatch_confirmed_by=${user.user_id} where bag_id=${d.bag_id} and status='IN_TESTING' returning status`; if (!bag) throw new Fail('STATE'); await tx`select bms.finalise_bag(${d.bag_id})`; await afterOutcome(tx, d.bag_id, 'IN_TESTING'); }
  const at = await tx`select coalesce(h.destination_id,t.rbtc_centre_id,b.custody_centre_id) id, coalesce(h.nurse_id,t.transfer_agent_id) sender from bms.discrepancies d left join bms.drive_handovers h using(handover_id) left join bms.srbtc_transfers t on t.transfer_id=d.transfer_id left join bms.blood_bags b on b.bag_id=d.bag_id where discrepancy_id=${d.discrepancy_id}`;
  if (at[0]?.id) { const [cn] = await tx`select centre_type from bms.centres where centre_id=${at[0].id}`; await tellStaff(tx, [{ role: cn!.centre_type, centre_id: at[0].id }, ...(at[0].sender ? [{ user_id: at[0].sender }] : [])], 'staff.resolved', 'res:' + d.discrepancy_id, `KBBF resolved the issue with ${d.bag_id ? 'bag ' + d.bag_id : 'a delivery'}. You can continue.`, cn!.centre_type === 'SRBTC' ? '/srbtc' : '/rbtc'); await publish(tx, 'inbound:' + at[0].id); await publish(tx, 'lab:' + at[0].id); }
} });

// ── Trace: donor to result on one page ──
route({ method: 'GET', url: '/admin/tally', perm: 'admin.trace', handler: ({ tx }) => tx`select * from bms.drive_tally()` });
route({ method: 'GET', url: '/admin/bags', perm: 'admin.trace', handler: ({ tx, q }) => tx`select b.bag_id, i.blood_type, b.status, i.status as stock, b.volume_ml, b.expiry_date, b.collection_time, e.event_name, c.name as centre from bms.blood_bags b left join bms.blood_inventory i using(bag_id) join bms.drive_events e using(event_id) left join bms.centres c on c.centre_id=b.custody_centre_id
  where (${q.q ?? ''}='' or b.bag_id like ${'%' + String(q.q ?? '').toUpperCase().replace(/[%_\\]/g, '') + '%'}) and (${q.status ?? ''}='' or (b.status::text=${q.status ?? ''} and (b.status<>'IN_INVENTORY' or i.status='AVAILABLE'))) order by b.collection_time desc limit 200` });
route({ method: 'GET', url: '/admin/bags/:bag/trace', perm: 'admin.trace', handler: async ({ tx, p }) => {
  const [b] = await tx`select b.*, c.name as centre, d.donor_ref, d.donor_id, e.event_name, e.event_date, e.venue_name, e.county, u.full_name as nurse from bms.blood_bags b join bms.donors d using(donor_id) join bms.drive_events e using(event_id) join bms.users u on u.user_id=b.nurse_id left join bms.centres c on c.centre_id=b.custody_centre_id where bag_id=${String(p.bag).toUpperCase()}`; if (!b) throw new Fail('BAG_UNKNOWN');
  const [known] = await tx`select blood_type from bms.blood_inventory where bag_id=${b.bag_id}`;
  return { bag: { ...b, blood_type: known?.blood_type ?? null }, check: (await tx`select f.*, u.full_name as nurse from bms.fitness_checks f join bms.users u on u.user_id=f.nurse_id where queue_entry_id=${b.queue_entry_id}`)[0] ?? null,
    handover: (await tx`select h.*, u.full_name as nurse, r.full_name as agent, c.name as destination from bms.drive_handovers h join bms.users u on u.user_id=h.nurse_id left join bms.users r on r.user_id=h.receipt_agent_id join bms.centres c on c.centre_id=h.destination_id where handover_id=${b.handover_id}`)[0] ?? null,
    storage: (await tx`select s.*, u.full_name as agent, c.name as centre from bms.srbtc_storage s join bms.users u on u.user_id=s.stored_by join bms.centres c on c.centre_id=s.srbtc_centre_id where bag_id=${b.bag_id}`)[0] ?? null,
    transfer: (await tx`select t.*, u.full_name as agent, r.full_name as receiver, c.name as destination from bms.srbtc_transfer_bags x join bms.srbtc_transfers t using(transfer_id) join bms.users u on u.user_id=t.transfer_agent_id left join bms.users r on r.user_id=t.rbtc_agent_id join bms.centres c on c.centre_id=t.rbtc_centre_id where x.bag_id=${b.bag_id}`)[0] ?? null,
    reactions: await tx`select r.what, r.care, r.recorded_at, u.full_name as by from bms.donor_reactions r join bms.users u on u.user_id=r.recorded_by where r.bag_id=${b.bag_id} order by r.recorded_at`,
    samples: await tx`select x.outcome, x.note, d.sent_at, d.received_at, c.name as lab, u.full_name as agent, r.full_name as receiver from bms.sample_delivery_bags x join bms.sample_deliveries d using(delivery_id) join bms.centres c on c.centre_id=d.rbtc_centre_id join bms.users u on u.user_id=d.sent_by left join bms.users r on r.user_id=d.received_by where x.bag_id=${b.bag_id} order by d.sent_at`,
    results: await tx`select r.*, u.full_name as technician, s.full_name as signer from bms.lab_test_results r join bms.users u on u.user_id=r.technician_id left join bms.users s on s.user_id=r.signed_off_by where bag_id=${b.bag_id} order by recorded_at`,
    stock: (await tx`select * from bms.blood_inventory where bag_id=${b.bag_id}`)[0] ?? null,
    log: await tx`select a.action, a.logged_at, a.before_value->>'status' as from_status, a.after_value->>'status' as to_status, a.justification, a.user_role, u.full_name as who from bms.audit_log a left join bms.users u on u.user_id=a.user_id where entity_type='blood_bags' and entity_id=${b.bag_id} and (a.action in ('INSERT','OVERRIDE') or a.before_value->>'status' is distinct from a.after_value->>'status') order by a.logged_at, a.ctid` };
} });

// ── Overrides ──
route({ method: 'POST', url: '/admin/results/:id/override', perm: 'admin.override', reauth: true, body: S.overrideResult, handler: async ({ tx, user, body: b, p }) => {
  const [r] = await tx`select r.*, b.status as bag_status from bms.lab_test_results r join bms.blood_bags b using(bag_id) where result_id=${p.id} for update of r`; if (!r || !r.is_current) throw new Fail('NOT_FOUND'); await annotate(tx, b.justification, 'OVERRIDE');
  if (b.mode === 'SIGN') { if (r.signed_off) throw new Fail('LOCKED_RECORD'); if (r.result === 'INCONCLUSIVE') throw new Fail('REPEAT_FIRST'); await tx`update bms.lab_test_results set signed_off=true, signed_off_at=now(), signed_off_by=${user.user_id}, override_justification=${b.justification} where result_id=${p.id}`; }
  else {
    if (!r.signed_off) throw new Fail('STATE'); if (!b.result || (r.test_type === 'BLOOD_GROUP' && b.result === 'PASS' && !b.lab_blood_type)) throw new Fail('INVALID', { fields: { result: 'required' } });
    // Once a unit is in stock the only correction is a recall. A changed blood group on a published unit is a recall too.
    if (r.bag_status === 'IN_INVENTORY' && b.result !== 'FAIL') throw new Fail('INVALID', { fields: { result: 'A published unit can only be recalled. Choose Fail.' } });
    await tx`insert into bms.lab_test_results(bag_id,test_type,result,lab_blood_type,technician_id,supersedes_id,version,override_justification,signed_off,signed_off_at,signed_off_by) values (${r.bag_id},${r.test_type},${b.result},${b.lab_blood_type ?? null},${user.user_id},${r.result_id},${r.version + 1},${b.justification},true,now(),${user.user_id})`;
  }
  await afterOutcome(tx, r.bag_id, r.bag_status as BagStatus); const [x] = await tx`select status, custody_centre_id from bms.blood_bags where bag_id=${r.bag_id}`; await publish(tx, 'lab:' + x!.custody_centre_id); return { status: x!.status };
} });
route({ method: 'POST', url: '/admin/queue/:id/override', perm: 'admin.override', reauth: true, body: S.overrideQueue, handler: async (c) => {
  const [q] = await c.tx`select * from bms.donor_queue_entries where queue_entry_id=${c.p.id} for update`; if (!q) throw new Fail('NOT_FOUND'); if (q.screening_status !== 'CLEARED') throw new Fail('STATE'); await annotate(c.tx, c.body.justification, 'OVERRIDE'); await defer(c, q, c.body.justification, c.body.until);
} });

// ── Donors ──
const safeDonor = (d: Row) => ({ donor_id: d.donor_id, donor_ref: d.donor_ref, first_name: d.first_name, last_name: d.last_name, sex: d.sex, date_of_birth: d.date_of_birth, county: d.county, phone_number: d.phone_number, email: d.email, blood_type: d.blood_type_confirmed ? d.blood_type : null, blood_type_confirmed: d.blood_type_confirmed, status: d.status, deferral_until: d.deferral_until, medical_hold: d.medical_hold, language: d.language, id_type: d.id_type, has_account: !!d.user_id, created_at: d.created_at });
route({ method: 'GET', url: '/admin/donors', perm: 'admin.donors', handler: async ({ tx, q }) => {
  const s = String(q.q ?? '').trim(), digits = s.replace(/\D/g, ''), hashes = s ? [idHash('NATIONAL_ID', s.toUpperCase()), idHash('PASSPORT', s.toUpperCase())] : [], like = '%' + s.replace(/[%_\\]/g, '') + '%';
  const rows = q.view === 'follow-up' ? await tx`select * from bms.donors where medical_hold order by updated_at desc limit 100`
    : s ? await tx`select * from bms.donors where lower(donor_ref)=${s.toLowerCase()} or phone_number=${cleanPhone(s) ?? digits} or national_id_hash in ${tx(hashes)} or (first_name||' '||last_name) ilike ${like} order by created_at desc limit 50` : await tx`select * from bms.donors order by created_at desc limit 50`;
  return rows.map(safeDonor);
} });
route({ method: 'GET', url: '/admin/donors/:id', perm: 'admin.donors', handler: async ({ tx, p }) => {
  const [d] = await tx`select * from bms.donors where donor_id=${p.id}`; if (!d) throw new Fail('NOT_FOUND');
  return { ...safeDonor(d), answers: d.questionnaire_json, consents: d.consents, visits: await tx`select q.queue_entry_id, q.screening_status, q.deferral_reason, q.deferral_until, e.event_name, e.event_date from bms.donor_queue_entries q join bms.drive_events e using(event_id) where donor_id=${p.id} order by e.event_date desc`, bags: await tx`select bag_id, status, blood_type, volume_ml, collection_time from bms.blood_bags where donor_id=${p.id} order by collection_time desc` };
} });
/** Seeing an ID number is itself recorded. */
route({ method: 'POST', url: '/admin/donors/:id/reveal-id', perm: 'admin.donors', reauth: true, idempotent: false, body: S.justify, handler: async ({ tx, p, body, user }) => {
  const [d] = await tx`select national_id_enc from bms.donors where donor_id=${p.id}`; if (!d) throw new Fail('NOT_FOUND'); await tx`insert into bms.access_refusals(user_id,role,method,route) values (${user.user_id},${user.role},'VIEW',${`REVEAL_ID donor=${p.id} reason=${body.justification}`})`; return { id_number: decrypt(d.national_id_enc) };
} });
route({ method: 'POST', url: '/admin/donors/:id/status', perm: 'admin.donors', body: S.donorStatus, handler: async ({ tx, p, body }) => { await annotate(tx, body.justification); const [d] = await tx`update bms.donors set status=${body.status} where donor_id=${p.id} returning user_id`; if (!d) throw new Fail('NOT_FOUND'); } });
route({ method: 'POST', url: '/admin/donors/:id/release-hold', perm: 'admin.donors', reauth: true, body: S.releaseHold, handler: async ({ tx, p, body }) => { await annotate(tx, body.justification, 'OVERRIDE'); const r = await tx`update bms.donors set medical_hold=false where donor_id=${p.id} and medical_hold`; if (!r.count) throw new Fail('STATE'); } });

// ── Staff ──
route({ method: 'GET', url: '/admin/staff', perm: 'admin.staff', handler: ({ tx }) => tx`select u.user_id, u.role, u.full_name, u.email, u.phone_number, u.is_active, u.locked_until>now() as locked, u.centre_id, c.name as centre,
  (select max(at) from bms.login_attempts l where l.user_id=u.user_id and success) as last_login, (select count(*)::int from bms.app_sessions s where s.user_id=u.user_id and ended_at is null and absolute_expiry>now()) as sessions, not exists(select 1 from bms.login_attempts l where l.user_id=u.user_id and success) as never_signed_in
  from bms.users u left join bms.centres c using(centre_id) where role not in ('DONOR','SYSTEM') order by u.is_active desc, u.role, u.full_name` });
route({ method: 'POST', url: '/admin/staff', perm: 'admin.staff', reauth: true, body: S.invite, handler: async ({ tx, body: b }) => {
  const [u] = await tx`insert into bms.users(role,full_name,email,phone_number,centre_id,mfa_required) values (${b.role},${b.full_name},${b.email},${b.phone || null},${['SRBTC', 'RBTC'].includes(b.role) ? b.centre_id! : null},${MFA_ROLES.includes(b.role)}) returning *`; return { user_id: u!.user_id, invite_url: await invite(tx, u!) };
} });
const staff = async (c: C) => { const [u] = await c.tx`select * from bms.users where user_id=${c.p.id} and role not in ('DONOR','SYSTEM') for update`; if (!u) throw new Fail('NOT_FOUND'); if (u.user_id === c.user.user_id) throw new Fail('FORBIDDEN'); return u; };
route({ method: 'POST', url: '/admin/staff/:id/invite', perm: 'admin.staff', reauth: true, body: S.empty, handler: async (c) => ({ invite_url: await invite(c.tx, await staff(c)) }) });
route({ method: 'POST', url: '/admin/staff/:id/role', perm: 'admin.staff', reauth: true, body: S.staffRole, handler: async (c) => { const u = await staff(c), b = c.body; await c.tx`update bms.users set role=${b.role}, centre_id=${['SRBTC', 'RBTC'].includes(b.role) ? b.centre_id! : null}, mfa_required=${MFA_ROLES.includes(b.role)} where user_id=${u.user_id}`; await endSessions(c.tx, u.user_id, 'ROLE_CHANGED'); } });
route({ method: 'POST', url: '/admin/staff/:id/active', perm: 'admin.staff', reauth: true, body: S.active, handler: async (c) => { const u = await staff(c); await c.tx`update bms.users set is_active=${c.body.is_active} where user_id=${u.user_id}`; if (!c.body.is_active) await endSessions(c.tx, u.user_id, 'DEACTIVATED'); } });
route({ method: 'POST', url: '/admin/staff/:id/unlock', perm: 'admin.staff', body: S.empty, handler: async (c) => { const u = await staff(c); await c.tx`update bms.users set locked_until=null, failed_login_count=0 where user_id=${u.user_id}`; } });
route({ method: 'POST', url: '/admin/staff/:id/end-sessions', perm: 'admin.staff', body: S.empty, handler: async (c) => { await endSessions(c.tx, (await staff(c)).user_id, 'ENDED_BY_ADMIN'); } });

// ── Set-up ──
route({ method: 'GET', url: '/admin/setup', perm: 'admin.setup', handler: async ({ tx }) => ({ centres: await tx`select c.*, (select coalesce(json_agg(json_build_object('fridge_unit_id',f.fridge_unit_id,'slots',f.slots,'is_active',f.is_active) order by f.fridge_unit_id),'[]') from bms.fridge_units f where f.centre_id=c.centre_id) as fridges from bms.centres c order by c.centre_type desc, c.name`,
  settings: await settings(tx), templates: await tx`select t.*, u.full_name as approver from bms.notification_templates t left join bms.users u on u.user_id=t.approved_by order by template_key, language, version desc`, keys: await tx`select key_id, name, hint, created_at, last_used_at, revoked_at from bms.api_keys order by created_at desc` }) });
const cols = (b: Row) => ({ centre_type: b.centre_type, name: b.name, county: b.county, address: b.address, latitude: b.latitude ?? null, longitude: b.longitude ?? null, phone: b.phone || null, parent_rbtc_id: b.parent_rbtc_id ?? null, is_active: b.is_active });
route({ method: 'POST', url: '/admin/centres', perm: 'admin.setup', body: S.centre, handler: async ({ tx, body: b }) => { const [r] = await tx`insert into bms.centres ${tx(cols(b) as any)} returning centre_id`; await tx`update bms.centres set opening_hours=${tx.json({ text: b.hours ?? '' })} where centre_id=${r!.centre_id}`; return r; } });
route({ method: 'PUT', url: '/admin/centres/:id', perm: 'admin.setup', body: S.centre, handler: async ({ tx, body: b, p }) => { const [now] = await tx`select centre_type from bms.centres where centre_id=${p.id}`; if (!now) throw new Fail('NOT_FOUND'); if (now.centre_type !== b.centre_type && (await tx`select 1 from bms.blood_bags where custody_centre_id=${p.id} limit 1`).length) throw new Fail('LOCKED_RECORD'); await tx`update bms.centres set ${tx(cols(b) as any)}, opening_hours=${tx.json({ text: b.hours ?? '' })} where centre_id=${p.id}`; } });
route({ method: 'PUT', url: '/admin/centres/:id/fridges', perm: 'admin.setup', body: S.fridge, handler: async ({ tx, body: b, p }) => { await tx`insert into bms.fridge_units(centre_id,fridge_unit_id,slots,is_active) values (${p.id},${b.fridge_unit_id},${b.slots ?? null},${b.is_active}) on conflict (centre_id,fridge_unit_id) do update set slots=excluded.slots, is_active=excluded.is_active`; } });
/** All rows or none, with every problem listed by line. */
route({ method: 'POST', url: '/admin/centres/import', perm: 'admin.setup', body: S.centresCsv, handler: async ({ tx, body }) => {
  const parse = (l: string) => [...l.matchAll(/("([^"]|"")*"|[^,]*)(,|$)/g)].map((m) => m[1]!.replace(/^"|"$/g, '').replace(/""/g, '"').trim()); const lines = body.csv.split(/\r?\n/).filter((l) => l.trim()), head = parse(lines[0]!).map((h) => h.toLowerCase()); const problems: string[] = [], good: Row[] = [];
  for (const need of ['type', 'name', 'county', 'address']) if (!head.includes(need)) problems.push(`Missing column: ${need}`);
  if (!problems.length) lines.slice(1).forEach((l, i) => { const v = Object.fromEntries(parse(l).map((x, j) => [head[j] ?? '', x])); const r = S.centre.safeParse({ centre_type: v.type?.toUpperCase(), name: v.name, county: COUNTIES.find((x) => x.toLowerCase() === v.county?.toLowerCase()) ?? v.county, address: v.address, latitude: v.latitude ? Number(v.latitude) : null, longitude: v.longitude ? Number(v.longitude) : null, phone: v.phone ?? '', hours: v.hours ?? '' }); r.success ? good.push(r.data) : problems.push(`Line ${i + 2}: check ${[...new Set(r.error.issues.map((x) => String(x.path[0])))].join(', ')}`); });
  if (problems.length) throw new Fail('INVALID', { problems }); for (const b of good) { const [r] = await tx`insert into bms.centres ${tx(cols(b) as any)} on conflict (name) do update set county=excluded.county, address=excluded.address, latitude=excluded.latitude, longitude=excluded.longitude, phone=excluded.phone returning centre_id`; await tx`update bms.centres set opening_hours=${tx.json({ text: b.hours ?? '' })} where centre_id=${r!.centre_id}`; } return { imported: good.length };
} });
const save = (key: string) => async ({ tx, body, user }: C) => { const { justification, ...v } = body as Row; await annotate(tx, justification); await tx`update bms.settings set value=${tx.json(v)}, updated_by=${user.user_id}, updated_at=now() where key=${key}`; };
const why = { justification: S.justify.shape.justification };
route({ method: 'PUT', url: '/admin/settings/clinical', perm: 'admin.setup', reauth: true, body: S.clinical.extend(why), handler: save('clinical') });
route({ method: 'PUT', url: '/admin/settings/display', perm: 'admin.setup', body: S.display.extend({ justification: z.string().default('Display settings updated') }), handler: save('display') });
route({ method: 'PUT', url: '/admin/settings/planning', perm: 'admin.setup', body: S.planning.extend({ justification: z.string().default('Planning rates updated') }), handler: save('planning') });
const SAMPLE = { first_name: 'Grace', donor_ref: 'don_A3F7K2P1', link: 'https://…', event_name: 'Kilifi Community Drive', date: niceDate(nairobiDate()), time: '09:00', venue: 'Karisa Maitha Grounds', health_line: '+254 …', support_phone: '+254 …', change: 'it is now on a new date' };
route({ method: 'POST', url: '/admin/templates/:key/:lang', perm: 'admin.setup', body: S.template, handler: async ({ tx, p, body }) => {
  const known = await tx`select max(version) v, max(subject) s from bms.notification_templates where template_key=${p.key} and language=${p.lang} and channel='SMS'`; if (!known[0]!.v) throw new Fail('NOT_FOUND');
  if (p.key!.startsWith('donor.campaign_') && !body.body.includes('{stop}')) throw new Fail('INVALID', { fields: { body: 'Keep {stop} in the text, so that the donor can stop these messages.' } });
  const unknown = [...body.body.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).filter((k) => !(k in SAMPLE)); if (unknown.length) throw new Fail('INVALID', { fields: { body: `Unknown word in braces: ${unknown.join(', ')}` } });
  try { await tx`insert into bms.notification_templates(template_key,channel,language,version,body) values (${p.key},'SMS',${p.lang},${known[0]!.v + 1},${body.body})`; } catch (e: any) { if (e.constraint_name === 'no_clinical_terms') throw new Fail('INVALID', { fields: { body: 'A donor message may never name a test or a disease.' } }); throw e; }
  return { preview: render(body.body, SAMPLE) };
} });
route({ method: 'POST', url: '/admin/templates/:key/:lang/:version/approve', perm: 'admin.setup', reauth: true, body: S.empty, handler: async ({ tx, p, user }) => {
  await tx`update bms.notification_templates set is_active=false where template_key=${p.key} and language=${p.lang} and is_active`; const r = await tx`update bms.notification_templates set is_active=true, approved_by=${user.user_id}, approved_at=now() where template_key=${p.key} and language=${p.lang} and version=${p.version}`; if (!r.count) throw new Fail('NOT_FOUND');
} });
route({ method: 'POST', url: '/admin/api-keys', perm: 'admin.setup', reauth: true, idempotent: false, body: S.apiKey, handler: async ({ tx, body }) => { const k = 'kbbf_' + token(); await tx`insert into bms.api_keys(name,key_hash,hint) values (${body.name},${sha(k)},${k.slice(0, 9)})`; return { key: k }; } });
route({ method: 'POST', url: '/admin/api-keys/:id/revoke', perm: 'admin.setup', reauth: true, body: S.empty, handler: async ({ tx, p }) => { await tx`update bms.api_keys set revoked_at=now() where key_id=${p.id} and revoked_at is null`; } });

// ── Messages, audit, data requests ──
route({ method: 'GET', url: '/admin/messages', perm: 'admin.messages', handler: async ({ tx, q }) => tx`select n.notification_id, n.channel, n.template_key, n.status, n.attempts, n.last_error, n.created_at, n.sent_at, n.params->>'text' as text, coalesce(u.full_name, d.donor_ref) as recipient, n.created_at>now()-interval '7 days' as can_resend
  from bms.notifications n left join bms.users u on u.user_id=n.recipient_user_id left join bms.donors d on d.donor_id=n.recipient_donor_id where n.channel<>'IN_APP' and n.template_key not in ('auth.code','auth.invite','drive.link') and (${q.status ?? ''}='' or n.status=${q.status ?? ''}) order by n.created_at desc limit 200` });
route({ method: 'POST', url: '/admin/messages/:id/resend', perm: 'admin.messages', body: S.empty, handler: async ({ tx, p }) => {
  const [n] = await tx`select *, created_at>now()-interval '7 days' as ok from bms.notifications where notification_id=${p.id} for update`; if (!n) throw new Fail('NOT_FOUND'); if (!n.ok) throw new Fail('TOO_LATE'); if (!['FAILED', 'HELD'].includes(n.status)) throw new Fail('STATE');
  if (n.recipient_donor_id && !(await tx`select 1 from bms.notification_templates where template_key=${n.template_key} and is_active`).length) throw new Fail('INVALID', { fields: { template: 'Approve the wording first, under Set-up.' } });
  await tx`update bms.notifications set status='QUEUED', attempts=0, next_attempt_at=now(), last_error=null where notification_id=${p.id}`;
} });
route({ method: 'GET', url: '/admin/audit', perm: 'admin.audit', handler: ({ tx, q }) => tx`select a.log_id, a.entity_type, a.entity_id, a.action, a.user_role, a.before_value, a.after_value, a.justification, a.logged_at, u.full_name as who from bms.audit_log a left join bms.users u on u.user_id=a.user_id
  where (${q.entity ?? ''}='' or a.entity_type=${q.entity ?? ''}) and (${q.id ?? ''}='' or a.entity_id=${q.id ?? ''}) and (${q.action ?? ''}='' or a.action::text=${q.action ?? ''}) and (${q.who ?? ''}='' or u.full_name ilike ${'%' + String(q.who ?? '').replace(/[%_\\]/g, '') + '%'})
  and (${q.day ?? ''}='' or (a.logged_at at time zone 'Africa/Nairobi')::date::text=${q.day ?? ''}) and (${q.before ?? null}::timestamptz is null or a.logged_at<${q.before ?? null}::timestamptz) order by a.logged_at desc limit 100` });
route({ method: 'GET', url: '/admin/access', perm: 'admin.audit', handler: ({ tx }) => tx`select r.at, r.role, r.method, r.route, u.full_name as who from bms.access_refusals r left join bms.users u using(user_id) order by r.at desc limit 100` });
route({ method: 'GET', url: '/admin/data-requests', perm: 'admin.data_requests', handler: ({ tx }) => tx`select r.*, d.donor_ref, d.first_name, d.last_name, d.phone_number, u.full_name as handler from bms.data_requests r join bms.donors d using(donor_id) left join bms.users u on u.user_id=r.handled_by order by (r.status='OPEN') desc, r.created_at desc limit 100` });
route({ method: 'POST', url: '/admin/data-requests/:id', perm: 'admin.data_requests', body: S.closeRequest, handler: async ({ tx, p, body, user }) => { const r = await tx`update bms.data_requests set status=${body.status}, response=${body.response}, handled_by=${user.user_id}, handled_at=now() where request_id=${p.id} and status='OPEN'`; if (!r.count) throw new Fail('STATE'); } });

/** Drives held before this system. Uploading the workbook again updates the same drives, and leaves alone any place a person has set. */
route({ method: 'GET', url: '/admin/past-drives', perm: 'admin.setup', handler: async ({ tx }) => tx`select past_drive_id, source_ref, event_name, event_date, venue, county, sub_county, partner, partner_type, units, cost_kes, place_checked from bms.past_drives order by event_date desc, source_ref` });
route({ method: 'POST', url: '/admin/past-drives', perm: 'admin.setup', body: S.record, handler: async ({ tx, user, body }) => {
  const l = !body.drives.length ? [] : await tx`insert into bms.past_drives as p ${tx(body.drives.map((d) => ({ ...d, created_by: user.user_id })))}
    on conflict (source_ref) do update set event_name=excluded.event_name, event_date=excluded.event_date, venue=excluded.venue, team=excluded.team, partner=excluded.partner, partner_type=excluded.partner_type, units=excluded.units, cost_kes=excluded.cost_kes,
      county=case when p.place_checked then p.county else excluded.county end, sub_county=case when p.place_checked then p.sub_county else excluded.sub_county end, updated_at=now()
    where (p.event_name,p.event_date,p.venue,p.team,p.partner,p.partner_type,p.units,p.cost_kes) is distinct from (excluded.event_name,excluded.event_date,excluded.venue,excluded.team,excluded.partner,excluded.partner_type,excluded.units,excluded.cost_kes) or (not p.place_checked and (p.county,p.sub_county) is distinct from (excluded.county,excluded.sub_county))
    returning (xmax=0) as fresh`, added = l.filter((r) => r.fresh).length;
  if (body.model) await tx`insert into bms.settings(key,value,updated_by) values ('drive_cost',${tx.json(body.model)},${user.user_id}) on conflict (key) do update set value=excluded.value, updated_by=excluded.updated_by, updated_at=now()`;
  return { added, changed: l.length - added, same: body.drives.length - l.length };
} });
route({ method: 'PATCH', url: '/admin/past-drives/:id', perm: 'admin.setup', body: S.record_place, handler: async ({ tx, p, body }) => { const [r] = await tx`update bms.past_drives set county=${body.county}, sub_county=${body.sub_county}, place_checked=true, updated_at=now() where past_drive_id=${p.id} returning past_drive_id`; if (!r) throw new Fail('NOT_FOUND'); return { ok: true }; } });
