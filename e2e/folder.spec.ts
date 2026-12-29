import { expect, test } from '@playwright/test';
/** Only when the system shares the website's address: PUBLIC_URL=http://localhost:8090/bms npm run e2e */
const folder = new URL(process.env.PUBLIC_URL || 'http://x').pathname.replace(/\/$/, '');
if (folder) {
  test('every file and call stays inside the folder, so nothing touches the website', async ({ page }) => {
    const out: string[] = []; page.on('request', (r) => { const u = new URL(r.url()); if (u.protocol.startsWith('http') && !u.pathname.startsWith(folder + '/') && u.pathname !== folder) out.push(u.pathname); });
    for (const at of ['', '/', '/events', '/login', '/centres']) { await page.goto(folder + at); await expect(page.locator('h1').first()).toBeVisible(); await page.waitForTimeout(500); }
    expect(out).toEqual([]); expect(await page.evaluate(() => [...document.images].filter((i) => i.complete && !i.naturalWidth).map((i) => i.src))).toEqual([]);
  });
  test('a page asked for without the folder is sent there, and a saved copy from before the move is retired', async ({ request }) => {
    const r = await request.get('/events?county=Kilifi', { maxRedirects: 0 }); expect(r.status()).toBe(302); expect(r.headers().location).toBe(folder + '/events?county=Kilifi');
    expect((await request.get('http://localhost:8090//example.org/x', { maxRedirects: 0 })).headers().location ?? '').not.toMatch(/^(https?:)?\/\//);
    expect(await (await request.get('/sw.js')).text()).toContain('unregister'); expect(await (await request.get(folder + '/sw.js')).text()).toContain('precache'); expect((await request.get('/healthz')).ok()).toBe(true);
  });
  test('links that are printed or shared carry the folder', async ({ browser }) => {
    const c = await browser.newContext({ storageState: 'e2e/.auth/admin.json' }), p = await c.newPage(), live = (await (await p.request.get(folder + '/api/v1/drives')).json()).find((e: any) => e.status === 'ACTIVE');
    await p.goto(`${folder}/poster/${live.event_id}`); await expect(p.getByText(`localhost:8090${folder}/at`)).toBeVisible(); await c.close();
  });
}
