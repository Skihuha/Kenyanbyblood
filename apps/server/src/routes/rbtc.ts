import { type BagStatus, S } from '@kbbf/shared';
import { type C, Fail, route } from '../http.js';
import { annotate, publish, settings } from '../db.js';
import { afterOutcome, coming, inbound, receive } from '../flow.js';
import { tellAdmin, tellStaff } from '../notify.js';

const lab = (c: C) => publish(c.tx, 'lab:' + c.user.centre_id);
route({ method: 'GET', url: '/rbtc/home', perm: 'rbtc.view', handler: async ({ tx, user }) => ({
  near_expiry_days: (await settings(tx)).clinical.near_expiry_days,
  coming: await coming(tx, user.centre_id!),
  inbound: [...(await inbound(tx, user.centre_id!, 'handover')), ...(await inbound(tx, user.centre_id!, 'transfer'))],
  bags: await tx`select b.bag_id, b.blood_type, b.volume_ml, b.low_volume, b.expiry_date, b.collection_time, b.status, b.status_updated_at, b.condition_flag, b.condition_note, b.blood_type_mismatch, b.rejection_reason, b.discard_reason, d.donor_ref,
      (select count(*)::int from bms.lab_test_results r where r.bag_id=b.bag_id and r.is_current) as recorded, (select count(*)::int from bms.lab_test_results r where r.bag_id=b.bag_id and r.is_current and r.signed_off) as signed,
      (select count(*)::int from bms.lab_test_results r where r.bag_id=b.bag_id and r.is_current and r.result='INCONCLUSIVE') as repeats, (select count(*)::int from bms.lab_test_results r where r.bag_id=b.bag_id and r.is_current and r.result='FAIL') as fails
    from bms.blood_bags b join bms.lab_bag_card d using(bag_id) where b.custody_centre_id=${user.centre_id} and b.status in ('RECEIVED_RBTC','IN_TESTING','QUARANTINED','REJECTED') order by b.expiry_date, b.bag_id`,
  stock: await tx`select inventory_id, bag_id, blood_type, volume_ml, expiry_date, status, critical_expiry, added_to_inventory_at from bms.blood_inventory where rbtc_centre_id=${user.centre_id} and status in ('AVAILABLE','EXPIRED','WITHDRAWN') order by (status='AVAILABLE') desc, expiry_date limit 1000`,
  requests: await tx`select r.*, c.name as srbtc_name from bms.transfer_requests r join bms.centres c on c.centre_id=r.srbtc_centre_id where r.rbtc_centre_id=${user.centre_id} order by r.created_at desc limit 30` }) });
route({ method: 'POST', url: '/rbtc/handovers/:id/receipt', perm: 'rbtc.receive', body: S.receipt, handler: (c) => receive(c, 'handover') });
route({ method: 'POST', url: '/rbtc/transfers/:id/receipt', perm: 'rbtc.receive', body: S.receipt, handler: (c) => receive(c, 'transfer') });
/** What sub-regional centres hold, as counts, so a lab knows whom to ask. */
route({ method: 'GET', url: '/rbtc/sources', perm: 'rbtc.request', handler: async ({ tx }) => tx`select centre_id, name, county from bms.centres where centre_type='SRBTC' and is_active order by name` });
route({ method: 'POST', url: '/rbtc/transfer-requests', perm: 'rbtc.request', body: S.request, handler: async ({ tx, user, body: b }) => {
  const [r] = await tx`insert into bms.transfer_requests(rbtc_centre_id,srbtc_centre_id,lines,needed_by,note,requested_by) values (${user.centre_id},${b.srbtc_centre_id},${tx.json(b.lines)},${b.needed_by},${b.note || null},${user.user_id}) returning request_id`;
  const [me] = await tx`select name from bms.centres where centre_id=${user.centre_id}`;
  await tellStaff(tx, [{ role: 'SRBTC', centre_id: b.srbtc_centre_id }], 'staff.request', 'req:' + r!.request_id, `${me!.name} requests ${b.lines.map((l) => `${l.quantity} × ${l.blood_type}`).join(', ')}.`, '/srbtc/dispatch/' + r!.request_id); await publish(tx, 'inbound:' + b.srbtc_centre_id); return { request_id: r!.request_id };
} });
route({ method: 'POST', url: '/rbtc/transfer-requests/:id/cancel', perm: 'rbtc.request', body: S.empty, handler: async ({ tx, user, p }) => { const r = await tx`update bms.transfer_requests set status='CANCELLED' where request_id=${p.id} and rbtc_centre_id=${user.centre_id} and status in ('OPEN','PARTIAL')`; if (!r.count) throw new Fail('STATE'); } });
route({ method: 'POST', url: '/rbtc/queue', perm: 'rbtc.queue', body: S.bagIds, handler: async (c) => {
  const r = await c.tx`update bms.blood_bags set status='IN_TESTING' where bag_id in ${c.tx(c.body.bag_ids)} and custody_centre_id=${c.user.centre_id} and status='RECEIVED_RBTC'`; if (r.count !== new Set(c.body.bag_ids).size) throw new Fail('STATE'); await lab(c); return { queued: r.count };
} });
const mine = async (c: C, bag = c.p.bag) => { const [b] = await c.tx`select * from bms.blood_bags where bag_id=${bag} and custody_centre_id=${c.user.centre_id}`; if (!b) throw new Fail('BAG_UNKNOWN'); return b; };
route({ method: 'GET', url: '/rbtc/bags/:bag', perm: 'rbtc.view', handler: async (c) => {
  const b = await mine(c), { tx } = c;
  const [d] = await tx`select donor_ref, donor_blood_type, blood_type_confirmed from bms.lab_bag_card where bag_id=${b.bag_id}`, [e] = await tx`select event_name, event_date, county from bms.drive_events where event_id=${b.event_id}`;
  return { bag: b, donor: d, event: e, catalogue: await tx`select * from bms.test_catalogue order by array_position(array['HIV','HEP_B','HEP_C','SYPHILIS','BLOOD_GROUP','CROSSMATCH'],test_type::text)`,
    results: await tx`select r.*, u.full_name as technician from bms.lab_test_results r join bms.users u on u.user_id=r.technician_id where bag_id=${b.bag_id} order by r.recorded_at` };
} });
route({ method: 'POST', url: '/rbtc/bags/:bag/results', perm: 'rbtc.result', body: S.result, handler: async (c) => {
  const b = await mine(c), { tx, user, body: r } = c; if (b.status !== 'IN_TESTING') throw new Fail('STATE');
  const [cur] = await tx`select * from bms.lab_test_results where bag_id=${b.bag_id} and test_type=${r.test_type} and is_current for update`;
  if (cur && cur.result !== 'INCONCLUSIVE') throw new Fail('STATE'); if (cur && r.repeat_of_id !== cur.result_id) throw new Fail('REPEAT_FIRST');
  const [x] = await tx`insert into bms.lab_test_results(bag_id,test_type,result,result_value,lab_blood_type,test_method,technician_id,repeat_of_id) values (${b.bag_id},${r.test_type},${r.result},${r.result_value || null},${r.test_type === 'BLOOD_GROUP' ? r.lab_blood_type ?? null : null},${r.test_method || null},${user.user_id},${cur ? cur.result_id : null}) returning result_id`;
  if (r.test_type === 'BLOOD_GROUP' && r.result === 'INCONCLUSIVE') await tellAdmin(tx, 'admin.group_unclear', 'grp:' + x!.result_id, `Bag ${b.bag_id}: the blood group result was not clear. A repeat is needed.`, '/admin/trace?bag=' + b.bag_id);
  await lab(c); return { result_id: x!.result_id };
} });
route({ method: 'PATCH', url: '/rbtc/results/:id', perm: 'rbtc.result', body: S.result, handler: async (c) => {
  const { tx, user, body: r, p } = c, [cur] = await tx`select * from bms.lab_test_results where result_id=${p.id} for update`; if (!cur) throw new Fail('NOT_FOUND');
  if (cur.signed_off || !cur.is_current) throw new Fail('LOCKED_RECORD'); if (cur.technician_id !== user.user_id) throw new Fail('WRONG_SIGNER'); if (cur.test_type !== r.test_type) throw new Fail('INVALID');
  await tx`update bms.lab_test_results set result=${r.result}, result_value=${r.result_value || null}, lab_blood_type=${r.test_type === 'BLOOD_GROUP' ? r.lab_blood_type ?? null : null}, test_method=${r.test_method || null} where result_id=${p.id}`; await lab(c);
} });
route({ method: 'POST', url: '/rbtc/bags/:bag/sign-off', perm: 'rbtc.sign', reauth: true, body: S.sign, handler: async (c) => {
  const b = await mine(c), { tx, user, body } = c; if (b.status !== 'IN_TESTING') throw new Fail('STATE');
  const rows = await tx`select * from bms.lab_test_results where bag_id=${b.bag_id} and result_id in ${tx(body.result_ids)} and is_current for update`; if (rows.length !== new Set(body.result_ids).size) throw new Fail('COUNT_CHANGED');
  if (rows.some((r) => r.result === 'INCONCLUSIVE')) throw new Fail('REPEAT_FIRST'); if (rows.some((r) => r.technician_id !== user.user_id)) throw new Fail('WRONG_SIGNER');
  await tx`update bms.lab_test_results set signed_off=true, signed_off_at=now(), signed_off_by=${user.user_id} where result_id in ${tx(body.result_ids)} and not signed_off`;
  await afterOutcome(tx, b.bag_id, b.status as BagStatus); await lab(c); const [n] = await tx`select status, blood_type_mismatch from bms.blood_bags where bag_id=${b.bag_id}`; return n;
} });
route({ method: 'POST', url: '/rbtc/bags/:bag/equipment-fault', perm: 'rbtc.result', body: S.note, handler: async (c) => {
  const b = await mine(c); await tellAdmin(c.tx, 'admin.equipment', `eq:${b.bag_id}:${Date.now()}`, `Testing of bag ${b.bag_id} stopped: ${c.body.note}`, '/admin/trace?bag=' + b.bag_id);
} });
route({ method: 'POST', url: '/rbtc/bags/:bag/quarantine', perm: 'rbtc.receive', body: S.note, handler: async (c) => {
  const b = await mine(c), { tx, body } = c; await tx`update bms.blood_bags set status='QUARANTINED', condition_flag=true, condition_note=${body.note} where bag_id=${b.bag_id}`;
  const [cn] = await tx`select name from bms.centres where centre_id=${c.user.centre_id}`; await tx`insert into bms.discrepancies(kind,bag_id,payload) values ('CONDITION',${b.bag_id},${tx.json({ note: body.note, centre: cn!.name, at: 'RBTC' })})`;
  await tellAdmin(tx, 'admin.quarantine', `quar:${b.bag_id}:${Date.now()}`, `Bag ${b.bag_id} was quarantined at ${cn!.name}: ${body.note}`, '/admin/discrepancies'); await lab(c);
} });
route({ method: 'POST', url: '/rbtc/bags/:bag/confirm-disposal', perm: 'rbtc.dispose', body: S.empty, handler: async (c) => {
  const b = await mine(c); if (b.status !== 'REJECTED') throw new Fail('NOT_REJECTED');
  await annotate(c.tx, 'Physical disposal confirmed'); await c.tx`update bms.blood_bags set status='DISCARDED', discard_reason='Rejected by laboratory, disposed', discarded_at=now(), discarded_by=${c.user.user_id} where bag_id=${b.bag_id}`;
  await c.tx`update bms.blood_inventory set disposed_at=now(), disposed_by=${c.user.user_id} where bag_id=${b.bag_id}`; await lab(c);
} });
