import { test, expect, open } from '../fixtures.mjs';
import { API } from '../env.mjs';

test('mail HTML cannot run script in the app', async ({ page }) => {
  await open(page, '/inbox');
  await page.locator('.email-row', { hasText: 'XSS probe' }).click();
  await expect(page).toHaveURL(/\/mail\/\d+$/);
  await page.waitForTimeout(1500);
  // The probe's onerror handler sets this if mail HTML ever runs in the app's window.
  expect(await page.evaluate(() => window.__XSS_FIRED ?? null)).toBeNull();
  await expect(page.locator('.mail-content iframe')).toBeVisible();
  const frame = page.frameLocator('.mail-content iframe');
  await expect(frame.locator('body')).toContainText('Hello');
});

test('remote images stay blocked until the reader allows them', async ({ page }) => {
  const reached = [];
  page.on('requestfinished', r => { if (r.url().includes('tracker.test')) reached.push(r.url()); });
  page.on('requestfailed', r => { if (r.url().includes('tracker.test') && r.failure()?.errorText !== 'csp') reached.push(r.url()); });
  await open(page, '/inbox');
  await page.locator('.email-row', { hasText: 'Remote image probe' }).click();
  const notice = page.locator('.remote-images');
  await expect(notice).toBeVisible();
  await page.waitForTimeout(800);
  expect(reached).toEqual([]);
  await notice.getByRole('button').click();
  await expect(notice).toBeHidden();
  const link = page.frameLocator('.mail-content iframe').locator('a');
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
});

const post = async (path, body, method = 'POST') => (await fetch(`${API}${path}`, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json();

test('repeated wrong passwords are refused for a while', async ({}, testInfo) => {
  const email = `nobody-${testInfo.project.name}-${Date.now()}@example.com`;
  // An existing account: unknown names answer before the password is looked at.
  const account = 'files@example.com';
  let last;
  for (let i = 0; i < 11; i++) last = await post('/login', { email: account, password: `wrong-${email}` });
  expect(last.code).toBe(429);
});

test('a third-party account cannot be bound without having signed in with it', async () => {
  const data = await post('/oauth/bindUser', { email: 'x@example.com', oauthUserId: '1' }, 'PUT');
  expect(data.code).toBe(403);
});

test('the Telegram mail view forbids scripts from the mail', async () => {
  const response = await fetch(`${API}/telegram/getEmail/not-a-token`);
  expect(response.headers.get('content-security-policy')).toMatch(/script-src 'nonce-[0-9a-f]{32}'/);
});
