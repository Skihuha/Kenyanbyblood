import { expect, it } from 'vitest';
import { QUESTIONS, type Clinical, formLeft, formLines, addDays, addMonths, ageOn, checkReadings, cleanPhone, clearanceBlocks, compareBags, nairobiDate, nextEligible, questionnaireFlags, restBlock, temperatureBand } from './rules.js';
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
it('flags what the nurse must talk about: anything but a clear no, and for the two questions about today anything but a clear yes', () => {
  expect(questionnaireFlags({ feeling_well: 'yes', eaten_6h: 'no', travel_14d: 'yes', surgery_treatment_6m: 'no', medication: 'in_person', skin_needle_3m: 'declined' })).toEqual(['eaten_6h', 'travel_14d', 'medication', 'skin_needle_3m']);
  expect(questionnaireFlags({ feeling_well: 'no' })).toEqual(['feeling_well']); expect(questionnaireFlags({ about: { last_donated: '3m' } }, 'M')).toEqual(['last_donated']); expect(questionnaireFlags({ about: { last_donated: '6m' } }, 'M')).toEqual([]); expect(questionnaireFlags({ about: { last_donated: '6m' } }, 'F')).toEqual(['last_donated']);
});
it('knows when the visit form is complete', () => {
  const all = Object.fromEntries(QUESTIONS.map((q) => [q, 'no'])), rest = { about: { last_donated: 'never' as const }, agreed: { donate: true as const, testing: true as const, transfusion: true as const, research: false, photos: false } };
  expect(QUESTIONS).toHaveLength(13); expect(formLeft({ ...all, ...rest }, 'F')).toEqual([]); expect(formLeft(all, 'F')).toEqual(['last_donated', 'agreed']);
  const { pregnant_breastfeeding: _, ...men } = all; expect(formLeft({ ...men, ...rest }, 'M')).toEqual([]); expect(formLeft({ ...men, ...rest }, 'F')).toEqual(['pregnant_breastfeeding']); expect(formLeft({ ...men, ...rest }, 'O')).toEqual(['pregnant_breastfeeding']);
  const { feeling_well: _a, eaten_6h: _b, ...ahead } = all; expect(formLeft({ ...ahead, ...rest }, 'F', true)).toEqual([]); expect(formLeft({ ...ahead, ...rest }, 'F')).toEqual(['feeling_well', 'eaten_6h']);
});
it('still reads answers given on the form before this one', () => {
  expect(formLines({ recent_illness: 'yes', travel: 'no' })).toEqual([{ key: 'recent_illness', label: 'Recent illness (past 2 weeks)', answer: 'Yes', talk: true }, { key: 'travel', label: 'Recent travel to a high-risk area', answer: 'No', talk: false }]);
  expect(formLines({ vaccination_3m: 'yes', vaccination_note: 'Travel jab' })[0]).toMatchObject({ answer: 'Yes: Travel jab', talk: true }); expect(formLeft({ recent_illness: 'no', medication: 'no' } as any, 'M')).toContain('feeling_well');
});
it('keeps the rest period between two donations', () => {
  const t = nairobiDate(), good = { hb: 14, sys: 120, dia: 80, pulse: 70, weight: 70 }; expect(restBlock('M', '2026-01-15', c, '2026-04-14')).toBe('Gave blood on 15 January 2026. Can give again from 15 April 2026'); expect(restBlock('M', '2026-01-15', c, '2026-04-15')).toBeNull(); expect(restBlock('F', '2026-01-15', c, '2026-04-15')).toContain('15 May 2026'); expect(restBlock('F', null, c)).toBeNull();
  expect(clearanceBlocks(good, 'M', true, c, false, t)).toHaveLength(1); expect(clearanceBlocks(good, 'M', true, c, false, addDays(t, -100))).toEqual([]);
});
