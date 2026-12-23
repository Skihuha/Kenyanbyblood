export const ROLES = ['DONOR', 'NURSE', 'PHLEBOTOMIST', 'SRBTC', 'RBTC', 'KBBF_ADMIN', 'KNBTS', 'PS_OVERSIGHT'] as const;
export type Role = (typeof ROLES)[number];
export const ROLE_LABEL: Record<Role, string> = {
  DONOR: 'Donor', NURSE: 'Nurse', PHLEBOTOMIST: 'Phlebotomist', SRBTC: 'Sub-regional centre', RBTC: 'Regional laboratory',
  KBBF_ADMIN: 'KBBF administrator', KNBTS: 'National blood service', PS_OVERSIGHT: 'Permanent Secretary',
};
export const BLOOD_TYPES = ['O+', 'A+', 'B+', 'AB+', 'O-', 'A-', 'B-', 'AB-'] as const;
export type BloodType = (typeof BLOOD_TYPES)[number];
export const BAG_STATUSES = ['COLLECTED', 'IN_TRANSIT', 'RECEIVED_SRBTC', 'IN_SRBTC_STORAGE', 'IN_TRANSIT_TO_RBTC', 'RECEIVED_RBTC',
  'QUARANTINED', 'IN_TESTING', 'CLEARED', 'REJECTED', 'IN_INVENTORY', 'DISCARDED'] as const;
export type BagStatus = (typeof BAG_STATUSES)[number];
export const BAG_LABEL: Record<BagStatus, string> = {
  COLLECTED: 'Collected', IN_TRANSIT: 'On the way', RECEIVED_SRBTC: 'Received, not stored', IN_SRBTC_STORAGE: 'In storage',
  IN_TRANSIT_TO_RBTC: 'On the way to the lab', RECEIVED_RBTC: 'At the lab', QUARANTINED: 'Quarantined', IN_TESTING: 'In testing',
  CLEARED: 'Cleared', REJECTED: 'Rejected', IN_INVENTORY: 'In stock', DISCARDED: 'Discarded',
};
export const QUEUE_LABEL = {
  EXPECTED: 'Expected', PENDING: 'Waiting', IN_SCREENING: 'In screening', CLEARED: 'Cleared', DEFERRED: 'Deferred', COLLECTED: 'Collected',
  NO_SHOW: 'Did not come', WITHDRAWN: 'Cancelled',
} as const;
export const IDLE_MINUTES: Record<Role, number> = { DONOR: 30 * 24 * 60, NURSE: 30, PHLEBOTOMIST: 30, SRBTC: 30, RBTC: 30, KBBF_ADMIN: 60, KNBTS: 60, PS_OVERSIGHT: 60 };
export const ABSOLUTE_HOURS: Record<Role, number> = { DONOR: 90 * 24, NURSE: 12, PHLEBOTOMIST: 12, SRBTC: 12, RBTC: 12, KBBF_ADMIN: 12, KNBTS: 12, PS_OVERSIGHT: 12 };
/** These see or change the most, so a password alone is not enough for them once email works. */
export const MFA_ROLES: readonly Role[] = ['KBBF_ADMIN', 'KNBTS', 'PS_OVERSIGHT'];
export const HOME: Record<Role, string> = { DONOR: '/me', NURSE: '/nurse', PHLEBOTOMIST: '/phlebotomy', SRBTC: '/srbtc', RBTC: '/rbtc', KBBF_ADMIN: '/admin', KNBTS: '/national', PS_OVERSIGHT: '/executive' };
export const PHOTOS = ['community', 'crowd', 'donate', 'donation', 'embu', 'kilifi', 'nairobi', 'palladium', 'registration', 'samburu', 'screening', 'truelight', 'unity', 'braeburn'] as const;
