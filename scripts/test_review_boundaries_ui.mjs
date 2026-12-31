import assert from 'node:assert/strict';
import path from 'node:path';
import { createReactUiFixture } from './lib/react-ui-fixture.mjs';

const { web, output, require, bundle, source: src, launch, serve } = createReactUiFixture('review-boundaries-ui');
await require('esbuild').build({ stdin: { resolveDir: web, loader: 'tsx', contents: `
import React,{useState} from 'react'; import {createRoot} from 'react-dom/client';
import {MemoryRouter,useNavigate} from 'react-router'; import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {InvoiceProfitAnalysisPanel} from ${src('features/invoices/InvoiceProfitAnalysisPanel.tsx')};
import {InvoiceStatusHistory} from ${src('features/invoices/InvoiceStatusHistory.tsx')};
import {BackupArchiveRestorePanel} from ${src('features/settings/BackupArchiveRestorePanel.tsx')};
import {EmailPage} from ${src('features/tools/EmailPage.tsx')};
import {createEmptyInvoice} from ${src('features/invoices/invoiceModel.ts')};
import {PermissionAccessProvider} from ${src('app/PermissionAccessContext.tsx')};
import {ConfirmationProvider} from ${src('ui/ConfirmationProvider.tsx')};
import {UnsavedChangesProvider} from ${src('ui/unsavedChangesGuard.tsx')};
import {queryKeys} from ${src('api/queryKeys.ts')};
import {useUserManagement} from ${src('features/settings/useUserManagement.ts')};
import {useInvoiceDocumentPackageWorkspace} from ${src('features/invoices/useInvoiceDocumentPackageWorkspace.ts')};
import {InvoiceDataMaintenancePanel} from ${src('features/settings/MaintenanceInvoiceDataPanel.tsx')};
import {SharedDatabaseOwnershipPanel} from ${src('features/settings/MaintenanceOwnershipPanel.tsx')};
import {UnitAccessEditor} from ${src('features/organization/UnitAccessEditor.tsx')};
import {ApprovalSimulationDialog} from ${src('features/oa/ApprovalSimulationDialog.tsx')};
import {AuditLogMaintenancePanel} from ${src('features/audit-logs/AuditLogMaintenancePanel.tsx')};
window.deliveryKey=queryKeys.emailDeliveries();
window.calls=[]; window.jobs=[]; window.historyCalls=[]; window.serviceQueries=[];
window.cache=new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}});
const deferred=(kind,request,{signal})=>new Promise((resolve,reject)=>window.calls.push({kind,request,signal,resolve,reject}));
window.userKey=queryKeys.users();
window.userData={users:[1,2].map(id=>({id,username:'admin'+id,fullName:'账号'+id,role:'Admin',versionNumber:1,isActive:true,disabledModules:[],companyScope:'DEFAULT',departmentId:'GENERAL'})),roles:['Admin'],permissionTemplates:[],companies:[],departments:[]};
window.cache.setQueryDefaults(window.userKey,{staleTime:Infinity});
window.cache.setQueryData(window.userKey,window.userData);
const accountClient={listUsers:i=>deferred('users',{},i),updateUserAccount:(r,i)=>deferred('save-user',r,i),createUserAccount:(r,i)=>deferred('create-user',r,i),deleteUserAccount:(r,i)=>deferred('delete-user',r,i)};
const nextClient={...accountClient};
const maintenanceClient={getInvoiceDataMaintenancePreview:(r,i)=>deferred('lookup',r,i),purgeCancelledInvoice:(r,i)=>deferred('purge',r,i),
getSharedDatabaseOwnershipSummary:async()=>({owners:[{userId:1,username:'管理员',isActive:true},{userId:2,username:'接手人',isActive:true},{userId:3,username:'离职员工',isActive:false}]}),
transferSharedDatabaseOwnership:(r,i)=>deferred('transfer',r,i)};
const otherMaintenanceClient={...maintenanceClient};
const documentClient={...accountClient,startInvoiceDocumentEmailJob:(r,i)=>deferred('document-email',r,i)};
const workflowUser={id:1,companyScope:'DEFAULT',contextId:'',businessTimeZone:'Asia/Shanghai',capabilities:{canManageUsers:true}};
const unitDirectory={companies:[{code:'DEFAULT',unitKind:'Company'}],permissionTemplates:[],resources:[]};
const workflowClient={getUnitAccessUserOptions:async()=>({items:[{id:2,name:'测试员工',companyCode:'DEFAULT',appointments:[{id:'appointment-1',departmentName:'业务部',jobTitle:'业务员'}]}],pageNumber:1,totalPages:1,totalCount:1}),
saveUnitAccess:(r,i)=>deferred('save-unit',r,i),listGeneralHandlingServices:(request,{signal})=>new Promise((resolve,reject)=>window.serviceQueries.push({request,signal,resolve,reject})),
simulateOaDefinition:(r,i)=>deferred('simulate',r,i)};
const simulationRule={id:'rule',name:'通用申请',kind:'general',generalHandling:{Other:'Required',IT:'ApprovalOnly'}};
const emailTemplates=[{templatePath:'builtin:invoice_template.dtpl',displayName:'发票',withSealDefault:true}];
function Accounts({session}){window.navigate=useNavigate();window.user=useUserManagement(session?nextClient:accountClient,true);return <div>{window.user.message}<input aria-label="Account" value={window.user.draft.username} onChange={e=>window.user.patchDraft('username',e.target.value)}/></div>;}
function DocumentEmail(){window.package=useInvoiceDocumentPackageWorkspace({client:documentClient,invoiceId:7,rowVersion:"v1",customerId:1,businessDate:"2026-12-01",previewAllowed:true,exportAllowed:true,emailAllowed:true,templates:emailTemplates,desktopAvailable:false,defaultExportDirectory:'',feedback:{clear(){},showError(){},showJob(){},showStatus(){}},onPreviewGenerated(){}});return <div>document email</div>;}
const client={analyzeInvoiceProfit:(r,i)=>deferred('profit',r,i),stageRecoveryArchiveRestore:(r,i)=>deferred('restore',r,i),sendEmail:(r,i)=>deferred('send',r,i),
getEmailToolStatus:async()=>({isConfigured:true,fromAddress:'review@example.invalid',fromDisplayName:'测试发件人',smtpHost:'example.invalid',smtpPort:465,enableSsl:true}),
listInvoiceStatusHistory:async request=>{window.historyCalls.push(request);return {items:[{id:request.beforeId?1:2,invoiceId:7,fromStatus:'Draft',toStatus:'Verified',note:request.beforeId?'早期原因':'最近原因',changedByUsername:'历史操作人',changedAt:'2026-11-15T00:00:00Z'}],nextCursor:request.beforeId?null:2};}};
const controller={archiveQuery:{isError:false,isPending:false,isFetching:false},archivePage:1,setArchivePage(){},activeJob:false,archives:[{id:'one',createdAt:'2026-11-15T00:00:00Z',sizeBytes:100,available:true}],trackJob:id=>window.jobs.push(id)};
function Harness({mode,session}){const [invoice,setInvoice]=useState(()=>createEmptyInvoice('2026-11-15'));
window.edit=()=>setInvoice(value=>({...value,remarks:(value.remarks||'')+'changed'}));
return mode==='purge'?<InvoiceDataMaintenancePanel client={session?otherMaintenanceClient:maintenanceClient} canManageSettings={true}/>:
mode==='unit'?<UnitAccessEditor client={workflowClient} user={workflowUser} company="DEFAULT" directory={unitDirectory} onClose={()=>{}} onSaved={()=>{}}/>:
mode==='simulation'?<ApprovalSimulationDialog client={workflowClient} user={workflowUser} rule={simulationRule} onClose={()=>{}} initialApplicant={{id:2,name:'测试员工',appointmentId:'appointment-1',appointmentLabel:'业务部 · 业务员'}}/>:
mode==='audit'?<AuditLogMaintenancePanel currentResultCount={2200} filterSummary={['实体为发票']} isDesktopRuntime={false} exportPath="" retentionDays="180" isBusy={false} canExport={false} canDownload={false} canDeleteFiltered={true} canCleanup={true} onExportPathChange={()=>{}} onSelectExportPath={()=>{}} onExport={()=>{}} onDownload={()=>{}} onRetentionDaysChange={()=>{}} onDeleteFiltered={async()=>{window.calls.push({kind:'delete-audit'});}} onCleanup={async()=>{}} onActionError={()=>{}}/>:
mode==='ownership'?<SharedDatabaseOwnershipPanel client={session?otherMaintenanceClient:maintenanceClient} canManageUsers={true}/>:
mode==='users'?<Accounts session={session}/>:mode==='document-email'?<DocumentEmail/>:mode==='profit'?<InvoiceProfitAnalysisPanel client={client} invoice={invoice} invoiceId={7} disabled={false}/>:
mode==='restore'?<BackupArchiveRestorePanel client={client} controller={controller} disabled={false} postgres={true} selectedId="one"/>:
mode==='history'?<InvoiceStatusHistory client={client} invoiceId={7}/>:
mode==='email'?<EmailPage client={client} businessTimeZone="Asia/Shanghai"/>:<div>closed</div>;}
const app=createRoot(document.getElementById('root'));
window.render=(mode,delivery=false,session=0)=>app.render(<MemoryRouter><QueryClientProvider client={window.cache}><PermissionAccessProvider permissions={['send',...(delivery?['view-delivery']:[])].map(action=>({resourceKey:'common.email-delivery',action,dataScope:'all'}))}><ConfirmationProvider><UnsavedChangesProvider><Harness key={mode} mode={mode} session={session}/></UnsavedChangesProvider></ConfirmationProvider></PermissionAccessProvider></QueryClientProvider></MemoryRouter>);
` }, outfile: bundle, bundle: true, platform: 'browser', format: 'esm', jsx: 'automatic', logLevel: 'silent' });
const server = await serve('操作边界回归');
const context = await launch().catch(error => { server.close(); throw error; });
let passed = 0;
async function scenario(mode, check) {
  const page = await context.newPage(), errors = [];
  page.setDefaultTimeout(10000); page.on('pageerror', error => errors.push(error.message));
  try {
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.waitForFunction(() => typeof window.render === 'function');
    await page.evaluate(mode => window.render(mode), mode);
    await check(page); assert.deepEqual(errors, []); passed++;
  } catch(error) { await page.screenshot({path:path.join(output,mode+'-failure.png'),fullPage:true}); throw new Error(mode+': '+error.message+'; page errors: '+errors.join('; '),{cause:error});
  } finally { await page.close(); }
}
try {
  await scenario('unit', async page => {
    await page.getByLabel('人员账号',{exact:true}).selectOption('2');
    await page.getByLabel('身份名称',{exact:true}).fill('业务身份');
    await page.getByLabel('身份类型',{exact:true}).selectOption('Administration');
    await page.getByLabel('组织维护',{exact:true}).check();
    await page.getByLabel('包含下级单位（以后加入的下级也在范围内）',{exact:true}).check();
    await page.getByLabel('身份类型',{exact:true}).selectOption('Collaboration');
    assert.equal(await page.getByLabel('组织维护',{exact:true}).count(),0);
    assert(await page.getByLabel('OA 仅限本人及明确参与事项',{exact:true}).isChecked());
    await page.getByLabel('身份类型',{exact:true}).selectOption('Business');
    await page.getByLabel('任职部门',{exact:true}).selectOption('appointment-1');
    await page.getByRole('button',{name:'保存单位授权',exact:true}).click();
    await page.waitForFunction(()=>window.calls.length===1);
    const body=await page.evaluate(()=>window.calls[0].request.body);
    assert.equal(body.mode,'Business'); assert.equal(body.appointmentId,'appointment-1');
    assert.equal(body.includeDescendants,false); assert.equal(body.oaAssignedOnly,false);
    assert.equal(body.permissionTemplateId,null); assert.equal(body.permissionSchemeVersion,null);
    assert(Object.values(body.management).every(value=>value===false));
  });
  await scenario('ownership', async page => {
    const transfer=page.getByRole('button',{name:'执行改派',exact:true});
    await page.getByLabel('仅改派未归属',{exact:true}).uncheck();
    assert(await transfer.isDisabled());
    await page.getByLabel('来源用户',{exact:true}).selectOption('1');
    assert(await transfer.isDisabled());
    await page.getByLabel('来源用户',{exact:true}).selectOption('3');
    await transfer.click();
    await page.getByRole('button',{name:'确认改派',exact:true}).click();
    await page.waitForFunction(()=>window.calls.length===1);
    const body=await page.evaluate(()=>window.calls[0].request.body);
    assert.equal(body.fromUserId,3); assert.equal(body.toUserId,1); assert.equal(body.onlyUnassigned,false);
  });
  await scenario('simulation', async page => {
    const simulate=page.getByRole('button',{name:'查看模拟路线',exact:true});
    await page.waitForFunction(()=>window.serviceQueries.length===1);
    assert(await simulate.isDisabled());
    await page.locator('form').first().dispatchEvent('submit');
    assert.equal(await page.evaluate(()=>window.calls.length),0);
    const fulfill=()=>page.evaluate(()=>{for(const query of window.serviceQueries.filter(query=>!query.done)){query.done=true;query.resolve({items:[{key:'service-1',name:'测试事项',isActive:true,revision:7,handlerNames:'办理人'}],nextCursor:null});}});
    await fulfill();
    await page.waitForFunction(()=>window.serviceQueries.length===2);
    assert(await simulate.isDisabled());
    await fulfill();
    await simulate.click();
    await page.waitForFunction(()=>window.calls.length===1);
    assert.equal(await page.evaluate(()=>window.calls[0].request.body.serviceRevision),7);
    assert.equal(await page.evaluate(()=>window.calls[0].request.body.serviceId),'service-1');
    await page.evaluate(()=>window.calls[0].resolve({notes:['模拟完成'],catalogRevision:1}));
    await page.getByText('模拟完成',{exact:true}).waitFor();
    await page.getByLabel('申请类别',{exact:true}).selectOption('Repair');
    assert(await simulate.isDisabled());
    assert.equal(await page.getByText('模拟完成',{exact:true}).count(),0);
    await page.getByLabel('申请类别',{exact:true}).selectOption('IT');
    await simulate.click();
    await page.waitForFunction(()=>window.calls.length===2);
    const body=await page.evaluate(()=>window.calls[1].request.body);
    assert.equal(body.category,'IT'); assert.equal(body.serviceId,undefined); assert.equal(body.serviceRevision,undefined);
  });
  await scenario('audit', async page => {
    await page.getByText('高级操作：删除筛选结果',{exact:true}).click();
    await page.getByRole('button',{name:'本次删除最多 2000 条',exact:true}).click();
    await page.getByText('当前查询共匹配 2200 条，本次最多删除 2000 条。',{exact:true}).waitFor();
    await page.getByRole('button',{name:'确认删除最多 2000 条',exact:true}).click();
    await page.waitForFunction(()=>window.calls.length===1);
    assert.equal(await page.evaluate(()=>window.calls[0].kind),'delete-audit');
  });
  await scenario('purge', async page => {
    await page.getByLabel('发票 ID',{exact:true}).fill('1');
    await page.getByRole('button',{name:'查询发票',exact:true}).click();
    await page.waitForFunction(()=>window.calls.length===1);
    await page.getByLabel('发票 ID',{exact:true}).fill('2');
    await page.waitForFunction(()=>window.calls[0].signal.aborted);
    await page.evaluate(()=>window.calls[0].resolve({id:1,invoiceNo:'STALE-INVOICE',canPurge:true}));
    assert.doesNotMatch(await page.locator('body').innerText(),/STALE-INVOICE/);
    await page.getByRole('button',{name:'查询发票',exact:true}).click();
    await page.waitForFunction(()=>window.calls.length===2);
    await page.evaluate(()=>window.calls[1].resolve({id:2,invoiceNo:'CURRENT-INVOICE',canPurge:true}));
    await page.getByText('CURRENT-INVOICE',{exact:true}).waitFor();
    assert.equal(await page.evaluate(()=>window.cache.getMutationCache().getAll().length),0);
  });
  for (const mode of ['purge','ownership']) for (const change of ['unmount','session']) for (const submitted of [false,true]) {
    await scenario(mode, async page => {
      if (mode==='purge') {
        await page.getByLabel('发票 ID',{exact:true}).fill('1');
        await page.getByRole('button',{name:'查询发票',exact:true}).click();
        await page.waitForFunction(()=>window.calls.length===1);
        await page.evaluate(()=>window.calls.shift().resolve({id:1,invoiceNo:'INV-ONE',canPurge:true}));
        await page.getByLabel('再次输入完整发票号',{exact:false}).fill('INV-ONE');
        await page.getByLabel('清理原因',{exact:false}).fill('isolated test');
      }
      await page.getByRole('button',{name:mode==='purge'?'永久清理已作废发票':'执行改派',exact:true}).click();
      const confirm=page.getByRole('button',{name:mode==='purge'?'确认永久清理':'确认改派',exact:true});
      await confirm.waitFor();
      if (submitted) { await confirm.click(); await page.waitForFunction(()=>window.calls.length===1); }
      await page.evaluate(({mode,change})=>window.render(change==='unmount'?'closed':mode,false,1),{mode,change});
      if (change==='unmount') await page.getByText('closed',{exact:true}).waitFor();
      else await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      if (submitted) {
        await page.waitForFunction(()=>window.calls[0].signal.aborted);
        await page.evaluate(()=>window.calls[0].resolve({invoiceId:1,message:'LATE-MAINTENANCE'}));
        assert.doesNotMatch(await page.locator('body').innerText(),/LATE-MAINTENANCE/);
      } else { await confirm.click(); assert.equal(await page.evaluate(()=>window.calls.length),0); }
      assert.equal(await page.evaluate(()=>window.cache.getMutationCache().getAll().length),0);
    });
  }
  await scenario('users', async page => {
    await page.waitForFunction(() => window.user.selectedUserId === 1);
    await page.evaluate(() => window.navigate('/?userId=2'));
    await page.waitForFunction(() => window.user.selectedUserId === 2);
    await page.evaluate(() => window.user.beginNew());
    await page.waitForFunction(() => window.user.draft.id === 0);
    await page.evaluate(() => window.navigate('/?userId=1'));
    await page.waitForFunction(() => window.user.selectedUserId === 1);
    await page.evaluate(() => window.user.patchDraft('resetPassword','ACCOUNT-SECRET-2026'));
    await page.waitForFunction(() => window.user.draft.resetPassword !== '');
    await page.evaluate(() => { window.user.saveUser(); window.user.saveUser(); });
    await page.waitForFunction(() => window.calls.length === 1);
    assert.equal(await page.evaluate(() => window.cache.getMutationCache().getAll().length), 0);
    await page.evaluate(() => window.calls[0].resolve({user:{...window.userData.users[0],versionNumber:2},message:'saved'}));
    await page.waitForFunction(() => window.user.draft.resetPassword === '');
    assert.equal(await page.evaluate(() => window.user.selectedUserId), 1);
  });
  await scenario('document-email', async page => {
    await page.waitForFunction(() => Boolean(window.package));
    await page.evaluate(() => window.package.sendEmail());
    await page.waitForFunction(() => window.calls.length === 1);
    const key = await page.evaluate(() => window.calls[0].request['Idempotency-Key']);
    await page.evaluate(() => window.calls[0].reject(new TypeError('network reset')));
    await page.waitForFunction(() => !window.package.isPending);
    await page.evaluate(() => window.package.sendEmail());
    await page.waitForFunction(() => window.calls.length === 2);
    assert.equal(await page.evaluate(() => window.calls[1].request['Idempotency-Key']),key);
    await page.evaluate(() => window.calls[1].resolve({jobId:'accepted'}));
    await page.waitForFunction(() => !window.package.isPending);
    await page.evaluate(() => window.package.sendEmail());
    await page.waitForFunction(() => window.calls.length === 3);
    assert.notEqual(await page.evaluate(() => window.calls[2].request['Idempotency-Key']),key);
    await page.evaluate(() => window.package.changeEmailBody('new draft'));
    await page.waitForFunction(() => window.calls[2].signal.aborted);
    assert.equal(await page.evaluate(() => window.cache.getMutationCache().getAll().length),0);
  });
  for (const action of ['save','refresh']) await scenario('users', async page => {
    await page.waitForFunction(() => window.user.selectedUserId === 1);
    await page.evaluate(action => action==='save'?window.user.saveUser():window.user.refreshUsers(),action);
    await page.waitForFunction(() => window.calls.length === 1);
    await page.evaluate(() => { window.render('closed'); window.cache.clear(); });
    await page.waitForFunction(() => window.calls[0].signal.aborted);
    await page.evaluate(action => window.calls[0].resolve(action==='save'?{user:window.userData.users[0]}:window.userData), action);
    assert.equal(await page.evaluate(() => window.cache.getQueryData(window.userKey)), undefined);
  });
  for (const submitted of [false,true]) await scenario('users', async page => {
    await page.waitForFunction(() => window.user.selectedUserId === 1);
    await page.evaluate(() => window.user.deleteSelectedUser());
    const confirm = page.getByRole('button',{name:'删除账号',exact:true});
    await confirm.waitFor();
    if (submitted) { await confirm.click(); await page.waitForFunction(() => window.calls.length === 1); }
    await page.evaluate(() => { window.render('closed'); window.cache.clear(); });
    await page.getByText('closed',{exact:true}).waitFor();
    if (submitted) {
      await page.waitForFunction(() => window.calls[0].signal.aborted);
      await page.evaluate(() => window.calls[0].resolve({message:'late delete'}));
    } else { await confirm.click(); assert.equal(await page.evaluate(() => window.calls.length),0); }
    assert.equal(await page.evaluate(() => window.cache.getQueryData(window.userKey)),undefined);
  });
  await scenario('users', async page => {
    await page.waitForFunction(() => window.user.selectedUserId === 1);
    await page.evaluate(() => window.user.saveUser());
    await page.waitForFunction(() => window.calls.length === 1);
    await page.evaluate(() => window.render('users',false,1));
    await page.waitForFunction(() => window.calls[0].signal.aborted);
    await page.evaluate(() => window.calls[0].resolve({user:{...window.userData.users[0],username:'STALE-SESSION',versionNumber:2}}));
    assert.equal(await page.evaluate(() => window.cache.getQueryData(window.userKey).users[0].username), 'admin1');
  });
  await scenario('profit', async page => {
    await page.getByRole('button', { name: '展开利润分析' }).click();
    await page.getByRole('button', { name: '计算', exact: true }).click();
    await page.waitForFunction(() => window.calls.length === 1);
    await page.evaluate(() => window.edit());
    await page.waitForFunction(() => window.calls[0].signal.aborted);
    await page.evaluate(() => window.calls[0].resolve({grossProfitText:'OLD-RESULT'}));
    assert.doesNotMatch(await page.locator('body').innerText(), /OLD-RESULT/);
    await page.getByRole('button', { name: '计算', exact: true }).click();
    await page.waitForFunction(() => window.calls.length === 2);
    await page.evaluate(() => window.calls[1].resolve({grossProfitText:'CURRENT-RESULT'}));
    await page.getByText('CURRENT-RESULT').waitFor();
    await page.evaluate(() => window.edit());
    await page.getByText('CURRENT-RESULT').waitFor({state:'detached'});
    assert.equal(await page.evaluate(() => window.cache.getMutationCache().getAll().length), 0);
  });
  await scenario('restore', async page => {
    await page.getByLabel('所选备份的密码').fill('SYNTHETIC-BACKUP');
    await page.getByLabel('管理员当前密码').fill('SYNTHETIC-ADMIN');
    await page.getByLabel('恢复确认文本').fill('MIGRATE');
    await page.getByRole('button', { name: '校验并安排恢复' }).click();
    await page.waitForFunction(() => window.calls.length === 1);
    await page.evaluate(() => window.calls[0].resolve({jobId:'review-job'}));
    await page.waitForFunction(() => window.jobs.length === 1);
    await page.waitForFunction(() => [...document.querySelectorAll('input[type=password]')].every(input => input.value === ''));
    assert.equal(await page.getByLabel('所选备份的密码').inputValue(), '');
    assert.equal(await page.getByLabel('管理员当前密码').inputValue(), '');
    assert.equal(await page.evaluate(() => window.cache.getMutationCache().getAll().length), 0);
  });
  await scenario('email', async page => {
    await page.getByLabel('收件人', { exact: false }).fill('review@example.invalid');
    const send = page.getByRole('button', { name: '发送邮件', exact: true });
    await send.click();
    await page.waitForFunction(() => window.calls.length === 1);
    await page.evaluate(() => window.render('closed'));
    await page.waitForFunction(() => window.calls[0].signal.aborted);
    await page.evaluate(() => window.calls[0].resolve({success:true,message:'LATE-SEND'}));
    assert.equal(await page.evaluate(() => window.cache.getMutationCache().getAll().length), 0);
    assert.doesNotMatch(await page.locator('body').innerText(), /LATE-SEND/);
  });
  await scenario('history', async page => {
    assert.equal(await page.evaluate(() => window.historyCalls.length), 0);
    await page.getByText('状态记录', { exact: true }).click();
    await page.getByText('最近原因').waitFor();
    await page.getByRole('button', { name: '下一页' }).click();
    await page.getByText('早期原因').waitFor();
    assert.doesNotMatch(await page.locator('body').innerText(), /最近原因/);
    assert.equal(await page.evaluate(() => window.historyCalls.at(-1).beforeId), 2);
    await page.getByRole('button', { name: '上一页' }).click();
    await page.getByText('最近原因').waitFor();
  });
  await scenario('email', async page => {
    await page.evaluate(() => { window.render('email',true); window.cache.setQueryData(window.deliveryKey,[]); });
    await page.getByLabel('收件人', { exact: false }).fill('review@example.invalid');
    await page.getByRole('button', { name: '发送邮件', exact: true }).click();
    await page.waitForFunction(() => window.calls.length === 1);
    await page.evaluate(() => window.calls[0].reject(new Error('发送结果未知')));
    await page.getByText('发送结果未知', { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => window.cache.getQueryState(window.deliveryKey).isInvalidated), true);
  });
  console.log('Review boundaries UI: '+passed+' passed; '+output);
} finally { await context.close(); server.close(); }
