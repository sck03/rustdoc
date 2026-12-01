import assert from "node:assert/strict";
import { createReactUiFixture } from "./lib/react-ui-fixture.mjs";
const { web, output, require, bundle, source, launch } = createReactUiFixture("workflow-versions-ui");
await require("esbuild").build({ stdin: { resolveDir: web, loader: "tsx", contents: `
import React from "react"; import {createRoot} from "react-dom/client";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {ApprovalSubflowEditor} from ${source("features/oa/ApprovalSubflowEditor.tsx")};
import {ApprovalDefinitionHistory} from ${source("features/oa/ApprovalDefinitionHistory.tsx")};
import {RuntimeMetricsSection} from ${source("features/settings/RuntimeMetricsSection.tsx")};
const cache=new QueryClient({defaultOptions:{queries:{retry:false}}});
window.versionReads=[];window.failDetail=true;window.holdDetail=false;
const summaries=Array.from({length:105},(_,i)=>({id:105-i,version:105-i,publishedAt:"2026-11-29T00:00:00Z",publishedBy:1}));
const definition={key:"child",name:"子流程",stages:[{key:"verify",name:"历史核验节点",materialPolicy:{verificationFields:[{key:"amount",label:"核验金额"}]}}]};
const client={listOaDefinitionVersions:async r=>({items:summaries.slice((r.pageNumber-1)*r.pageSize,r.pageNumber*r.pageSize),totalCount:105}),
getOaDefinitionVersion:async(r,{signal})=>{window.versionReads.push(r.version);signal.addEventListener("abort",()=>window.detailAborted=true);if(window.failDetail)throw new Error("发布详情暂时不可用");if(window.holdDetail)await new Promise(resolve=>window.releaseDetail=resolve);window.detailAborted=signal.aborted;return {id:r.version,version:r.version,definition,publishedAt:"2026-11-29T00:00:00Z",publishedBy:1}},
diffOaDefinitions:async()=>({changes:[]}),
getRuntimeMetrics:async()=>({workflowSchedule:{ticks:3,lastErrorStatus:503,blocked:true,threadAlive:true,lastSuccessAt:"2026-12-01T00:00:00Z"},storage:{leased:1,capacity:4,failed:false,writeCoordinatorFailed:false,writeWait:{p95UpperBoundMicroseconds:1000}},jobs:{active:0,retainedInputBytes:0,retainedOutputBytes:0,downloadMemory:{reservedBytes:0,capacityBytes:100},failed:true,stopping:true,retentionFailure:"输出目录不可写"},http:{requestCapacity:4,availableRequestSlots:4,queuedRequests:0,queueCapacity:8,responseMemory:{reservedBytes:0,capacityBytes:100,rejections:0},downloadTimeouts:0,downloadReadErrors:2,logWriteErrors:3}})};
function App(){const [value,setValue]=React.useState({definitionKey:"child",version:1,outputs:[{nodeKey:"verify",verificationKey:"amount",target:"amount",required:true}]});const [owner,setOwner]=React.useState(client);window.changeClient=()=>setOwner({...client});window.cache=cache;return <><form id="subflow"><ApprovalSubflowEditor client={owner} value={value} onChange={setValue} definitionKeys={[{key:"child",name:"子流程"}]}/></form><div id="history"><ApprovalDefinitionHistory client={owner} definitionKey="child" onCopy={d=>window.copied=d}/></div><RuntimeMetricsSection client={owner}/></>;}
createRoot(document.getElementById("root")).render(<QueryClientProvider client={cache}><App/></QueryClientProvider>);
` }, outfile: bundle, bundle: true, platform: "browser", format: "iife", jsx: "automatic", logLevel: "silent" });
const context = await launch();
try {
  const page = await context.newPage(); page.setDefaultTimeout(10000);
  const errors=[];page.on("pageerror",error=>errors.push(error.message));
  await page.setContent('<html lang="zh-CN"><title>Workflow versions</title><div id="root"></div></html>');
  await page.addScriptTag({path:bundle});
  const form=page.locator("#subflow");
  await form.getByText(/版本 1 读取失败/).waitFor();
  await page.evaluate(()=>window.failDetail=false);
  await form.getByRole("button",{name:"重试绑定版本"}).click();
  await form.getByText("结果输出（1）",{exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('#subflow').checkValidity());
  assert.equal(await form.getByLabel("结果节点",{exact:true}).inputValue(),"verify");
  assert.equal(await form.getByLabel("核验字段",{exact:true}).inputValue(),"amount");
  assert.equal(await form.getByLabel("固定发布版本").inputValue(),"1");
  for(let i=0;i<3;i++)await form.getByRole("button",{name:"下一页",exact:true}).click();
  assert.equal(await form.getByLabel("固定发布版本").inputValue(),"1");
  const history=page.locator("#history");await history.getByText("发布版本与差异",{exact:true}).click();
  await history.getByLabel("比较起始版本").selectOption("105");
  await history.getByRole("button",{name:"末页",exact:true}).click();
  await history.getByLabel("比较目标版本").selectOption("1");
  assert.equal(await history.getByLabel("比较起始版本").inputValue(),"105");
  await history.getByText("两个版本内容一致。",{exact:true}).waitFor();
  await page.evaluate(()=>window.holdDetail=true);
  await history.getByRole("button",{name:"复制此版本为当前草稿"}).last().click();
  await page.waitForFunction(()=>window.releaseDetail);
  await page.evaluate(()=>window.changeClient());
  await page.waitForFunction(()=>window.detailAborted===true);
  await page.evaluate(()=>window.releaseDetail());
  assert.equal(await page.evaluate(()=>window.copied),undefined);
  await page.evaluate(()=>window.holdDetail=false);
  await history.getByRole("button",{name:"复制此版本为当前草稿"}).last().click();
  await page.waitForFunction(()=>window.copied?.name==="子流程");
  const queries=await page.evaluate(()=>window.cache.getQueryCache().getAll().filter(q=>q.queryKey[2]==="versions").map(q=>q.state.data));
  assert(queries.length<=2,"only the two observed pages remain cached");
  assert(queries.every(page=>page.items.length<=20&&page.items.every(row=>!row.definition)));
  await page.getByText(/文件任务服务异常/).waitFor();await page.getByText(/任务清理失败：输出目录不可写/).waitFor();
  await page.getByText(/日志写入失败累计 3/).waitFor();await page.getByText(/文件下载读取失败累计 2/).waitFor();
  await page.getByText(/调度已停止自动执行/).waitFor();
  assert.deepEqual(errors,[]);
  console.log('Workflow version UI passed: bound version outside first 100, retry, bounded pages, copy cancellation and diagnostics; '+output);
} finally { await context.close(); }
