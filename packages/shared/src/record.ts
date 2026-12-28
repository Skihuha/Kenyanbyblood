import { COUNTIES } from './counties.js';
import { SUB_COUNTIES } from './subcounties.js';

/** Reads KBBF's own drive workbook. It only tidies spelling of places; it never guesses a number, a date or a place. */
export type Sheet = { sheet: string; data: unknown[][] };
export interface PastDrive { source_ref: string; event_name: string; event_date: string; venue: string | null; team: string | null; county: (typeof COUNTIES)[number]; sub_county: string | null; partner: string | null; partner_type: string; units: number; cost_kes: number | null }
export interface CostModel { fixed: number; per_unit: number }
export interface Reading { drives: PastDrive[]; model: CostModel | null; tidied: string[]; problems: string[] }
export const PARTNER_TYPES = ['Campus', 'Community', 'Corporate', 'Government', 'Not recorded'] as const;

const flat = (x: unknown) => String(x ?? '').toLowerCase().normalize('NFKD').replace(/['’`]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const text = (x: unknown, n = 200) => String(x ?? '').replace(/\s+/g, ' ').trim().slice(0, n) || null;
const number = (x: unknown) => { const n = typeof x === 'number' ? x : typeof x === 'string' && /^[\d,.\s]+$/.test(x.trim()) ? Number(x.replace(/[,\s]/g, '')) : NaN; return Number.isFinite(n) ? Math.round(n) : null; };
function date(x: unknown): string | null { if (x instanceof Date) return Number.isNaN(x.getTime()) ? null : x.toISOString().slice(0, 10); const s = String(x ?? '').trim(), m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s) ?? null; if (m) return m[0]; const d = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s); if (!d) return null; const iso = `${d[3]}-${d[2]!.padStart(2, '0')}-${d[1]!.padStart(2, '0')}`; return Number.isNaN(Date.parse(iso)) ? null : iso; }
/** Towns that the workbook writes where a county belongs. */
const TOWNS: Record<string, string> = { eldoret: 'Uasin Gishu', thika: 'Kiambu', malindi: 'Kilifi', voi: 'Taita Taveta' };
export const countyOf = (x: unknown) => { const f = flat(x).replace(/ county$/, ''); return COUNTIES.find((c) => flat(c) === f) ?? COUNTIES.find((c) => c === TOWNS[f]) ?? null; };
/** A sub-county only when the venue says its name, and never when that is also the county's name. */
export function subCountyOf(county: string, ...from: (string | null)[]) { const all = ` ${from.map(flat).join(' ')} `, hits = ((SUB_COUNTIES as Record<string, readonly string[]>)[county] ?? []).filter((s) => { const f = flat(s).replace(/ (town|sub county)$/, ''); return !` ${flat(county)} `.includes(` ${f} `) && all.includes(` ${f} `); }); return hits.length === 1 ? hits[0]! : null; }
function apart(a: string, b: string) { if (Math.abs(a.length - b.length) > 2) return 9; let p = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i++) { const c = [i]; for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j]! + 1, c[j - 1]! + 1, p[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; } return p[b.length]!; }

/** Finds a table by the words in its heading row, wherever it starts, and reads the rows under it. */
function table(sheets: Sheet[], name: RegExp, need: RegExp[]) {
  for (const s of sheets.filter((x) => name.test(x.sheet))) for (let i = 0; i < Math.min(s.data.length, 40); i++) { const h = (s.data[i] ?? []).map(flat); if (!need.every((n) => h.some((x) => n.test(x)))) continue; return s.data.slice(i + 1).map((r) => (k: RegExp) => { const j = h.findIndex((x) => k.test(x)); return j < 0 ? null : (r[j] ?? null); }); }
  return null;
}
export function readRecord(sheets: Sheet[]): Reading {
  const out: Reading = { drives: [], model: modelOf(sheets), tidied: [], problems: [] }, rows = table(sheets, /drives/i, [/^drive id$/, /^drive date$/, /^pints|^units/, /^county/]);
  if (!rows) { if (!out.model) out.problems.push('No list of drives was found. The sheet needs the headings Drive ID, Drive Date, Event, Venue, Pints Collected and County.'); return out; }
  const cost = new Map<string, number>(), type = new Map<string, string>(), places = (table(sheets, /^institutions$/i, [/^institution name$/]) ?? []).map((r) => text(r(/^institution name$/))).filter((x): x is string => !!x);
  for (const r of table(sheets, /cost_transparency|cost transparency/i, [/^drive id$/, /^actual cost/]) ?? table(sheets, /actual.*cost/i, [/^drive id$/, /^actual drive cost$/]) ?? []) { const id = text(r(/^drive id$/)), n = number(r(/^actual (drive )?cost/)); if (id && n !== null) cost.set(id, n); }
  for (const r of table(sheets, /proximity/i, [/^drive id$/, /^drive type$/]) ?? []) { const id = text(r(/^drive id$/)), t = PARTNER_TYPES.find((x) => flat(x) === flat(r(/^drive type$/))); if (id && t) type.set(id, t); }
  const seen = new Set<string>(), fixed = new Map<string, number>();
  for (const r of rows) {
    const id = text(r(/^drive id$/), 40); if (!id || /^total/i.test(id)) continue; const units = number(r(/^pints|^units/)), when = date(r(/^drive date$/)), was = text(r(/^county/)), county = countyOf(was), name = text(r(/^event/), 300), venue = text(r(/^venue/));
    const wrong = [seen.has(id) && 'this number is used twice', !name && 'the event has no name', !when && 'the date cannot be read', units === null && 'the pints cannot be read', !county && (was ? `“${was}” is not a county` : 'the county is empty')].filter(Boolean); if (wrong.length) { out.problems.push(`${id}: ${wrong.join('; ')}.`); continue; }
    seen.add(id); if (was !== county) fixed.set(`${was} → ${county}`, (fixed.get(`${was} → ${county}`) ?? 0) + 1);
    const said = text(r(/^matched institution$/)) ?? venue, f = flat(said), partner = f ? (places.find((p) => flat(p) === f) ?? (f.length > 4 ? places.find((p) => flat(p).startsWith(f + ' ')) : undefined) ?? places.find((p) => f.length > 9 && apart(flat(p), f) <= 2) ?? said) : null;
    out.drives.push({ source_ref: id, event_name: name!, event_date: when!, venue, team: text(r(/^team/), 120), county: county!, sub_county: subCountyOf(county!, venue, partner), partner, partner_type: type.get(id) ?? 'Not recorded', units: units!, cost_kes: cost.get(id) ?? null });
  }
  out.tidied = [...fixed].map(([k, n]) => `${k} (${n})`); if (!out.drives.length && !out.problems.length) out.problems.push('The list of drives is empty.');
  return out;
}
/** What a drive costs before it opens, and for each unit, from KBBF's own cost sheets. */
function modelOf(sheets: Sheet[]): CostModel | null {
  for (const s of sheets) for (let i = 0; i < Math.min(s.data.length, 12); i++) { const h = (s.data[i] ?? []).map(flat), a = h.indexOf('fixed costs'), b = h.findIndex((x) => x.startsWith('var rate')), v = s.data.slice(i + 1).find((r) => r.some((c) => c !== null)); if (a >= 0 && b >= 0 && v) { const fixed = number(v[a]), per_unit = number(v[b]); if (fixed && per_unit) return { fixed, per_unit }; } }
  const after = (k: RegExp) => { for (const s of sheets) for (const r of s.data) { const i = r.findIndex((c) => k.test(flat(c))); if (i >= 0) { const v = r.slice(i + 1).map(number).find((x) => x !== null); if (v) return v; } } return null; };
  const fixed = after(/^fixed cost per drive/), per_unit = after(/^variable cost per (pint|unit)/); return fixed && per_unit ? { fixed, per_unit } : null;
}

/** The eight former provinces, which KBBF's workbook calls regions. */
export const REGIONS: Record<string, readonly (typeof COUNTIES)[number][]> = {
  'Rift Valley': ['Baringo', 'Bomet', 'Elgeyo-Marakwet', 'Kajiado', 'Kericho', 'Laikipia', 'Nakuru', 'Nandi', 'Narok', 'Samburu', 'Trans Nzoia', 'Turkana', 'Uasin Gishu', 'West Pokot'],
  Eastern: ['Embu', 'Isiolo', 'Kitui', 'Machakos', 'Makueni', 'Marsabit', 'Meru', 'Tharaka-Nithi'], Coast: ['Kilifi', 'Kwale', 'Lamu', 'Mombasa', 'Taita Taveta', 'Tana River'],
  Nyanza: ['Homa Bay', 'Kisii', 'Kisumu', 'Migori', 'Nyamira', 'Siaya'], Central: ['Kiambu', 'Kirinyaga', "Murang'a", 'Nyandarua', 'Nyeri'], Western: ['Bungoma', 'Busia', 'Kakamega', 'Vihiga'], 'North Eastern': ['Garissa', 'Mandera', 'Wajir'], Nairobi: ['Nairobi'],
};
export const regionOf = (c: string) => Object.keys(REGIONS).find((r) => (REGIONS[r] as readonly string[]).includes(c)) ?? 'Not recorded';
