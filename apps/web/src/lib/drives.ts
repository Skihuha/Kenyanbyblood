import type { PastDrive } from '@kbbf/shared';
/** Sums over the record of drives. Pure, so they can be checked on their own. */
export interface Drive { id: string; name: string; date: string; venue: string | null; county: string; sub_county: string | null; partner: string | null; type: PastDrive['partner_type']; team: string | null; units: number; cost?: number | null }
export interface Filter { year: string; type: string; county: string }
export const units = (l: Drive[]) => l.reduce((a, d) => a + d.units, 0);
export const average = (l: Drive[]) => (l.length ? Math.round(units(l) / l.length) : 0);
export const keep = (l: Drive[], f: Filter, except?: keyof Filter) => l.filter((d) => (except === 'year' || !f.year || d.date.startsWith(f.year)) && (except === 'type' || !f.type || d.type === f.type) && (except === 'county' || !f.county || d.county === f.county));
export interface Group { k: string; l: Drive[]; units: number; drives: number; avg: number }
export function groups(l: Drive[], by: (d: Drive) => string | null): Group[] { const m = new Map<string, Drive[]>(); for (const d of l) { const k = by(d); if (k) m.set(k, [...(m.get(k) ?? []), d]); } return [...m].map(([k, x]) => ({ k, l: x, units: units(x), drives: x.length, avg: average(x) })).sort((a, b) => b.units - a.units || a.k.localeCompare(b.k)); }
export type Grain = 'year' | 'quarter' | 'month' | 'day';
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const monthsShort = MON;
const slot = (d: string, g: Grain) => { const y = Number(d.slice(0, 4)), m = Number(d.slice(5, 7)) - 1; return g === 'year' ? y : g === 'quarter' ? y * 4 + Math.floor(m / 3) : y * 12 + m; };
const named = (n: number, g: Grain) => (g === 'year' ? String(n) : g === 'quarter' ? `Q${(n % 4) + 1} ${Math.floor(n / 4)}` : `${MON[n % 12]} ${Math.floor(n / 12)}`);
/** Every period from the first drive to the last, the empty ones too, so a quiet time looks quiet. Days list only the days with a drive. */
export function periods(l: Drive[], g: Grain): Group[] {
  if (!l.length) return []; if (g === 'day') return groups(l, (d) => d.date).sort((a, b) => a.k.localeCompare(b.k));
  const s = l.map((d) => slot(d.date, g)), lo = Math.min(...s), hi = Math.max(...s); return Array.from({ length: hi - lo + 1 }, (_, i) => { const x = l.filter((d) => slot(d.date, g) === lo + i); return { k: named(lo + i, g), l: x, units: units(x), drives: x.length, avg: average(x) }; });
}
export const weekday = (d: string) => (new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7;
export const SIZES = [{ k: 'Under 25', to: 25 }, { k: '25 to 49', to: 50 }, { k: '50 to 99', to: 100 }, { k: '100 to 199', to: 200 }, { k: '200 to 299', to: 300 }, { k: '300 or more', to: Infinity }] as const;
export const sizeOf = (n: number) => SIZES.find((s) => n < s.to)!.k;
/** Cost for each unit over drives whose cost is known, never mixing in units from drives without one. */
export function perUnit(l: Drive[]) { const k = l.filter((d) => d.cost !== null && d.cost !== undefined), n = units(k); return n ? Math.round(k.reduce((a, d) => a + d.cost!, 0) / n) : null; }

/** The latest years side by side, month by month or added up. Months the record has not reached, or that came before it began, are left empty instead of shown as nothing. */
export function yearByYear(l: Drive[], lo: string, hi: string, added = false, most = 3): { year: string; v: (number | null)[] }[] {
  const ys = [...new Set(l.map((d) => d.date.slice(0, 4)))].sort().slice(-most); return ys.reverse().map((year) => { let sum = 0; return { year, v: MON.map((_, i) => { const m = `${year}-${String(i + 1).padStart(2, '0')}`; if (m < lo.slice(0, 7) || m > hi.slice(0, 7)) return null; const n = units(l.filter((d) => d.date.startsWith(m))); return added ? (sum += n) : n; }) }; });
}
