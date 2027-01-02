import { expect, it } from 'vitest';
import { MKENYA_LINES } from './mkenya.js';
import { NEVER_SAY } from './never-say.js';
it('has every line in English and in Sheng, once, and short enough to read at a glance', () => {
  expect(new Set(MKENYA_LINES.map((l) => l.id)).size).toBe(MKENYA_LINES.length);
  for (const l of MKENYA_LINES) { expect(l.en.length, l.id).toBeGreaterThan(5); expect(l.sheng.length, l.id).toBeGreaterThan(5); expect(Math.max(l.en.length, l.sheng.length), l.id).toBeLessThanOrEqual(200); expect(l.sheng, l.id).not.toBe(l.en); }
});
it('never names a test or a disease', () => { for (const l of MKENYA_LINES) expect(l.en + ' ' + l.sheng).not.toMatch(NEVER_SAY); });
it('has an answer for every question', () => { const has = new Set(MKENYA_LINES.map((l) => l.id)); for (const l of MKENYA_LINES) if (l.id.endsWith('.q')) expect(has.has(l.id.replace(/q$/, 'a')), l.id).toBe(true); });
