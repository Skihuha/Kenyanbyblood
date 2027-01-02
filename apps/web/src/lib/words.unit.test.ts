import { expect, it } from 'vitest';
import { EDUCATION, EMPLOYMENT, LAST_DONATED } from '@kbbf/shared';
import { words } from '../../../../scripts/words.mjs';
import { SW } from './sw';
import { ASK, LEADS, TOURS } from '../guide/tours';
import { MKENYA_LINES } from '@kbbf/shared/src/mkenya.js';
/** Staff-only wording and values that are not sentences. */
const STAFF = /^(The donor agreed to|Read each line aloud\..*|Free to say no)$|^(outline|border-|I understand|Work waiting to be sent|KBBF needs to look at this|More|Send now|You have work that has not been sent|Sign out anyway|Stay signed in|Are you still there\?|Why\? This is kept with the record|No rate set|Protect your account|Enter your code|Your role needs|under 5$|Show fewer$|Not enough people yet$|Welcome to KBBF|This link no longer works|Ask KBBF for a new link|Choose a password to open|12 or more characters)/;
it('has Swahili for every sentence a donor can meet', () => { expect(words().filter((w: string) => !SW[w] && !STAFF.test(w))).toEqual([]); });
it('keeps every blank to fill in', () => { for (const [en, sw] of Object.entries(SW)) expect((sw.match(/\{\w+\}/g) ?? []).sort(), en).toEqual((en.match(/\{\w+\}/g) ?? []).sort()); });
it('never names a test or a disease in either language', () => { for (const [en, sw] of Object.entries(SW)) expect(en + ' ' + sw).not.toMatch(/\b(hiv|aids|ukimwi|vvu|hepatitis|homa ya ini|syphilis|kaswende|malaria)\b/i); });
it('has Swahili for the choices on the donor form', () => { expect([LAST_DONATED, EDUCATION, EMPLOYMENT].flatMap((x) => Object.values(x)).filter((w) => !SW[w])).toEqual([]); });
it('has Swahili for the places Mkenya shows donors and visitors', () => { expect([...TOURS.visitor.steps, ...TOURS.donor.steps].map((s) => s.title).concat(Object.values(LEADS).map((l) => l.label)).filter((w) => !SW[w])).toEqual([]); });
it('gives Mkenya words for every stop and every question, and no words that nobody can hear', () => {
  const has = new Set(MKENYA_LINES.map((l) => l.id)), used = new Set([...Object.values(TOURS).flatMap((t) => t.steps.map((s) => s.id)), ...ASK.flatMap(([, ids]) => ids.flatMap((x) => [`ask.${x}.q`, `ask.${x}.a`])), ...Object.keys(LEADS).map((x) => `ask.${x}.q`)]);
  expect([...used].filter((x) => !has.has(x))).toEqual([]); expect([...has].filter((x) => !used.has(x) && !/^(moment|how|invite|home|staff\.ask|ask\.hi)/.test(x))).toEqual([]);
});
