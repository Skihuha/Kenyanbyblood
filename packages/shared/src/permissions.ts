import type { Role } from './domain.js';

/** PRD Tables C to H, plus KBBF's decisions of 22 December 2026 (01-product-and-decisions.md):
 *  the nurse checks and clears, the phlebotomist collects (D11); the national service may create and run its own drives; the Permanent Secretary only views. */
const A = 'KBBF_ADMIN', N = 'NURSE', H = 'PHLEBOTOMIST', S = 'SRBTC', L = 'RBTC', K = 'KNBTS', P = 'PS_OVERSIGHT', D = 'DONOR';
export const PERMISSIONS = {
  'self.session': [D, N, H, S, L, A, K, P],
  'donor.self': [D],
  'nurse.view': [N, H, A], 'nurse.join': [N, H], 'nurse.link': [N, A], 'nurse.reaction': [N, H, A],
  'nurse.checkin': [N], 'nurse.walkin': [N], 'nurse.screen': [N, A], 'nurse.collect': [H, A], 'nurse.close': [N, H, A], 'nurse.handover': [N, H, A],
  'nurse.records': [N], 'collect.records': [H],
  'bag.lookup': [N, H, S, L, A],
  'srbtc.view': [S], 'srbtc.receive': [S], 'srbtc.store': [S], 'srbtc.samples': [S], 'srbtc.label': [S], 'srbtc.dispose': [S],
  'rbtc.view': [L], 'rbtc.receive': [L], 'rbtc.queue': [L], 'rbtc.result': [L], 'rbtc.sign': [L], 'rbtc.label': [L], 'rbtc.dispose': [L],
  'drives.view': [A, K], 'drives.manage': [A, K],
  'admin.overview': [A], 'admin.discrepancies': [A], 'admin.trace': [A], 'admin.override': [A], 'admin.donors': [A], 'admin.staff': [A],
  'admin.setup': [A], 'admin.messages': [A], 'admin.audit': [A], 'admin.data_requests': [A],
  'oversight.view': [A, K, P],
} as const satisfies Record<string, readonly Role[]>;
export type Permission = keyof typeof PERMISSIONS;
export const can = (role: Role, p: Permission) => (PERMISSIONS[p] as readonly Role[]).includes(role);
