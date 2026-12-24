import { test, expect, open, isPhone } from '../fixtures.mjs';
import { putSetting } from '../fixtures.mjs';

// These tests cover this site's own attachment path, so CostAction storage is off here
// (with it on, every file chosen in an internal chat goes there; see files.spec.mjs).
test.beforeAll(() => putSetting({ costactionStatus: 1 }));
import path from 'node:path';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';

const dir = mkdtempSync(path.join(tmpdir(), 'cloud-mail-e2e-'));
const file = (name) => { const p = path.join(dir, name); writeFileSync(p, `content of ${name}`); return p; };

async function openThread(page) {
  await open(page, '/mail-chat');
  await page.locator('.contact:has(.peers[title*="palmer"])').first().click();
  await expect(page.locator('.thread')).toBeVisible();
  await expect(page.locator('.bubble').first()).toBeVisible();
}

// The sticker library lives on the account, so every test starts from an empty one.
async function resetStickers(page) {
  await page.evaluate(async () => {
    const headers = { Authorization: localStorage.getItem('token') || '', 'Content-Type': 'application/json' };
    const library = (await (await fetch('/api/mail-chat/stickers/library', { headers })).json()).data;
    for (const item of library.favorites || []) await fetch(`/api/mail-chat/stickers/favorites/${item.id}`, { method: 'DELETE', headers });
    await fetch('/api/mail-chat/stickers/library', { method: 'PUT', headers, body: JSON.stringify({}) });
    for (const key of ['recent-emoji', 'recent-stickers', 'sticker-packs', 'sticker-favorites']) localStorage.removeItem(`cloud-mail:${key}`);
  });
}

test('message menu opens by right click or long press', async ({ page }, testInfo) => {
  await openThread(page);
  const bubble = page.locator('.bubble').first();
  if (isPhone(testInfo)) {
    await bubble.evaluate(el => {
      const r = el.getBoundingClientRect(), x = r.left + 20, y = r.top + r.height / 2;
      const t = new Touch({ identifier: 1, target: el, clientX: x, clientY: y });
      el.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [t], changedTouches: [t] }));
    });
  } else {
    await bubble.click({ button: 'right' });
  }
  await expect(page.locator('.mail-message-menu:visible')).toContainText('Copy text');
});

test('attachments: choose, remove, paste, drop and the file limit', async ({ page }) => {
  await openThread(page);
  const chosen = page.locator('.composer .chosen-file');
  await page.locator('.composer .attach-label input[type=file]').setInputFiles([file('a.txt'), file('b.txt')]);
  await expect(chosen).toHaveCount(2);
  await chosen.first().locator('button').evaluate(b => b.click());
  await expect(chosen).toHaveCount(1);
  await page.evaluate(() => {
    const dt = new DataTransfer(); dt.items.add(new File(['x'], 'pasted.txt', { type: 'text/plain' }));
    document.querySelector('.mail-chat').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  await expect(chosen).toHaveCount(2);
  await page.evaluate(() => {
    const dt = new DataTransfer(); dt.items.add(new File(['y'], 'dropped.txt', { type: 'text/plain' })); window.__dt = dt;
    document.querySelector('.mail-chat').dispatchEvent(new DragEvent('dragenter', { dataTransfer: dt, bubbles: true, cancelable: true }));
  });
  await expect(page.locator('.file-drop-overlay')).toBeVisible();
  await page.evaluate(() => document.querySelector('.mail-chat').dispatchEvent(new DragEvent('drop', { dataTransfer: window.__dt, bubbles: true, cancelable: true })));
  await expect(page.locator('.file-drop-overlay')).toBeHidden();
  await expect(chosen).toHaveCount(3);
  await page.locator('.composer .attach-label input[type=file]').setInputFiles(Array.from({ length: 9 }, (_, i) => file(`n${i}.txt`)));
  await expect(page.locator('.el-message').last()).toContainText('Up to 10 files');
  await expect(chosen).toHaveCount(3);
});

test('sending posts the draft and files; a failed send keeps them', async ({ page }) => {
  await openThread(page);
  let payload = null;
  // Never deliver from tests: answer the request with an error instead.
  await page.route(/\/mail-chat\/(send|instant)/, async r => { payload = r.request().postDataJSON(); await r.fulfill({ contentType: 'application/json', body: JSON.stringify({ code: 500, message: 'blocked in test' }) }); });
  await page.locator('.composer .attach-label input[type=file]').setInputFiles([file('report.txt')]);
  await expect(page.locator('.composer .chosen-file')).toHaveCount(1);
  await page.locator('.composer textarea').fill('E2E message');
  await page.locator('.composer button[type=submit]').click();
  await expect.poll(() => payload).not.toBeNull();
  expect(payload).toMatchObject({ recipients: ['palmer@example.com'], text: 'E2E message' });
  expect(payload.attachments.map(a => a.filename)).toEqual(['report.txt']);
  // The failed message stays in the thread and can be taken back into the composer.
  await expect(page.locator('.outbox-message.failed')).toContainText('E2E message');
  await expect(page.locator('.composer textarea')).toHaveValue('');
  await page.locator('.outbox-message button:has-text("Edit")').click();
  await expect(page.locator('.composer textarea')).toHaveValue('E2E message');
  await expect(page.locator('.composer .chosen-file')).toHaveCount(1);
  const first = payload.clientId;
  await page.locator('.composer button[type=submit]').click();
  await expect(page.locator('.outbox-message.failed')).toHaveCount(1);
  // Unchanged, it keeps its request ID so the server cannot store it twice.
  expect(payload.clientId).toBe(first);
});

test('messages appear at once, go out in order and can be retried', async ({ page }) => {
  await openThread(page);
  const sent = [];
  let release, fail = true;
  const gate = new Promise((resolve) => { release = resolve; });
  await page.route(/\/mail-chat\/(send|instant)/, async (route) => {
    sent.push(route.request().postDataJSON());
    await gate;
    if (fail) return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ code: 500, message: 'blocked in test' }) });
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ code: 200, data: { emailId: 0, conversationKey: 'none' } }) });
  });
  const input = page.locator('.composer textarea');
  for (const text of ['first fast', 'second fast']) {
    await input.fill(text);
    await page.locator('.composer button[type=submit]').click();
    await expect(input).toHaveValue('');
  }
  await expect(page.locator('.outbox-message')).toContainText(['first fast', 'second fast']);
  expect(sent.map((p) => p.text)).toEqual(['first fast']);
  release();
  await expect(page.locator('.outbox-message.failed')).toContainText('first fast');
  await expect(page.locator('.outbox-message').nth(1)).toContainText('Waiting to send');
  fail = false;
  await page.locator('.outbox-message button:has-text("Retry")').click();
  await expect.poll(() => sent.map((p) => p.text)).toEqual(['first fast', 'first fast', 'second fast']);
  expect(sent[1].clientId).toBe(sent[0].clientId);
});

test('contacts drawer opens from ?contacts=1', async ({ page }) => {
  await open(page, '/mail-chat?contacts=1');
  await expect(page.locator('.el-drawer:visible .friend-request input')).toBeVisible();
});

test('sticker panel: built-in pack is ready to use, a picked sticker sends at once, import tools sit behind "+", recent fills in', async ({ page }) => {
  await openThread(page);
  await resetStickers(page);
  await page.reload();
  await expect(page.locator('.thread')).toBeVisible();
  await page.locator('.composer textarea').fill('draft stays');
  await page.locator('.sticker-trigger:visible').first().click();
  const picker = page.locator('.sticker-picker');
  await expect(picker.locator('[data-source="emoji"]')).toHaveAttribute('aria-selected', 'true');
  await expect(picker.locator('[data-source="recent"]')).toHaveCount(0);
  await expect(picker.locator('.sticker-import')).toHaveCount(0);
  await picker.locator('[data-source="@noto"]').click();
  await expect(picker.locator('.sticker-grid button')).toHaveCount(29);
  await expect(picker.locator('.sticker-grid .sticker-animation svg').first()).toBeVisible();
  await expect(picker.locator('.sticker-credit')).toHaveAttribute('href', /noto-emoji-animation/);
  await picker.locator('[data-source="manage"]').click();
  await expect(picker.locator('.sticker-import .el-input input')).toBeVisible();
  await picker.locator('[data-source="@noto"]').click();
  // Picking a sticker sends it straight away, as a sticker message; the draft is left alone.
  const before = await page.locator('.bubble .sticker-media').count();
  await picker.locator('.sticker-grid button').first().click();
  await expect(page.locator('.bubble .sticker-media')).toHaveCount(before + 1);
  await expect(page.locator('.composer .chosen-file')).toHaveCount(0);
  await expect(page.locator('.composer textarea')).toHaveValue('draft stays');
  await page.locator('.sticker-trigger:visible').first().click();
  await expect(picker.locator('[data-source="recent"]')).toBeVisible();
  await picker.locator('[data-source="recent"]').click();
  await expect(picker.locator('.sticker-grid button')).toHaveCount(1);
});

test('stickers: a sticker from the chat can be added to favourites, and the library follows the account', async ({ page }) => {
  await openThread(page);
  await resetStickers(page);
  await page.reload();
  await expect(page.locator('.thread')).toBeVisible();
  const picker = page.locator('.sticker-picker');
  await page.locator('.sticker-trigger:visible').first().click();
  await picker.locator('[data-source="@favorites"]').click();
  await expect(picker.locator('.favorite-item')).toHaveCount(0);
  await expect(picker.locator('.sticker-hint')).toBeVisible();
  await picker.locator('[data-source="@noto"]').click();
  const before = await page.locator('.bubble .sticker-media').count();
  // The library is saved shortly after the pick; reloading before that would lose "recent".
  const saved = page.waitForResponse(r => r.url().includes('/stickers/library') && r.request().method() === 'PUT');
  await picker.locator('.sticker-grid button').nth(3).click();
  await expect(page.locator('.bubble .sticker-media')).toHaveCount(before + 1);
  await saved;

  // Right-click the sticker that was just sent: "Add to stickers".
  const bubble = page.locator('.bubble:has(.sticker-media)').last();
  await bubble.click({ button: 'right' });
  await page.locator('.mail-message-menu:visible button:has-text("Add to stickers")').click();
  await expect(page.locator('.el-message--success')).toContainText('Added to sticker favorites');

  // A fresh browser (nothing in localStorage) still sees the favourite and the recent sticker.
  await page.evaluate(() => { for (const key of Object.keys(localStorage)) if (key.startsWith('cloud-mail:') && key !== 'cloud-mail:notify-guide-skip') localStorage.removeItem(key); });
  await page.reload();
  await expect(page.locator('.thread')).toBeVisible();
  await page.locator('.sticker-trigger:visible').first().click();
  await expect(picker.locator('[data-source="recent"]')).toBeVisible();
  await picker.locator('[data-source="@favorites"]').click();
  await expect(picker.locator('.favorite-item')).toHaveCount(1);
  await expect(picker.locator('.favorite-item .sticker-animation svg')).toBeVisible();
  // Sending a favourite works like any sticker.
  const count = await page.locator('.bubble .sticker-media').count();
  await picker.locator('.favorite-item button').first().click();
  await expect(page.locator('.bubble .sticker-media')).toHaveCount(count + 1);
  // Remove it again.
  await page.locator('.sticker-trigger:visible').first().click();
  await picker.locator('[data-source="@favorites"]').click();
  await picker.locator('.favorites-edit').click();
  await picker.locator('.favorite-remove').click();
  await expect(picker.locator('.favorite-item')).toHaveCount(0);
});

test('a message that lost the connection is sent again by itself', async ({ page }, testInfo) => {
  const text = `auto resend ${testInfo.project.name} ${Date.now()}`;
  let attempts = 0;
  await page.route(/\/api\/mail-chat\/(send|instant)$/, (route) => (attempts++ ? route.continue() : route.abort()));
  await open(page, '/mail-chat');
  await page.getByText('palmer', { exact: false }).first().click();
  await page.locator('.composer textarea').fill(text);
  await page.locator('.composer button[type=submit], .composer .send-button').last().click();
  await expect(page.locator('.outbox-message.failed')).toContainText(text);
  await expect(page.locator('.outbox-message')).toHaveCount(0, { timeout: 20000 });
  await expect(page.locator('.thread')).toContainText(text);
  expect(attempts).toBe(2);
});

test('a slow conversation list does not hold back the next message or the thread', async ({ page }, testInfo) => {
  const tag = `${testInfo.project.name} ${Date.now()}`;
  await open(page, '/mail-chat');
  await page.getByText('palmer', { exact: false }).first().click();
  await expect(page.locator('.composer textarea')).toBeVisible();
  await page.route(/\/api\/mail-chat\/conversations/, async (route) => { await new Promise((r) => setTimeout(r, 15000)); await route.continue().catch(() => {}); });
  const sends = [];
  page.on('request', (request) => { if (/\/api\/mail-chat\/(send|instant)$/.test(request.url())) sends.push(Date.now()); });
  for (const text of [`one ${tag}`, `two ${tag}`]) {
    await page.locator('.composer textarea').fill(text);
    await page.locator('.composer button[type=submit], .composer .send-button').last().click();
  }
  await expect.poll(() => sends.length, { timeout: 6000 }).toBe(2);
  await expect(page.locator('.thread article:not(.outbox-message)', { hasText: `two ${tag}` })).toBeVisible({ timeout: 8000 });
});
