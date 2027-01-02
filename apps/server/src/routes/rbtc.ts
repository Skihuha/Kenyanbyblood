import { type BagStatus, S, compareBags } from '@kbbf/shared';
import { type C, Fail, route } from '../http.js';
import { type Row, elevated, publish, settings } from '../db.js';
import { afterOutcome, coming, inbound, receive } from '../flow.js';
import { confirmDisposal, confirmLabel } from '../units.js';
import { tellAdmin, tellStaff } from '../notify.js';

const lab = (c: C) => publish(c.tx, 'lab:' + c.user.centre_id);
route({ method: 'GET', url: '/rbtc/home', perm: 'rbtc.view', handler: async ({ tx, user }) => ({
  near_expiry_days: (await settings(tx)).clinical.near_expiry_days,
  coming: await coming(tx, user.centre_id!),
  inbound: [...(await inbound(tx, user.centre_id!, 'handover')), ...(await inbound(tx, user.centre_id!, 'transfer'))],
  samples: await tx`select d.delivery_id, d.sent_at, d.tube_count, c.name as origin, u.full_name as sent_by, (select json_agg(x.bag_id order by x.bag_id) from bms.sample_delivery_bags x where x.delivery_id=d.delivery_id) as bag_ids from bms.sample_deliveries d join bms.centres c on c.centre_id=d.srbtc_centre_id left join bms.users u on u.user_id=d.sent_by where d.rbtc_centre_id=${user.centre_id} and d.received_at is null order by d.sent_at`,
  bags: await tx`select b.bag_id, k.name as held_at, b.volume_ml, b.low_volume, b.expiry_date, b.collection_time, b.status, b.status_updated_at, b.condition_flag, b.condition_note, b.blood_type_mismatch, b.rejection_reason, b.discard_reason, d.donor_ref,
      (select count(*)::int from bms.lab_test_results r where r.bag_id=b.bag_id and r.is_current) as recorded, (select count(*)::int from bms.lab_test_results r where r.bag_id=b.bag_id and r.is_current and r.signed_off) as signed,
      (select count(*)::int from bms.lab_test_results r where r.bag_id=b.bag_id and r.is_current and r.result='INCONCLUSIVE') as repeats, (select count(*)::int from bms.lab_test_results r where r.bag_id=b.bag_id and r.is_current and r.result='FAIL') as fails,
      (select coalesce(json_object_agg(r.test_type,json_build_object('id',r.result_id,'result',r.result,'signed',r.signed_off,'mine',r.technician_id=${user.user_id},'type',r.lab_blood_type)),'{}') from bms.lab_test_results r where r.bag_id=b.bag_id and r.is_current) as tests
    from bms.blood_bags b join bms.lab_bag_card d using(bag_id) left join bms.centres k on k.centre_id=b.custody_centre_id
      where (b.custody_centre_id=${user.centre_id} and b.status in ('RECEIVED_RBTC','IN_TESTING','QUARANTINED','REJECTED')) or (b.lab_centre_id=${user.centre_id} and b.status='IN_TESTING') order by b.expiry_date, b.bag_id`,
  stock: await tx`select inventory_id, bag_id, blood_type, volume_ml, expiry_date, status, critical_expiry, added_to_inventory_at, labelled_at from bms.blood_inventory where rbtc_centre_id=${user.centre_id} and status in ('AVAILABLE','EXPIRED','WITHDRAWN') and disposed_at is null order by (status='AVAILABLE') desc, expiry_date limit 1000` }) });
route({ method: 'POST', url: '/rbtc/handovers/:id/receipt', perm: 'rbtc.receive', body: S.receipt, handler: (c) => receive(c, 'handover') });
route({ method: 'POST', url: '/rbtc/transfers/:id/receipt', perm: 'rbtc.receive', body: S.receipt, handler: (c) => receive(c, 'transfer') });
/** The technician ticks what came. Good tubes go straight to testing, and the bags stay where they are. */
route({ method: 'POST', url: '/rbtc/samples/:id/receipt', perm: 'rbtc.receive', body: S.sampleReceipt, handler: async (c) => {
  const { tx, user, body: b, p } = c, [d] = await tx`select d.*, cs.name as origin from bms.sample_deliveries d join bms.centres cs on cs.centre_id=d.srbtc_centre_id where delivery_id=${p.id} and rbtc_centre_id=${user.centre_id} for update of d`;
  if (!d) throw new Fail('NOT_FOUND'); if (d.received_at) throw new Fail('LOCKED_RECORD');
  const want = (await tx`select bag_id from bms.sample_delivery_bags where delivery_id=${p.id}`).map((x) => x.bag_id as string), said = [...b.good, ...b.unfit.map((x) => x.bag_id), ...b.missing], diff = compareBags(want, said);
  if (diff.missing.length || diff.extra.length || new Set(said).size !== said.length) throw new Fail('TUBES_LEFT', { missing: diff.missing, extra: diff.extra });
  // A bag can expire while its tube is on the road. The tube is still written down; the bag does not move.
  const live = (await tx`select bag_id from bms.blood_bags where bag_id in ${tx(want)} and status='IN_SRBTC_STORAGE' and sample_status='SENT' and lab_centre_id=${user.centre_id} and expiry_date>=bms.today() for update`).map((x) => x.bag_id as string), good = b.good.filter((x) => live.includes(x)), again = live.filter((x) => !b.good.includes(x));
  for (const x of want) { const bad = b.unfit.find((y) => y.bag_id === x); await tx`update bms.sample_delivery_bags set outcome=${bad ? 'UNFIT' : b.missing.includes(x) ? 'MISSING' : 'GOOD'}, note=${bad?.note ?? null} where delivery_id=${p.id} and bag_id=${x}`; }
  if (good.length) await tx`update bms.blood_bags set sample_status='AT_LAB', status='IN_TESTING' where bag_id in ${tx(good)}`;
  // Letting go of a bag ends this laboratory's view of it, so the system does it
  if (again.length) await elevated(tx, () => tx`update bms.blood_bags set sample_status='AGAIN', lab_centre_id=null where bag_id in ${tx(again)}`);
  await tx`update bms.sample_deliveries set received_at=now(), received_by=${user.user_id}, good_count=${b.good.length}, note=${b.extra.length ? 'Not on the list: ' + b.extra.join(', ').slice(0, 480) : null} where delivery_id=${p.id}`;
  const [me] = await tx`select name from bms.centres where centre_id=${user.centre_id}`, bad = [b.unfit.length && `${b.unfit.length} could not be used`, b.missing.length && `${b.missing.length} did not arrive`].filter(Boolean).join(' and ');
  await tellStaff(tx, [{ role: 'SRBTC', centre_id: d.srbtc_centre_id }], 'staff.samples', 'smprcv:' + p.id, bad ? `${me!.name} received your samples: ${bad}. Send those again. The bags are safe in your storage.` : `${me!.name} received all ${want.length} samples. Testing has started.`, bad ? '/srbtc/samples' : '/srbtc/history', !!bad);
  if (b.missing.length) await tellAdmin(tx, 'admin.sample_missing', 'smpmiss:' + p.id, `${b.missing.length} sample(s) from ${d.origin} did not arrive at ${me!.name}: ${b.missing.slice(0, 5).join(', ')}.`, '/admin/trace?bag=' + b.missing[0]);
  if (b.extra.length) await tellAdmin(tx, 'admin.unknown_bag', 'smpextra:' + p.id, `${b.extra.length} sample(s) at ${me!.name} are not on the list from ${d.origin}: ${b.extra.slice(0, 5).join(', ')}. They were set aside and must not be tested.`, '/admin');
  await lab(c); await publish(tx, 'inbound:' + d.srbtc_centre_id); return { testing: good.length, again: again.length };
} });
route({ method: 'POST', url: '/rbtc/queue', perm: 'rbtc.queue', body: S.bagIds, handler: async (c) => {
  const r = await c.tx`update bms.blood_bags set status='IN_TESTING' where bag_id in ${c.tx(c.body.bag_ids)} and custody_centre_id=${c.user.centre_id} and status='RECEIVED_RBTC'`; if (r.count !== new Set(c.body.bag_ids).size) throw new Fail('STATE'); await lab(c); return { queued: r.count };
} });
/** A bag this laboratory tests. The blood itself may be in another centre's fridge. */
const mine = async (c: C, bag = c.p.bag) => { const [b] = await c.tx`select b.*, k.name as held_at from bms.blood_bags b left join bms.centres k on k.centre_id=b.custody_centre_id where bag_id=${bag} and (custody_centre_id=${c.user.centre_id} or lab_centre_id=${c.user.centre_id})`; if (!b) throw new Fail('BAG_UNKNOWN'); return b; };
/** A bag that is physically here. */
const here = async (c: C) => { const b = await mine(c); if (b.custody_centre_id !== c.user.centre_id) throw new Fail('BAG_UNKNOWN'); return b; };
route({ method: 'GET', url: '/rbtc/bags/:bag', perm: 'rbtc.view', handler: async (c) => {
  const b = await mine(c), { tx } = c, [stock] = await tx`select blood_type from bms.blood_inventory where bag_id=${b.bag_id}`;
  const [d] = await tx`select donor_ref, donor_blood_type, blood_type_confirmed from bms.lab_bag_card where bag_id=${b.bag_id}`, [e] = await tx`select event_name, event_date, county from bms.drive_events where event_id=${b.event_id}`;
  return { bag: { ...b, blood_type: stock?.blood_type ?? null }, donor: d, event: e, catalogue: await tx`select * from bms.test_catalogue order by array_position(array['HIV','HEP_B','HEP_C','SYPHILIS','BLOOD_GROUP','CROSSMATCH'],test_type::text)`,
    results: await tx`select r.*, u.full_name as technician from bms.lab_test_results r join bms.users u on u.user_id=r.technician_id where bag_id=${b.bag_id} order by r.recorded_at` };
} });
async function record(c: C, bag: string, r: Row) {
  const b = await mine(c, bag), { tx, user } = c; if (b.status !== 'IN_TESTING') throw new Fail('STATE', { bag_id: bag });
  const [cur] = await tx`select * from bms.lab_test_results where bag_id=${b.bag_id} and test_type=${r.test_type} and is_current for update`;
  if (cur && cur.result !== 'INCONCLUSIVE') throw new Fail('STATE', { bag_id: bag }); if (cur && r.repeat_of_id !== cur.result_id) throw new Fail('REPEAT_FIRST');
  const [x] = await tx`insert into bms.lab_test_results(bag_id,test_type,result,result_value,lab_blood_type,test_method,technician_id,repeat_of_id) values (${b.bag_id},${r.test_type},${r.result},${r.result_value || null},${r.test_type === 'BLOOD_GROUP' && r.result === 'PASS' ? r.lab_blood_type ?? null : null},${r.test_method || null},${user.user_id},${cur ? cur.result_id : null}) returning result_id`;
  if (r.test_type === 'BLOOD_GROUP' && r.result === 'INCONCLUSIVE') await tellAdmin(tx, 'admin.group_unclear', 'grp:' + x!.result_id, `Bag ${b.bag_id}: the blood group result was not clear. A repeat is needed.`, '/admin/trace?bag=' + b.bag_id);
  return x!.result_id as string;
}
route({ method: 'POST', url: '/rbtc/bags/:bag/results', perm: 'rbtc.result', body: S.result, handler: async (c) => { const result_id = await record(c, c.p.bag, c.body); await lab(c); return { result_id }; } });
/** One test, one kit, many tubes. All of them are saved or none is, so a half-entered sheet is never left behind. */
route({ method: 'POST', url: '/rbtc/results/batch', perm: 'rbtc.result', body: S.resultBatch, handler: async (c) => {
  const { test_type, test_method, rows } = c.body; if (new Set(rows.map((r) => r.bag_id)).size !== rows.length) throw new Fail('INVALID');
  for (const r of [...rows].sort((a, b) => a.bag_id.localeCompare(b.bag_id))) await record(c, r.bag_id, { ...r, test_type, test_method }); await lab(c); return { saved: rows.length };
} });
route({ method: 'PATCH', url: '/rbtc/results/:id', perm: 'rbtc.result', body: S.result, handler: async (c) => {
  const { tx, user, body: r, p } = c, [cur] = await tx`select * from bms.lab_test_results where result_id=${p.id} for update`; if (!cur) throw new Fail('NOT_FOUND');
  if (cur.signed_off || !cur.is_current) throw new Fail('LOCKED_RECORD'); if (cur.technician_id !== user.user_id) throw new Fail('WRONG_SIGNER'); if (cur.test_type !== r.test_type) throw new Fail('INVALID');
  await tx`update bms.lab_test_results set result=${r.result}, result_value=${r.result_value || null}, lab_blood_type=${r.test_type === 'BLOOD_GROUP' ? r.lab_blood_type ?? null : null}, test_method=${r.test_method || null} where result_id=${p.id}`; await lab(c);
} });
/** Signs this technician's own results for one bag. The database then decides what the bag becomes. */
async function sign(c: C, bag: string, result_ids: string[]) {
  const b = await mine(c, bag), { tx, user } = c; if (b.status !== 'IN_TESTING') throw new Fail('STATE');
  const rows = await tx`select * from bms.lab_test_results where bag_id=${b.bag_id} and result_id in ${tx(result_ids)} and is_current for update`; if (rows.length !== new Set(result_ids).size) throw new Fail('COUNT_CHANGED');
  if (rows.some((r) => r.result === 'INCONCLUSIVE')) throw new Fail('REPEAT_FIRST'); if (rows.some((r) => r.technician_id !== user.user_id)) throw new Fail('WRONG_SIGNER');
  await tx`update bms.lab_test_results set signed_off=true, signed_off_at=now(), signed_off_by=${user.user_id} where result_id in ${tx(result_ids)} and not signed_off`;
  await afterOutcome(tx, b.bag_id, b.status as BagStatus); await publish(tx, 'inbound:' + b.custody_centre_id); const [n] = await tx`select status, blood_type_mismatch from bms.blood_bags where bag_id=${b.bag_id}`; return n!;
}
route({ method: 'POST', url: '/rbtc/bags/:bag/sign-off', perm: 'rbtc.sign', reauth: true, body: S.sign, handler: async (c) => { const n = await sign(c, c.p.bag, c.body.result_ids); await lab(c); return n; } });
/** Several bags under one signature. The screen shows every result first, and the list of results signed is the list that was shown. */
route({ method: 'POST', url: '/rbtc/results/sign-off', perm: 'rbtc.sign', reauth: true, body: S.signMany, handler: async (c) => {
  const out: Row[] = []; for (const b of [...c.body.bags].sort((x, y) => x.bag_id.localeCompare(y.bag_id))) out.push({ bag_id: b.bag_id, ...(await sign(c, b.bag_id, b.result_ids)) }); await lab(c);
  const n = (s: string) => out.filter((x) => x.status === s).length; return { cleared: n('IN_INVENTORY'), rejected: n('REJECTED'), waiting: n('IN_TESTING'), bags: out };
} });
route({ method: 'POST', url: '/rbtc/bags/:bag/equipment-fault', perm: 'rbtc.result', body: S.note, handler: async (c) => {
  const b = await mine(c); await tellAdmin(c.tx, 'admin.equipment', `eq:${b.bag_id}:${Date.now()}`, `Testing of bag ${b.bag_id} stopped: ${c.body.note}`, '/admin/trace?bag=' + b.bag_id);
} });
route({ method: 'POST', url: '/rbtc/bags/:bag/quarantine', perm: 'rbtc.receive', body: S.note, handler: async (c) => {
  const b = await here(c), { tx, body } = c; await tx`update bms.blood_bags set status='QUARANTINED', condition_flag=true, condition_note=${body.note} where bag_id=${b.bag_id}`;
  const [cn] = await tx`select name from bms.centres where centre_id=${c.user.centre_id}`; await tx`insert into bms.discrepancies(kind,bag_id,payload) values ('CONDITION',${b.bag_id},${tx.json({ note: body.note, centre: cn!.name, at: 'RBTC' })})`;
  await tellAdmin(tx, 'admin.quarantine', `quar:${b.bag_id}:${Date.now()}`, `Bag ${b.bag_id} was quarantined at ${cn!.name}: ${body.note}`, '/admin/discrepancies'); await lab(c);
} });
route({ method: 'POST', url: '/rbtc/bags/:bag/confirm-disposal', perm: 'rbtc.dispose', body: S.empty, handler: confirmDisposal });
route({ method: 'POST', url: '/rbtc/bags/:bag/label', perm: 'rbtc.label', body: S.label, handler: confirmLabel });
