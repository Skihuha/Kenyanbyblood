import { expect, it } from 'vitest';
import { type Clinical, addDays, addMonths, ageOn, checkReadings, cleanPhone, clearanceBlocks, compareBags, nairobiDate, nextEligible, questionnaireFlags, restBlock, temperatureBand } from './rules.js';
const c: Clinical = { hb_min_f: 12.5, hb_min_m: 13, hb_min_other: 13, weight_min: 50, bp_sys_min: 90, bp_sys_max: 180, bp_dia_min: 60, bp_dia_max: 110, pulse_min: 40, pulse_max: 120, interval_months_m: 3, interval_months_f: 4, interval_months_other: 4, age_max_first: 65, near_expiry_days: 3, approved_by_medical_advisor: null };
const good = { hb: 14, sys: 120, dia: 80, pulse: 70, weight: 70 };
it('clears only when nothing at all is wrong', () => {
  expect(clearanceBlocks(good, 'M', true, c)).toEqual([]);
  for (const bad of [{ hb: null }, { hb: 12.9 }, { hb: 6.9 }, { sys: 89 }, { sys: 181 }, { dia: 59 }, { dia: 111 }, { pulse: 39 }, { pulse: 121 }, { weight: 49.9 }, { weight: 44 }]) expect(clearanceBlocks({ ...good, ...bad }, 'M', true, c), JSON.stringify(bad)).toHaveLength(1);
  expect(clearanceBlocks(good, 'M', null, c)).toHaveLength(1); expect(clearanceBlocks(good, 'M', false, c)).toHaveLength(1); expect(clearanceBlocks(good, 'M', true, c, true)).toHaveLength(1); expect(clearanceBlocks({}, 'F', true, c)[0]).toMatch(/haemoglobin.*weight/);
});
it('accepts a reading exactly on the limit', () => { for (const r of [{ hb: 13, sys: 90, dia: 60, pulse: 40, weight: 50 }, { hb: 13, sys: 180, dia: 110, pulse: 120, weight: 50 }]) expect(checkReadings(r, 'M', c).every((x) => x.ok)).toBe(true); expect(checkReadings({ hb: 12.5 }, 'F', c)[0]!.ok).toBe(true); expect(checkReadings({ hb: 12.5 }, 'O', c)[0]!.ok).toBe(false); });
it('counts calendar months and keeps the later date', () => {
  expect(addMonths('2026-11-30', 3)).toBe('2027-02-28'); expect(addMonths('2027-10-31', 4)).toBe('2028-02-29');
  expect(nextEligible('M', '2026-01-15', null, c)).toBe('2026-04-15'); expect(nextEligible('F', '2026-01-15', null, c)).toBe('2026-05-15'); expect(nextEligible('M', '2026-01-15', '2026-09-01', c)).toBe('2026-09-01'); expect(nextEligible('M', null, null, c)).toBeNull();
});
it('uses the date in Nairobi, not in UTC', () => { expect(nairobiDate('2026-12-31T21:00:00Z')).toBe('2027-01-01'); expect(nairobiDate('2026-12-31T20:59:59Z')).toBe('2026-12-31'); });
it('turns 16 on the birthday', () => { expect(ageOn('2010-06-10', '2026-06-09')).toBe(15); expect(ageOn('2010-06-10', '2026-06-10')).toBe(16); });
it('reads Kenyan numbers however they are typed', () => { for (const p of ['0712 345 678', '+254712345678', '712345678', '254-712-345-678']) expect(cleanPhone(p)).toBe('+254712345678'); for (const p of ['12345', '0812345678', '+15551234567']) expect(cleanPhone(p)).toBeNull(); });
it('notices a swapped bag even when the count is right', () => { expect(compareBags(['A', 'B'], ['A', 'C'])).toEqual({ missing: ['B'], extra: ['C'] }); });
it('warns, then refuses, on storage temperature', () => { expect([-0.1, 0, 1.9, 2, 6, 6.1, 10, 10.1].map(temperatureBand)).toEqual(['refuse', 'warn', 'warn', 'ok', 'ok', 'warn', 'warn', 'refuse']); });
it('flags anything but a clear no', () => { expect(questionnaireFlags({ travel: 'yes', surgery: 'no', medication: 'in_person', tattoo_piercing: 'declined' })).toEqual(['medication', 'travel', 'tattoo_piercing']); });
it('keeps the rest period between two donations', () => {
  const t = nairobiDate(), good = { hb: 14, sys: 120, dia: 80, pulse: 70, weight: 70 }; expect(restBlock('M', '2026-01-15', c, '2026-04-14')).toBe('Gave blood on 15 January 2026. Can give again from 15 April 2026'); expect(restBlock('M', '2026-01-15', c, '2026-04-15')).toBeNull(); expect(restBlock('F', '2026-01-15', c, '2026-04-15')).toContain('15 May 2026'); expect(restBlock('F', null, c)).toBeNull();
  expect(clearanceBlocks(good, 'M', true, c, false, t)).toHaveLength(1); expect(clearanceBlocks(good, 'M', true, c, false, addDays(t, -100))).toEqual([]);
});
