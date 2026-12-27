import { distanceKm } from '@kbbf/shared';
import { Fail, route } from '../http.js';
import { env } from '../env.js';
import { googleOn } from '../google.js';
route({ method: 'GET', url: '/public/config', perm: 'public', door: 'donor', handler: async ({ tx }) => {
  const s = Object.fromEntries((await tx`select key,value from donor_api.public_settings`).map((r) => [r.key, r.value])); return { ...s.display, test_system: env.testSystem, google: googleOn(), main_site: env.mainSite || null };
} });
route({ method: 'GET', url: '/public/events', perm: 'public', door: 'donor', handler: async ({ tx, q }) =>
  tx`select * from donor_api.events where status='ACTIVE' and event_date>=bms.today() and (${q.county ?? null}::text is null or county=${q.county ?? null}) and (${q.type ?? null}::text is null or ${q.type ?? null}=any(blood_types_needed::text[])) order by event_date, start_time limit 200` });
route({ method: 'GET', url: '/public/events/:id', perm: 'public', door: 'donor', handler: async ({ tx, p }) => {
  const [e] = await tx`select * from donor_api.events where event_id=${p.id}`; if (!e) throw new Fail('NOT_FOUND');
  return { ...e, slots: await tx`select slot_id, starts_at, ends_at, places_left from donor_api.slots where event_id=${p.id} order by starts_at` };
} });
/** Location is used for this one answer and never stored or logged. */
route({ method: 'GET', url: '/public/centres', perm: 'public', door: 'donor', handler: async ({ tx, q }) => {
  const rows = await tx`select * from donor_api.centres where (${q.county ?? null}::text is null or county=${q.county ?? null}) order by name`;
  const lat = Number(q.lat), lng = Number(q.lng); if (!q.lat || !Number.isFinite(lat) || !Number.isFinite(lng)) return rows;
  return rows.map((r) => ({ ...r, km: r.latitude == null ? null : Math.round(distanceKm({ lat, lng }, { lat: r.latitude, lng: r.longitude }) * 10) / 10 })).sort((a, b) => (a.km ?? 1e9) - (b.km ?? 1e9));
} });
route({ method: 'GET', url: '/public/impact', perm: 'public', door: 'donor', handler: async ({ tx }) => {
  const [n] = await tx`select * from donor_api.impact`, [s] = await tx`select value from donor_api.public_settings where key='display'`; const b = s!.value.baseline;
  return { donors: b.donors + n!.donors, drives: b.drives + n!.drives, locations: Math.max(b.locations, n!.counties), bags: n!.bags, bags_this_month: n!.bags_this_month, movement: b.donors + n!.movement };
} });
