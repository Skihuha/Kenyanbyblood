import { type Page, expect, test } from '@playwright/test';
/** Mkenya in 3D: she arrives, moves, changes what she does, and there is a picture of her where 3D cannot run. */
test.use({ launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] } });
const her = (p: Page) => p.locator('[data-mkenya]'), SHOTS = process.env.SHOTS;
const differ = async (p: Page, wait: number) => { const c = her(p).locator('canvas'), a = await c.screenshot(); await p.waitForTimeout(wait); return !a.equals(await c.screenshot()); };
for (const [name, width, height, file] of [['a laptop', 1440, 900, 'mkenya.bin'], ['a phone', 390, 844, 'mkenya-lite.bin'], ['a small phone', 320, 700, 'mkenya-lite.bin']] as const) test(`she loads and moves on ${name}`, async ({ page }) => {
  test.setTimeout(90_000); const bad: string[] = [], got: string[] = []; page.on('pageerror', (e) => bad.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/401/.test(m.text())) bad.push(m.text()); }); page.on('response', (r) => { if (/mkenya\S*\.bin/.test(r.url())) got.push(r.url().split('/').at(-1)!); });
  await page.setViewportSize({ width, height }); await page.goto('/mkenya'); await expect(her(page)).toHaveAttribute('data-mkenya', 'ready', { timeout: 45_000 }); expect(got).toEqual([file]);
  await page.getByRole('button', { name: 'Celebrate', exact: true }).click(); await expect(her(page)).toHaveAttribute('data-clip', 'Celebrating'); await her(page).scrollIntoViewIfNeeded(); expect(await differ(page, 900), 'she moves').toBe(true);
  if (SHOTS) for (const [b, w] of [['Celebrate', 1200], ['Point', 2600], ['Closer', 800], ['Her face', 800]] as const) { await page.getByRole('button', { name: b, exact: true }).click(); await page.waitForTimeout(w); await page.screenshot({ path: `${SHOTS}/mk-${width}-${b.replace(' ', '')}.png` }); }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1); expect(bad).toEqual([]);
});
test('she waves once, then stands', async ({ page }) => { test.setTimeout(90_000); await page.goto('/mkenya'); await expect(her(page)).toHaveAttribute('data-clip', 'Wave'); await expect(her(page)).toHaveAttribute('data-clip', 'Idle', { timeout: 60_000 }); await expect(page.getByRole('button', { name: 'Stand', exact: true })).toHaveAttribute('aria-pressed', 'true'); });
test('she stands still for anyone who asked for less motion', async ({ page }) => { test.setTimeout(90_000); await page.emulateMedia({ reducedMotion: 'reduce' }); await page.goto('/mkenya'); await expect(her(page)).toHaveAttribute('data-mkenya', 'ready', { timeout: 45_000 }); await page.waitForTimeout(800); expect(await differ(page, 900)).toBe(false); });
test('a slow computer gets the light version by itself, and she keeps moving', async ({ page }) => {
  test.setTimeout(90_000); const got: string[] = []; page.on('response', (r) => { if (/mkenya\S*\.bin/.test(r.url())) got.push(r.url().split('/').at(-1)!); });
  await page.setViewportSize({ width: 1440, height: 900 }); await page.goto('/mkenya'); await expect(her(page)).toHaveAttribute('data-mkenya', 'ready', { timeout: 45_000 }); const c = await page.context().newCDPSession(page); await c.send('Emulation.setCPUThrottlingRate', { rate: 20 });
  await expect.poll(() => got, { timeout: 40_000 }).toEqual(['mkenya.bin', 'mkenya-lite.bin']); await c.send('Emulation.setCPUThrottlingRate', { rate: 1 }); await expect(her(page)).toHaveAttribute('data-mkenya', 'ready'); await page.waitForTimeout(2500); expect(await differ(page, 900)).toBe(true);
});
test('without WebGL, or when the file cannot be fetched, her picture is shown with a note', async ({ page, context }) => {
  await context.route('**/mkenya*.bin', (r) => r.abort()); await page.goto('/mkenya'); await expect(her(page)).toHaveAttribute('data-mkenya', 'picture', { timeout: 30_000 }); await expect(her(page).locator('img')).toBeVisible(); await expect(page.getByText('This device can only show her picture.')).toBeVisible();
  const p = await context.newPage(); await p.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext as (...a: unknown[]) => unknown; (HTMLCanvasElement.prototype as { getContext: unknown }).getContext = function (this: HTMLCanvasElement, k: string, ...a: unknown[]) { return /webgl/.test(k) ? null : g.call(this, k, ...a); }; }); const got: string[] = []; p.on('request', (r) => { if (/mkenya\S*\.bin|scene-/.test(r.url())) got.push(r.url()); });
  await p.goto('/mkenya'); await expect(her(p)).toHaveAttribute('data-mkenya', 'picture'); await expect(her(p).locator('img')).toBeVisible(); expect(got, 'nothing heavy is fetched').toEqual([]);
});
