import type { Op } from './offline';
type Any = any;
/** How work that has not reached the server yet looks on this device. The server repeats the same steps when it arrives. */
export function applyNurse(state: Any, ops: Op[], user: { user_id: string; full_name: string }) {
  if (!state) return state; const s = structuredClone(state), id = s.event.event_id; const entry = (q: string) => s.entries.find((e: Any) => e.queue_entry_id === q); let next = Math.max(0, ...s.entries.map((e: Any) => e.queue_number ?? 0)) + 1;
  for (const o of ops) {
    if (!o.url.startsWith(`/nurse/events/${id}/`)) continue; const q = o.url.match(/queue\/([^/]+)/)?.[1], e = q && entry(q), b = o.body;
    if (o.kind === 'checkin') { const known = s.entries.find((x: Any) => x.donor_ref === b.donor_ref); if (known) { if (!known.arrived_at) Object.assign(known, { arrived_at: o.at, queue_number: next++, screening_status: 'PENDING', unsent: true }); } else s.entries.push({ queue_entry_id: b.queue_entry_id, donor_ref: b.donor_ref ?? null, first_name: b.donor_ref ?? 'ID entered', last_name: '', sex: 'O', age: null, arrived_at: o.at, queue_number: next++, screening_status: 'PENDING', donations: 0, flags: [], answers: null, unsent: true, unknown: true }); }
    else if (o.kind === 'walkin') s.entries.push({ queue_entry_id: b.queue_entry_id, donor_id: b.donor_id, donor_ref: null, first_name: b.first_name, last_name: b.last_name, sex: b.sex, age: null, arrived_at: o.at, queue_number: next++, screening_status: 'PENDING', donations: 0, answers: b.answers, answers_at: o.at, flags: Object.entries(b.answers).filter(([, v]) => v !== 'no').map(([k]) => k), unsent: true });
    else if (e && o.kind === 'start') Object.assign(e, { screening_status: 'IN_SCREENING', nurse_id: user.user_id, nurse_name: user.full_name, screening_started_at: o.at, unsent: true });
    else if (e && o.kind === 'release') Object.assign(e, { screening_status: 'PENDING', nurse_id: null, unsent: true });
    else if (e && o.kind === 'nothere') Object.assign(e, { arrived_at: null, queue_number: null, self_arrived: false, unsent: true });
    else if (e && o.kind === 'answers') Object.assign(e, { answers: b.answers, answers_at: o.at, flags: Object.entries(b.answers).filter(([, v]) => v !== 'no').map(([k]) => k), unsent: true });
    else if (e && o.kind === 'outcome') Object.assign(e, { screening_status: b.outcome, nurse_id: user.user_id, nurse_name: user.full_name, deferral_reason: b.reason ?? null, deferred_to: b.until ?? null, onsite_blood_type: b.blood_type ?? null, cleared_at: b.outcome === 'CLEARED' ? o.at : null, unsent: true });
    else if (e && o.kind === 'reverse') Object.assign(e, { screening_status: 'DEFERRED', deferral_reason: b.reason, deferred_to: b.until, unsent: true });
    else if (o.kind === 'bag') { const x = entry(b.queue_entry_id); if (x) Object.assign(x, { screening_status: 'COLLECTED', unsent: true }); if (!s.bags.some((g: Any) => g.bag_id === b.bag_id)) { s.bags.push({ ...b, status: 'COLLECTED', handover_id: null, nurse_name: user.full_name, unsent: true }); s.event.actual_bag_count++; } }
    else if (o.kind === 'bagedit') { const x = s.bags.find((g: Any) => o.url.endsWith('/' + g.bag_id)); if (x) Object.assign(x, b, { unsent: true }); }
  }
  return s;
}
export function applyCentre(state: Any, ops: Op[]) {
  if (!state) return state; const s = structuredClone(state);
  for (const o of ops) {
    if (o.kind === 'receipt') { const h = s.inbound.find((x: Any) => o.url.includes(x.id)); if (!h) continue; h.unsent = true; if (o.body.report) { h.held = true; h.discrepancy_flagged = true; continue; } h.receipt_confirmed = true; h.receipt_confirmed_at = o.at; const bad = new Map(o.body.conditions.map((c: Any) => [c.bag_id, c.note])); for (const b of h.bags) if (!s.bags.some((x: Any) => x.bag_id === b.bag_id)) s.bags.push({ ...b, status: bad.has(b.bag_id) ? 'QUARANTINED' : 'RECEIVED_SRBTC', condition_note: bad.get(b.bag_id) ?? null, unsent: true }); }
    else if (o.kind === 'store') for (const b of s.bags) if (o.body.bag_ids.includes(b.bag_id)) Object.assign(b, { status: 'IN_SRBTC_STORAGE', fridge_unit_id: o.body.fridge_unit_id, storage_slot: o.body.storage_slot ?? null, temp_at_storage_c: o.body.temperature, stored_at: o.at, unsent: true });
  }
  return s;
}
