import assert from 'node:assert/strict';
import { createReactUiFixture } from './lib/react-ui-fixture.mjs';
const { web, require, bundle, source: src, launch } = createReactUiFixture('resource-contracts-ui');
await require('esbuild').build({ stdin: { resolveDir: web, loader: 'tsx', contents: `
import React from 'react'; import {createRoot} from 'react-dom/client';
import {MemoryRouter} from 'react-router-dom';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {ConfirmationContext} from ${src('ui/confirmationContext.ts')};
import {useJobCenterOperations} from ${src('features/jobs/useJobCenterOperations.ts')};
import {PersonnelClearancePanel} from ${src('features/office/PersonnelClearancePanel.tsx')};
import {PersonnelAttachments} from ${src('features/office/PersonnelAttachments.tsx')};
import {AnnouncementDetails} from ${src('features/communication/AnnouncementDetails.tsx')};
import {ApprovalDocument} from ${src('features/oa/ApprovalDocument.tsx')};
import {oaApi} from ${src('features/oa/oaApi.ts')};
import {officeRequestApi} from ${src('features/office/officeRequestApi.ts')};
import {ApiTransport} from ${src('api/generated/transport.ts')};
window.previewBounds=async()=>{
 const results=[];
 for(const declared of [null,'20']) {
  let cancelled=false;
  const transport=new ApiTransport({baseUrl:'http://resource.test',fetch:async()=>new Response(new ReadableStream({pull(controller){controller.enqueue(new Uint8Array(6));},cancel(){cancelled=true;}}),{headers:{'content-type':'application/pdf',...(declared?{'content-length':declared}:{})}})});
  try{await transport.request('GET','/preview',{response:{file:'application/pdf'},init:{maxBlobBytes:10}});}catch(error){results.push({cancelled,message:error.message});}
 }
 const transport=new ApiTransport({baseUrl:'http://resource.test',fetch:async()=>new Response(new Uint8Array([1,2,3]),{headers:{'content-type':'application/pdf'}})});
 const blob=await transport.request('GET','/preview',{response:{file:'application/pdf'},init:{maxBlobBytes:10}});
 return {results,size:blob.size};
};
const cache=new QueryClient({defaultOptions:{queries:{retry:false}}});
window.created=[];window.focused=[];window.polls=[];window.tickets=[];window.downloads=[];window.refreshes=0;window.pendingTickets=[];window.deferTickets=false;
cache.invalidateQueries=async()=>{window.refreshes++;};
const accepted=async()=>{const job={jobId:'accepted-'+(window.created.length+1),status:'Pending'};window.created.push(job);return job;};
const client={uploadAndStartPdfMergeDownloadJob:accepted,startInvoiceReportPdfZipDownloadJob:accepted,
 getJob:({jobId},{signal})=>new Promise((resolve,reject)=>window.polls.push({jobId,signal,resolve,reject})),
 createJobDownloadTicket:async()=>{throw Error('Unexpected download after cancellation');},
 getPersonnelClearance:async()=>({canDepart:false,isClear:true,items:[],managedDepartments:[],meetingCount:0,supplyCount:0,blockers:[{kind:'departments',count:1,otherUnitCount:1,departureOnly:true,message:'部门负责人职责 1 项；请指定接任人。'}]}),
 getSubmissionOfLeaveRequest:async()=>({id:3,submissionNumber:1,documentStatus:'Ready',materialAccess:{isPartial:false,canDownloadArchive:true}}),
 downloadApprovalOfLeaveRequest:async()=>{throw Error('Downloads must not fetch a full Blob');},
 createOfficeDownloadTicket:async({body},{signal}={})=>{window.tickets.push(body);if(window.deferTickets)return new Promise(resolve=>window.pendingTickets.push({resolve,signal}));return {downloadUrl:'/downloads/office/ticket',token:'ticket'};},
 listPersonnelAttachments:async()=>({items:[{id:'a'.repeat(64),fileName:'档案.pdf',sizeBytes:100}],totalCount:1,nextCursor:null}),
 downloadPersonnelAttachment:async()=>{throw Error('Personnel downloads must stream');},
 downloadAnnouncementAttachment:async()=>{throw Error('Announcement downloads must stream');},
 resolveUrl:path=>'http://resource.test'+path};
const user={id:1,companyScope:'A',businessTimeZone:'UTC',capabilities:{permissions:[],canManageUsers:false}};
HTMLAnchorElement.prototype.click=function(){window.downloads.push(this.href);};
function Jobs({enabled}){window.ops=useJobCenterOperations({client,canOperate:enabled,canManage:true,canCreateInvoiceReportZip:true,desktopAvailable:false,defaultExportDirectory:'',jobsCount:0,reportTemplates:[],configuredReportTemplatePath:'',focusJob:id=>window.focused.push(id),clearFocusedJob:()=>{}});return <div>{window.ops.message}</div>;}
const root=createRoot(document.getElementById('root'));
window.render=(mode='jobs',enabled=true)=>root.render(<QueryClientProvider client={cache}><MemoryRouter><ConfirmationContext.Provider value={async()=>true}>
 {mode==='personnel'?<PersonnelAttachments client={client} user={user} record={{employee:{id:Number(enabled)},versionNumber:1,canEdit:false}}/>:mode==='announcement'?<AnnouncementDetails client={client} user={user} row={{id:Number(enabled),status:'Draft',versionNumber:1,body:'公告',startsAt:'2026-12-01T00:00:00Z',expiresAt:'2026-12-02T00:00:00Z',attachments:[{id:3,fileName:'公告.pdf'}]}} onEdit={()=>{}} onDeleted={()=>{}}/>:mode==='jobs'?<Jobs enabled={enabled}/>:mode==='clearance'?<PersonnelClearancePanel client={client} user={user} record={{employee:{id:1}}}/>:<ApprovalDocument api={oaApi(client,'leave')} user={user} row={{id:7,status:'Approved',versionNumber:1,submissionId:3}} scope='leave'/>}
 </ConfirmationContext.Provider></MemoryRouter></QueryClientProvider>);
window.resourceApi=officeRequestApi(client,'rooms');window.render();
` }, outfile: bundle, bundle: true, platform: 'browser', format: 'iife', jsx: 'automatic', logLevel: 'silent', loader: { '.css': 'empty' } });
const browser = await launch();
try {
  const page = await browser.newPage(); page.setDefaultTimeout(10000);
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.route('http://resource.test/**', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><html lang="zh-CN"><div id="root"></div></html>' }));
  await page.goto('http://resource.test/'); await page.addScriptTag({ path: bundle });
  await page.waitForFunction(() => Boolean(window.ops));
  const bounds = await page.evaluate(() => window.previewBounds());
  assert.equal(bounds.size, 3);
  assert.equal(bounds.results.length, 2);
  for (const result of bounds.results) { assert.equal(result.cancelled, true); assert.match(result.message, /超过页面预览容量/); }
  await page.evaluate(() => window.ops.pdfMergeMutation.mutate());
  await page.waitForFunction(() => window.focused.length === 1 && !window.ops.isBusy && window.refreshes === 1);
  assert.deepEqual(await page.evaluate(() => window.focused), ['accepted-1']);
  await page.waitForFunction(() => window.polls.length === 1);
  await page.evaluate(() => window.polls[0].reject(Error('读取进度失败')));
  await page.waitForFunction(() => window.ops.message?.includes('accepted-1'));
  assert.equal(await page.evaluate(() => window.created.length), 1, 'read failure must not repeat an accepted write');
  await page.evaluate(() => window.ops.reportZipMutation.mutate());
  await page.waitForFunction(() => window.focused.length === 2 && !window.ops.isBusy && window.refreshes === 2);
  await page.waitForFunction(() => window.polls.length === 2);
  await page.evaluate(() => window.render('jobs', false));
  await page.waitForFunction(() => window.polls[1].signal.aborted);
  await page.evaluate(() => window.polls[1].resolve({jobId:'accepted-2',status:'Succeeded'}));
  await page.evaluate(() => window.render('clearance'));
  await page.getByText('还有事项需要交接', { exact: true }).waitFor();
  assert.equal(await page.getByText('交接已结清', { exact: true }).count(), 0);
  assert.match(await page.locator('#root').innerText(), /其他单位/);
  await page.evaluate(() => window.render('approval'));
  await page.getByRole('button', { name: '下载审批单 PDF', exact: true }).click();
  await page.waitForFunction(() => window.downloads.length === 1);
  await page.getByRole('button', { name: '下载审批单及原始附件', exact: true }).click();
  await page.waitForFunction(() => window.downloads.length === 2);
  await page.evaluate(() => window.resourceApi.download(9, 11, '原件.pdf'));
  assert.deepEqual(await page.evaluate(() => window.tickets), [
    {operationId:'DownloadApprovalOfLeaveRequest',id:7,submissionId:3},
    {operationId:'DownloadMaterialsOfLeaveRequest',id:7,submissionId:3},
    {operationId:'DownloadAttachmentOfMeetingBooking',id:9,attachmentId:11},
  ]);
  const refreshes = await page.evaluate(() => window.refreshes);
  for (const mode of ['personnel', 'announcement']) {
    await page.evaluate(mode => window.render(mode, 7), mode);
    await page.getByRole('button', { name: '下载', exact: true }).click();
    await page.waitForFunction(() => window.downloads.length === window.tickets.length);
  }
  assert.deepEqual(await page.evaluate(() => window.tickets.slice(-2)), [
    {operationId:'DownloadPersonnelAttachment',id:7,attachmentId:'a'.repeat(64)},
    {operationId:'DownloadAnnouncementAttachment',id:7,attachmentId:3},
  ]);
  assert.equal(await page.evaluate(() => window.refreshes), refreshes, 'read-only downloads do not invalidate business queries');
  await page.evaluate(() => {window.deferTickets=true;window.render('announcement',7);});
  const downloads = await page.evaluate(() => window.downloads.length);
  await page.getByRole('button', { name: '下载', exact: true }).click();
  await page.waitForFunction(() => window.pendingTickets.length === 1);
  await page.evaluate(() => window.render('announcement',8));
  await page.waitForFunction(() => window.pendingTickets[0].signal.aborted);
  await page.evaluate(async () => {window.pendingTickets[0].resolve({downloadUrl:'/downloads/office/stale',token:'stale'});await new Promise(requestAnimationFrame);});
  assert.equal(await page.evaluate(() => window.downloads.length), downloads);
  assert.deepEqual(errors, []);
  console.log('PASS: accepted job receipts, download cancellation, global clearance and office ticket downloads');
} finally { await browser.close(); }
