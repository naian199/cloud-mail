import { test, expect, open, isPhone } from '../fixtures.mjs';
import { API, BASE, PEER, PASSWORD } from '../env.mjs';

// The rebuilt shell (desktop rail / phone tab bar) and the
// address rules for chat, rooms and mail detail. Everything runs against the local backend.

const json = (r) => r.json();
async function token(email) {
  return (await json(await fetch(`${API}/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: PASSWORD }) }))).data.token;
}
const as = (t) => async (method, path, body) => json(await fetch(API + path, { method, headers: { Authorization: t, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }));

test.describe('redesigned site', () => {
  test.describe.configure({ timeout: 60_000 });

  test('navigation: chat, mail and me, with the right one active', async ({ page }, testInfo) => {
    await open(page, '/inbox');
    const nav = isPhone(testInfo) ? page.locator('.site-tabbar') : page.locator('.site-rail');
    await expect(nav).toBeVisible();
    await expect(nav.locator('[data-nav="mail"]')).toHaveClass(/active/);
    await expect(nav.locator('[data-nav="store"], [data-nav="files"]')).toHaveCount(0);
    await nav.locator('[data-nav="chat"]').click();
    await expect(page).toHaveURL(/\/chat$/);
    await nav.locator('[data-nav="mail"]').click();
    await expect(page).toHaveURL(/\/inbox/);
    await expect(nav.locator('[data-nav="mail"]')).toHaveAttribute('aria-current', 'page');
    // Mail is reached from the rail or tab bar only; the Me page does not repeat it.
    await nav.locator('[data-nav="me"]').click();
    await expect(page.locator('[data-me="mail"]')).toHaveCount(0);
    // Language is reached from Settings.
    await expect(page.locator('.me-page .language-picker')).toHaveCount(0);
    await nav.locator('[data-nav="mail"]').click();
    await expect(page.locator('.mail-tabs .mail-tab.active')).toBeVisible();
    // External conversations are a mail tab, not a chat segment.
    await page.locator('.mail-tabs a[href="/external-mail"]').click();
    await expect(page).toHaveURL(/\/external-mail/);
    await expect(page.locator('.conversation-categories')).toHaveCount(0);
  });

  test('a mail address opens that message in a fresh tab, and Back falls back to the list', async ({ browser, api }) => {
    const list = await api.get('/email/list?accountId=1&allReceive=0&emailId=0&timeSort=0&size=5&type=0');
    const [first, second] = list.list;
    const context = await browser.newContext({ serviceWorkers: 'block' });
    await context.addInitScript((value) => localStorage.setItem('token', value), await token('owner@example.com'));
    const a = await context.newPage(), b = await context.newPage();
    await a.goto(`${BASE}/mail/${first.emailId}`);
    await expect(a.locator('.email-title')).toHaveText(first.subject);
    await b.goto(`${BASE}/mail/${second.emailId}`);
    await expect(b.locator('.email-title')).toHaveText(second.subject);
    // Opening another message in tab B never changes tab A.
    await a.reload();
    await expect(a.locator('.email-title')).toHaveText(first.subject);
    await a.locator('.header-actions .icon').first().click();
    await expect(a).toHaveURL(/\/inbox$/);
    await a.goto(`${BASE}/mail/999999`);
    await expect(a.locator('.mail-unavailable')).toBeVisible();
    await context.close();
  });

  test('a chat link keeps the conversation in the address; refresh and Back follow it', async ({ page, api }, testInfo) => {
    const data = await api.get('/mail-chat/conversations?accountId=1');
    const [one, two] = data.conversations.filter((c) => c.category !== 'external');
    await open(page, '/inbox');
    await open(page, `/mail-chat?accountId=1&conversation=${one.key}`);
    await expect(page).toHaveURL(new RegExp(`conversation=${one.key}`));
    await page.reload();
    await expect(page).toHaveURL(new RegExp(`conversation=${one.key}`));
    await expect(page.locator('button.contact.selected')).toHaveCount(1);
    // An open conversation takes the whole workspace at every width.
    await expect(page.locator('.mail-chat .conversations')).toBeHidden();
    await expect(page.locator('.thread .back')).toBeVisible();
    // On phones Back and switching are covered elsewhere.
    if (two && !isPhone(testInfo)) {
      await page.locator('.thread .back').click();
      await expect(page).not.toHaveURL(/conversation=/);
      await page.locator(`button.contact:has-text("${two.profile?.displayName || two.peers[0].split('@')[0]}")`).first().click();
      await expect(page).not.toHaveURL(new RegExp(`conversation=${one.key}`));
      await expect(page).toHaveURL(new RegExp(`conversation=${two.key}`));
      await page.goBack();
      await expect(page).not.toHaveURL(/conversation=/);
    }
  });

  test('opening a room adds a history entry', async ({ page }, testInfo) => {
    const admin = as(await token('owner@example.com'));
    const room = (await admin('POST', '/chat/rooms', { name: `History ${testInfo.project.name}${Date.now()}`, kind: 'channel' })).data;
    await open(page, '/rooms?kind=channel');
    const before = await page.evaluate(() => history.length);
    await page.locator('.room-entry', { hasText: room.name }).click();
    await expect(page).toHaveURL(new RegExp(`room=${room.id}`));
    expect(await page.evaluate(() => history.length)).toBe(before + 1);
    await page.goBack();
    await expect(page).not.toHaveURL(/room=/);
  });

  test('a chat draft survives a visit to mail and Back', async ({ page, api }, testInfo) => {
    test.skip(isPhone(testInfo), 'the rail is a desktop control; phones hide the tab bar inside a chat');
    const chats = (await api.get('/mail-chat/conversations?accountId=1&category=internal')).conversations.filter((c) => c.category !== 'external');
    await open(page, `/mail-chat?accountId=1&conversation=${chats[0].key}`);
    const box = page.locator('.composer textarea').first();
    await box.fill('draft kept across pages');
    await page.locator('.site-rail [data-nav="mail"]').click();
    await expect(page).toHaveURL(/\/inbox/);
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`conversation=${chats[0].key}`));
    await expect(box).toHaveValue('draft kept across pages');
  });

  test('mail detail checks ownership; plain /mail is only the admin viewer', async ({ browser, api }) => {
    const list = await api.get('/email/list?accountId=1&allReceive=0&emailId=0&timeSort=0&size=1&type=0');
    const ownerMail = list.list[0];
    const detail = await api.get(`/email/detail?emailId=${ownerMail.emailId}`);
    expect(detail.isStar === 0 || detail.isStar === 1).toBe(true);
    const peer = as(await token(PEER));
    expect((await peer('GET', `/email/detail?emailId=${ownerMail.emailId}`)).code).toBe(404);
    const context = await browser.newContext({ serviceWorkers: 'block' });
    await context.addInitScript((value) => localStorage.setItem('token', value), await token(PEER));
    const page = await context.newPage();
    await page.goto(`${BASE}/mail/${ownerMail.emailId}`);
    await expect(page.locator('.mail-unavailable')).toBeVisible();
    await page.goto(`${BASE}/mail`);
    await expect(page).toHaveURL(/\/inbox$/);
    await context.close();
  });

  test('a cached message is never shown before the server confirms access (same tab, other account)', async ({ browser, api }) => {
    const list = await api.get('/email/list?accountId=1&allReceive=0&emailId=0&timeSort=0&size=1&type=0');
    const mail = list.list[0];
    const context = await browser.newContext({ serviceWorkers: 'block' });
    const page = await context.newPage();
    await page.goto(BASE + '/login');
    await page.evaluate((t) => localStorage.setItem('token', t), await token('owner@example.com'));
    await page.goto(`${BASE}/mail/${mail.emailId}`);
    await expect(page.locator('.email-title')).toHaveText(mail.subject);
    // Same tab, now signed in as someone else; this tab's sessionStorage still holds the message.
    await page.evaluate((t) => localStorage.setItem('token', t), await token(PEER));
    let release;
    await page.route(/\/api\/email\/detail/, async (route) => { await new Promise((r) => { release = r; }); await route.continue(); });
    await page.reload();
    await expect(page.locator('.box [aria-busy="true"]')).toBeVisible();
    await expect(page.locator('.email-title')).toHaveCount(0);
    await expect(page.locator('.header-actions .icon')).toHaveCount(1);
    await expect.poll(() => typeof release).toBe('function');
    release();
    await expect(page.locator('.mail-unavailable')).toBeVisible();
    await expect(page.locator('.email-title')).toHaveCount(0);
    await context.close();
  });

  test('All lists direct chats and rooms together and opens each in its own view', async ({ page, api }, testInfo) => {
    const admin = as(await token('owner@example.com'));
    const room = (await admin('POST', '/chat/rooms', { name: `All ${testInfo.project.name}${Date.now()}`, kind: 'group' })).data;
    await admin('POST', `/chat/rooms/${room.id}/messages`, { body: 'newest message', clientId: `all-${testInfo.project.name}-${Date.now()}` });
    const chats = (await api.get('/mail-chat/conversations?accountId=1&category=internal')).conversations.filter((c) => c.category !== 'external');
    await open(page, '/chat');
    await expect(page.locator('.conversation-categories .category-active')).toBeVisible();
    const entries = page.locator('.all-entry');
    // The room just got a message, so it is the newest entry; direct chats follow.
    await expect(entries.first()).toHaveAttribute('data-all', room.id);
    await expect(page.locator(`.all-entry[data-all="${chats[0].key}"]`)).toBeVisible();
    await entries.first().click();
    await expect(page).toHaveURL(new RegExp(`/rooms\\?kind=group&room=${room.id}`));
    await page.goBack();
    await expect(page).toHaveURL(/\/chat$/);
    await page.locator(`.all-entry[data-all="${chats[0].key}"]`).click();
    await expect(page).toHaveURL(new RegExp(`conversation=${chats[0].key}`));
  });

  test('All shows retry, not an empty list, when a source fails', async ({ page }) => {
    await page.route(/\/api\/chat\/rooms(\?|$)/, (route) => (route.request().method() === 'GET' ? route.abort() : route.continue()));
    await open(page, '/chat');
    await expect(page.locator('.all-entries .list-state-failed')).toBeVisible();
    await expect(page.locator('.all-entries .el-empty')).toHaveCount(0);
  });

  test('addresses of the removed store and My files open the chat', async ({ page }) => {
    for (const path of ['/apps', '/apps/1', '/apps/publish', '/apps/review', '/files']) {
      await open(page, path);
      await expect(page).toHaveURL(/\/chat$/);
    }
  });

  test('the All tab searches like the other chat tabs; search results keep round-sized avatars', async ({ page }) => {
    await open(page, '/chat');
    await page.locator('.chat-all .universal-search input').fill('palmer');
    const avatar = page.locator('.chat-all .omni-results .user-avatar').first();
    await expect(avatar).toBeVisible();
    expect(await avatar.evaluate((el) => Math.round(el.getBoundingClientRect().width))).toBe(32);
    await page.keyboard.press('Escape');
    await expect(page.locator('.chat-all .all-entry').first()).toBeVisible();
  });

  test('the login-free file route serves no sessions, settings or tokens', async () => {
    await token('owner@example.com');
    for (const key of ['auth-uid:1', 'setting:', 'public_key:', 'attachments/%2e%2e/setting:']) {
      expect((await fetch(`${API}/oss/${key}`)).status, key).toBe(404);
    }
  });
});
