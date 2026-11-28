import assert from 'node:assert/strict';
import { createReactUiFixture } from './lib/react-ui-fixture.mjs';
const { web, require, bundle, source: src, launch } = createReactUiFixture('review-consistency-ui');
await require('esbuild').build({ stdin: { resolveDir: web, loader: 'tsx', contents: `
import React from 'react'; import {createRoot} from 'react-dom/client';
import {MemoryRouter, useNavigate} from 'react-router-dom';
import {QueryClient, QueryClientProvider} from '@tanstack/react-query';
import {InvoiceHsKnowledgePanel} from ${src('features/invoices/InvoiceHsKnowledgePanel.tsx')};
import {OaApprovalHubPage} from ${src('features/oa/OaApprovalHubPage.tsx')};
import {useOfficeRequests} from ${src('features/office/useOfficeData.ts')};
import {PermissionAccessProvider} from ${src('app/PermissionAccessContext.tsx')};
import {useJobPermissions} from ${src('features/jobs/useJobPermissions.ts')};
window.calls=[];window.applied=[];window.closed=0;
const result={currentCode:'5208000000',rawCode:'5208000000',name:'棉布',canUse:true,conflictWarnings:[]};window.result=result;
const client={searchInvoiceHsCodeKnowledge:(input,{signal})=>new Promise(resolve=>window.calls.push({input,signal,resolve})),
 getInvoiceHsCode:(input,{signal})=>new Promise(resolve=>window.calls.push({input,signal,resolve})),
 getOaApprovalHub:async()=>{throw new Error('请假流程的部门审批节点缺少有效负责人，请配置任职。');},
 listMeetingBookings:async input=>{window.officeInput=input;return {items:[],totalCount:0,pageNumber:1,pageSize:20};}};
const user={id:1,companyScope:'A',fullName:'测试用户',businessDate:'2026-11-29',capabilities:{permissions:['office.rooms','office.supplies'].flatMap(resourceKey=>['view','approve'].map(action=>({resourceKey,action,dataScope:'all'})))}};
window.item={productNameCN:'棉布',taxRebateRate:'0',unitCN:''};
function Probe(){window.office=useOfficeRequests(client,user,'rooms');window.navigate=useNavigate();return null;}
function Jobs(){window.permissions=useJobPermissions();return null;}
const root=createRoot(document.getElementById('root'));
window.render=(mode='hs',key=0,permissions=[{resourceKey:'document.jobs',action:'operate',dataScope:'all'}])=>{
 const cache=new QueryClient({defaultOptions:{queries:{retry:false}}});
 root.render(<QueryClientProvider client={cache}><MemoryRouter key={mode+key} initialEntries={[mode==='office'?'/office/meeting-rooms?view=requests&mineOnly=true&status=':'/office/approvals?view='+ (mode==='error'?'pending':'requests')]}>
 <PermissionAccessProvider permissions={permissions}>
 {mode==='hs'?<InvoiceHsKnowledgePanel client={client} item={window.item} open onApply={(...args)=>window.applied.push(args)} onClose={()=>window.closed++}/>:mode==='office'?<Probe/>:mode==='jobs'?<Jobs/>:<OaApprovalHubPage client={client} user={user}/>}
 </PermissionAccessProvider></MemoryRouter></QueryClientProvider>);
};window.render();
` }, outfile: bundle, bundle: true, platform: 'browser', format: 'iife', jsx: 'automatic', logLevel: 'silent', loader: { '.css': 'empty' } });
const browser = await launch();
try {
  const page = await browser.newPage(); page.setDefaultTimeout(10000);
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.route('http://consistency.test/**', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><html lang="zh-CN"><div id="root"></div></html>' }));
  await page.goto('http://consistency.test/'); await page.addScriptTag({ path: bundle });
  const input = page.getByRole('textbox', { name: 'HS 编码匹配条件' });
  await input.fill('棉布'); await page.getByRole('button', { name: '查询', exact: true }).click();
  await page.waitForFunction(() => window.calls.length === 1);
  await input.fill('钢管');
  await page.waitForFunction(() => window.calls[0].signal.aborted);
  await page.evaluate(() => window.calls[0].resolve({ query: '棉布', items: [window.result], message: '过期查询' }));
  assert.equal(await page.getByRole('button', { name: '回填当前行' }).count(), 0);
  await page.getByRole('button', { name: '查询', exact: true }).click();
  await page.waitForFunction(() => window.calls.length === 2);
  await page.evaluate(() => window.calls[1].resolve({ query: '服务端规范化文本', items: [window.result], message: '' }));
  await page.getByRole('button', { name: '回填当前行' }).click();
  await page.waitForFunction(() => window.calls.length === 3);
  await input.fill('新条件');
  await page.waitForFunction(() => window.calls[2].signal.aborted);
  const standard = { status: 'Active', sourceName: '年度税则', effectiveYear: 2026, lastVerifiedAt: '2026-11-29T00:00:00Z', rebateRate: '13%', unit: '千克' };
  await page.evaluate(value => window.calls[2].resolve(value), standard);
  assert.deepEqual(await page.evaluate(() => window.applied), []);
  await input.fill('棉布'); await page.getByRole('button', { name: '查询', exact: true }).click();
  await page.waitForFunction(() => window.calls.length === 4);
  await page.evaluate(() => window.calls[3].resolve({ query: '规范化文本', items: [window.result], message: '' }));
  await page.getByRole('button', { name: '回填当前行' }).click();
  await page.waitForFunction(() => window.calls.length === 5);
  await page.evaluate(value => window.calls[4].resolve(value), standard);
  await page.waitForFunction(() => window.applied.length === 1);
  assert.equal(await page.evaluate(() => window.applied[0][2].queryText), '棉布');
  assert.equal(await page.evaluate(() => window.applied[0][0].taxRebateRate), '13');
  await page.evaluate(() => window.render('hub'));
  await page.getByRole('heading', { name: '我的申请记录' }).waitFor();
  const links = await page.getByRole('link', { name: '申请记录' }).evaluateAll(nodes => nodes.map(node => node.getAttribute('href')));
  assert.deepEqual(links.sort(), ['/office/meeting-rooms?view=requests&mineOnly=true&status=', '/office/supplies?view=requests&mineOnly=true&status='].sort());
  await page.evaluate(() => window.render('office'));
  await page.waitForFunction(() => window.officeInput?.mineOnly === true && window.officeInput.status === undefined);
  await page.evaluate(() => window.office.changeStatus('Approved'));
  await page.waitForFunction(() => window.officeInput.status === 'Approved');
  assert.equal(await page.evaluate(() => window.officeInput.mineOnly), true);
  await page.evaluate(() => window.office.changeMineOnly(false));
  await page.waitForFunction(() => window.officeInput.mineOnly === false);
  await page.evaluate(() => window.navigate('/office/meeting-rooms?view=requests&mineOnly=true&status='));
  await page.waitForFunction(() => window.office.mineOnly === true);
  await page.evaluate(() => window.render('error'));
  await page.getByText('请假流程的部门审批节点缺少有效负责人，请配置任职。', { exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: '重试', exact: true }).count(), 1);
  await page.evaluate(() => window.render('jobs'));
  await page.waitForFunction(() => Boolean(window.permissions));
  assert.equal(await page.evaluate(() => window.permissions.canRetryJob({ retryOperation: 'StartExcelTemplateExportJob', canRetry: true })), true);
  assert.equal(await page.evaluate(() => window.permissions.canRetryJob({ canRetry: false })), false);
  await page.evaluate(() => window.render('jobs', 1, []));
  await page.waitForFunction(() => !window.permissions.jobPermission.canOperate);
  assert.equal(await page.evaluate(() => window.permissions.canRetryJob({ canRetry: true })), false);
  assert.deepEqual(errors, []);
  console.log('Review consistency UI: stale HS query/apply cancellation, submitted feedback, resource request navigation, own-only filters, shared error and authoritative retry permissions passed.');
} finally { await browser.close(); }
