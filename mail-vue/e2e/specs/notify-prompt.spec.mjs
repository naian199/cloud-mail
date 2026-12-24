import { test, expect, open } from '../fixtures.mjs';

test('offers system notifications until put off', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(Notification, 'permission', { get: () => 'default' }));
  await open(page, '/inbox');
  const prompt = page.locator('.notify-prompt');
  await expect(prompt).toBeVisible();
  await prompt.locator('button').last().click();
  await expect(prompt).toHaveCount(0);
  await page.reload();
  await expect(page.locator('.email-container')).toBeVisible();
  await expect(prompt).toHaveCount(0);
});
