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

test('a large photo is made smaller before it is sent in an on-site chat', async ({ page }, testInfo) => {
  const name = `photo-${testInfo.project.name}.jpg`;
  await openFilesThread(page);
  // A 3000 x 2000 noisy JPEG, the kind of size a phone camera produces.
  const original = Buffer.from(await page.evaluate(async () => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 3000, height: 2000 });
    const context = canvas.getContext('2d');
    for (let x = 0; x < 3000; x += 10) for (let y = 0; y < 2000; y += 10) {
      context.fillStyle = `hsl(${(x * 7 + y * 13) % 360} 80% ${30 + (x * y) % 40}%)`;
      context.fillRect(x, y, 10, 10);
    }
    return canvas.toDataURL('image/jpeg', 1).split(',')[1];
  }), 'base64');
  expect(original.length).toBeGreaterThan(300 * 1024);
  await page.locator('.composer .attach-label input[type=file]').setInputFiles({ name, mimeType: 'image/jpeg', buffer: original });
  await expect(page.locator('.composer .chosen-file')).toContainText(name);
  const request = page.waitForRequest((r) => /\/api\/mail-chat\/(send|instant)$/.test(r.url()));
  await page.locator('.composer button[type=submit]').click();
  const sent = (await request).postDataJSON().attachments[0];
  expect(Buffer.from(sent.content, 'base64').length).toBeLessThan(original.length / 2);
  const picture = page.locator(`.thread img[alt="${name}"]`).last();
  await expect(picture).toBeVisible();
  await expect.poll(() => picture.evaluate((img) => Math.max(img.naturalWidth, img.naturalHeight))).toBe(2048);
});

test('typing vvdebug shows the screen sizes without sending it, and again hides them', async ({ page }) => {
  await openFilesThread(page);
  const input = page.locator('.composer textarea');
  await input.fill('vvdebug');
  await expect(page.locator('#viewport-debug')).toContainText('visual ');
  await expect(input).toHaveValue('');
  await input.fill('vvdebug');
  await expect(page.locator('#viewport-debug')).toHaveCount(0);
});
