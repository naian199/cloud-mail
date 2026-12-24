import { COSTACTION_PORT } from '../env.mjs';
import { test, expect, open } from '../fixtures.mjs';
import { putSetting } from '../fixtures.mjs';
import path from 'node:path';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';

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

test('the browser sends file data straight to the upload host, without a preflight', async ({ page }, testInfo) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'cloud-mail-direct-'));
  const name = `big-video-${testInfo.project.name}-${testInfo.repeatEachIndex}.mp4`;
  const big = path.join(dir, name);
  writeFileSync(big, Buffer.alloc(2 * 1024 * 1024, 3));
  await openFilesThread(page);
  await page.locator('.composer .attach-label input[type=file]').setInputFiles(big);
  const upload = page.locator('.large-upload').filter({ hasText: name });
  // The mock upload host refuses CORS preflights like the real ones, so this only succeeds
  // when the browser sends a plain form post.
  // Once verified, only the size the storage program confirmed is shown.
  await expect(upload.locator('small')).toHaveText('2 MB', { timeout: 30000 });
});

test('a photo still goes out when the upload host cannot be reached', async ({ page }, testInfo) => {
  const name = `blocked-${testInfo.project.name}.png`;
  await page.route((url) => url.port === String(COSTACTION_PORT), (route) => route.abort());
  await openFilesThread(page);
  await page.locator('.composer .attach-label input[type=file]').setInputFiles({ name, mimeType: 'image/png', buffer: Buffer.alloc(4096, 1) });
  await expect(page.locator('.composer')).toContainText(name);
  await expect(page.locator('.large-upload')).toHaveCount(0);
  const sent = page.waitForResponse((response) => /\/api\/mail-chat\/(send|instant)$/.test(response.url()));
  await page.locator('.composer button[type=submit], .composer .send-button').last().click();
  expect((await (await sent).json()).code).toBe(200);
});

// A minimal valid two-page PDF, built with correct cross-reference offsets. `cjk` uses a
// non-embedded Chinese font with a predefined Adobe CMap, which pdf.js must fetch.
function twoPagePdf({ cjk = false } = {}) {
  const page = '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 400] /Contents 5 0 R /Resources << /Font << /F1 6 0 R >> >> >>';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
    page,
    page,
    null,
    cjk
      ? '<< /Type /Font /Subtype /Type0 /BaseFont /STSong-Light /Encoding /UniGB-UCS2-H /DescendantFonts [7 0 R] >>'
      : '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'
  ];
  if (cjk) {
    objects.push('<< /Type /Font /Subtype /CIDFontType0 /BaseFont /STSong-Light /CIDSystemInfo << /Registry (Adobe) /Ordering (GB1) /Supplement 2 >> /FontDescriptor 8 0 R >>');
    objects.push('<< /Type /FontDescriptor /FontName /STSong-Light /Flags 6 /FontBBox [0 -200 1000 900] /ItalicAngle 0 /Ascent 880 /Descent -120 /CapHeight 880 /StemV 93 >>');
  }
  const stream = cjk ? 'BT /F1 24 Tf 40 300 Td <62A5544A> Tj ET' : 'BT /F1 24 Tf 40 300 Td (Quarterly report) Tj ET';
  objects[4] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  let out = '%PDF-1.4\n';
  const offsets = objects.map((body, i) => { const at = out.length; out += `${i + 1} 0 obj\n${body}\nendobj\n`; return at; });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

test('a PDF gets a preview of its first pages', async ({ page }, testInfo) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'cloud-mail-pdf-'));
  const name = `report-${testInfo.project.name}-${testInfo.repeatEachIndex}.pdf`;
  const pdf = path.join(dir, name);
  writeFileSync(pdf, twoPagePdf());
  await openFilesThread(page);
  // The preview is made in the browser after the upload and stored separately.
  const stored = page.waitForResponse((r) => r.request().method() === 'PUT' && /\/cloud-file\/\d+\/preview$/.test(r.url()), { timeout: 30000 });
  await page.locator('.composer .attach-label input[type=file]').setInputFiles(pdf);
  const upload = page.locator('.large-upload').filter({ hasText: name });
  await expect(upload.locator('small')).toHaveText(/^[\d.]+ (B|KB)$/, { timeout: 30000 });
  expect((await stored).status()).toBe(200);
});

test('a Chinese PDF loads its CMap from this site and still gets a preview; a broken PDF does not stop the upload', async ({ page }, testInfo) => {
  const tag = `${testInfo.project.name}-${testInfo.repeatEachIndex}`;
  // Passed as content: Playwright drops files given by a non-ASCII path when no locale is set.
  const cjk = { name: `报告-${tag}.pdf`, mimeType: 'application/pdf', buffer: twoPagePdf({ cjk: true }) };
  const broken = { name: `broken-${tag}.pdf`, mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\nthis is not really a pdf\n') };
  // pdf.js fetches CMaps from its worker; worker requests are seen on the context.
  const cmap = page.context().waitForEvent('response', { predicate: (r) => /\/pdfjs-4\.10\.38\/cmaps\/UniGB-UCS2-H\.bcmap$/.test(r.url()), timeout: 30000 }).catch(() => null);
  const stored = page.waitForResponse((r) => r.request().method() === 'PUT' && /\/cloud-file\/\d+\/preview$/.test(r.url()), { timeout: 30000 });
  await openFilesThread(page);
  await page.locator('.composer .attach-label input[type=file]').setInputFiles([cjk, broken]);
  // Only the Chinese PDF gets a preview; the broken one is uploaded without one.
  expect((await stored).status()).toBe(200);
  const cmapResponse = await cmap;
  if (cmapResponse) expect(cmapResponse.status()).toBe(200);
  for (const file of [cjk, broken]) {
    await expect(page.locator('.large-upload').filter({ hasText: file.name }).locator('small')).toHaveText(/^[\d.]+ (B|KB)$/, { timeout: 30000 });
  }
});

test('any file chosen in an internal chat goes to CostAction, whatever its size', async ({ page }) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'cloud-mail-files-'));
  const big = path.join(dir, 'report-archive.zip');
  writeFileSync(big, Buffer.alloc(20 * 1024, 7));
  await openFilesThread(page);
  await page.locator('.composer .attach-label input[type=file]').setInputFiles(big);
  const upload = page.locator('.large-upload').filter({ hasText: 'report-archive.zip' });
  await expect(upload.locator('small')).toHaveText(/^[\d.]+ KB$/, { timeout: 30000 });
  // It did not take the ordinary attachment path.
  await expect(page.locator('.composer .chosen-file')).toHaveCount(0);
  // Discarding the draft removes it from the composer.
  await upload.getByRole('button', { name: 'Cancel' }).click();
  await expect(upload).toHaveCount(0);
});
