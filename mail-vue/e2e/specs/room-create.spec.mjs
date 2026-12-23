import { test, expect, open } from '../fixtures.mjs';

for (const kind of ['group', 'channel']) {
  test(`a ${kind} can be created from its list`, async ({ page }, testInfo) => {
    const name = `New ${kind} ${testInfo.project.name} ${Date.now()}`;
    await open(page, `/rooms?kind=${kind}`);
    await page.locator('.room-new').click();
    await page.getByRole('dialog').locator('input[type=text]').fill(name);
    await page.getByRole('dialog').locator('button[type=submit]').click();
    await expect(page.locator('.room-heading-name')).toContainText(name);
  });
}
