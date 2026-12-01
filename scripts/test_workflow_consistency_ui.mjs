import assert from "node:assert/strict";
import { createReactUiFixture } from "./lib/react-ui-fixture.mjs";
const { web, require, bundle, source, launch } = createReactUiFixture("workflow-consistency-ui");
await require("esbuild").build({ stdin: { resolveDir: web, loader: "tsx", contents: `
import React from "react"; import {createRoot} from "react-dom/client";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {MemoryRouter} from "react-router-dom";
import {ConfirmationProvider} from ${source("ui/ConfirmationProvider.tsx")};
import {UnsavedChangesProvider} from ${source("ui/unsavedChangesGuard.tsx")};
import {WorkflowOperations} from ${source("features/oa/WorkflowOperations.tsx")};
import {WorkflowFulfillmentPanel} from ${source("features/oa/WorkflowFulfillmentPanel.tsx")};
import {ApprovalActivationsPanel} from ${source("features/oa/ApprovalActivationsPanel.tsx")};
import {createCommittedAuditLogFilters} from ${source("features/audit-logs/auditLogViewState.ts")};
window.writes=[]; window.candidates=[]; window.cancelled=[];
window.auditFilters=createCommittedAuditLogFilters;
const client={executeGeneralRequestWorkflow:async r=>{window.writes.push(r);return row},executeGeneralRequestFulfillment:async r=>{window.writes.push(r);return row},
listGeneralRequestWorkflowCandidates:async r=>{window.candidates.push(r);return {users:[{id:3,fullName:"合格办理人"}],nextCursor:null}},
listOaActivations:async r=>({totalCount:101,items:Array.from({length:Math.min(20,101-(r.pageNumber-1)*20)},(_,i)=>({id:String((r.pageNumber-1)*20+i+1),definitionKey:"general",definitionVersion:1,versionNumber:1,activateAt:"2026-12-02T00:00:00Z",state:"Blocked",failure:{code:"CONCURRENCY_CONFLICT",message:"办理分工已修改，请重新仿真发布。",issues:[],actions:["Refresh"],retryability:"AfterCorrection",outcome:"NotCommitted",requestId:"test"}}))})};
const row={id:1,kind:"general",companyScope:"C",versionNumber:7,workflowActions:["AddBefore"],reviewTaskKeys:["t"],
approvalPlan:{nodes:[{key:"n",name:"核验",kind:"Approval",phase:"Fulfillment",startedAt:"2026-12-01T00:00:00Z",revisionPolicy:{allowAddSigners:true}},{key:"n2",name:"另一核验",kind:"Approval",phase:"Fulfillment",startedAt:"2026-12-01T00:00:00Z",revisionPolicy:{allowAddSigners:true}}],steps:[{stage:0,taskKey:"t",status:"Waiting"},{stage:1,taskKey:"t2",status:"Waiting"}]},
workflowTasks:[{nodeKey:"n",taskKey:"t",name:"办理核验",state:"Active",kind:"Handling",action:"complete",canExecute:true,reviewPoints:[],materialPolicy:{verificationFields:[]}}]};
const cache=new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}});
function App(){const [current,setCurrent]=React.useState(row);const [mode,setMode]=React.useState("workflow");window.refresh=clear=>setCurrent(r=>({...r,versionNumber:r.versionNumber+1,...(clear==="workflow"?{workflowActions:[]}:{workflowTasks:[]})}));window.mode=setMode;
return mode==="workflow"?<WorkflowOperations client={client} row={current}/>:mode==="fulfillment"?<WorkflowFulfillmentPanel client={client} user={{businessTimeZone:"Asia/Shanghai"}} row={current}/>:<ApprovalActivationsPanel client={client} timeZone="Asia/Shanghai" rules={[{key:"general",name:"申请"}]} busy={false} onCancel={entry=>window.cancelled.push(entry.id)}/>;}
createRoot(document.getElementById("root")).render(<QueryClientProvider client={cache}><MemoryRouter><ConfirmationProvider><UnsavedChangesProvider><App/></UnsavedChangesProvider></ConfirmationProvider></MemoryRouter></QueryClientProvider>);
` }, outfile: bundle, bundle: true, platform: "browser", format: "iife", jsx: "automatic", logLevel: "silent" });
const context = await launch();
try {
  const page = await context.newPage(); page.setDefaultTimeout(10000);
  const errors=[];page.on("pageerror",error=>errors.push(error.message));
  await page.goto("about:blank");
  await page.setContent('<html lang="zh-CN"><title>Workflow consistency</title><div id="root"></div></html>');
  await page.addScriptTag({path:bundle});
  await page.getByRole("button",{name:"流程操作",exact:true}).click();
  await page.getByLabel("操作原因").fill("基于旧版本核对");
  await page.getByLabel("新增审批人").selectOption("3");
  await page.waitForFunction(()=>window.candidates.length===1);
  assert.equal(await page.evaluate(()=>window.candidates[0].targetNodeKey),"n");
  await page.evaluate(()=>window.refresh("workflow"));
  await page.getByText("申请已更新，请关闭此窗口，重新核对后操作。").waitFor();
  assert(await page.getByRole("button",{name:"前加签",exact:true}).isDisabled());
  assert.equal(await page.getByLabel("操作原因").inputValue(),"基于旧版本核对");
  await page.evaluate(()=>window.mode("fulfillment"));
  await page.getByRole("button",{name:"办理此节点"}).click();
  await page.getByLabel("实际办理说明").fill("旧版本办理资料");
  await page.evaluate(()=>window.refresh());
  await page.getByText("申请已更新，请关闭此窗口，重新核对后办理。").waitFor();
  assert(await page.getByRole("button",{name:"保存办理结果"}).isDisabled());
  assert.deepEqual(await page.evaluate(()=>window.writes),[]);
  await page.evaluate(()=>window.mode("activations"));
  await page.getByRole("button",{name:"末页",exact:true}).click();
  await page.waitForFunction(()=>document.querySelectorAll('li').length===1);
  await page.getByText("办理分工已修改，请重新仿真发布。",{exact:false}).waitFor();
  await page.getByRole("button",{name:"取消定时启用"}).click();
  assert.deepEqual(await page.evaluate(()=>window.cancelled),["101"]);
  const dates = await page.evaluate(()=>{
    const base={invoiceKeyword:"",entityName:"",action:"",userId:"",keyword:"",enableDateRange:true,retentionDays:"180",pageSize:20};
    return ["2026-03-08T02:30","2026-11-01T01:30", ""].map(startTime=>{try{window.auditFilters({...base,startTime,endTime:"2026-12-01T12:00"},"America/New_York");return "accepted"}catch(error){return error.message}});
  });
  assert(dates.every(message=>message!=="accepted"));
  assert.deepEqual(errors,[]);
  console.log("Workflow consistency passed: stale drafts, node-scoped candidates, 101st activation, structured failure and strict audit dates.");
} finally { await context.close(); }
