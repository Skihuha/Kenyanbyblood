import { expect, it } from 'vitest';
import { COUNTIES } from './counties.js';
import { REGIONS, countyOf, readRecord, subCountyOf } from './record.js';
/** Invented figures, laid out as KBBF lays out its workbook. */
const book = (rows: unknown[][]) => [
  { sheet: 'All_Drives', data: [['Drive ID', 'Drive Date', 'Event', 'Venue', 'Team/Satellite', 'Pints Collected', 'County (Mapped)', 'Matched Institution', 'County (From Institution)'], ...rows, [], ['Total', null, null, null, null, 999]] },
  { sheet: 'Institutions', data: [['Institution ID', 'Institution Name'], ['I1', 'Example College Thika'], ['I2', 'Sample Commission House']] },
  { sheet: 'Actual_Drive_Costs', data: [['Drive ID', 'Standard Drive Cost', 'Actual Drive Cost'], ['T-1', 5, 111]] },
  { sheet: 'Cost_Transparency_Register', data: [['A title'], [null], ['Drive ID', 'Date', 'Actual Cost\n(KES)', 'Actual CPP\n(KES)'], ['T-1', 'x', 7000, 70], ['T-2', 'x', '8,000', 4]] },
  { sheet: 'Drive_Proximity_Analysis', data: [['Title'], ['Rank', 'Drive ID', 'Drive Type'], [1, 'T-1', 'Campus']] },
  { sheet: 'Standard_Drive_Cost', data: [['Heading'], ['TOTAL DRIVE COST', null, 'FIXED COSTS', 'VAR RATE / DONOR (KES)'], [9, null, 5000, 20]] },
];
it('reads drives, costs, partners and places from the workbook', () => {
  const r = readRecord(book([['T-1', new Date('2025-02-12T00:00:00Z'), ' Love  Drive ', 'Hall', 'Team A', 100, 'kiambu', 'Example college thika'], ['T-2', '2025-03-01', 'Second', 'Sample Comission House', null, 40, 'Eldoret', null]]));
  expect(r.problems).toEqual([]); expect(r.model).toEqual({ fixed: 5000, per_unit: 20 });
  expect(r.drives[0]).toEqual({ source_ref: 'T-1', event_name: 'Love Drive', event_date: '2025-02-12', venue: 'Hall', team: 'Team A', county: 'Kiambu', sub_county: 'Thika Town', partner: 'Example College Thika', partner_type: 'Campus', units: 100, cost_kes: 7000 });
  expect(r.drives[1]).toMatchObject({ county: 'Uasin Gishu', partner: 'Sample Commission House', partner_type: 'Not recorded', cost_kes: 8000 }); expect(r.tidied).toEqual(['kiambu → Kiambu (1)', 'Eldoret → Uasin Gishu (1)']);
});
it('says what is wrong with a row and never guesses', () => { const r = readRecord(book([['T-1', 'soon', 'A', 'V', null, 10, 'Kilifi'], ['T-2', '2025-01-01', 'B', 'V', null, 'many', 'Atlantis'], ['T-3', '2025-01-01', 'C', 'V', null, 5, 'Kilifi'], ['T-3', '2025-01-02', 'D', 'V', null, 5, 'Kilifi']])); expect(r.drives.map((d) => d.source_ref)).toEqual(['T-3']); expect(r.problems).toHaveLength(3); expect(r.problems[1]).toContain('Atlantis'); expect(readRecord([{ sheet: 'Notes', data: [['hello']] }]).problems[0]).toContain('No list of drives'); });
it('reads the budget sheet on its own', () => expect(readRecord([{ sheet: 'Drive Budget', data: [['Fixed cost per drive session (KES)', null, null, 5000], ['Variable cost per pint (KES)', null, null, 20]] }])).toMatchObject({ model: { fixed: 5000, per_unit: 20 }, problems: [] }));
it('knows every county once, and only names a sub-county that the venue names', () => { expect(Object.values(REGIONS).flat().sort()).toEqual([...COUNTIES].sort()); expect(countyOf('Muranga')).toBe("Murang'a"); expect(countyOf('Tharaka nithi')).toBe('Tharaka-Nithi'); expect(subCountyOf('Garissa', 'Garissa University')).toBeNull(); expect(subCountyOf('Taita Taveta', 'Taita Taveta University')).toBeNull(); expect(subCountyOf('Nairobi', 'Kasarani Stadium')).toBe('Kasarani'); expect(subCountyOf('Nairobi', 'KNH')).toBeNull(); });
