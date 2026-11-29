import assert from "node:assert/strict";
import { createReactUiFixture } from "./lib/react-ui-fixture.mjs";

const { web, require, source, launch } = createReactUiFixture("approval-account-picker-ui");
const bundle = await require("esbuild").build({ stdin: { resolveDir: web, loader: "tsx", contents: `
import React,{useState} from "react"; import {createRoot} from "react-dom/client";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {ApprovalAccountPicker} from ${source("features/oa/ApprovalAccountPicker.tsx")};
const rows=Array.from({length:24},(_,i)=>({id:24-i,fullName:"人员"+(24-i),username:"account-"+(24-i),departmentId:"GENERAL",contexts:[{id:"base",name:"主身份",departmentId:"GENERAL"}]}));
window.calls=[];
const client={getUnitApproverOptions:async(request,{signal})=>{
  window.calls.push({request,signal});
  if(request.keyword==="fail")throw new Error("人员查询不可用");
  const candidates=rows.filter(row=>(!request.beforeId||row.id<request.beforeId)&&(!request.keyword||row.fullName===request.keyword));
  const items=candidates.slice(0,20),ids=request.selectedIds.split(",").map(Number);
  return {items,selected:rows.filter(row=>ids.includes(row.id)),nextCursor:candidates.length>20?items.at(-1).id:null};
}};
function Harness(){const [values,setValues]=useState([24]);window.values=values;
return <form><ApprovalAccountPicker client={client} companyCode="A" label="责任人员" multiple values={values} onChange={setValues}/></form>}
createRoot(document.getElementById("root")).render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><Harness/></QueryClientProvider>);
` }, write: false, bundle: true, platform: "browser", format: "iife", jsx: "automatic", logLevel: "silent" });
const context = await launch();
try {
  const page = await context.newPage(), errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.setContent('<!doctype html><html lang="zh-CN"><title>Account options</title><div id="root"></div></html>');
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const select = page.getByRole("listbox", { name: "责任人员", exact: true });
  await select.locator('option[value="24"]').waitFor();
  await page.getByRole("button", { name: "下一页", exact: true }).click();
  await select.locator('option[value="1"]').waitFor();
  assert.equal(await select.locator('option[value="24"]').textContent(), "人员24 · account-24");
  await select.selectOption(["24", "1"]);
  await page.waitForFunction(() => window.values.length === 2);
  await page.getByRole("searchbox", { name: "查找姓名或账号", exact: true }).fill("人员12");
  await select.locator('option[value="12"]').waitFor();
  assert.equal(await page.getByRole("button", { name: "上一页", exact: true }).isDisabled(), true);
  assert.deepEqual(await select.evaluate(el => Array.from(el.selectedOptions, o => Number(o.value)).sort((a,b)=>a-b)), [1,24]);
  await select.selectOption(["1","12","24"]);
  await page.waitForFunction(() => window.values.length === 3);
  await page.getByRole("searchbox").fill("fail");
  await page.getByText("人员查询不可用", { exact: false }).waitFor();
  assert.deepEqual(await page.evaluate(() => window.values.slice().sort((a,b)=>a-b)), [1,12,24]);
  assert.equal(await page.evaluate(() => window.calls.every(({request})=>request.companyCode==="A"&&request.purpose==="Approval"&&request.pageSize===20)), true);
  assert.deepEqual(errors, []);
  console.log("Approval account picker: pagination, search reset, retained selection and query failure passed.");
} finally { await context.close(); }
