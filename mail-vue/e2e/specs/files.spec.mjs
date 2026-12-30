import { test, expect, open } from '../fixtures.mjs';
import { putSetting } from '../fixtures.mjs';

// Large attachments in chats, against the local CostAction mock (see server.mjs).
// Official download pages are intercepted so nothing leaves the machine.
test.beforeAll(() => putSetting({ costactionStatus: 0 }));

const blockOfficial = (page) => page.context().route(/https:\/\/turbobit\.net\/.*/, (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<title>official page</title>' }));

async function openFilesThread(page) {
  await open(page, '/mail-chat');
  await page.locator('.contact:has(.peers[title*="files@"])').first().click();
  await expect(page.locator('.thread')).toBeVisible();
}

test('the chat card shows the preview and opens the official download page', async ({ page }) => {
  await blockOfficial(page);
  await openFilesThread(page);
  const card = page.locator('.large-file').filter({ hasText: 'holiday-photo.jpg' });
  await expect(card).toBeVisible();
  await expect(card.locator('.large-file-thumb img')).toBeVisible();
  const [popup] = await Promise.all([page.waitForEvent('popup'), card.getByRole('button', { name: 'Download' }).click()]);
  await popup.waitForURL(/turbobit\.net\/e2efile\d+\/holiday-photo\.jpg\.html/);
  await popup.close();
});

test('a file chosen in an internal chat is an ordinary attachment, not a cloud upload', async ({ page }, testInfo) => {
  const name = `ordinary-${testInfo.project.name}.png`;
  const cloud = [];
  page.on('request', (request) => { if (/\/api\/large-att\//.test(request.url())) cloud.push(request.url()); });
  await openFilesThread(page);
  await page.locator('.composer .attach-label input[type=file]').setInputFiles({ name, mimeType: 'image/png', buffer: Buffer.alloc(4096, 1) });
  await expect(page.locator('.composer .chosen-file')).toContainText(name);
  const sent = page.waitForResponse((response) => /\/api\/mail-chat\/(send|instant)$/.test(response.url()));
  await page.locator('.composer button[type=submit]').click();
  expect((await (await sent).json()).code).toBe(200);
  expect(cloud).toEqual([]);
});

test('a picture already seen is shown from this device, not downloaded again', async ({ page }, testInfo) => {
  const name = `cached-${testInfo.project.name}-${Date.now()}.png`;
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpEKwAAAABJRU5ErkJggg==', 'base64');
  const downloads = [];
  page.on('request', (request) => { if (/\/api\/mail-chat\/attachment\/\d+/.test(request.url())) downloads.push(request.url()); });
  await openFilesThread(page);
  await page.locator('.composer .attach-label input[type=file]').setInputFiles({ name, mimeType: 'image/png', buffer: png });
  await expect(page.locator('.composer .chosen-file')).toContainText(name);
  await page.locator('.composer button[type=submit]').click();
  const picture = page.locator(`.thread img[alt="${name}"]`);
  await expect(picture.last()).toBeVisible();
  downloads.length = 0;
  // The address keeps the open conversation.
  await page.reload();
  await expect(picture.last()).toBeVisible();
  expect(downloads).toEqual([]);
});
