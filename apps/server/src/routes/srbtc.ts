import { S, addDays, nairobiDate, temperatureBand } from '@kbbf/shared';
import { Fail, route } from '../http.js';
import { publish, settings } from '../db.js';
import { coming, inbound, receive } from '../flow.js';
import { confirmDisposal, confirmLabel } from '../units.js';
import { tellAdmin, tellStaff } from '../notify.js';

route({ method: 'GET', url: '/srbtc/home', perm: 'srbtc.view', handler: async ({ tx, user }) => {
  const near = (await settings(tx)).clinical.near_expiry_days;
  return { near_expiry_days: near, coming: await coming(tx, user.centre_id!), inbound: await inbound(tx, user.centre_id!, 'handover'),
    bags: await tx`select b.bag_id, i.blood_type, i.status as stock, i.labelled_at, b.sample_status, l.name as lab, b.volume_ml, b.low_volume, b.expiry_date, b.status, b.status_updated_at, b.condition_flag, b.condition_note, s.fridge_unit_id, s.storage_slot, s.temp_at_storage_c, s.stored_at
      from bms.blood_bags b left join bms.srbtc_storage s on s.bag_id=b.bag_id and s.removed_at is null left join bms.blood_inventory i on i.bag_id=b.bag_id left join bms.centres l on l.centre_id=b.lab_centre_id
        where b.custody_centre_id=${user.centre_id} and b.status in ('RECEIVED_SRBTC','IN_SRBTC_STORAGE','QUARANTINED','IN_TESTING','IN_INVENTORY','REJECTED') and i.status is distinct from 'DISPATCHED' and (b.status='REJECTED' or i.disposed_at is null) order by b.expiry_date, b.bag_id`,
    fridges: await tx`select f.fridge_unit_id, f.slots, (select count(*)::int from bms.srbtc_storage s where s.fridge_unit_id=f.fridge_unit_id and s.srbtc_centre_id=f.centre_id and s.removed_at is null) as used from bms.fridge_units f where centre_id=${user.centre_id} and is_active order by 1`,
    parent_lab: (await tx`select parent_rbtc_id p from bms.centres where centre_id=${user.centre_id}`)[0]!.p };
} });
route({ method: 'POST', url: '/srbtc/handovers/:id/receipt', perm: 'srbtc.receive', body: S.receipt, handler: (c) => receive(c, 'handover') });
route({ method: 'POST', url: '/srbtc/storage', perm: 'srbtc.store', body: S.storage, handler: async ({ tx, user, body: b }) => {
  const band = temperatureBand(b.temperature), [cn] = await tx`select name from bms.centres where centre_id=${user.centre_id}`;
  if (!(await tx`select 1 from bms.fridge_units where centre_id=${user.centre_id} and fridge_unit_id=${b.fridge_unit_id} and is_active`).length) throw new Fail('NOT_FOUND');
  if (band === 'refuse') throw new Fail('TEMP_REFUSED', { alert: { centre: cn!.name } });
  if (band === 'warn' && !b.confirm_warning) throw new Fail('TEMP_CONFIRM');
  const ok = await tx`select bag_id from bms.blood_bags where bag_id in ${tx(b.bag_ids)} and custody_centre_id=${user.centre_id} and status='RECEIVED_SRBTC' for update`; if (ok.length !== new Set(b.bag_ids).size) throw new Fail('STATE');
  await tx`insert into bms.srbtc_storage ${tx(ok.map((r) => ({ bag_id: r.bag_id, srbtc_centre_id: user.centre_id!, fridge_unit_id: b.fridge_unit_id, storage_slot: b.storage_slot || null, temp_at_storage_c: b.temperature, stored_by: user.user_id })))}`;
  await tx`update bms.blood_bags set status='IN_SRBTC_STORAGE' where bag_id in ${tx(b.bag_ids)}`;
  if (band === 'warn') await tellAdmin(tx, 'admin.temperature', `temp:${b.bag_ids[0]}`, `${cn!.name} stored ${ok.length} bag(s) in ${b.fridge_unit_id} at ${b.temperature}°C, outside 2 to 6°C.`, '/admin/trace?bag=' + b.bag_ids[0]);
  await publish(tx, 'inbound:' + user.centre_id); return { stored: ok.length };
} });
/** A refused temperature rolls its transaction back, so the alarm is raised by its own request. */
route({ method: 'POST', url: '/srbtc/temperature-alarm', perm: 'srbtc.store', body: S.storage.pick({ fridge_unit_id: true, temperature: true }), handler: async ({ tx, user, body: b }) => {
  const [cn] = await tx`select name from bms.centres where centre_id=${user.centre_id}`; await tellAdmin(tx, 'admin.temperature', `alarm:${user.centre_id}:${b.fridge_unit_id}:${Math.floor(Date.now() / 600_000)}`, `RED ALERT: ${cn!.name} fridge ${b.fridge_unit_id} reads ${b.temperature}°C. No bags may be stored in it.`, '/admin/setup', true);
} });
route({ method: 'POST', url: '/srbtc/fridge-request', perm: 'srbtc.store', body: S.note, handler: async ({ tx, user, body }) => {
  const [cn] = await tx`select name from bms.centres where centre_id=${user.centre_id}`; await tellAdmin(tx, 'admin.fridge_request', `fr:${user.centre_id}:${Date.now()}`, `${cn!.name} asks for a fridge to be added: ${body.note}`, '/admin/setup');
} });
/** Only the tubes leave (D37). The bags stay where they are, in the same fridge, until the laboratory has a result. */
route({ method: 'POST', url: '/srbtc/samples', perm: 'srbtc.samples', body: S.samples, handler: async ({ tx, user, body: b }) => {
  const ids = [...new Set(b.bag_ids)], today = nairobiDate(), near = (await settings(tx)).clinical.near_expiry_days;
  const bags = await tx`select bag_id, expiry_date from bms.blood_bags where bag_id in ${tx(ids)} and custody_centre_id=${user.centre_id} and status='IN_SRBTC_STORAGE' and sample_status in ('WITH_BAG','AGAIN') order by bag_id for update`; if (bags.length !== ids.length) throw new Fail('STATE');
  if (bags.some((x) => x.expiry_date < today)) throw new Fail('EXPIRED');
  const left = await tx`select bag_id from bms.blood_bags where custody_centre_id=${user.centre_id} and status='IN_SRBTC_STORAGE' and sample_status in ('WITH_BAG','AGAIN') and bag_id not in ${tx(ids)} and expiry_date between ${today} and ${addDays(today, near)}`;
  if (left.length && !b.confirm_skip) throw new Fail('SKIP_NEAR_EXPIRY', { count: left.length });
  const [lab] = await tx`select name from bms.centres where centre_id=${b.rbtc_centre_id} and centre_type='RBTC' and is_active`, [me] = await tx`select name from bms.centres where centre_id=${user.centre_id}`; if (!lab) throw new Fail('NOT_FOUND');
  await tx`insert into bms.sample_deliveries(delivery_id,srbtc_centre_id,rbtc_centre_id,tube_count,sent_by) values (${b.delivery_id},${user.centre_id},${b.rbtc_centre_id},${ids.length},${user.user_id})`;
  await tx`insert into bms.sample_delivery_bags ${tx(ids.map((bag_id) => ({ delivery_id: b.delivery_id, bag_id })))}`;
  await tx`update bms.blood_bags set sample_status='SENT', lab_centre_id=${b.rbtc_centre_id} where bag_id in ${tx(ids)}`;
  await tellStaff(tx, [{ role: 'RBTC', centre_id: b.rbtc_centre_id }], 'staff.samples', 'smp:' + b.delivery_id, `Samples for ${ids.length} bags are on the way from ${me!.name}.`, `/rbtc/samples/${b.delivery_id}`, true); await publish(tx, 'inbound:' + b.rbtc_centre_id); await publish(tx, 'inbound:' + user.centre_id); return { sent: ids.length, to: lab.name };
} });
/** Where every bag of every drive for this centre is now. */
route({ method: 'GET', url: '/srbtc/drives', perm: 'srbtc.view', handler: ({ tx }) => tx`select * from bms.drive_tally()` });
route({ method: 'GET', url: '/srbtc/labs', perm: 'srbtc.view', handler: ({ tx }) => tx`select centre_id, name, county from bms.centres where centre_type='RBTC' and is_active order by name` });
route({ method: 'GET', url: '/srbtc/history', perm: 'srbtc.view', handler: async ({ tx, user }) => ({ received: (await inbound(tx, user.centre_id!, 'handover')).filter((x) => x.receipt_confirmed),
  samples: await tx`select d.delivery_id, d.sent_at, d.tube_count, d.received_at, d.good_count, c.name as lab, (select json_agg(json_build_object('bag_id',x.bag_id,'outcome',x.outcome,'note',x.note) order by x.bag_id) from bms.sample_delivery_bags x where x.delivery_id=d.delivery_id) as tubes from bms.sample_deliveries d join bms.centres c on c.centre_id=d.rbtc_centre_id where d.srbtc_centre_id=${user.centre_id} order by d.sent_at desc limit 100`,
  sent: await tx`select t.transfer_id, t.transfer_time, t.bag_count_logged, t.bag_count_received, t.receipt_confirmed, t.discrepancy_flagged, t.expected_arrival, c.name as rbtc_name, (select array_agg(bag_id order by bag_id) from bms.srbtc_transfer_bags x where x.transfer_id=t.transfer_id) as bag_ids from bms.srbtc_transfers t join bms.centres c on c.centre_id=t.rbtc_centre_id where t.srbtc_centre_id=${user.centre_id} order by t.transfer_time desc limit 100` }) });
route({ method: 'POST', url: '/srbtc/bags/:bag/label', perm: 'srbtc.label', body: S.label, handler: confirmLabel });
route({ method: 'POST', url: '/srbtc/bags/:bag/confirm-disposal', perm: 'srbtc.dispose', body: S.empty, handler: confirmDisposal });
