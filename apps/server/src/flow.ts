import { type BagStatus, type Role, compareBags, nairobiDate, addDays } from '@kbbf/shared';
import { type C, Fail } from './http.js';
import { type Row, type Tx, elevated, publish } from './db.js';
import { niceDate, tellAdmin, tellDonor, tellStaff } from './notify.js';

/** What happens after the database has decided a bag's outcome. Never decides anything itself. */
export async function afterOutcome(tx: Tx, bag_id: string, before: BagStatus) {
  await elevated(tx, async () => {
    const [b] = await tx`select b.status, b.blood_type_mismatch, b.mismatch_confirmed_by, b.donor_id, b.custody_centre_id, c.centre_type as holder, b.expiry_date, (b.collection_time at time zone 'Africa/Nairobi')::date as day, e.event_name
      from bms.blood_bags b join bms.drive_events e using(event_id) join bms.centres c on c.centre_id=b.custody_centre_id where bag_id=${bag_id}`, at = b && { role: b.holder as Role, centre_id: b.custody_centre_id as string }, base = b?.holder === 'SRBTC' ? '/srbtc' : '/rbtc';
    if (!b || (b.status === before && !(b.blood_type_mismatch && !b.mismatch_confirmed_by))) return;
    if (b.status === 'IN_INVENTORY') {
      await tellDonor(tx, b.donor_id, 'donor.unit_cleared', 'ok:' + bag_id, { event_name: b.event_name, date: niceDate(b.day) }, '/me/history');
      if (b.expiry_date <= addDays(nairobiDate(), 1)) await tellStaff(tx, [at!, { role: 'KBBF_ADMIN' }], 'staff.critical_expiry', 'crit:' + bag_id, `Bag ${bag_id} was cleared but expires within 24 hours. Use it first.`, base + '/stock');
      if (b.holder === 'SRBTC') await tellStaff(tx, [at!], 'staff.result', 'res:' + bag_id, `Bag ${bag_id} passed. Print its label now.`, '/srbtc/stock');
    } else if (b.status === 'REJECTED') {
      if (b.holder === 'SRBTC' && before !== 'IN_INVENTORY') await tellStaff(tx, [at!], 'staff.result', 'res:' + bag_id, `Bag ${bag_id} must not be used. Take it out of the fridge and dispose of it.`, '/srbtc/disposal', true);
      const [s] = await tx`select value from bms.settings where key='display'`;
      await tellDonor(tx, b.donor_id, 'donor.unit_unusable', 'un:' + bag_id, { event_name: b.event_name, health_line: s!.value.health_line }, '/me/history');
      if (before === 'IN_INVENTORY') await tellStaff(tx, [at!, { role: 'KBBF_ADMIN' }], 'admin.recall', 'recall:' + bag_id, `RECALL: bag ${bag_id} was withdrawn from stock after a corrected result. Remove it now.`, base + '/disposal', true);
      const others = await tx`select count(*)::int n from bms.blood_bags where donor_id=${b.donor_id} and bag_id<>${bag_id} and status in ('IN_INVENTORY','CLEARED')`;
      await tellAdmin(tx, 'admin.follow_up', 'follow:' + bag_id, `A donor needs medical follow-up.${others[0]!.n ? ` They have ${others[0]!.n} other unit(s) in stock to review.` : ''}`, '/admin/people?view=follow-up');
    } else if (b.blood_type_mismatch) await tellAdmin(tx, 'admin.type_mismatch', 'type:' + bag_id, `Bag ${bag_id}: the laboratory blood type differs from the one a laboratory confirmed for this donor before. It waits for your confirmation.`, '/admin/discrepancies');
    await publish(tx, 'inventory');
  });
}

type Source = 'handover' | 'transfer';
/** Receipt at a centre. Compares identities as well as the count, so a swapped bag is caught. */
export async function receive(c: C, source: Source) {
  const { tx, user, body, p } = c, at = user.role as 'SRBTC' | 'RBTC', id = p.id;
  const [h] = source === 'handover'
    ? await tx`select h.*, e.event_name as origin from bms.drive_handovers h join bms.drive_events e using(event_id) where handover_id=${id} and destination_id=${user.centre_id} for update of h`
    : await tx`select t.*, t.srbtc_centre_id, cs.name as origin from bms.srbtc_transfers t join bms.centres cs on cs.centre_id=t.srbtc_centre_id where transfer_id=${id} and rbtc_centre_id=${user.centre_id} for update of t`;
  if (!h) throw new Fail('NOT_FOUND'); if (h.receipt_confirmed) throw new Fail('LOCKED_RECORD');
  const hold = await tx`select 1 from bms.discrepancies where status<>'RESOLVED' and kind in ('COUNT_MISMATCH','ID_MISMATCH') and (handover_id=${source === 'handover' ? id : null} or transfer_id=${source === 'transfer' ? id : null})`;
  if (hold.length) throw new Fail('HELD');
  const from: BagStatus = source === 'handover' ? 'IN_TRANSIT' : 'IN_TRANSIT_TO_RBTC';
  const links = source === 'handover' ? tx`bms.drive_handover_bags x join bms.blood_bags b using(bag_id) where x.handover_id=${id}` : tx`bms.srbtc_transfer_bags x join bms.blood_bags b using(bag_id) where x.transfer_id=${id}`;
  const expected = (await tx`select b.bag_id from ${links} and b.status=${from}`).map((r) => r.bag_id as string);
  const scanned = [...new Set<string>(body.bag_ids)], { missing, extra } = compareBags(expected, scanned);
  const [cn] = await tx`select name from bms.centres where centre_id=${user.centre_id}`;
  const where = source === 'handover' ? { handover_id: id } : { transfer_id: id };
  if (missing.length || extra.length) {
    if (!body.report) return { matched: false, missing, extra, expected: expected.length, scanned: scanned.length };
    const kind = scanned.length === expected.length ? 'ID_MISMATCH' : 'COUNT_MISMATCH', note = body.note || 'Reported at receipt';
    const [d] = await tx`insert into bms.discrepancies ${tx({ kind, ...where, missing_bag_ids: missing, unexpected_bag_ids: extra, payload: { expected: expected.length, received: scanned.length, note, centre: cn!.name, origin: h.origin } } as any)} returning discrepancy_id`;
    if (source === 'handover') await tx`update bms.drive_handovers set discrepancy_flagged=true, discrepancy_note=${note} where handover_id=${id}`;
    else await tx`update bms.srbtc_transfers set discrepancy_flagged=true where transfer_id=${id}`;
    const text = scanned.length === expected.length ? `DISCREPANCY: ${expected.length} bags arrived at ${cn!.name} but not the ones that were sent. Action required.` : `DISCREPANCY: ${expected.length} bags expected, ${scanned.length} bags received at ${cn!.name}. Action required.`;
    await tellAdmin(tx, 'admin.discrepancy', 'disc:' + d!.discrepancy_id, text, '/admin/discrepancies', true);
    await tellStaff(tx, [{ user_id: source === 'handover' ? h.nurse_id : h.transfer_agent_id }], 'staff.discrepancy', 'disc:' + d!.discrepancy_id, text, source === 'handover' ? '/nurse' : '/srbtc/history');
    if (extra.length) await tellAdmin(tx, 'admin.unknown_bag', 'unk:' + d!.discrepancy_id, `${extra.length} bag(s) at ${cn!.name} are not on the delivery list: ${extra.slice(0, 5).join(', ')}. They were set aside.`, '/admin/discrepancies', true);
    return { matched: false, reported: true, missing, extra };
  }
  const flagged = new Map<string, string>(body.conditions.filter((x: Row) => scanned.includes(x.bag_id)).map((x: Row) => [x.bag_id, x.note]));
  const good = scanned.filter((b) => !flagged.has(b));
  if (good.length) await tx`update bms.blood_bags set status=${at === 'SRBTC' ? 'RECEIVED_SRBTC' : 'RECEIVED_RBTC'} where bag_id in ${tx(good)}`;
  for (const [bag, note] of flagged) {
    await tx`update bms.blood_bags set status='QUARANTINED', condition_flag=true, condition_note=${note} where bag_id=${bag}`;
    await tx`insert into bms.discrepancies(kind,bag_id,payload) values ('CONDITION',${bag},${tx.json({ note, centre: cn!.name, at })})`;
    await tellAdmin(tx, 'admin.quarantine', 'quar:' + bag, `Bag ${bag} was quarantined at ${cn!.name}: ${note}`, '/admin/discrepancies');
  }
  if (source === 'handover') { await tx`update bms.drive_handover_bags set received=true where handover_id=${id} and bag_id in ${tx(scanned.length ? scanned : ['-'])}`; await tx`update bms.drive_handovers set receipt_confirmed=true, receipt_confirmed_at=now(), receipt_agent_id=${user.user_id}, bag_count_received=${scanned.length} where handover_id=${id}`; }
  else { await tx`update bms.srbtc_transfer_bags set received=true where transfer_id=${id} and bag_id in ${tx(scanned.length ? scanned : ['-'])}`; await tx`update bms.srbtc_transfers set receipt_confirmed=true, receipt_confirmed_at=now(), rbtc_agent_id=${user.user_id}, bag_count_received=${scanned.length} where transfer_id=${id}`; }
  if (at === 'RBTC') await tx`insert into bms.rbtc_receipts(source_type,handover_id,transfer_id,rbtc_centre_id,rbtc_agent_id,bag_count_expected,bag_count_physical,discrepancy_flagged,condition_ok,condition_notes)
    values (${source === 'handover' ? 'DRIVE' : 'SRBTC'},${source === 'handover' ? id : null},${source === 'transfer' ? id : null},${user.centre_id},${user.user_id},${h.bag_count_logged},${scanned.length},${h.discrepancy_flagged},${!flagged.size},${flagged.size ? [...flagged].map(([b, n]) => `${b}: ${n}`).join('; ') : null})`;
  await tellStaff(tx, [{ user_id: source === 'handover' ? h.nurse_id : h.transfer_agent_id }], 'staff.received', `rcv:${id}`, `${cn!.name} confirmed receipt of ${scanned.length} bags from ${h.origin}.`, source === 'handover' ? '/nurse' : '/srbtc/history');
  await publish(tx, 'inbound:' + user.centre_id); return { matched: true, received: good.length, quarantined: flagged.size };
}
export async function inbound(tx: Tx, centre: string, kind: Source) {
  return kind === 'handover'
    ? tx`select h.handover_id as id, 'handover' as source, e.event_name as origin, e.county, h.bag_count_logged, h.handover_time as sent_at, null::timestamptz as expected_arrival, h.deposited_note, h.discrepancy_flagged, h.receipt_confirmed, h.receipt_confirmed_at, h.bag_count_received, u.full_name as sent_by,
        exists(select 1 from bms.discrepancies d where d.handover_id=h.handover_id and d.status<>'RESOLVED') as held,
        (select coalesce(json_agg(json_build_object('bag_id',b.bag_id,'volume_ml',b.volume_ml,'status',b.status) order by b.bag_id),'[]') from bms.drive_handover_bags x join bms.blood_bags b using(bag_id) where x.handover_id=h.handover_id) as bags
        from bms.drive_handovers h join bms.drive_events e using(event_id) join bms.users u on u.user_id=h.nurse_id where h.destination_id=${centre} order by h.receipt_confirmed, h.handover_time desc limit 100`
    : tx`select t.transfer_id as id, 'transfer' as source, cs.name as origin, cs.county, t.bag_count_logged, t.transfer_time as sent_at, t.expected_arrival, null as deposited_note, t.discrepancy_flagged, t.receipt_confirmed, t.receipt_confirmed_at, t.bag_count_received, u.full_name as sent_by,
        exists(select 1 from bms.discrepancies d where d.transfer_id=t.transfer_id and d.status<>'RESOLVED') as held,
        (select coalesce(json_agg(json_build_object('bag_id',b.bag_id,'volume_ml',b.volume_ml,'status',b.status) order by b.bag_id),'[]') from bms.srbtc_transfer_bags x join bms.blood_bags b using(bag_id) where x.transfer_id=t.transfer_id) as bags
        from bms.srbtc_transfers t join bms.centres cs on cs.centre_id=t.srbtc_centre_id join bms.users u on u.user_id=t.transfer_agent_id where t.rbtc_centre_id=${centre} order by t.receipt_confirmed, t.transfer_time desc limit 100`;
}

/** Bags add up here from the moment they are recorded at a drive (D15). "Coming" is never "received": the centre still counts them in. */
export async function coming(tx: Tx, centre: string) {
  const drives = await tx`select e.event_id, e.event_name, e.event_date, e.start_time, e.end_time, e.venue_name, e.county, e.status, e.target_bag_count, x.bags, x.ml, x.last_at
    from bms.drive_events e left join (select event_id, count(*)::int bags, sum(volume_ml)::int ml, max(collection_time) last_at from bms.blood_bags where custody_centre_id=${centre} and status='COLLECTED' group by 1) x using(event_id)
    where e.nearest_centre_id=${centre} and (x.bags>0 or (e.status='ACTIVE' and e.event_date between bms.today() and bms.today()+14)) order by e.event_date, e.start_time`;
  const [t] = await tx`select count(*) filter (where status='COLLECTED')::int at_drives, count(*) filter (where status='IN_TRANSIT')::int on_the_way from bms.blood_bags where custody_centre_id=${centre}`;
  const [r] = await tx`select coalesce(sum(bag_count_received),0)::int n from bms.drive_handovers where destination_id=${centre} and receipt_confirmed and receipt_confirmed_at>=date_trunc('month',bms.today())`;
  return { drives, tally: { ...t, received_this_month: r!.n } };
}
