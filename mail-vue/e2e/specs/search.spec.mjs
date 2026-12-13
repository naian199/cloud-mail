import { test, expect, open } from '../fixtures.mjs';

// The chat search opens its results under the box, filling the conversation column, and the
// text field shows a single focus ring.
for (const path of ['/mail-chat', '/rooms?kind=group']) {
  test(`search results are visible on ${path}`, async ({ page }) => {
    await open(page, path);
    const box = page.locator('.universal-search .search input').first();
    await box.click();
    await box.fill('nobody10@example.com');
    const panel = page.locator('.omni-results');
    await expect(panel.locator('.omni-row', { hasText: 'nobody10@example.com' })).toBeVisible();
    expect((await panel.boundingBox()).height).toBeGreaterThan(150);
    // Element Plus draws the focus ring on the wrapper; the inner field has no second outline.
    expect(await box.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('none');
  });
}
