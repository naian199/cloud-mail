import { test, expect, open } from '../fixtures.mjs';

test('the administrator messages a user from the user list and carries the official badge', async ({ page, api }) => {
  const me = await api.get('/my/loginUserInfo');
  await open(page, '/all-users');
  await expect(page.locator('.official-badge').first()).toContainText('官方管理员');
  await expect(page.locator('.row-message')).not.toHaveCount(0);
  await page.locator('tr, .user-card', { hasText: 'palmer@example.com' }).first().locator('.row-message').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.locator('input[type=text]').first()).toHaveValue('palmer@example.com');
  expect(me.email).toBe('owner@example.com');
});
