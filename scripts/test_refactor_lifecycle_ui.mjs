import assert from "node:assert/strict";
import { createReactUiFixture } from "./lib/react-ui-fixture.mjs";
const { web, require, bundle, source: src, launch } = createReactUiFixture("refactor-lifecycle-ui");
await require("esbuild").build({stdin:{resolveDir:web,loader:"tsx",contents:`
import React from "react"; import {createRoot} from "react-dom/client";
import {MemoryRouter} from "react-router";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {useInvoiceFileExportOperations} from ${src("features/invoices/useInvoiceFileExportOperations.ts")};
import {usePaymentReportOutput} from ${src("features/payments/usePaymentReportOutput.ts")};
import {useQueryExport} from ${src("features/query/useQueryExport.ts")};
import {createDefaultQueryFilters} from ${src("features/query/queryModel.ts")};
import {SupportPackagePanel} from ${src("features/settings/MaintenanceSupportPackagePanel.tsx")};
import {UnitAccessUserPicker} from ${src("features/organization/UnitAccessUserPicker.tsx")};
const cache=new QueryClient({defaultOptions:{queries:{retry:false}}});
window.created=[];window.polls=[];window.errors=[];window.receipts=[];window.userRequests=[];
const create=async()=>{const job={jobId:'job-'+(window.created.length+1),status:'Pending'};window.created.push(job);return job;};
const client={startInvoiceReportPdfDownloadJob:create,startInvoiceBookingSheetDownloadJob:create,startPaymentVoucherPdfDownloadJob:create,
 downloadQueriedInvoices:create,downloadSupportPackage:create,
 getJob:({jobId},{signal})=>new Promise((resolve,reject)=>window.polls.push({jobId,signal,resolve,reject})),
 createJobDownloadTicket:async()=>{throw Error('Cancelled observer downloaded');},
 getUnitAccessUserOptions:async request=>{window.userRequests.push(request);const id=request.pageNumber===2?31:1;return {items:[{id,name:request.keyword||('Person '+id),companyCode:'A',appointments:[]}],pageNumber:request.pageNumber,totalPages:2,totalCount:31,pageSize:30};}
};
const feedback={clear:()=>{},showError:message=>window.errors.push(message),showJob:(message,id)=>window.receipts.push({message,id})};
const templates=[{templatePath:'test.dtpl',displayName:'Test'}];
function Invoice({allowed}) {const output=useInvoiceFileExportOperations({client,invoiceId:1,rowVersion:"v1",pdfAllowed:allowed,bookingAllowed:allowed,templates,selectedTemplatePath:'test.dtpl',withSeal:false,desktopAvailable:false,defaultExportDirectory:'',feedback});window.output=output;return null;}
function Payment({allowed}) {window.output=usePaymentReportOutput(client,{paymentId:1,rowVersion:"v1",templatePath:'test.dtpl',canPrint:true,canExport:allowed,defaultFileName:'payment.pdf',defaultExportDirectory:''});return null;}
const filters=createDefaultQueryFilters("2026-12-28");
function Query({allowed}) {window.output=useQueryExport(client,filters,allowed,'');return null;}
function Picker() {const [value,setValue]=React.useState(null);window.selected=value;return <UnitAccessUserPicker client={client} company="A" value={value} onChange={setValue}/>;}
const root=createRoot(document.getElementById('root'));
window.render=(mode,allowed=true)=>root.render(<MemoryRouter><QueryClientProvider client={cache}>{mode==='invoice'?<Invoice allowed={allowed}/>:mode==='payment'?<Payment allowed={allowed}/>:mode==='query'?<Query allowed={allowed}/>:mode==='support'?<SupportPackagePanel client={client} canManageSettings={allowed} onPathError={()=>{}}/>:mode==='picker'?<Picker/>:null}</QueryClientProvider></MemoryRouter>);
window.start=mode=>mode==='payment'?window.output.exportPdf():mode==='query'?window.output.handleExport():window.output.generatePdf();
`},bundle:true,format:"iife",platform:"browser",outfile:bundle,logLevel:"silent"});
const browser=await launch();
try {
  const page=await browser.newPage(); const errors=[];page.on("pageerror",e=>errors.push(e.message));
  await page.goto("about:blank"); await page.setContent('<div id="root"></div>');await page.addScriptTag({path:bundle});
  for(const mode of ["payment","query","invoice","support"]) {
    await page.evaluate(mode=>window.render(mode),mode);
    if(mode==='support') await page.getByRole('button',{name:'导出支持包',exact:true}).click();
    else { await page.waitForFunction(()=>Boolean(window.output));await page.evaluate(mode=>window.start(mode),mode); }
    await page.waitForFunction(()=>window.polls.length===window.created.length);
    if(mode==='support') await page.getByRole('button',{name:'导出支持包',exact:true}).waitFor();
    else await page.waitForFunction(()=>!(window.output.busy||window.output.isActionBusy||window.output.isPending));
    const count=await page.evaluate(()=>window.created.length);
    await page.evaluate(()=>window.polls.at(-1).reject(Error('模拟进度读取失败')));
    await page.waitForFunction(mode=>mode==='invoice'?window.errors.some(e=>e.includes('job-')):mode==='payment'?window.output.error?.includes('job-'):mode==='query'?window.output.actionMessage?.text.includes('job-'):document.body.textContent.includes('请勿重复创建'),mode);
    assert.equal(await page.evaluate(()=>window.created.length),count);
    if(mode==='support') await page.getByRole('button',{name:'导出支持包',exact:true}).click();else await page.evaluate(mode=>window.start(mode),mode);
    await page.waitForFunction(count=>window.polls.length===count+1,count);
    await page.evaluate(mode=>window.render(mode,false),mode);
    await page.waitForFunction(()=>window.polls.at(-1).signal.aborted);
    await page.evaluate(()=>{window.polls.at(-1).resolve({jobId:'late',status:'Succeeded'});window.render('empty');window.output=null;});
  }
  await page.evaluate(()=>window.render('picker'));
  await page.getByLabel('人员账号',{exact:true}).selectOption('1');
  await page.getByRole('button',{name:'下一页',exact:true}).click();
  await page.waitForFunction(()=>window.userRequests.at(-1).pageNumber===2);
  assert.equal(await page.getByLabel('人员账号',{exact:true}).inputValue(),'1','selected account persists across pages');
  await page.getByLabel('检索人员账号',{exact:true}).fill('新人员');
  await page.waitForFunction(()=>window.userRequests.at(-1).keyword==='新人员');
  assert.equal(await page.evaluate(()=>window.userRequests.at(-1).pageNumber),1);
  assert.deepEqual(errors,[]);
  console.log('PASS: four accepted-export lifecycles, failure receipts, permission cancellation and paged account selection');
} finally {await browser.close();}
