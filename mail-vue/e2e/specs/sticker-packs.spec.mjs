// Own sticker packs (upload, private by default, share, add) and pull-to-refresh.
import { test, expect, open, isPhone } from '../fixtures.mjs';
import { API, PASSWORD } from '../env.mjs';

const WEBP = 'UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA';

async function signIn(email) {
  const login = await (await fetch(`${API}/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: PASSWORD }) })).json();
  return async (method, path, body) => (await fetch(`${API}${path}`, { method, headers: { Authorization: login.data.token, 'content-type': 'application/json' }, body: body && JSON.stringify(body) })).json();
}

test('an uploaded pack is private until shared, then others can add it', async () => {
  const owner = await signIn('owner@example.com'), other = await signIn('palmer@example.com');
  const mine = (await owner('POST', '/mail-chat/stickers/mine/items', { content: WEBP })).data;
  expect(mine.name).toMatch(/^own-[a-f0-9]{24}$/);
  await owner('PUT', '/mail-chat/stickers/mine', { shared: false });
  expect((await other('GET', `/mail-chat/stickers/pack?name=${mine.name}`)).code).toBe(404);
  expect((await other('GET', `/mail-chat/stickers/file?name=${mine.name}&id=${mine.stickers[0].id}`)).code).toBe(404);
  await owner('PUT', '/mail-chat/stickers/mine', { shared: true });
  expect((await other('GET', `/mail-chat/stickers/pack?name=${mine.name}`)).data).toMatchObject({ mine: false, stickers: [{ format: 'webp' }] });
  expect((await other('POST', '/mail-chat/stickers/library/packs', { name: mine.name })).data.packs).toContain(mine.name);
  expect((await other('DELETE', `/mail-chat/stickers/library/packs/${mine.name}`)).data.packs).not.toContain(mine.name);
  // Someone else's delete only ever touches their own pack.
  await other('DELETE', `/mail-chat/stickers/mine/items/${mine.stickers[0].id}`);
  expect((await owner('GET', '/mail-chat/stickers/mine')).data.stickers).toHaveLength(1);
  expect((await owner('POST', '/mail-chat/stickers/mine/items', { content: 'aGVsbG8=' })).code).toBe(415);
});

test('upload in the panel, send, and open the pack from the message', async ({ page }) => {
  await open(page, '/mail-chat');
  await page.locator('.contact').filter({ hasText: /palmer/i }).first().click();
  await page.locator('.sticker-trigger:visible').first().click();
  const picker = page.locator('.sticker-picker');
  await picker.locator('[data-source="manage"]').click();
  await picker.locator('input[type=file]').setInputFiles({ name: 'me.webp', mimeType: 'image/webp', buffer: Buffer.from(WEBP, 'base64') });
  await expect(picker.locator('.pack-share')).toBeVisible();
  await expect(page.locator('.composer .chosen-file')).toHaveCount(0);
  const share = picker.locator('.pack-share .el-switch');
  if (!(await share.getAttribute('class')).includes('is-checked')) await share.click();
  await expect(share).toHaveClass(/is-checked/);
  await picker.locator('.pack-section .sticker-grid button').first().click();
  const link = page.locator('.sticker-pack-link').last();
  await link.click();
  await expect(page.locator('.el-dialog:visible .pack-grid .sticker-media')).toHaveCount(1);
});

test('pulling the conversation list down reloads it', async ({ page }, testInfo) => {
  test.skip(!isPhone(testInfo), 'a touch gesture');
  await open(page, '/mail-chat');
  const reloaded = page.waitForRequest(/\/mail-chat\/conversations/);
  await page.evaluate(async () => {
    const target = document.querySelector('.conversations .contact');
    const fire = (type, y) => target.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true,
      touches: type === 'touchend' ? [] : [new Touch({ identifier: 1, target, clientX: 100, clientY: y })] }));
    fire('touchstart', 100); fire('touchmove', 150); fire('touchmove', 260); fire('touchend', 260);
  });
  // The reload is seen happening and then finishing.
  await expect(page.locator('.conversations .pull-dots')).toBeVisible();
  await reloaded;
  await expect(page.locator('.conversations .pull-indicator.done')).toBeVisible();
  await expect(page.locator('.conversations .pull-indicator.done')).toHaveCount(0);
});
