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

// "Open chat" on a registered address goes straight to that conversation; only an outside
// address falls back to the new-mail dialog.
test('open chat from search opens the conversation', async ({ page }) => {
  await open(page, '/mail-chat');
  const box = page.locator('.universal-search .search input').first();
  await box.click();
  await box.fill('palmer@example.com');
  await page.locator('.omni-results .omni-row', { hasText: 'palmer@example.com' }).last().click();
  await expect(page.locator('main.thread')).toBeVisible();
  await expect(page.locator('.el-dialog').filter({ hasText: 'owner@example.com' })).toBeHidden();
  await expect(page.locator('.composer textarea')).toBeVisible();
});

test('open chat with an outside address offers the new-mail dialog', async ({ page }) => {
  await open(page, '/mail-chat');
  const box = page.locator('.universal-search .search input').first();
  await box.click();
  await box.fill('someone@outside.test');
  await page.locator('.omni-results .omni-row', { hasText: 'someone@outside.test' }).last().click();
  const dialog = page.locator('.el-dialog form');
  await expect(dialog).toBeVisible();
  // The attach button sits under the message box, not above the sender.
  const attach = await dialog.locator('.attach-label').boundingBox(), text = await dialog.locator('textarea').boundingBox();
  expect(attach.y).toBeGreaterThan(text.y);
});
