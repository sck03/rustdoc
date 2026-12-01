import assert from "node:assert/strict";
import { createReactUiFixture } from "./lib/react-ui-fixture.mjs";
const fx = createReactUiFixture("document-output-ui");
await fx.require("esbuild").build({ stdin: { resolveDir: fx.web, loader: "tsx", contents: `
import React,{useState} from "react";
import {createRoot} from "react-dom/client";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {useInvoiceDocumentPackageWorkspace} from ${fx.source("features/invoices/useInvoiceDocumentPackageWorkspace.ts")};
import {InvoiceDocumentEmailPanel} from ${fx.source("features/invoices/InvoiceDocumentEmailPanel.tsx")};
import {buildDocumentEmailSubject,buildDocumentPackageDefaultFileName} from ${fx.source("features/invoices/invoiceReportPreviewModel.ts")};
window.requests=[];
const client={startInvoiceDocumentEmailJob:async request=>{window.requests.push(request);return {jobId:"test-job",status:"Queued"};}};
const template=n=>({templatePath:"builtin:test-"+n+".dtpl",displayName:"单据"+n,reportType:"ExportDocument",withSealDefault:false});
const settings={email:{documentEmailSubjectTemplate:"{InvoiceNo}-{Customer}-{Date}",documentEmailBodyTemplate:"{Customer}"},batchExport:{items:[],outputFileNamePattern:"{InvoiceNo}_{DocType}",outputFolderPattern:"{InvoiceNo}-{Customer}-{Date}",mergePdf:false,zipAfterExport:true}};
function Harness(){
 const [state,setState]=useState({invoiceNo:"INV-$&",customerId:1,customerName:"A/B",defaultToAddress:"a@example.invalid",rowVersion:"v1",businessDate:"2026-12-01",templates:[template(1)]});
 window.update=changes=>setState(s=>({...s,...changes}));
 window.templates=count=>window.update({templates:Array.from({length:count},(_,i)=>template(i+1))});
 const workspace=useInvoiceDocumentPackageWorkspace({...state,invoiceId:7,sourceRevision:state.rowVersion,client,settingsResponse:{settings},desktopAvailable:false,defaultExportDirectory:"",previewAllowed:true,exportAllowed:true,emailAllowed:true,feedback:{clear(){},showError(message){throw Error(message)},showJob(){},showStatus(){}},onPreviewGenerated(){}});
 window.workspace=workspace;
 const canSend=workspace.selectedTemplates.length>0 && Boolean(workspace.emailToAddress.trim()) && !workspace.emailValidationMessage && !workspace.isPending;
 return <InvoiceDocumentEmailPanel body={workspace.emailBody} subject={workspace.emailSubject} toAddress={workspace.emailToAddress} includeMergedPdf={workspace.emailIncludeMergedPdf} selectedTemplateCount={workspace.selectedTemplates.length} canSend={canSend} isBusy={workspace.isPending} validationMessage={workspace.emailValidationMessage} needsRecipientConfirmation={workspace.needsRecipientConfirmation} onConfirmRecipient={workspace.confirmEmailRecipient} onBodyChange={workspace.changeEmailBody} onSubjectChange={workspace.changeEmailSubject} onToAddressChange={workspace.changeEmailToAddress} onIncludeMergedPdfChange={workspace.changeEmailIncludeMergedPdf} onSend={workspace.sendEmail} onOpenSettings={()=>{}}/>;
}
window.patterns={subject:buildDocumentEmailSubject(settings,"INV-$&-{Customer}","A/B","20261201"),zip:buildDocumentPackageDefaultFileName({folderPattern:"{InvoiceNo}-{Date}"},"INV-$&",undefined,"2026-12-02"),edge:buildDocumentPackageDefaultFileName({folderPattern:"{Customer}"},undefined,"_A/B_", "2026-12-02")};
createRoot(document.getElementById("root")).render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><Harness/></QueryClientProvider>);
` }, outfile: fx.bundle, bundle: true, platform: "browser", format: "iife", jsx: "automatic", logLevel: "silent" });
const context = await fx.launch();
try {
 const page=await context.newPage(); const errors=[]; page.on("pageerror",error=>errors.push(error.message));
 await page.setContent('<html lang="zh-CN"><div id="root"></div></html>'); await page.addScriptTag({path:fx.bundle});
 await page.getByLabel("收件人",{exact:true}).waitFor();
 assert.equal(await page.getByLabel("收件人",{exact:true}).inputValue(),"a@example.invalid");
 assert.deepEqual(await page.evaluate(()=>window.patterns),{subject:"INV-$&-{Customer}-A/B-20261201",zip:"INV-$&-20261202.zip",edge:"_A_B_.zip"});
 await page.evaluate(()=>window.update({customerId:2,defaultToAddress:"b@example.invalid",rowVersion:"v2"}));
 await page.waitForFunction(()=>window.workspace.emailToAddress==="b@example.invalid");
 await page.getByRole("button",{name:"发送邮件",exact:true}).click(); await page.waitForFunction(()=>window.requests.length===1);
 assert.deepEqual(await page.evaluate(()=>{const {rowVersion,toAddress,subject,body}=window.requests[0].body;return {rowVersion,toAddress,subject,body};}),{rowVersion:"v2",toAddress:"",subject:"",body:""});
 await page.evaluate(()=>window.update({customerId:3,defaultToAddress:""})); await page.waitForFunction(()=>window.workspace.emailToAddress==="");
 assert(await page.getByRole("button",{name:"发送邮件",exact:true}).isDisabled());
 await page.getByLabel("收件人",{exact:true}).fill("manual@example.invalid");
 await page.evaluate(()=>window.update({customerId:4,defaultToAddress:"d@example.invalid"}));
 await page.getByRole("button",{name:"确认收件人"}).waitFor(); assert(await page.getByRole("button",{name:"发送邮件",exact:true}).isDisabled());
 await page.getByRole("button",{name:"确认收件人"}).click();
 await page.getByRole("button",{name:"发送邮件",exact:true}).click(); await page.waitForFunction(()=>window.requests.length===2);
 assert.equal(await page.evaluate(()=>window.requests[1].body.toAddress),"manual@example.invalid");
 await page.evaluate(()=>window.update({businessDate:"2026-12-02"})); await page.waitForFunction(()=>window.workspace.emailSubject.endsWith("20261202"));
 await page.getByLabel("主题",{exact:true}).fill("手动主题"); await page.evaluate(()=>window.update({businessDate:"2026-12-03"}));
 assert.equal(await page.getByLabel("主题",{exact:true}).inputValue(),"手动主题");
 await page.evaluate(()=>window.templates(10)); await page.waitForFunction(()=>window.workspace.selectedTemplates.length===10);
 await page.getByLabel("合并 PDF",{exact:true}).check(); await page.waitForFunction(()=>Boolean(window.workspace.emailValidationMessage));
 assert(await page.getByRole("button",{name:"发送邮件",exact:true}).isDisabled());
 await page.getByLabel("合并 PDF",{exact:true}).uncheck(); await page.waitForFunction(()=>!window.workspace.emailValidationMessage);
 await page.evaluate(()=>window.templates(11)); await page.waitForFunction(()=>window.workspace.selectedTemplates.length===11);
 assert(await page.getByRole("button",{name:"发送邮件",exact:true}).isDisabled());
 assert.equal(await page.evaluate(()=>window.requests.length),2); assert.deepEqual(errors,[]);
 console.log("Document output UI: recipient changes, confirmation, versioned requests, dates, literal templates and attachment limits passed.");
} finally { await context.close(); }
