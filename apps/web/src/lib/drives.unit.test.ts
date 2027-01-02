import { expect, it } from 'vitest';
import { type Drive, average, groups, keep, perUnit, periods, sizeOf, units, weekday, yearByYear } from './drives';
const d = (o: Partial<Drive>): Drive => ({ id: Math.random().toString(), name: 'x', date: '2024-02-12', venue: null, county: 'Kiambu', sub_county: null, partner: null, type: 'Campus', team: null, units: 10, cost: null, ...o });
const l = [d({ units: 100, cost: 1000 }), d({ units: 50, date: '2024-05-01', county: 'Meru', type: 'Community', cost: 2000 }), d({ units: 30, date: '2025-01-31' })];
it('adds up, filters and groups', () => { expect(units(l)).toBe(180); expect(average(l)).toBe(60); expect(keep(l, { year: '2024', type: '', county: '' })).toHaveLength(2); expect(keep(l, { year: '2024', type: 'Community', county: 'Kiambu' }, 'county')).toHaveLength(1); expect(groups(l, (x) => x.county).map((g) => [g.k, g.units, g.drives])).toEqual([['Kiambu', 130, 2], ['Meru', 50, 1]]); });
it('keeps quiet periods, so gaps are seen, and loses nothing', () => { const m = periods(l, 'month'); expect(m).toHaveLength(12); expect(m[0]!.k).toBe('Feb 2024'); expect(m.at(-1)!.k).toBe('Jan 2025'); expect(periods(l, 'quarter').map((x) => x.k)).toEqual(['Q1 2024', 'Q2 2024', 'Q3 2024', 'Q4 2024', 'Q1 2025']); for (const g of ['year', 'quarter', 'month', 'day'] as const) expect(periods(l, g).reduce((a, x) => a + x.units, 0)).toBe(180); expect(periods([], 'month')).toEqual([]); });
it('works out cost for each unit from costed drives only', () => { expect(perUnit(l)).toBe(20); expect(perUnit([d({})])).toBeNull(); });
it('knows days and sizes', () => { expect(weekday('2024-02-12')).toBe(0); expect(weekday('2024-02-18')).toBe(6); expect([24, 25, 299, 300].map(sizeOf)).toEqual(['Under 25', '25 to 49', '200 to 299', '300 or more']); });
it('sets years side by side and never shows a month outside the record as nothing', () => {
  const [now, before] = yearByYear(l, '2024-02-12', '2025-01-31') as [ReturnType<typeof yearByYear>[number], ReturnType<typeof yearByYear>[number]];
  expect([now.year, before.year]).toEqual(['2025', '2024']); expect(now.v).toEqual([30, ...Array(11).fill(null)]); expect(before.v).toEqual([null, 100, 0, 0, 50, 0, 0, 0, 0, 0, 0, 0]);
  expect(yearByYear(l, '2024-02-12', '2025-01-31', true)[1]!.v.slice(0, 6)).toEqual([null, 100, 100, 100, 150, 150]); expect(yearByYear(l, '2024-02-12', '2025-01-31', false, 1)).toHaveLength(1);
});
