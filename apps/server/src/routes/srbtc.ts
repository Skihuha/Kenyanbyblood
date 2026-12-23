import { S, addDays, nairobiDate, temperatureBand } from '@kbbf/shared';
import { Fail, route } from '../http.js';
import { publish, settings } from '../db.js';
import { coming, inbound, receive } from '../flow.js';
import { tellAdmin, tellStaff } from '../notify.js';

route({ method: 'GET', url: '/srbtc/home', perm: 'srbtc.view', handler: async ({ tx, user }) => {
  const near = (await settings(tx)).clinical.near_expiry_days;
  return { near_expiry_days: near, coming: await coming(tx, user.centre_id!), inbound: await inbound(tx, user.centre_id!, 'handover'),
    bags: await tx`select b.bag_id, b.blood_type, b.volume_ml, b.low_volume, b.expiry_date, b.status, b.condition_flag, b.condition_note, s.fridge_unit_id, s.storage_slot, s.temp_at_storage_c, s.stored_at
      from bms.blood_bags b left join bms.srbtc_storage s on s.bag_id=b.bag_id and s.removed_at is null where b.custody_centre_id=${user.centre_id} and b.status in ('RECEIVED_SRBTC','IN_SRBTC_STORAGE','QUARANTINED') order by b.expiry_date, b.bag_id`,
    fridges: await tx`select f.fridge_unit_id, f.slots, (select count(*)::int from bms.srbtc_storage s where s.fridge_unit_id=f.fridge_unit_id and s.srbtc_centre_id=f.centre_id and s.removed_at is null) as used from bms.fridge_units f where centre_id=${user.centre_id} and is_active order by 1`,
    requests: await tx`select r.*, c.name as rbtc_name, (select count(*)::int from bms.srbtc_transfer_bags x join bms.srbtc_transfers t using(transfer_id) where t.request_id=r.request_id) as sent from bms.transfer_requests r join bms.centres c on c.centre_id=r.rbtc_centre_id where r.srbtc_centre_id=${user.centre_id} and r.status in ('OPEN','PARTIAL') order by r.needed_by nulls last, r.created_at` };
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
route({ method: 'POST', url: '/srbtc/transfers', perm: 'srbtc.transfer', body: S.transfer, handler: async ({ tx, user, body: b }) => {
  const ids = [...new Set(b.bag_ids)], today = nairobiDate(), near = (await settings(tx)).clinical.near_expiry_days;
  const bags = await tx`select bag_id, blood_type, expiry_date from bms.blood_bags where bag_id in ${tx(ids)} and custody_centre_id=${user.centre_id} and status='IN_SRBTC_STORAGE' for update`; if (bags.length !== ids.length) throw new Fail('STATE');
  if (bags.some((x) => x.expiry_date < today)) throw new Fail('EXPIRED');
  const [r] = b.request_id ? await tx`select * from bms.transfer_requests where request_id=${b.request_id} and srbtc_centre_id=${user.centre_id} and status in ('OPEN','PARTIAL') for update` : [null];
  if (b.request_id && (!r || r.rbtc_centre_id !== b.rbtc_centre_id)) throw new Fail('STATE');
  const wanted = r ? (r.lines as { blood_type: string; quantity: number }[]) : null, types = wanted?.map((l) => l.blood_type) ?? [...new Set(bags.map((x) => x.blood_type).filter(Boolean))];
  const skipped = await tx`select count(*)::int n from bms.blood_bags where custody_centre_id=${user.centre_id} and status='IN_SRBTC_STORAGE' and bag_id not in ${tx(ids)} and expiry_date<=${addDays(today, near)} and blood_type::text=any(${types}::text[])`;
  if (skipped[0]!.n && !b.confirm_skip) throw new Fail('SKIP_NEAR_EXPIRY', { count: skipped[0]!.n });
  const [lab] = await tx`select name from bms.centres where centre_id=${b.rbtc_centre_id} and centre_type='RBTC' and is_active`, [me] = await tx`select name from bms.centres where centre_id=${user.centre_id}`; if (!lab) throw new Fail('NOT_FOUND');
  await tx`insert into bms.srbtc_transfers(transfer_id,request_id,srbtc_centre_id,rbtc_centre_id,bag_count_logged,expected_arrival,transfer_agent_id) values (${b.transfer_id},${b.request_id},${user.centre_id},${b.rbtc_centre_id},${ids.length},${b.expected_arrival},${user.user_id})`;
  await tx`insert into bms.srbtc_transfer_bags ${tx(ids.map((bag_id) => ({ transfer_id: b.transfer_id, bag_id })))}`;
  await tx`update bms.srbtc_storage set removed_at=now(), removed_by=${user.user_id} where bag_id in ${tx(ids)}`;
  await tx`update bms.blood_bags set status='IN_TRANSIT_TO_RBTC', custody_centre_id=${b.rbtc_centre_id} where bag_id in ${tx(ids)}`;
  if (r) { const asked = wanted!.reduce((a, l) => a + l.quantity, 0), [sent] = await tx`select count(*)::int n from bms.srbtc_transfer_bags x join bms.srbtc_transfers t using(transfer_id) where t.request_id=${b.request_id}`;
    await tx`update bms.transfer_requests set status=${sent!.n >= asked ? 'FULFILLED' : 'PARTIAL'} where request_id=${b.request_id}`;
    if (sent!.n < asked) await tellAdmin(tx, 'admin.shortfall', 'short:' + b.transfer_id, `${me!.name} could send only ${sent!.n} of ${asked} units requested by ${lab.name}.`, '/admin'); }
  const eta = b.expected_arrival ? new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Nairobi' }).format(new Date(b.expected_arrival)) : 'not given';
  await tellStaff(tx, [{ role: 'RBTC', centre_id: b.rbtc_centre_id }], 'staff.inbound', 'in:' + b.transfer_id, `${ids.length} bags dispatched from ${me!.name}. Expected arrival: ${eta}.`, `/rbtc/receive/transfer/${b.transfer_id}`, true); await publish(tx, 'inbound:' + b.rbtc_centre_id); return { sent: ids.length, to: lab.name };
} });
route({ method: 'GET', url: '/srbtc/labs', perm: 'srbtc.view', handler: ({ tx }) => tx`select centre_id, name, county from bms.centres where centre_type='RBTC' and is_active order by name` });
route({ method: 'GET', url: '/srbtc/history', perm: 'srbtc.view', handler: async ({ tx, user }) => ({ received: (await inbound(tx, user.centre_id!, 'handover')).filter((x) => x.receipt_confirmed),
  sent: await tx`select t.transfer_id, t.transfer_time, t.bag_count_logged, t.bag_count_received, t.receipt_confirmed, t.discrepancy_flagged, t.expected_arrival, c.name as rbtc_name, (select array_agg(bag_id order by bag_id) from bms.srbtc_transfer_bags x where x.transfer_id=t.transfer_id) as bag_ids from bms.srbtc_transfers t join bms.centres c on c.centre_id=t.rbtc_centre_id where t.srbtc_centre_id=${user.centre_id} order by t.transfer_time desc limit 100` }) });
