import assert from "node:assert/strict";
import { createReactUiFixture } from "./lib/react-ui-fixture.mjs";

const { web, require, bundle, source, launch } = createReactUiFixture("party-invoice-consistency-ui");
await require("esbuild").build({ stdin: { resolveDir: web, loader: "tsx", contents: `
import React,{useState} from "react";import {createRoot} from "react-dom/client";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {MemoryRouter} from "react-router";
import {CrmCustomerDirectoryPanel} from ${source("features/crm/CrmCustomerDirectoryPanel.tsx")};
import {useInvoiceShippingMarks} from ${source("features/invoices/useInvoiceShippingMarks.ts")};
import {createEmptyInvoice} from ${source("features/invoices/invoiceModel.ts")};
import {getMasterDataConfig} from ${source("features/master-data/masterDataConfigs.ts")};
import {newPartyDraft,partyLabel} from ${source("features/master-data/partyRecords.ts")};
import {MasterDataEditorPage} from ${source("features/master-data/MasterDataEditorPage.tsx")};
import {withRouteDraftScope} from ${source("ui/routeDraftScope.ts")};
import {ConfirmationProvider} from ${source("ui/ConfirmationProvider.tsx")};
import {UnsavedChangesProvider} from ${source("ui/unsavedChangesGuard.tsx")};
window.requests=[];window.previews=[];window.changes=[];
const pending=(list,request,init)=>new Promise((resolve,reject)=>list.push({request,signal:init.signal,resolve,reject}));
const client={queryCrmCustomers:async request=>({items:[{id:request.pageNumber,versionNumber:request.pageNumber+2,name:"Same company",status:"潜在客户"}],pageNumber:request.pageNumber,pageSize:20,totalCount:21,totalPages:2}),
updateCrmCustomerBatchStatus:(request,init)=>pending(window.requests,request,init),exportCrmCustomers:(request,init)=>pending(window.requests,request,init),
previewShippingMarkImage:(request,init)=>pending(window.previews,request,init),saveShippingMarkImage:(request,init)=>pending(window.requests,request,init),
listCustomOptions:async ({optionType})=>({optionType,options:[],customOptions:[]}),getSettings:async()=>({settings:{}}),listExchangeRates:async()=>[]};
const cache=new QueryClient({defaultOptions:{queries:{retry:false}}});window.cache=cache;
cache.setQueryData(["worklist"],{old:true});cache.setQueryData(["crm","dashboard"],{old:true});
function Marks(){const [invoice,setInvoice]=useState({...createEmptyInvoice("2026-12-17"),id:7,shippingMarksType:"Image",shippingMarksImage:"first.png"});
const [editable,setEditable]=useState(true);window.revoke=()=>setEditable(false);window.changePath=path=>setInvoice(row=>({...row,shippingMarksImage:path}));
const marks=useInvoiceShippingMarks(client,invoice,editable,patch=>{window.changes.push(patch);setInvoice(row=>({...row,...patch}))},()=>window.markSaved=true);
window.save=()=>marks.saveImage("data:image/png;base64,AA==").catch(()=>{});window.cancel=marks.cancelSave;
return <><output data-preview>{marks.previewDataUrl}</output><output data-message>{marks.message}</output></>}
function Directory(){const [active,setActive]=useState(client),[allowed,setAllowed]=useState(true);window.switchClient=()=>setActive({...client});window.revoke=()=>setAllowed(false);
return <CrmCustomerDirectoryPanel client={active} canCreate={false} canDeactivate={allowed} canExport canImport={false} onImport={()=>{}} onCreateCustomer={()=>{}} onSelectCustomer={()=>{}}/>}
function Copy(){const [active,setActive]=useState(window.mode==="copy-other"?{...client}:client);window.switchClient=()=>setActive({...client});
return <MasterDataEditorPage client={active} config={getMasterDataConfig("customers")} mode="new" canOperate canManage/>}
window.copy=(kind,row)=>newPartyDraft(getMasterDataConfig(kind),row);window.label=partyLabel;
const state=withRouteDraftScope(client,{partyCopy:{kind:"customers",record:{customerNameEN:"PRIVATE CUSTOMER",addressEN:"Private address"}}});
createRoot(document.getElementById("root")).render(<MemoryRouter initialEntries={[{pathname:"/master-data/customers/new",state}]}><QueryClientProvider client={cache}><ConfirmationProvider><UnsavedChangesProvider>{window.mode==="marks"?<Marks/>:window.mode.startsWith("copy")?<Copy/>:<Directory/>}</UnsavedChangesProvider></ConfirmationProvider></QueryClientProvider></MemoryRouter>);
` }, outfile: bundle, bundle: true, platform: "browser", format: "iife", jsx: "automatic", logLevel: "silent" });
const context = await launch();
let passed = 0;
async function scenario(mode, run) {
  const page = await context.newPage(), errors = [];
  page.setDefaultTimeout(10000);page.on("pageerror", error => errors.push(error.message));
  try {
    await page.setContent('<!doctype html><html><title>Party and invoice consistency</title><div id="root"></div></html>');
    await page.evaluate(mode => window.mode = mode, mode);await page.addScriptTag({ path: bundle });
    await run(page);assert.deepEqual(errors, []);passed++;
  } finally { await page.close(); }
}
try {
  await scenario("copy", async page=>{
    const name=page.getByLabel("客户英文名",{exact:true});
    await page.waitForFunction(()=>Array.from(document.querySelectorAll("input")).some(input=>input.value==="PRIVATE CUSTOMER"));
    await page.evaluate(()=>window.switchClient());
    await page.waitForFunction(()=>!Array.from(document.querySelectorAll("input")).some(input=>input.value==="PRIVATE CUSTOMER"));
    assert.equal(await name.inputValue(),"", "changing authorization scope cannot retain a copied private draft");
  });
  await scenario("copy-other", async page=>{
    const name=page.getByLabel("客户英文名",{exact:true});await name.waitFor();
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    assert.equal(await name.inputValue(),"", "a browser history draft from another client scope is rejected");
  });
  await scenario("directory", async page => {
    await page.getByRole("checkbox", {name:"选择本页 CRM 客户"}).check();
    await page.getByRole("button", {name:"下一页",exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('input[aria-label="选择客户 Same company"]')?.checked===false);
    await page.getByRole("checkbox", {name:"选择客户 Same company",exact:true}).check();
    await page.getByLabel("批量客户状态").selectOption({label:"跟进中"});
    await page.waitForFunction(()=>window.requests.length===1);
    assert.deepEqual(await page.evaluate(()=>window.requests[0].request.body.targets),[{id:1,expectedVersion:3},{id:2,expectedVersion:4}]);
    assert.equal(await page.getByLabel("批量客户状态").isDisabled(),true);
    await page.evaluate(()=>window.requests[0].resolve({affectedCount:1,unchangedCount:1,skippedCount:0,status:"跟进中"}));
    await page.getByText(/已更新 1 家/).waitFor();
    assert.equal(await page.evaluate(()=>window.cache.getQueryState(["worklist"]).isInvalidated),true);
    assert.equal(await page.evaluate(()=>window.cache.getMutationCache().getAll().length),0);
  });
  for (const action of ["switchClient","revoke"]) await scenario("directory", async page => {
    await page.getByRole("checkbox", {name:"选择本页 CRM 客户"}).check();
    await page.getByLabel("批量客户状态").selectOption({label:"暂停"});
    await page.waitForFunction(()=>window.requests.length===1);
    await page.evaluate(action=>window[action](),action);
    await page.waitForFunction(()=>window.requests[0].signal.aborted);
    await page.evaluate(()=>window.requests[0].resolve({affectedCount:1,unchangedCount:0,skippedCount:0,status:"暂停"}));
    assert.equal(await page.getByText(/已更新 1 家/).count(),0);
  });
  await scenario("directory", async page => {
    await page.getByRole("button",{name:"导出当前筛选",exact:true}).click();
    await page.waitForFunction(()=>window.requests.length===1);
    await page.getByLabel("客户状态",{exact:true}).selectOption({label:"暂停"});
    await page.waitForFunction(()=>window.requests[0].signal.aborted);
  });
  await scenario("marks", async page => {
    await page.waitForFunction(()=>window.previews.length===1);
    await page.evaluate(()=>window.changePath("second.png"));
    await page.waitForFunction(()=>window.previews.length===2&&window.previews[0].signal.aborted);
    await page.evaluate(()=>{window.previews[1].resolve({dataUrl:"second"});window.previews[0].resolve({dataUrl:"first"})});
    await page.waitForFunction(()=>document.querySelector("[data-preview]").textContent==="second");
    await page.evaluate(()=>{void window.save()});await page.waitForFunction(()=>window.requests.length===1);
    await page.evaluate(()=>window.revoke());await page.waitForFunction(()=>window.requests[0].signal.aborted);
    await page.evaluate(()=>window.requests[0].resolve({imagePath:"late.png"}));
    assert.deepEqual(await page.evaluate(()=>window.changes),[]);
  });
  await scenario("marks", async page => {
    await page.waitForFunction(()=>window.previews.length===1);
    await page.evaluate(()=>{void window.save()});await page.waitForFunction(()=>window.requests.length===1);
    await page.evaluate(()=>window.requests[0].resolve({imagePath:"saved.png"}));
    await page.waitForFunction(()=>window.markSaved);
    assert.equal(await page.evaluate(()=>window.changes[0].shippingMarksImage),"saved.png");
    assert.equal(await page.evaluate(()=>window.cache.getMutationCache().getAll().length),0);
  });
  await scenario("directory", async page => {
    const copied=await page.evaluate(()=>window.copy("exporters",{id:9,versionNumber:4,exporterNameEN:"Same company",addressEN:"88 King Street",contactPerson:"Jack",notes:"Keep notes",docSealPath:"private.png"}));
    assert.equal(copied.id,0);assert.equal(copied.exporterNameEN,"Same company");assert.equal(copied.notes,"Keep notes");assert.equal(copied.docSealPath,"");
    const labels=await page.evaluate(()=>[window.label({id:1,exporterNameEN:"Same company",addressEN:"First"}),window.label({id:2,exporterNameEN:"Same company",addressEN:"Second"})]);
    assert.notEqual(labels[0],labels[1]);
  });
  console.log(`Party/invoice UI consistency passed (${passed} cases).`);
} finally { await context.close(); }

// Optional wire-level acceptance uses the current isolated Rust HTTP fixture.
if (process.env.EXPORTDOC_NATIVE_HTTP_TEST === "1") {
  const { withOfficeUi } = await import("./lib/native-office-ui.mjs");
  await withOfficeUi("party-invoice-http-ui", async ({url,invoke,openPage}) => {
    const token=(await invoke("Login",{username:"admin",password:""})).accessToken;
    const name=`HTTP-PARTY-${Date.now()}`;
    const first=await invoke("CreateCustomer",{customerNameEN:name,addressEN:"88 King Street",contactPerson:"Jack"},{},token);
    const second=await invoke("CreateCustomer",{customerNameEN:name,addressEN:"120 Park Road",contactPerson:"David"},{},token);
    assert.notEqual(first.id,second.id);
    const parties=await invoke("ListCustomersPage",undefined,{keyword:name,pageNumber:1,pageSize:20},token);
    assert.equal(parties.totalCount,2);
    const a=await invoke("CreateCrmCustomer",{name:`${name}-A`},{},token);
    const b=await invoke("CreateCrmCustomer",{name:`${name}-B`},{},token);
    const page=await openPage("admin","");
    await page.goto(url+"/#/master-data/customers");
    await page.getByRole("row").filter({hasText:"88 King Street"}).waitFor();
    await page.getByRole("row").filter({hasText:"120 Park Road"}).waitFor();
    await page.goto(url+"/#/crm/follow-ups?view=directory");
    const select=async row=>page.getByRole("checkbox",{name:`选择客户 ${row.name}`,exact:true}).check();
    await select(a);await select(b);
    await invoke("UpdateCrmCustomer",{...b,expectedVersion:b.versionNumber,source:"Updated concurrently"},{id:b.id},token);
    const stale=page.waitForResponse(response=>new URL(response.url()).pathname==="/api/crm/customers/batch-status");
    await page.getByLabel("批量客户状态").selectOption({label:"跟进中"});
    const conflict=await stale;
    assert.equal(conflict.status(),409);
    assert.equal((await conflict.json()).code,"ConcurrencyConflict");
    assert.equal((await invoke("GetCrmCustomer",undefined,{id:a.id},token)).versionNumber,a.versionNumber);
    await page.getByText(/本批未更新/).waitFor();
    await page.getByLabel("批量客户状态").waitFor({state:"hidden"});
    await select(a);await select(b);
    const complete=page.waitForResponse(response=>new URL(response.url()).pathname==="/api/crm/customers/batch-status");
    await page.getByLabel("批量客户状态").selectOption({label:"跟进中"});
    const response=await complete;
    assert.equal(response.status(),200);
    assert.deepEqual(await response.json(),{affectedCount:2,unchangedCount:0,skippedCount:0,status:"跟进中"});
    assert.equal((await invoke("GetCrmCustomer",undefined,{id:b.id},token)).status,"跟进中");
    console.log("Real React/Rust HTTP: same-name profiles, stale batch rollback and current-version retry passed.");
  });
}
