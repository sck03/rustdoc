import assert from "node:assert/strict";
import { createReactUiFixture } from "./lib/react-ui-fixture.mjs";

const {web, require, source, launch} = createReactUiFixture("project-refinement-ui");
const bundle = await require("esbuild").build({stdin:{resolveDir:web,loader:"tsx",contents:
`import React,{useState} from "react";import {createRoot} from "react-dom/client";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {ApprovalMaterialPolicyEditor} from ${source("features/oa/ApprovalMaterialPolicyEditor.tsx")};
import {ApprovalStagesEditor} from ${source("features/oa/ApprovalStagesEditor.tsx")};
import {PagedReferencePicker} from ${source("features/oa/PagedReferencePicker.tsx")};
import {ApiError} from ${source("api/index.ts")};
import {acknowledgedCommands} from ${source("features/office/officeCommands.ts")};
import {requiresReceipt} from ${source("api/errorRecovery.ts")};
import {materialVisible,setMaterialVisible} from ${source("features/oa/materialPolicyModel.ts")};
const queryClient=new QueryClient({defaultOptions:{queries:{retry:false}}});
window.calls=[];window.queryClient=queryClient;
const client={getUnitApproverOptions:async(request,{signal})=>{window.calls.push(request);return {items:[],selected:[],nextCursor:null};}};
const stage={key:"copy",name:"抄送",kind:"Copy",phase:"Decision",dependsOn:[],source:"Named",approverUserIds:[],decision:"All",selfApproval:"Skip",repeatedApprover:"Allow",conditions:[],dueHours:48};
function Harness(){const [policy,setPolicy]=useState({visibleFields:["title"],hiddenFields:["formValues.items"]});const [selected,setSelected]=useState("1");window.policy=policy;
return <><ApprovalMaterialPolicyEditor value={policy} onChange={setPolicy} form={{fields:[{key:"items",label:"明细",kind:"Table",columns:[{key:"price",label:"价格",kind:"Decimal"}]}]}}/>
<ApprovalStagesEditor client={client} stages={[stage,{...stage,key:"return",name:"归还",kind:"Handling",phase:"Fulfillment",handlingAction:"Return",escalations:[{afterHours:24,action:"NotifySupervisor",target:{source:"Named",userIds:[]}}]}]} units={[]} definitions={[]} definition={{kind:"supply"}} currentCompanyCode="A" onChange={()=>{}}/>
<PagedReferencePicker queryKey={["test-references"]} label="分页项目" emptyLabel="请选择" value={selected} onChange={setSelected} load={async(page,size,signal)=>({totalCount:10000,items:Array.from({length:size},(_,i)=>({id:String((page-1)*size+i+1),name:"项目"+((page-1)*size+i+1),code:"P"}))})}/></>}
window.verifyRecovery=async()=>{let receipts=0,details=0,sends=0;const client={getGeneralRequestCommandResult:async()=>{receipts++;return{}},getGeneralRequest:async()=>{details++;return{id:1}}};
const error=(status,body)=>new ApiError("failed",status,JSON.stringify(body));
const recover=acknowledgedCommands(client,"GeneralRequest");
const result=await recover(1,{commandKey:"key"},undefined,async()=>{sends++;throw error(500,{outcome:"Unknown",retryability:"CheckReceipt"})});
let rejected=false;try{await recover(1,{commandKey:"key2"},undefined,async()=>{sends++;throw error(503,{outcome:"NotCommitted",retryability:"AfterCorrection"})})}catch{rejected=true}
return {receipts,details,sends,result,rejected,transport:requiresReceipt(new TypeError("offline")),hidden:materialVisible({hiddenFields:["formValues.items"]},"formValues.items.*.price"),whitelist:materialVisible({visibleFields:["title"]},"reason"),preserved:setMaterialVisible({hiddenFields:["formValues.items.*.price"]},"formValues.items",false).hiddenFields};};
createRoot(document.getElementById("root")).render(<QueryClientProvider client={queryClient}><Harness/></QueryClientProvider>);`},bundle:true,write:false,platform:"browser",format:"iife",jsx:"automatic",logLevel:"silent"});
const context=await launch();
try {
  const page=await context.newPage(), errors=[];
  page.on("pageerror",error=>errors.push(error.message));
  await page.setContent('<!doctype html><html lang="zh-CN"><title>Project refinement</title><div id="root"></div></html>');
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  await page.getByText("节点材料与核验要求",{exact:true}).first().click();
  assert.equal(await page.getByRole("checkbox",{name:"事项标题",exact:true}).isChecked(),true);
  assert.equal(await page.getByRole("checkbox",{name:"事项说明",exact:true}).isChecked(),false);
  assert.equal(await page.getByRole("checkbox",{name:"明细 · 价格",exact:true}).isDisabled(),true);
  await page.getByRole("checkbox",{name:"事项说明",exact:true}).check();
  assert.deepEqual(await page.evaluate(()=>window.policy.visibleFields),["title","reason"]);
  await page.getByRole("checkbox",{name:"明细",exact:true}).check();
  await page.getByRole("checkbox",{name:"明细 · 价格",exact:true}).uncheck();
  assert.equal(await page.getByRole("checkbox",{name:"明细",exact:true}).evaluate(el=>el.indeterminate),true);
  await page.waitForFunction(()=>window.calls.some(r=>r.nodeKind==="Handling"));
  assert.equal(await page.evaluate(()=>window.calls.some(r=>r.nodeKind==="Copy"&&r.kind==="supply"&&r.companyCode==="A")),true);
  assert.equal(await page.evaluate(()=>window.calls.some(r=>r.phase==="Fulfillment"&&r.handlingAction==="Return"&&r.nodeKind==="Handling")),true);
  const picker=page.getByRole("combobox",{name:"分页项目",exact:true});
  await picker.locator('option[value="1"]').waitFor({state:"attached"});
  const next=page.getByRole("button",{name:"下一页",exact:true}).last();
  for(let i=0;i<5;i++){await next.click();await picker.locator('option[value="'+((i+1)*40+1)+'"]').waitFor({state:"attached"});}
  assert.equal(await picker.locator("option").count(),42);
  assert.equal(await picker.locator('option[value="1"]').textContent(),"项目1 · P");
  await page.waitForFunction(()=>window.queryClient.getQueryCache().findAll({queryKey:["test-references"]}).length===1);
  const result=await page.evaluate(()=>window.verifyRecovery());
  assert.deepEqual(result,{receipts:1,details:1,sends:2,result:{id:1},rejected:true,transport:true,hidden:false,whitelist:false,preserved:["formValues.items.*.price","formValues.items"]});
  assert.deepEqual(errors,[]);
  console.log("Project refinement UI: material hierarchy, node candidate context, bounded pages and receipt recovery passed.");
} finally {await context.close();}
