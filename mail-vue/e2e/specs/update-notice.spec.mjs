import { test, expect, open, BASE } from '../fixtures.mjs';

test('an open window says when a new version has been deployed', async ({ page }) => {
  await open(page, '/inbox');
  await expect(page.locator('.update-notice')).toHaveCount(0);
  // From now on the site serves a page with another entry script.
  await page.route(`${BASE}/`, (route) => route.fulfill({ contentType: 'text/html', body: '<script type="module" src="/assets/index-newbuild.js"></script>' }));
  await page.evaluate(() => { const now = Date.now(); Date.now = () => now + 120000; window.dispatchEvent(new Event('focus')); });
  const notice = page.locator('.update-notice');
  await expect(notice).toBeVisible();
  // It cannot be dismissed; the only way on is to update.
  await page.keyboard.press('Escape');
  await page.mouse.click(5, 5);
  await expect(notice).toBeVisible();
  await expect(notice.locator('button')).toHaveCount(1);
  await page.unroute(`${BASE}/`);
  await notice.locator('button').click();
  await expect(notice).toBeHidden({ timeout: 15000 });
});
