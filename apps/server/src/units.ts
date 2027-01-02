import { BLOOD_TYPES } from '@kbbf/shared';
import { type C, Fail } from './http.js';
import { annotate, publish } from './db.js';

/** What a centre does with a bag it holds once the result is known. The same for a sub-regional centre and a regional laboratory. */
export async function held(c: C) { const [b] = await c.tx`select * from bms.blood_bags where bag_id=${c.p.bag} and custody_centre_id=${c.user.centre_id} for update`; if (!b) throw new Fail('BAG_UNKNOWN'); return b; }
const ping = async (c: C) => { await publish(c.tx, 'inbound:' + c.user.centre_id); await publish(c.tx, 'lab:' + c.user.centre_id); await publish(c.tx, 'inventory'); };
/** The person reads the number and the type off the label they stuck on. Both must be what the system holds. */
export async function confirmLabel(c: C) {
  const b = await held(c), { tx, body, user } = c, [u] = await tx`select * from bms.blood_inventory where bag_id=${b.bag_id} for update`;
  if (b.status !== 'IN_INVENTORY' || u?.status !== 'AVAILABLE') throw new Fail('NOT_RELEASED'); if (u.labelled_at) return;
  if (body.bag_id !== b.bag_id || !BLOOD_TYPES.includes(body.blood_type) || body.blood_type !== u.blood_type) throw new Fail('LABEL_WRONG');
  await tx`update bms.blood_inventory set labelled_at=now(), labelled_by=${user.user_id} where bag_id=${b.bag_id}`; await ping(c);
}
export async function confirmDisposal(c: C) {
  const b = await held(c), [u] = await c.tx`select status, disposed_at from bms.blood_inventory where bag_id=${b.bag_id}`, old = b.status === 'IN_INVENTORY' && u?.status === 'EXPIRED' && !u.disposed_at; if (b.status !== 'REJECTED' && !old) throw new Fail('NOT_REJECTED');
  // An expired unit already left the stock when it expired; only its disposal is written down
  await annotate(c.tx, 'Physical disposal confirmed'); if (!old) await c.tx`update bms.blood_bags set status='DISCARDED', discard_reason='Rejected by laboratory, disposed', discarded_at=now(), discarded_by=${c.user.user_id} where bag_id=${b.bag_id}`;
  await c.tx`update bms.blood_inventory set disposed_at=now(), disposed_by=${c.user.user_id} where bag_id=${b.bag_id}`;
  await c.tx`update bms.srbtc_storage set removed_at=now(), removed_by=${c.user.user_id} where bag_id=${b.bag_id} and removed_at is null`; await ping(c);
}
