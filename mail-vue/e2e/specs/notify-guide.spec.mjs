import { test, expect, open } from '../fixtures.mjs';

test.use({ storageState: { cookies: [], origins: [] } });

test('walks through the notification steps and can be put off', async ({ page }) => {
  await open(page, '/inbox');
  const guide = page.locator('.notify-guide');
  await expect(guide).toBeVisible();
  await expect(guide.locator('.guide-skip')).toHaveCount(0);
  await guide.locator('.guide-next').click();
  await guide.locator('.guide-skip').click();
  await expect(guide).toBeHidden();
  await page.reload();
  await expect(page.locator('.email-container')).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(guide).toBeHidden();
});
