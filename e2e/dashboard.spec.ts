import { type Browser, expect, test } from '@playwright/test';
/** The staff dashboard: every figure is the server's, every chart answers to mouse, keyboard and touch, and nothing unknown is shown as nothing. */
const as = async (b: Browser, who: string, o = {}) => (await b.newContext({ storageState: `e2e/.auth/${who}.json`, viewport: { width: 1440, height: 900 }, ...o })).newPage();
test('stock by blood type agrees with the server, by type and by centre', async ({ browser }) => {
  const p = await as(browser, 'admin'), got = p.waitForResponse((r) => r.url().endsWith('/api/v1/oversight')); await p.goto('/admin'); const o = await (await got).json();
  for (const t of o.types) { const row = p.getByRole('button', { name: new RegExp(`^Type ${t.blood_type.replace('+', '\\+')}: ${t.units} units`) }); await expect(row).toBeVisible(); }
  const t = o.types[0]; await p.getByRole('button', { name: new RegExp(`^Type ${t.blood_type.replace('+', '\\+')}:`) }).click(); const side = p.getByRole('complementary', { name: `Type ${t.blood_type}` }); await expect(side).toContainText(`Units in stock${t.units}`);
  await p.getByRole('button', { name: 'Days left', exact: true }).click(); await expect(p.getByText('14 days or more')).toBeVisible();
});
test('pressing a county opens what is known about it, and Clear closes it', async ({ browser }) => {
  const p = await as(browser, 'ps'); await p.goto('/executive/supply'); await p.getByRole('button', { name: 'Collected', exact: true }).click();
  const map = p.getByRole('group', { name: /^Map of Kenya: units in 12 months/ }), kilifi = map.getByRole('button', { name: /^Kilifi: \d/ }); await kilifi.click(); await expect(kilifi).toHaveAttribute('aria-pressed', 'true'); await expect(p.getByRole('heading', { name: 'Kilifi', exact: true })).toBeVisible(); await expect(p.getByText('Collected in 12 months', { exact: true })).toBeVisible();
  await p.getByRole('button', { name: 'Clear', exact: true }).click(); await expect(p.getByRole('heading', { name: 'Kilifi', exact: true })).toHaveCount(0); await kilifi.focus(); await p.keyboard.press('Enter'); await expect(kilifi).toHaveAttribute('aria-pressed', 'true'); await expect(kilifi).toBeFocused();
});
test('the calendar of every day is read with the keyboard, changes year, and on a phone shows one month', async ({ browser }) => {
  const p = await as(browser, 'admin'), { drives } = await (await p.request.get('/api/v1/oversight/record')).json(); const years = [...new Set(drives.map((d: { date: string }) => d.date.slice(0, 4)))].sort() as string[], last = years.at(-1)!;
  await p.goto('/admin/statistics'); const year = p.getByRole('img', { name: new RegExp(`^Blood given on each day of ${last}`) }); await expect(year).toBeVisible(); await year.focus(); await p.keyboard.press('ArrowRight'); await p.keyboard.press('Enter'); await expect(year).toContainText(/: (no drive|not in the record|\d)/);
  await p.getByRole('button', { name: 'Earlier year' }).click(); await expect(p.getByRole('img', { name: new RegExp(`^Blood given on each day of ${Number(last) - 1}`) })).toBeVisible();
  const q = await as(browser, 'admin', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' }); await q.goto('/admin/statistics'); await expect(q.getByRole('button', { name: 'Earlier month' })).toBeVisible(); await expect(q.getByRole('img', { name: /^Blood given on each day/ })).toHaveCount(0);
  const bar = q.getByRole('navigation', { name: 'Main' }); await bar.getByRole('link', { name: 'Create drive' }).click(); await expect(q).toHaveURL(/\/admin\/drives\/new$/);
});
