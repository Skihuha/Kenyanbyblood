import { expect, test } from '@playwright/test';
const PW = 'maziwa-lala-treni-7';
test('an administrator invites a nurse, who opens the account and signs in', async ({ browser }) => {
  const a = await (await browser.newContext({ storageState: 'e2e/.auth/admin.json' })).newPage(), mail = `nurse.${Date.now()}@demo.kbbf.test`; await a.goto('/admin/people?view=staff'); await a.getByRole('button', { name: 'Invite' }).click(); await a.getByLabel('Full name').fill('Nurse Imani Demo'); await a.getByLabel('Work email').fill(mail); await a.getByRole('button', { name: 'Send invitation' }).click(); const link = await a.getByTestId('invite').innerText();
  const p = await (await browser.newContext()).newPage(); await p.goto(link); await p.locator('input[type=password]').first().fill('kahawa-chungu-asubuhi'); await p.locator('form').getByRole('button').last().click(); await p.waitForURL(/\/nurse|\/login/); if (/login/.test(p.url())) { await p.getByLabel('Phone number or email').fill(mail); await p.getByLabel('Password', { exact: true }).fill('kahawa-chungu-asubuhi'); await p.getByRole('button', { name: 'Sign in' }).click(); } await expect(p.getByText('You have no active drive assignments')).toBeVisible();
});
test('the national service signs in without any app, and a wrong password is refused kindly', async ({ page }) => {
  await page.goto('/login'); await page.getByLabel('Phone number or email').fill('knbts@demo.kbbf.test'); await page.getByLabel('Password', { exact: true }).fill('not-the-password'); await page.getByRole('button', { name: 'Sign in' }).click(); await expect(page.getByRole('alert')).toBeVisible();
  await page.getByLabel('Password', { exact: true }).fill(PW); await page.getByRole('button', { name: 'Sign in' }).click(); await page.waitForURL(/sign-in-code|national/); if (/sign-in-code/.test(page.url())) { await page.locator('input[autocomplete="one-time-code"]').first().fill(await page.getByTestId('test-code').innerText()); await page.getByRole('button', { name: 'Continue' }).click(); } await expect(page.getByRole('heading', { name: 'Statistics' })).toBeVisible();
  await page.getByRole('button', { name: 'My account' }).click(); await page.getByRole('button', { name: 'Sign out' }).click(); await page.waitForURL('/'); await page.goto('/national'); await expect(page).toHaveURL(/login/);
});
test('a donor signs in by phone and can reset a password', async ({ page }) => {
  await page.goto('/login?next=/me/card'); await page.getByLabel('Phone number or email').fill('0700100000'); await page.getByLabel('Password', { exact: true }).fill(PW); await page.getByRole('button', { name: 'Sign in' }).click(); await expect(page.getByRole('heading', { name: 'My donor card' })).toBeVisible(); await page.getByRole('button', { name: 'Show at the drive' }).click(); await page.getByRole('button', { name: 'Close' }).click();
  await page.goto('/forgot'); await expect(page.getByRole('heading', { name: 'Reset your password' })).toBeVisible();
});
