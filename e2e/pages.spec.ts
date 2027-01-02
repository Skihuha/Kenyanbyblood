import AxeBuilder from '@axe-core/playwright';
import { type Page, expect, test } from '@playwright/test';
/** Opens every screen as the person who uses it: nothing broken, nothing cut off, readable by a screen reader, large enough to touch. */
test.describe.configure({ mode: 'parallel' });
const SHOTS = process.env.SHOTS, WIDTHS = (process.env.WIDTHS ?? '390,1440').split(',').map(Number), ONLY = process.env.ONLY;
type Go = (p: Page) => Promise<string[]>; const get = async (p: Page, url: string) => (await p.request.get('/api/v1' + url)).json();
const boards = (b: string) => ['', '/places', '/institutions', '/dates', '/rankings', '/people', '/results'].map((x) => b + x);
const PAGES: [who: string, auth: string | null, go: Go][] = [
  ['public', null, async (p) => { const e = await get(p, '/public/events'); const id = (e.events ?? e)[0].event_id; return ['/', '/events', `/events/${id}`, '/centres', '/how-it-works', '/about', '/contact', '/privacy', '/terms', '/login', '/register', '/at', `/at/${id}`, '/forgot', '/mkenya', '/no-such-page']; }],
  ['donor', 'donor', async (p) => { const e = await get(p, '/public/events'); const l = e.events ?? e; return ['/me', '/me/card', '/me/events', '/me/history', '/me/settings', '/me/settings?tab=security', '/me/settings?tab=data', `/events/${l.at(-1).event_id}/book`, '/at', `/at/${l[0].event_id}`]; }],
  ['nurse', 'nurse1', async (p) => { const e = Object.values(await get(p, '/nurse/events') as any).find((x: any) => x?.status === 'ACTIVE') as any, s = await get(p, `/nurse/events/${e.event_id}/state`), id = (x: string) => s.entries.find((y: any) => y.screening_status === x && (x !== 'IN_SCREENING' || y.nurse_name.includes('Achieng')))?.queue_entry_id, b = `/nurse/${e.event_id}`; return ['/nurse', b, `${b}/walk-in`, id('PENDING') && `${b}/donor/${id('PENDING')}`, id('IN_SCREENING') && `${b}/donor/${id('IN_SCREENING')}/screen`, `${b}/close`, '/nurse/records', '/account'].filter(Boolean) as string[]; }],
  ['phlebotomist', 'phleb1', async (p) => { const e = Object.values(await get(p, '/nurse/events') as any).find((x: any) => x?.status === 'ACTIVE') as any, b = `/phlebotomy/${e.event_id}`; return ['/phlebotomy', b, `${b}/close`, '/phlebotomy/records']; }],
  ['centre', 'sub.kilifi', async (p) => { const h = await get(p, '/srbtc/home'); return ['/srbtc', '/srbtc/store', '/srbtc/storage', '/srbtc/samples', '/srbtc/stock', '/srbtc/disposal', '/srbtc/history', ...h.inbound.slice(0, 1).map((r: any) => `/srbtc/receive/${r.source}/${r.id}`)]; }],
  ['lab', 'lab.nairobi', async (p) => { const h = await get(p, '/rbtc/home'), t = h.bags.filter((b: any) => b.status === 'IN_TESTING'); return ['/rbtc', '/rbtc/assign', '/rbtc/queue', '/rbtc/stock', '/rbtc/disposal', '/rbtc/sheet', '/rbtc/sign', ...h.samples.slice(0, 1).map((d: any) => `/rbtc/samples/${d.delivery_id}`), ...t.slice(0, 1).map((b: any) => `/rbtc/bag/${b.bag_id}`), ...h.inbound.slice(0, 1).map((r: any) => `/rbtc/receive/${r.source}/${r.id}`)]; }],
  ['admin', 'admin', async (p) => { const d = await get(p, '/drives'), live = d.find((e: any) => e.status === 'ACTIVE'), dn = await get(p, '/admin/donors'), b = await get(p, '/admin/bags?status=IN_INVENTORY'); return ['/admin', ...boards('/admin/statistics'), '/admin/statistics/costs', '/admin/past-drives', '/admin/drives', '/admin/drives?view=calendar', '/admin/drives?view=map', '/admin/drives/new', `/admin/drives/${live.event_id}`, `/admin/drives/${live.event_id}/live`, `/poster/${live.event_id}`, '/admin/discrepancies', '/admin/trace', `/admin/trace?bag=${b[0].bag_id}`, '/admin/people', '/admin/people?view=staff', '/admin/people?view=follow-up', '/admin/people?view=requests', `/admin/people/${dn[0].donor_id}`, '/admin/reports', '/admin/messages', '/admin/messages/new', '/admin/audit', ...['centres', 'clinical', 'planning', 'site', 'wording', 'keys'].map((t) => `/admin/setup?tab=${t}`)]; }],
  ['national', 'knbts', async () => [...boards('/national'), '/national/supply', '/national/drives', '/national/drives/new', '/national/centres', '/national/reports']], ['executive', 'ps', async () => [...boards('/executive'), '/executive/supply', '/executive/drives', '/executive/centres', '/executive/reports']],
];
for (const [who, auth, go] of PAGES) { if (ONLY && !ONLY.split(',').includes(who)) continue; test.describe(who, () => {
  if (auth) test.use({ storageState: `e2e/.auth/${auth}.json` });
  /** 320 is an iPhone set to larger text, which is how many people hold it. Donors and visitors meet it, so it is always checked. */
  for (const width of who === 'public' || who === 'donor' ? [...new Set([320, ...WIDTHS])] : WIDTHS) test(`${who} screens at ${width}px`, async ({ page }) => {
    test.setTimeout(400_000); await page.setViewportSize({ width, height: width < 700 ? 844 : 900 }); const bad: string[] = []; let at = '';
    page.on('pageerror', (e) => bad.push(`${at} crashed: ${e.message}`)); page.on('console', (m) => { if (m.type() === 'error' && !/401|404/.test(m.text())) bad.push(`${at} console: ${m.text().slice(0, 200)}`); });
    for (const url of await go(page)) {
      at = url; await page.goto(url); await page.locator('h1').first().waitFor({ timeout: 10_000 }).catch(() => bad.push(`${url} has no heading`)); await expect(page.locator('.skeleton')).toHaveCount(0, { timeout: 10_000 }); await page.waitForTimeout(700);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${who}-${width}${url.replace(/[0-9a-f-]{36}/g, 'id').replace(/[^\w]+/g, '-')}.png`, fullPage: true });
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (wide > 1) bad.push(`${url} is ${wide}px too wide`);
      const name = await page.evaluate(() => document.querySelector('header a b')?.getBoundingClientRect().height ?? 0); if (width === 320 && name > 28) bad.push(`${url} breaks the name in the header over two lines`);
      const small = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('main button, main a[class*="rounded"]')].filter((b) => { const r = b.getBoundingClientRect(); return r.width && (r.height < 28 || r.width < 24); }).map((b) => b.innerText || b.getAttribute('aria-label')).slice(0, 5)); if (small.length) bad.push(`${url} has buttons too small to press: ${small}`);
      const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze(); for (const v of axe.violations) bad.push(`${url} ${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ') + ' ' + (n.any[0]?.message ?? '')).join(' | ').slice(0, 420)}`);
    } expect(bad.join('\n')).toBe('');
  });
}); }

/** Every word a donor can meet has Swahili. Names of drives, places and people stay as they are. */
for (const [who, auth, go] of PAGES.slice(0, 2)) test(`${who} screens are fully in Swahili and name no illness`, async ({ browser }) => {
  test.setTimeout(120_000); const c = await browser.newContext(auth ? { storageState: `e2e/.auth/${auth}.json` } : {}), page = await c.newPage(); if (auth) await page.request.patch('/api/v1/donor/profile', { headers: { 'x-kbbf': '1', 'idempotency-key': crypto.randomUUID() }, data: { language: 'sw' } });
  await page.addInitScript(() => localStorage.setItem('lang', 'sw')); const bad = new Set<string>();
  for (const url of await go(page)) { await page.goto(url); await expect(page.locator('h1').first(), url).toBeVisible(); await page.waitForTimeout(400); for (const m of await page.evaluate(() => (globalThis as any).kbbfMissing())) bad.add(m); expect(await page.locator('body').innerText()).not.toMatch(/\b(HIV|AIDS|UKIMWI|hepatitis|homa ya ini|syphilis|kaswende|malaria)\b/i); }
  if (auth) await page.request.patch('/api/v1/donor/profile', { headers: { 'x-kbbf': '1', 'idempotency-key': crypto.randomUUID() }, data: { language: 'en' } }); await c.close(); expect([...bad].join('\n')).toBe('');
});
test('with the foundation website set, About us and Contact open there, and the system keeps its own front door', async ({ page }) => {
  const main = 'https://www.iamkenyanbyblood.org', folder = new URL(process.env.PUBLIC_URL || 'http://x').pathname.replace(/\/$/, ''); await page.route('**/api/v1/public/config', async (r) => { const a = await r.fetch(); await r.fulfill({ response: a, json: { ...(await a.json()), main_site: main } }); });
  await page.setViewportSize({ width: 1440, height: 900 }); await page.goto('/events'); const nav = page.getByRole('navigation', { name: 'Main' }), foot = page.getByRole('contentinfo');
  for (const [name, path] of [['About us', '/about'], ['Contact', '/contact'], ['Back to the website', '']]) await expect(foot.getByRole('link', { name, exact: true })).toHaveAttribute('href', main + path);
  await expect(page.getByRole('link', { name: 'Kenyan By Blood, home' }).first()).toHaveAttribute('href', folder || '/'); await expect(nav.getByRole('link', { name: 'Blood drives' })).toHaveAttribute('href', folder + '/events');
  await nav.getByRole('link', { name: 'Home' }).click(); await expect(page.getByRole('heading', { name: 'Find a blood drive and book your place.' })).toBeVisible(); await expect(page.getByRole('region', { name: 'Drive calendar' })).toBeVisible();
  await page.getByRole('banner').getByRole('link', { name: 'Sign up' }).click(); await expect(page.getByRole('heading', { name: 'Create your donor account' })).toBeVisible(); await page.getByRole('banner').getByRole('link', { name: 'Sign in' }).click(); await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await page.goto('/events'); await page.setViewportSize({ width: 390, height: 844 }); await page.getByRole('button', { name: 'Menu' }).click(); await expect(page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'Back to the website' })).toHaveAttribute('href', main);
});
