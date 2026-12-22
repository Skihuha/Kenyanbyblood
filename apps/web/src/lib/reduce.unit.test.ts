import { expect, it } from 'vitest';
import type { Op } from './offline';
import { applyCentre, applyNurse } from './reduce';
const me = { user_id: 'n1', full_name: 'Nurse' }, at = '2026-12-01T06:00:00Z', op = (kind: string, url: string, body: any) => ({ kind, url, body, at }) as unknown as Op;
const state = () => ({ event: { event_id: 'e', actual_bag_count: 0 }, bags: [] as any[], entries: [{ queue_entry_id: 'q1', donor_ref: 'don_1', screening_status: 'PENDING', arrived_at: null, queue_number: null }] });
it('shows unsent work as if it had arrived, and leaves the original alone', () => {
  const s = state(), r = applyNurse(s, [op('checkin', '/nurse/events/e/queue', { donor_ref: 'don_1', queue_entry_id: 'x' }), op('start', '/nurse/events/e/queue/q1/start', {}), op('outcome', '/nurse/events/e/queue/q1/outcome', { outcome: 'CLEARED' }), op('bag', '/nurse/events/e/bags', { bag_id: 'KBB-1', queue_entry_id: 'q1' }), op('bag', '/nurse/events/e/bags', { bag_id: 'KBB-1', queue_entry_id: 'q1' })], me);
  expect(r.entries).toHaveLength(1); expect(r.entries[0]).toMatchObject({ screening_status: 'COLLECTED', queue_number: 1, unsent: true }); expect(r.bags).toHaveLength(1); expect(r.event.actual_bag_count).toBe(1); expect(s).toEqual(state());
});
it('ignores another drive', () => { expect(applyNurse(state(), [op('start', '/nurse/events/other/queue/q1/start', {})], me)).toEqual(state()); });
it('never releases bags from a delivery reported as different', () => {
  const s = { bags: [], inbound: [{ id: 'h1', bags: [{ bag_id: 'A' }, { bag_id: 'B' }] }] };
  expect(applyCentre(s, [op('receipt', '/srbtc/handover/h1/receipt', { report: true, conditions: [] })])).toMatchObject({ bags: [], inbound: [{ held: true }] });
  expect(applyCentre(s, [op('receipt', '/srbtc/handover/h1/receipt', { conditions: [{ bag_id: 'B', note: 'Leaking' }] })]).bags.map((b: any) => b.status)).toEqual(['RECEIVED_SRBTC', 'QUARANTINED']);
});
