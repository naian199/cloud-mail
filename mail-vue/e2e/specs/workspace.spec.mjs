import { test, expect, open, isPhone } from '../fixtures.mjs';

test('workspace uses the native mail thread and keeps search on returning', async ({page}, info)=>{
  await open(page,'/');
  await expect(page).toHaveURL(/\/chat$/);
  const list=page.locator('.workspace-list');
  const query=list.locator('.universal-search input');
  await expect(list.locator('[data-workspace-filter="external"]')).toBeVisible();
  await list.locator('[data-workspace-filter="external"]').click();
  await expect(list.locator('[data-type="direct"]')).toHaveCount(0);
  await expect(list.locator('[data-type="external"]').first()).toBeVisible();
  await query.fill('Remote image probe');
  const result=list.locator('.omni-message').filter({hasText:'Remote image probe'}).first();
  await expect(result).toBeVisible();
  await result.click();
  await expect(page).toHaveURL(/\/external-mail\?.*workspace=1/);
  await expect(page.locator('.workspace-thread .thread')).toBeVisible();
  await expect(page.locator('.workspace-thread .workspace-message-source').first()).toBeVisible();
  if(isPhone(info)){
    await expect(list).toBeHidden();
    await page.locator('.workspace-thread .thread-header .back').click();
  }else{
    await expect(list).toBeVisible();
    await page.goBack();
  }
  await expect(page).toHaveURL(/\/chat$/);
  await expect(query).toHaveValue('Remote image probe');
});

test('workspace shows real chat attachments without moving the native composer', async ({page}, info)=>{
  await open(page,'/chat');
  const list=page.locator('.workspace-list');
  const row=list.locator('.workspace-row[data-type="direct"]').filter({hasText:'Photos from the trip'}).first();
  await expect(row).toBeVisible();
  await row.click();
  const thread=page.locator('.workspace-thread .thread');
  await expect(thread).toBeVisible();
  await expect(thread.locator('.large-file').filter({hasText:'holiday-photo.jpg'})).toBeVisible();
  await expect(thread.locator('.composer textarea')).toBeVisible();
  await thread.locator('.thread-header .profile-button').click();
  const panel=page.locator(isPhone(info)?'.conversation-explorer.el-drawer':'.workspace-explorer');
  await expect(panel).toBeVisible();
  await expect(panel.locator('.large-file').filter({hasText:'holiday-photo.jpg'})).toBeVisible();
  if(!isPhone(info))await expect(list).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('workspace keeps real room navigation and displays the room link panel', async ({page}, info)=>{
  await open(page,'/chat');
  const roomName='Workspace room '+info.project.name;
  const created=await page.evaluate(async name=>{
    const token=localStorage.getItem('token');
    const headers={Authorization:token,'content-type':'application/json'};
    const room=(await (await fetch('/api/chat/rooms',{method:'POST',headers,body:JSON.stringify({name,kind:'group'})})).json()).data;
    const sent=await (await fetch('/api/chat/rooms/'+room.id+'/messages',{method:'POST',headers,body:JSON.stringify({body:'Check https://example.com/workspace-guide',clientId:crypto.randomUUID()})})).json();
    return {id:room.id,code:sent.code};
  },roomName);
  expect(created.code).toBe(200);
  await page.reload();
  const list=page.locator('.workspace-list');
  await list.locator('[data-workspace-filter="room"]').click();
  const row=list.locator('.workspace-row').filter({hasText:roomName});
  await expect(row).toBeVisible();
  await row.click();
  await expect(page).toHaveURL(/\/rooms\?.*workspace=1/);
  await expect(page.locator('.workspace-room .room-thread')).toBeVisible();
  await page.locator('.workspace-room-details').click();
  const panel=page.locator(isPhone(info)?'.room-inspector.el-drawer':'aside.room-inspector');
  await expect(panel.getByRole('link',{name:'https://example.com/workspace-guide'})).toBeVisible();
  if(!isPhone(info))await expect(list).toBeVisible();
});
