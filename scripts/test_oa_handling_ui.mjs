import { listHandlingServices, approvalStage, fulfillNodeInUi, publishDefinitions, approveResourceTask, linkBusinessPerson, openDefinitionInUi, saveApprovalPartInUi } from './lib/approval-fixtures.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { withOfficeUi } from './lib/native-office-ui.mjs';

await withOfficeUi('oa-handling-ui', async ({ output, require, url, invoke, openPage }) => {
  const password = 'Handling-UI-2026';
  const token = (await invoke('Login', { username: 'oa-review', password: 'Review-2026-Test' })).accessToken;
  const users = [];
  for (const [name, role] of [['leader', 'OfficeManager'], ['director', 'OfficeManager'], ['seal', 'OfficeEmployee'], ['special', 'OfficeEmployee']]) {
    const permissionGrants = ['seal', 'special'].includes(name) ? [
      ...['view', 'complete'].map(action => ({ resourceKey: 'office.general', action, dataScope: 'own' })),
      { resourceKey: 'office.supplies', action: 'view', dataScope: 'own' },
      ...['issue', 'return', 'restock'].map(action => ({ resourceKey: 'office.supplies', action, dataScope: 'own' })),
      ...['view', 'issue', 'return'].map(action => ({ resourceKey: 'office.rooms', action, dataScope: 'own' })),
      { resourceKey: 'office.notifications', action: 'view', dataScope: 'own' },
    ] : undefined;
    users.push((await invoke('createUserAccount', { username: `handling-${name}`, fullName: `办理${name}`, role, companyScope: 'DEFAULT', departmentId: 'GENERAL', isActive: true, resetPassword: password, permissionGrants }, {}, token)).user);
  }
  for (const user of users) await linkBusinessPerson(invoke, token, user);
  const candidates = await invoke('GetUnitApproverOptions', undefined, {}, token);
  assert(!candidates.items.some(user => user.id === users[2].id), 'Handling permission does not grant approval');
  const handlers = await invoke("GetUnitApproverOptions", undefined, {purpose:"Handling"}, token);
  assert(handlers.items.some(user => user.id === users[2].id), 'A dedicated handler can be assigned without approval permission');
  const admin = await openPage('oa-review', 'Review-2026-Test');
  await admin.goto(`${url}/#/office/approval-settings`);
  const section = await openDefinitionInUi(admin, 'general');
  for (const [i, user] of users.slice(0,2).entries()) {
    await section.getByLabel('责任人来源').nth(i).selectOption('Named');
    await section.getByLabel('责任账号（可多选）').nth(i).selectOption([String(user.id)]);
  }
  await saveApprovalPartInUi(admin, '保存当前流程');
  await admin.getByRole('tab', { name: '办理分工', exact: true }).click();
  for (const [i,[category,name,handler]] of [['Seal','公章',2],['Seal','合同章',3],['Certificate','在职证明',3],['Supply','日常用品',2],['Supply','服装辅料',3],['Room','会议接待',2]].entries()) {
    await admin.getByRole('button', { name: '添加办理事项', exact: true }).click();
    const group = admin.getByRole('dialog', { name: '添加办理事项', exact: true });
    await group.getByLabel('类别', {exact:true}).selectOption(category);
    await group.getByLabel('事项名称').fill(name);
    await group.getByRole('combobox', { name: /^办理人员 1/u }).selectOption(String(users[handler].id));
    if (category === 'Room') {
      await group.getByRole('button', { name: '添加办理人员', exact: true }).click();
      const secondHandler = group.getByRole('combobox', { name: /^办理人员 2/u });
      await secondHandler.waitFor();
      assert(await secondHandler.locator(`option[value="${users[2].id}"]`).evaluate(option => option.disabled), 'duplicate handlers cannot be selected');
      await secondHandler.selectOption(String(users[3].id));
    }
    await group.getByRole('button', {name:'保存事项',exact:true}).click();
    await group.waitFor({state:'hidden'});
  }
  await admin.screenshot({ path: path.join(output,'handling-settings.png'),fullPage:true });
  const policy = await invoke('GetOaApprovalSettings',undefined,{},token);
  for (const rule of policy.rules.filter(r => ['room', 'supply'].includes(r.key))) rule.stages = [approvalStage('review', [users[0].id])];
  await publishDefinitions(invoke, token, policy, ['general', 'room', 'supply']);
  const reviewerToken = (await invoke('Login', { username: 'handling-leader', password })).accessToken;
  const keys = Object.fromEntries((await listHandlingServices(invoke,token)).map(row => [row.name,row.key]));
  const saveDuringDirectoryLoad = async (routeName, directory, name, label, key) => {
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    const pattern = `**/api/office/${directory}-handling-services*`;
    const started = admin.waitForRequest(pattern);
    await admin.route(pattern, async route => { await gate; await route.continue(); });
    try {
      await admin.goto(`${url}/#/office/${routeName}`); await admin.reload();
      const card = admin.locator('.office-resource-card').filter({ has: admin.getByRole('heading', {name,exact:true}) });
      if (directory === 'supply') await card.getByText('更多操作', {exact:true}).click();
      await card.getByRole('button', { name:'编辑',exact:true }).click();
      await started;
      const dialog = admin.getByRole('dialog');
      assert(await dialog.getByLabel(label).isDisabled());
      const response = admin.waitForResponse(r => r.request().method() === 'PUT' && r.url().includes('/api/office/'));
      await dialog.getByRole('button', { name:'保存',exact:true }).click();
      const saved = await response;
      assert.equal(saved.status(),200);
      assert.equal(saved.request().postDataJSON().serviceId,key,'loading a disabled picker must preserve the saved assignment');
      release(); await dialog.waitFor({state:'hidden'});
    } finally { release(); await admin.unroute(pattern); }
  };
  const leader = await openPage('handling-leader',password);
  const director = await openPage('handling-director',password);
  const seal = await openPage('handling-seal',password);
  const special = await openPage('handling-special',password);
  const act = async (page,label,note=label) => {
    await page.getByRole('button',{name:label,exact:true}).click();
    const dialog=page.getByRole('dialog'); await dialog.getByLabel('处理说明').fill(note);
    await dialog.getByRole('button',{name:label,exact:true}).click(); await dialog.waitFor({state:'hidden'});
  };
  const proof=path.join(output,'seal-proof.pdf'); fs.writeFileSync(proof,'%PDF-1.7\n%%EOF');
  for (const [category,name,handler,other] of [['Seal','公章',seal,special],['Seal','合同章',special,seal],['Certificate','在职证明',special,seal]]) {
    await admin.goto(`${url}/#/office/requests/general`);
    await admin.getByRole('button',{name:'新建通用申请',exact:true}).click();
    const form=admin.getByRole('dialog');
    await form.getByLabel('登记人员',{exact:true}).fill('OA-001'); await form.getByRole('option',{name:/OA-001/u}).click();
    await form.getByLabel('申请标题').fill(`${name}闭环验收`); await form.getByLabel('申请说明').fill('先经部门领导及总经理批准，再交专岗办理。');
    await form.getByLabel('申请类别').selectOption(category);
    await form.getByLabel('办理事项',{exact:true}).selectOption(keys[name]);
    await form.locator('input[type=file]').setInputFiles(proof);
    await form.getByRole('button',{name:'保存草稿',exact:true}).click(); await form.waitFor({state:'hidden'});
    const requestUrl=admin.url();
    await act(admin,'提交审批');
    await handler.goto(`${url}/#/office/requests/general?view=handling`);
    await handler.getByText('当前筛选下没有申请',{exact:true}).waitFor();
    await leader.goto(requestUrl); await act(leader,'批准');
    await handler.reload(); await handler.getByText('当前筛选下没有申请',{exact:true}).waitFor();
    await director.goto(requestUrl); await act(director,'批准');
    await handler.goto(`${url}/#/office/notifications`);
    await handler.getByRole('heading',{name:`审批通过 · ${name}闭环验收`,exact:true}).waitFor();
    await handler.getByRole('link',{name:'查看关联申请',exact:true}).first().click();
    await handler.getByText(`办理事项：${name}`,{exact:false}).waitFor();
    const download=handler.waitForEvent('download'); await handler.getByRole('button',{name:'下载',exact:true}).click();
    assert.equal((await download).suggestedFilename(),'seal-proof.pdf');
    await other.goto(requestUrl); await other.getByText('申请读取失败',{exact:true}).waitFor();
    await handler.screenshot({path:path.join(output,`${category}-${name}.png`),fullPage:true});
    await fulfillNodeInUi(handler,`${name}已当面交付，接收人确认无误`);
    await handler.locator('.oa-detail-summary .office-badge').getByText('已完成',{exact:true}).waitFor();
  }
  for (const [group,name,handler,other] of [['日常用品','卫生卷纸',seal,special],['服装辅料','服装吊牌',special,seal]]) {
    await admin.goto(`${url}/#/office/supplies`); await admin.getByRole('button',{name:'添加物品',exact:true}).click();
    const form=admin.getByRole('dialog'); await form.getByLabel('物品名称',{exact:true}).fill(name);
    await form.getByLabel('物品组与保管分工').selectOption(keys[group]);
    await form.getByRole('button',{name:'保存',exact:true}).click(); await form.waitFor({state:'hidden'});
    await saveDuringDirectoryLoad('supplies','supply',name,'物品组与保管分工',keys[group]);
    const card=admin.locator('.office-resource-card').filter({has:admin.getByRole('heading',{name,exact:true})});
    await card.getByRole('button',{name:'补充库存',exact:true}).click();
    await admin.getByRole('dialog').getByLabel(/^本次补充数量/u).fill('10');
    await admin.getByRole('dialog').getByLabel('入库说明／采购单号').fill('采购验收后入库');
    await admin.getByRole('dialog').getByRole('button',{name:'确认入库',exact:true}).click(); await form.waitFor({state:'hidden'});
    await card.getByRole('button',{name:'申请领用',exact:true}).click();
    await form.getByLabel('登记人员',{exact:true}).fill('OA-001'); await form.getByRole('option',{name:/OA-001/u}).click();
    await form.getByLabel('领用用途').fill('分工发放验收'); await form.getByRole('button',{name:'提交申请',exact:true}).click(); await form.waitFor({state:'hidden'});
    await approveResourceTask(invoke, reviewerToken, 'supply', name);
    await handler.goto(`${url}/#/office/supplies?view=requests&handlingOnly=true&status=Approved`);
    const request=handler.locator('.office-request-card').filter({has:handler.getByRole('heading',{name,exact:true})});
    await request.waitFor(); await request.getByRole('button',{name:'确认发放',exact:true}).click();
    await handler.getByRole('dialog').getByRole('button',{name:'确认发放',exact:true}).click(); await handler.getByRole('dialog').waitFor({state:'hidden'});
    await other.goto(`${url}/#/office/supplies?view=requests&handlingOnly=true&status=Approved`);
    await other.getByText('当前条件下没有申请记录',{exact:true}).waitFor();
    await handler.screenshot({path:path.join(output,`${group}-issued.png`),fullPage:true});
  }
  await admin.goto(`${url}/#/office/meeting-rooms`);
  await admin.getByRole('button', { name: '添加会议室', exact: true }).click();
  let form = admin.getByRole('dialog');
  await form.getByLabel('会议室名称', { exact: true }).fill('多位办理会议室');
  await form.getByLabel('会议室办理分工').selectOption(keys['会议接待']);
  await form.getByRole('button', { name: '保存', exact: true }).click(); await form.waitFor({ state: 'hidden' });
  await saveDuringDirectoryLoad('meeting-rooms','room','多位办理会议室','会议室办理分工',keys['会议接待']);
  const room = admin.locator('.office-resource-card').filter({ has: admin.getByRole('heading', { name: '多位办理会议室', exact: true }) });
  await room.getByRole('button', { name: '查看日程与预约', exact: true }).click();
  form = admin.getByRole('dialog');
  await form.getByLabel('登记人员', { exact: true }).fill('OA-001'); await form.getByRole('option', { name: /OA-001/u }).click();
  await form.getByLabel('会议主题').fill('部门联席中文会议');
  await form.getByRole('button', { name: '提交预约', exact: true }).click(); await form.waitFor({ state: 'hidden' });
  await approveResourceTask(invoke, reviewerToken, 'room', '部门联席中文会议');
  const meetingQueue = `${url}/#/office/meeting-rooms?view=requests&handlingOnly=true`;
  for (const handler of [seal, special]) {
    await handler.goto(meetingQueue);
    await handler.getByRole('heading', { name: '部门联席中文会议', exact: true }).waitFor();
    await handler.getByRole('button', { name: '发放钥匙', exact: true }).waitFor();
  }
  await seal.getByRole('button', { name: '发放钥匙', exact: true }).click();
  await seal.getByRole('dialog').getByLabel('交接／处理备注').fill('第一位办理人交付钥匙');
  await seal.getByRole('dialog').getByRole('button', { name: '发放钥匙', exact: true }).click();
  await seal.getByRole('dialog').waitFor({ state: 'hidden' });
  await special.reload();
  await special.getByRole('button', { name: '归还钥匙', exact: true }).waitFor();
  await special.setViewportSize({ width: 390, height: 844 });
  await special.screenshot({ path: path.join(output, 'meeting-multi-handler-mobile.png'), fullPage: true });
  await special.getByRole('button', { name: '归还钥匙', exact: true }).click();
  await special.getByRole('dialog').getByLabel('交接／处理备注').fill('第二位办理人核收钥匙');
  await special.getByRole('dialog').getByRole('button', { name: '归还钥匙', exact: true }).click();
  await special.getByRole('dialog').waitFor({ state: 'hidden' });
  await special.getByText('当前条件下没有申请记录', { exact: true }).waitFor();
  await admin.goto(`${url}/#/office/notifications`);
  const returned = admin.locator('article').filter({ has: admin.getByRole('heading', { name: '已登记归还 · 部门联席中文会议', exact: true }) });
  await returned.getByRole('link', { name: '查看关联申请', exact: true }).click();
  await admin.getByRole('button', { name: '处理记录', exact: true }).click();
  await admin.getByRole('dialog').getByText('办理seal · 第一位办理人交付钥匙', { exact: true }).waitFor();
  await admin.getByRole('dialog').getByText('办理special · 第二位办理人核收钥匙', { exact: true }).waitFor();
  await admin.screenshot({ path: path.join(output, 'meeting-handover-history.png'), fullPage: true });
  await special.goto(`${url}/#/office/approvals?view=handling`);
  await special.getByText('当前没有待处理事项', { exact: true }).waitFor();
  await special.getByText(/^暂无待办的事项（\d+ 类）$/u).click();
  await special.getByRole('link',{name:'通用申请 · 待办理',exact:true}).waitFor();
  await special.evaluate(require('axe-core').source);
  assert.deepEqual(await special.evaluate(async()=> (await window.axe.run(document.querySelector('.oa-workspace'))).violations.filter(v=>['critical','serious'].includes(v.impact)).map(v=>v.id)),[]);
  await special.screenshot({path:path.join(output,'mobile-handling-hub.png'),fullPage:true});
});
