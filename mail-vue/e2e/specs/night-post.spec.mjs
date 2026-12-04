import { test, expect, open, isPhone, BASE } from '../fixtures.mjs';

test('Night Post keeps login available and fits the viewport', async ({ context }) => {
  const page = await context.newPage();
  await page.goto(BASE + '/login');
  const auth = page.locator('#login-box.night-post-auth');
  await expect(auth).toBeVisible();
  await expect(auth.locator('.container .el-button--primary').first()).toBeVisible();
  await expect(auth).toHaveCSS('border-top-width', '6px');
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('Night Post skins the workspaces without hiding mail, files or conversations', async ({ page }, testInfo) => {
  await open(page, '/mail-chat');
  const shell = page.locator('.layout.night-post');
  const nav = shell.locator(isPhone(testInfo) ? '.site-tabbar' : '.site-rail');
  await expect(nav).toHaveCSS('background-color', 'rgb(29, 27, 38)');
  await expect(shell.locator('#conversation-sidebar')).toBeVisible();
  if (!isPhone(testInfo)) {
    await expect(shell.locator('#conversation-sidebar')).toHaveCSS('border-top-left-radius', '24px');
  }
  await nav.locator('[data-nav="mail"]').click();
  await expect(page).toHaveURL(/\/inbox$/);
  await expect(nav.locator('[data-nav="mail"]')).toHaveAttribute('aria-current', 'page');
  await nav.locator('[data-nav="files"]').click();
  await expect(page.locator('.files-page')).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await nav.locator('[data-nav="me"]').click();
  await page.locator('[data-me="theme"]').click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await expect(nav).toHaveCSS('background-color', 'rgb(11, 10, 15)');
});
