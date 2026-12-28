export interface Clinical {
  hb_min_f: number; hb_min_m: number; hb_min_other: number; weight_min: number;
  bp_sys_min: number; bp_sys_max: number; bp_dia_min: number; bp_dia_max: number; pulse_min: number; pulse_max: number;
  interval_months_m: number; interval_months_f: number; interval_months_other: number; age_max_first: number; near_expiry_days: number;
  approved_by_medical_advisor: string | null;
}
export type Sex = 'M' | 'F' | 'O';
/** Fixed in the database too. A settings mistake cannot lower them. */
export const HB_ABSOLUTE = 7.0;
export const WEIGHT_ABSOLUTE = 45;

const DAY = 86_400_000;
export const nairobiDate = (at: Date | string | number = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Nairobi', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(at));
export const addDays = (d: string, n: number) => new Date(Date.parse(d + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / DAY);
/** Adds calendar months; 30 November + 3 months is the last day of February, never March. */
export function addMonths(d: string, n: number) {
  const [y, m, day] = d.split('-').map(Number) as [number, number, number];
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(day, last))).toISOString().slice(0, 10);
}
export function ageOn(dob: string, on = nairobiDate()) {
  const a = Number(on.slice(0, 4)) - Number(dob.slice(0, 4));
  return on.slice(5) < dob.slice(5) ? a - 1 : a;
}

export function nextEligible(sex: Sex, lastDonation: string | null, deferralUntil: string | null, c: Clinical): string | null {
  const months = sex === 'M' ? c.interval_months_m : sex === 'F' ? c.interval_months_f : c.interval_months_other;
  const after = lastDonation ? addMonths(lastDonation, months) : null;
  const both = [after, deferralUntil].filter((x): x is string => !!x).sort();
  return both.at(-1) ?? null;
}

/** Says when someone may give again, if the rest after their last donation is not over. */
export function restBlock(sex: Sex, last: string | null | undefined, c: Clinical, on = nairobiDate()): string | null {
  const until = last ? nextEligible(sex, last, null, c)! : null; if (!last || !until || until <= on) return null;
  const say = (d: string) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(d + 'T00:00:00Z')); return `Gave blood on ${say(last)}. Can give again from ${say(until)}`;
}

export interface Readings { hb: number | null; sys: number; dia: number; pulse: number; weight: number }
export interface Check { key: 'hb' | 'sys' | 'dia' | 'pulse' | 'weight'; ok: boolean; limit: string; message: string }
export function checkReadings(r: Partial<Readings>, sex: Sex, c: Clinical): Check[] {
  const hbMin = sex === 'F' ? c.hb_min_f : sex === 'M' ? c.hb_min_m : c.hb_min_other;
  const out: Check[] = [];
  const range = (key: Check['key'], name: string, v: number | null | undefined, lo: number, hi: number, unit: string) => {
    if (v == null) return;
    out.push({ key, ok: v >= lo && v <= hi, limit: `${lo} to ${hi} ${unit}`, message: `${name} ${v} is outside ${lo} to ${hi} ${unit}` });
  };
  if (r.hb != null) out.push({ key: 'hb', ok: r.hb >= hbMin, limit: `${hbMin.toFixed(1)} or more`, message: r.hb < HB_ABSOLUTE
    ? 'Clearance blocked: Hb is critically low. Please defer this donor and advise them to seek medical attention.' : `Hb ${r.hb} is below ${hbMin.toFixed(1)}` });
  range('sys', 'Upper blood pressure', r.sys, c.bp_sys_min, c.bp_sys_max, 'mmHg');
  range('dia', 'Lower blood pressure', r.dia, c.bp_dia_min, c.bp_dia_max, 'mmHg');
  range('pulse', 'Pulse', r.pulse, c.pulse_min, c.pulse_max, 'bpm');
  if (r.weight != null) out.push({ key: 'weight', ok: r.weight >= c.weight_min, limit: `${c.weight_min} kg or more`,
    message: r.weight < WEIGHT_ABSOLUTE ? 'Donor weight is below the minimum safe donation threshold (50 kg). Clearance is not recommended.' : `Weight ${r.weight} kg is below ${c.weight_min} kg` });
  return out;
}
/** Every reason a donor may not be cleared. An empty list is the only thing that enables the button. */
export function clearanceBlocks(r: Partial<Readings>, sex: Sex, questionnaireOk: boolean | null, c: Clinical, hold = false, last: string | null = null): string[] {
  const missing = ([['hb', 'haemoglobin'], ['sys', 'upper blood pressure'], ['dia', 'lower blood pressure'], ['pulse', 'pulse'], ['weight', 'weight']] as const)
    .filter(([k]) => r[k] == null).map(([, n]) => n);
  const rest = restBlock(sex, last, c); return [
    ...(rest ? [rest] : []),
    ...(hold ? ['Refer this donor to the KBBF medical team'] : []),
    ...(missing.length ? [`Still to measure: ${missing.join(', ')}`] : []),
    ...checkReadings(r, sex, c).filter((x) => !x.ok).map((x) => x.message),
    ...(questionnaireOk ? [] : ['Health answers not confirmed as acceptable']),
  ];
}

/** Dates offered when deferring. Only periods with a published source carry a number; the nurse can always choose another date. */
export const DEFERRAL_REASONS = [
  { key: 'low_hb', label: 'Low haemoglobin', days: null, source: null },
  { key: 'bp_pulse', label: 'Blood pressure or pulse out of range', days: null, source: null },
  { key: 'weight', label: 'Weight below 50 kg', days: null, source: null },
  { key: 'unwell', label: 'Unwell, fever or recent infection', days: 14, source: 'WHO: 14 days after an infection' },
  { key: 'tattoo', label: 'Tattoo or piercing', days: 183, source: 'WHO: 6 months from the procedure' },
  { key: 'dental_minor', label: 'Minor dental treatment', days: 1, source: 'WHO: 24 hours' },
  { key: 'dental_major', label: 'Major dental work', days: 30, source: 'WHO: one month' },
  { key: 'surgery', label: 'Major surgery', days: 365, source: 'WHO: 12 months' },
  { key: 'pregnancy', label: 'Pregnant, recently pregnant or breastfeeding', days: null, source: 'WHO: as many months after birth as the pregnancy lasted' },
  { key: 'interval', label: 'Donated too recently', days: null, source: 'WHO: 12 weeks for men, 16 for women' },
  { key: 'other', label: 'Other', days: null, source: null },
] as const;

export const QUESTIONS = ['recent_illness', 'medication', 'surgery', 'travel', 'infection_history', 'tattoo_piercing'] as const;
export type Question = (typeof QUESTIONS)[number];
export type Answer = 'yes' | 'no' | 'in_person' | 'declined';
export const QUESTION_STAFF: Record<Question, string> = {
  recent_illness: 'Recent illness (past 2 weeks)', medication: 'Current medication', surgery: 'Surgery (past 6 months)',
  travel: 'Recent travel to a high-risk area', infection_history: 'History of infectious disease', tattoo_piercing: 'Tattoo or piercing (past 6 months)',
};
export const questionnaireFlags = (a: Partial<Record<Question, Answer>>) => QUESTIONS.filter((q) => a[q] && a[q] !== 'no');

export type TempBand = 'ok' | 'warn' | 'refuse';
export const temperatureBand = (t: number): TempBand => (t < 0 || t > 10 ? 'refuse' : t < 2 || t > 6 ? 'warn' : 'ok');
export const BAG_ID = /^[A-Z0-9=&-]{6,30}$/;
export const cleanBagId = (s: string) => s.trim().toUpperCase().replace(/\s+/g, '');
export function cleanPhone(s: string) {
  const d = s.replace(/[^\d]/g, '');
  const local = d.startsWith('254') ? d.slice(3) : d.startsWith('0') ? d.slice(1) : d;
  return /^[17]\d{8}$/.test(local) ? '+254' + local : null;
}
export const compareBags = (expected: string[], scanned: string[]) => {
  const e = new Set(expected), s = new Set(scanned);
  return { missing: expected.filter((b) => !s.has(b)), extra: [...s].filter((b) => !e.has(b)) };
};
export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const r = Math.PI / 180, h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
