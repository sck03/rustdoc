import assert from "node:assert/strict";
import path from "node:path";
import { createReactUiFixture } from "./lib/react-ui-fixture.mjs";
import { runInvoiceItemsGridCases } from "./lib/invoice-items-grid-ui-cases.mjs";

const { root, web, output, require, bundle, source, launch } = createReactUiFixture("invoice-save-workspace-ui");
await require("esbuild").build({ stdin:{ resolveDir:web, loader:"tsx", contents:`
import React,{useState} from "react"; import {createRoot} from "react-dom/client";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {MemoryRouter,useLocation} from "react-router";
import {useInvoicePersistenceOperations} from ${source("features/invoices/useInvoicePersistenceOperations.ts")};
import {useInvoiceHsKnowledge} from ${source("features/invoices/useInvoiceHsKnowledge.ts")};
import {useInvoiceItemsWorkspace} from ${source("features/invoices/useInvoiceItemsWorkspace.ts")};
import {createEmptyInvoice,createInvoiceDetailsProjector,normalizeInvoiceForSave} from ${source("features/invoices/invoiceModel.ts")};
import {createEmptyInvoiceItem} from ${source("features/invoices/invoiceItemsEditorModel.ts")};
import {InvoiceItemsEditor} from ${source("features/invoices/InvoiceItemsEditor.tsx")};
import {NumberField} from ${source("ui/FormFields.tsx")};
import {handleEnterAsTabFormKeyDown} from ${source("ui/formKeyboard.ts")};
import {ConfirmationProvider} from ${source("ui/ConfirmationProvider.tsx")};
window.requests=[]; window.resets=0; window.productWrites=[];
const queryClient=new QueryClient({defaultOptions:{queries:{staleTime:30000,retry:false},mutations:{retry:false}}});
queryClient.setQueryData(["dashboard"],{old:true});queryClient.setQueryData(["query","invoices",{}],{old:true});
window.queryClient=queryClient;
const candidate={currentCode:"6109100000",canUse:true,name:"item",specification:""};
const client={searchInvoiceHsCodeKnowledge:async()=>({items:[candidate],message:"found"}),getInvoiceHsCode:async()=>({status:"Active",sourceName:"fixture",lastVerifiedAt:"2026-11-29T00:00:00Z",effectiveYear:window.annualReview?2025:2026,requiresAnnualReview:Boolean(window.annualReview)}),updateInvoice:(request,init)=>new Promise((resolve,reject)=>window.requests.push({request,signal:init.signal,resolve,reject})),
createInvoice:(request,init)=>new Promise((resolve,reject)=>window.requests.push({request,signal:init.signal,resolve,reject})),
listProducts:async request=>{window.productQuery=request;return {items:request.productCode?(window.ambiguousProducts?[{id:51,companyScope:"A"},{id:52,companyScope:"B"}]:[{id:51,productCode:request.productCode,rowVersion:"native:1"}]):[],pageNumber:1,totalCount:window.ambiguousProducts?2:1}},
updateProduct:async request=>{window.productWrites.push({kind:"update",request});return request.body;},
createProduct:async request=>{window.productWrites.push({kind:"create",request});return request.body;}};
function Harness(){
const [id,setId]=useState(window.newInvoice?0:7),[shown,setShown]=useState(true);
window.switchSource=setId;window.hide=()=>setShown(false);
return shown?<Editor key={id} id={id}/>:<div>unmounted</div>;
}
function Editor({id}){
const [invoice,setInvoice]=useState(()=>({...createEmptyInvoice("2026-10-25"),id,invoiceNo:"before-save",rowVersion:"native:1",items:Array.from({length:window.initialRows??1},(_,index)=>({...createEmptyInvoiceItem(id),poNumber:"PO-"+index,styleNo:"ZZ-1",styleName:"item",quantity:"1",unitPrice:"1"}))}));
const [message,setMessage]=useState(null),[success,setSuccessMessage]=useState(null),[baseline,setPersistedInvoiceDraft]=useState(null);
const [number,setNumber]=useState(0);window.number=number;
const [activeClient,setActiveClient]=useState(client),[productAllowed,setProductAllowed]=useState(true);
window.switchProductClient=()=>setActiveClient({...client});window.revokeProductPermission=()=>setProductAllowed(false);
const location=useLocation();window.locationState=location.state;window.currentRoute=location.pathname;
const mutations=useInvoicePersistenceOperations({client,invoice,invoiceId:id,isNew:id===0,acknowledgeItemHsFeedback:feedback=>items.acknowledgeHsFeedback(feedback),resetItemEditHistory:()=>window.resets++,
setConcurrencyMessage:setMessage,setInvoice,setMessage,setPersistedInvoiceDraft,setPersistedInvoiceStatus:()=>{},setSuccessMessage});
const [projectDetails]=useState(createInvoiceDetailsProjector);
const items=useInvoiceItemsWorkspace({projectDetails,client:activeClient,invoice,setInvoice,setSuccessMessage,isEditable:true,canSaveToProductLibrary:productAllowed,setMessage});
const hs=useInvoiceHsKnowledge(client,invoice.items[0]??null,true,(patch,result,feedback)=>items.patchItem(0,patch,feedback),()=>{});
window.hsMessage=hs.message;window.hsResults=hs.results;
window.actions={searchHs:hs.search,applyHs:()=>hs.apply(hs.results[0]),hs:()=>items.patchItem(0,{hsCode:"6109100000"},{queryText:"shirt",candidateCode:"6109100000",productName:"item",specification:"",accepted:true}),remove:()=>items.removeItem(0),undo:items.undoItemEdit,redo:items.redoItemEdit,save:()=>mutations.saveInvoiceMutation.mutate(normalizeInvoiceForSave(invoice,id)),product:()=>items.saveItemToProductLibrary(0),
paste:()=>{try{items.pasteItemTable(0,"styleNo",Array(5001).fill(["item"]));}catch(error){setMessage(error.message);}}};
window.baseline=baseline;window.invoice=invoice;window.saveBusy=mutations.saveInvoiceMutation.isPending;
const grid=window.gridMode?<InvoiceItemsEditor client={client} items={invoice.items} currency="USD" totals={invoice}
defaultSpareColumnCount={10} canRedoItemEdit={items.canRedoItemEdit} canUndoItemEdit={items.canUndoItemEdit}
canSaveToProductLibrary={false} canUseHsKnowledge={false} isProductLibraryBusy={false}
onAddItem={items.addItem} onApplyProductLibraryItem={items.applyProductLibraryItem} onChangeItem={items.patchItem}
onClearItemCells={cells=>{window.lastClearCount=cells.length;items.clearItemCells(cells)}}
onDuplicateItem={items.duplicateItem} onFillDownItemCells={cells=>{window.lastFillCount=cells.length;items.fillDownItemCells(cells)}}
onFillDownItemField={items.fillDownItemField} onMoveItem={items.moveItem} onPasteItemTable={items.pasteItemTable}
onRedoItemEdit={items.redoItemEdit} onRefreshProductLibrary={items.refreshProductLibrary} onOpenProductLibrary={items.openProductLibrary}
onRemoveItem={items.removeItem} onSaveItemToProductLibrary={items.saveItemToProductLibrary} onSearchProductLibrary={items.searchProductLibrary}
onUndoItemEdit={items.undoItemEdit} productLibraryMessage={null} productLibraryProducts={[]}
productLibraryPageNumber={1} productLibraryPageSize={30} productLibraryTotalCount={0} productLibraryTotalPages={1}
onProductLibraryPageChange={items.setProductLibraryPageNumber} onProductLibraryPageSizeChange={items.changeProductLibraryPageSize}
onHsKnowledgeFeedback={items.patchItem} unitOptions={[]}/>:null;
return <div><form onKeyDownCapture={handleEnterAsTabFormKeyDown} onSubmit={event=>event.preventDefault()}><NumberField label="rate" value={number} onChange={setNumber}/><input aria-label="invoice-number" value={invoice.invoiceNo} onChange={e=>setInvoice(current=>({...current,invoiceNo:e.target.value}))}/></form>
<button onClick={window.actions.save}>save</button><button onClick={window.actions.product}>product</button><button onClick={window.actions.paste}>paste</button>
<output data-message>{message}</output><output data-success>{success}</output><output data-product>{items.productLibraryMessage}</output>{grid}</div>;
}
window.finish=(index=0)=>{const item=window.requests[index];item.resolve({id:7,isUpdate:!window.newInvoice,invoice:{...item.request.body,id:7,rowVersion:"native:2",items:item.request.body.items.map((row,i)=>({...row,id:row.id||39+i,invoiceId:7}))}})};
createRoot(document.getElementById("root")).render(<MemoryRouter><QueryClientProvider client={queryClient}><ConfirmationProvider><Harness/></ConfirmationProvider></QueryClientProvider></MemoryRouter>);
` }, outfile:bundle,bundle:true,platform:"browser",format:"iife",jsx:"automatic",logLevel:"silent" });
const context=await launch();
let passed=0;
async function scenario(check,{isNew=false,gridMode=false,initialRows=1}={}){
  const page=await context.newPage();page.setDefaultTimeout(gridMode?20000:7000);const errors=[];page.on("pageerror",error=>errors.push(error.message));
  try{
    await page.setContent('<!doctype html><html lang="zh-CN"><title>Invoice save regression</title><div id="root"></div></html>');
    if(gridMode)await page.addStyleTag({content:".item-editor-frame{height:600px;overflow:auto}.item-editor-table{border-collapse:collapse}.item-editor-table tbody tr:not(.item-virtual-spacer-row){height:42px}.item-virtual-spacer-cell{padding:0;border:0}"});
    await page.evaluate(value=>Object.assign(window,value),{newInvoice:isNew,gridMode,initialRows});await page.addScriptTag({path:bundle});
    await page.getByRole("button",{name:"save",exact:true}).waitFor();await check(page);assert.deepEqual(errors,[]);passed++;
  }catch(error){if(errors.length)console.error("Browser errors:",errors);await page.screenshot({path:path.join(output,`failure-${passed}.png`),fullPage:false,timeout:5000}).catch(()=>{});throw error;}
  finally{await page.close();}
}
try{
  await scenario(async page=>{
    const cell=page.locator(".item-editor-table tbody input").nth(1);
    await cell.focus();
    await page.evaluate(()=>{window.focusedCell=document.activeElement;window.actions.save()});
    await page.waitForFunction(()=>window.requests.length===1);
    await page.evaluate(()=>window.finish());
    await page.waitForFunction(()=>window.invoice.items[0].id===39);
    assert.equal(await page.evaluate(()=>window.focusedCell===document.activeElement&&document.activeElement.isConnected),true,"assigning a saved row ID keeps the focused input and IME host mounted");
    await cell.fill("继续编辑");
    assert.equal(await cell.inputValue(),"继续编辑");
  },{gridMode:true});
  await scenario(async page=>{
    for(let n=0;n<8;n++){
      await page.evaluate(()=>window.actions.save());
      await page.waitForFunction(n=>window.requests.length===n+1,n);
      await page.evaluate(n=>window.finish(n),n);
      await page.waitForFunction(()=>!window.saveBusy);
    }
    assert.equal(await page.evaluate(()=>window.queryClient.getMutationCache().getAll().length),0);
  },{initialRows:5000});
  await scenario(async page=>{
    await page.getByRole("button",{name:"save",exact:true}).click();await page.waitForFunction(()=>window.requests.length===1);
    await page.getByLabel("invoice-number").fill("newer unsaved");await page.evaluate(()=>window.finish());
    await page.waitForFunction(()=>window.invoice.rowVersion==="native:2");
    assert.equal(await page.getByLabel("invoice-number").inputValue(),"newer unsaved");
    assert.equal(await page.evaluate(()=>window.baseline.invoiceNo),"before-save");assert.equal(await page.evaluate(()=>window.resets),0);
    assert.equal(await page.evaluate(()=>window.queryClient.getQueryState(["dashboard"]).isInvalidated),true);
    assert.equal(await page.evaluate(()=>window.queryClient.getQueryState(["query","invoices",{}]).isInvalidated),true);
    await page.getByRole("button",{name:"save",exact:true}).click();await page.waitForFunction(()=>window.requests.length===2);
    assert.equal(await page.evaluate(()=>window.requests[1].request.body.rowVersion),"native:2");await page.evaluate(()=>window.finish(1));
  });
  await scenario(async page=>{
    await page.getByRole("button",{name:"save",exact:true}).click();await page.waitForFunction(()=>window.requests.length===1);
    await page.getByLabel("invoice-number").fill("new after create");await page.evaluate(()=>window.finish());
    await page.waitForFunction(()=>window.currentRoute==="/invoices/7");
    assert.equal(await page.evaluate(()=>window.locationState.invoiceSaveContinuation.invoice.invoiceNo),"new after create");
    assert.equal(await page.evaluate(()=>window.locationState.invoiceSaveContinuation.invoice.rowVersion),"native:2");
  },{isNew:true});
  await scenario(async page=>{
    await page.getByRole("button",{name:"save",exact:true}).click();await page.waitForFunction(()=>window.requests.length===1);
    await page.evaluate(()=>window.switchSource(8));await page.waitForFunction(()=>window.invoice.id===8);
    await page.getByLabel("invoice-number").fill("source eight");await page.evaluate(()=>window.finish());
    await page.waitForFunction(()=>window.requests[0].signal.aborted);
    assert.equal(await page.getByLabel("invoice-number").inputValue(),"source eight");assert.equal(await page.evaluate(()=>window.invoice.id),8);
  });
  await scenario(async page=>{
    await page.getByRole("button",{name:"save",exact:true}).click();await page.waitForFunction(()=>window.requests.length===1);
    await page.evaluate(()=>window.hide());await page.getByText("unmounted",{exact:true}).waitFor();
    await page.evaluate(()=>window.requests[0].reject(new Error("late old failure")));
    await page.waitForFunction(()=>window.requests[0].signal.aborted);assert.equal(await page.locator("[data-message]").count(),0);
  });
  await scenario(async page=>{
    await page.getByRole("button",{name:"save",exact:true}).click();await page.waitForFunction(()=>window.requests.length===1);
    await page.evaluate(()=>{window.queryClient.invalidateQueries=async()=>{throw new Error("refresh failure")};window.finish()});
    await page.waitForFunction(()=>document.querySelector("[data-message]").textContent.includes("已保存"));
    assert.equal(await page.evaluate(()=>window.baseline.rowVersion),"native:2");
    assert.equal(await page.evaluate(()=>window.resets),1);
  });
  await scenario(async page=>{
    await page.evaluate(()=>{window.actions.save();window.actions.save()});await page.waitForFunction(()=>window.requests.length===1);
    await page.waitForFunction(()=>window.saveBusy===true);
    await page.evaluate(()=>window.finish());await page.waitForFunction(()=>window.invoice.rowVersion==="native:2");
    assert.equal(await page.evaluate(()=>window.requests.length),1);
  });
  await scenario(async page=>{
    await page.getByRole("button",{name:"product",exact:true}).click();await page.getByRole("button",{name:"更新商品",exact:true}).click();
    await page.waitForFunction(()=>window.productWrites.length===1);
    assert.equal(await page.evaluate(()=>window.productQuery.productCode),"ZZ-1");
    assert.equal(await page.evaluate(()=>window.productWrites[0].kind),"update");
    assert.equal(await page.evaluate(()=>window.productWrites[0].request.id),51);
    await page.getByRole("button",{name:"paste",exact:true}).click();
    assert.match(await page.locator("[data-message]").textContent(),/5000/);assert.equal(await page.evaluate(()=>window.invoice.items.length),1);
  });
  await scenario(async page=>{
    await page.evaluate(()=>window.ambiguousProducts=true);
    await page.getByRole("button",{name:"product",exact:true}).click();
    await page.waitForFunction(()=>document.querySelector("[data-product]").textContent.includes("多个同编码商品"));
    assert.equal(await page.evaluate(()=>window.productWrites.length),0,"ambiguous cross-company codes must never update the first record");
    assert.equal(await page.getByRole("button",{name:"更新商品",exact:true}).count(),0);
  });
  for(const change of ["switchProductClient","revokeProductPermission"]) await scenario(async page=>{
    await page.getByRole("button",{name:"product",exact:true}).click();
    await page.getByRole("button",{name:"更新商品",exact:true}).waitFor();
    await page.evaluate(change=>window[change](),change);
    await page.getByRole("button",{name:"更新商品",exact:true}).click();
    assert.equal(await page.evaluate(()=>window.productWrites.length),0,"late confirmation cannot write under a changed client or permission");
    assert.equal(await page.locator("[data-product]").textContent(),"");
    assert.equal(await page.evaluate(()=>window.queryClient.getMutationCache().getAll().length),0,"product commands retain no invoice item snapshots");
  });
  await scenario(async page=>{
    await page.evaluate(()=>{window.actions.product();window.actions.product()});
    await page.getByRole("button",{name:"更新商品",exact:true}).click();
    await page.waitForFunction(()=>window.productWrites.length===1);
    assert.equal(await page.evaluate(()=>window.queryClient.getMutationCache().getAll().length),0);
  });
  await scenario(async page=>{
    await page.evaluate(()=>window.actions.hs());
    await page.waitForFunction(()=>window.invoice.items[0].hsCode==="6109100000");
    await page.evaluate(()=>window.actions.remove());
    await page.waitForFunction(()=>window.invoice.items.length===0);
    await page.evaluate(()=>window.actions.undo());
    await page.waitForFunction(()=>window.invoice.items.length===1);
    await page.evaluate(()=>window.actions.save());
    await page.waitForFunction(()=>window.requests.length===1);
    assert.equal(await page.evaluate(()=>window.requests[0].request.body.pendingHsFeedback.length),1);
    await page.evaluate(()=>window.actions.remove());
    await page.waitForFunction(()=>window.invoice.items.length===0);
    await page.evaluate(()=>window.finish());
    await page.waitForFunction(()=>!window.saveBusy);
    await page.evaluate(()=>window.actions.undo());
    await page.waitForFunction(()=>window.invoice.items.length===1);
    await page.evaluate(()=>window.actions.save());
    await page.waitForFunction(()=>window.requests.length===2);
    assert.equal(await page.evaluate(()=>window.requests[1].request.body.pendingHsFeedback.length),0,"undo must not resubmit acknowledged learning");
  });
  await scenario(async page=>{
    await page.evaluate(()=>{window.annualReview=true;window.actions.searchHs()});
    await page.waitForFunction(()=>window.hsResults.length===1);
    await page.evaluate(()=>window.actions.applyHs());
    await page.waitForFunction(()=>window.hsMessage.includes("年度验证"));
    assert.equal(await page.evaluate(()=>window.invoice.items[0].hsCode),"");
    await page.evaluate(()=>{window.annualReview=false;window.actions.applyHs()});
    await page.waitForFunction(()=>window.invoice.items[0].hsCode==="6109100000");
  });
  await runInvoiceItemsGridCases(scenario);
  console.log(`Invoice save workspace UI: ${passed} passed; ${output}`);
}finally{await context.close();}
