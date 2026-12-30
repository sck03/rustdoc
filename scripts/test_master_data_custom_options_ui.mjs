import assert from "node:assert/strict";
import path from "node:path";
import { createReactUiFixture } from "./lib/react-ui-fixture.mjs";

const { web, output, require, bundle, source, launch } = createReactUiFixture("master-data-custom-options-ui");
await require("esbuild").build({ stdin: { loader: "tsx", resolveDir: web, contents: `
import React from "react";import {createRoot} from "react-dom/client";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {MemoryRouter,Routes,Route} from "react-router";
import {MasterDataEditorRoute} from ${source("features/master-data/MasterDataPages.tsx")};
import {PermissionAccessProvider} from ${source("app/PermissionAccessContext.tsx")};
import {ConfirmationProvider} from ${source("ui/ConfirmationProvider.tsx")};
import {UnsavedChangesProvider} from ${source("ui/unsavedChangesGuard.tsx")};
import {queryKeys} from ${source("api/queryKeys.ts")};
import {ApiError} from ${source("api/index.ts")};
const config=window.testConfig;window.calls=[];
const queries=new QueryClient({defaultOptions:{queries:{retry:false,refetchOnWindowFocus:false},mutations:{retry:false}}});
window.queries=queries;
// A prior screen may have cached candidates; lack of view permission must still hide them.
queries.setQueryData(queryKeys.customOptionsGroup("master-data-payees"),{PayeeCategory:["缓存分类"]},{updatedAt:0});
let record={id:1,name:"测试收款人",category:"原分类",bankName:"",rmbAccount:"",usdAccount:"",contactPerson:"",phone:"",notes:"",rowVersion:"native:1"};
let options=["已有分类"];
const client={
  getPayee:async()=>({...record}),
  updatePayee:async input=>{window.calls.push({name:"updatePayee",input});
    if(config.masterConflict)throw new ApiError(409,"Conflict",JSON.stringify({code:"ConcurrencyConflict",message:"收款人已由其他用户更新，请重新加载。"}));
    record={...input.body,id:1,rowVersion:"native:2"};return {...record};},
  listCustomOptions:async input=>{window.calls.push({name:"listCustomOptions",input});
    if(config.readError||(config.refreshError&&window.calls.some(call=>call.name==="saveCustomOption")))throw new Error("分类候选项读取服务不可用");
    return {optionType:input.optionType,options:[...options],allowCustomValues:true};},
  saveCustomOption:async input=>{window.calls.push({name:"saveCustomOption",input});
    if(config.writeError)throw new Error("缺少分类候选项操作权限，请联系管理员授权");
    options.push(input.body.value);return {optionType:input.optionType,options:[...options],allowCustomValues:true};},
};
const permissions=["view",...(config.masterReadonly?[]:["operate"])].map(action=>({resourceKey:"document.master-data",action,dataScope:"all"}));
permissions.push(...config.actions.map(action=>({resourceKey:"document.custom-options",action,dataScope:"all"})));
createRoot(document.getElementById("root")).render(<MemoryRouter initialEntries={["/master-data/payees/1"]}><QueryClientProvider client={queries}>
  <PermissionAccessProvider permissions={permissions}><ConfirmationProvider><UnsavedChangesProvider><Routes>
    <Route path="/master-data/:entityKey/:recordKey" element={<MasterDataEditorRoute client={client} mode="edit"/>}/>
  </Routes></UnsavedChangesProvider></ConfirmationProvider></PermissionAccessProvider>
</QueryClientProvider></MemoryRouter>);
` }, outfile: bundle, bundle: true, platform: "browser", format: "iife", jsx: "automatic", logLevel: "silent" });

const context = await launch();
let passed = 0;
async function scenario(config, check) {
  const page = await context.newPage(), errors = [];
  page.setDefaultTimeout(7000);
  page.on("pageerror", error => errors.push(error.message));
  try {
    await page.setContent('<!doctype html><html lang="zh-CN"><title>收款人分类权限</title><div id="root"></div></html>');
    await page.evaluate(config => { window.testConfig = config; }, config);
    await page.addScriptTag({ path: bundle });
    await page.getByLabel(/^名称(?:必填)?$/).waitFor();
    await page.waitForFunction(() => window.queries.isFetching() === 0);
    await check(page);
    assert.deepEqual(errors, []);
    passed++;
  } catch (error) {
    await page.screenshot({ path: path.join(output, `failure-${passed}.png`), fullPage: true });
    throw error;
  } finally { await page.close(); }
}
const category = page => page.getByLabel("分类", { exact: true });
const calls = (page, name) => page.evaluate(name => window.calls.filter(call => call.name === name), name);
const choose = async (page, value = "新分类") => {
  await category(page).fill(value);
  await page.getByLabel(/^名称(?:必填)?$/).click();
};
const saveRecord = async (page, value = "新分类") => {
  await page.locator("form.entity-form").evaluate(form => form.requestSubmit());
  await page.waitForFunction(() => window.calls.some(call => call.name === "updatePayee"));
  assert.equal((await calls(page, "updatePayee"))[0].input.body.category, value);
  assert.equal(await category(page).inputValue(), value);
};

try {
  await scenario({ actions: [] }, async page => {
    assert.equal((await calls(page, "listCustomOptions")).length, 0);
    assert.equal(await page.locator("datalist option").count(), 0);
    await choose(page);
    await saveRecord(page);
    assert.equal((await calls(page, "saveCustomOption")).length, 0);
  });
  await scenario({ actions: ["view"] }, async page => {
    assert.equal((await calls(page, "listCustomOptions")).length, 1);
    assert.deepEqual(await page.locator("datalist option").evaluateAll(nodes => nodes.map(node => node.value)), ["已有分类"]);
    await choose(page);
    await saveRecord(page);
    assert.equal((await calls(page, "saveCustomOption")).length, 0);
  });
  await scenario({ actions: ["operate"] }, async page => {
    assert.equal((await calls(page, "listCustomOptions")).length, 0);
    assert.equal(await page.locator("datalist option").count(), 0);
    await choose(page);
    await page.waitForFunction(() => window.calls.some(call => call.name === "saveCustomOption"));
    await saveRecord(page);
    assert.equal((await calls(page, "listCustomOptions")).length, 0);
  });
  await scenario({ actions: ["view", "operate"] }, async page => {
    await choose(page);
    await page.locator('datalist option[value="新分类"]').waitFor({ state: "attached" });
    await choose(page, "已有分类");
    await saveRecord(page, "已有分类");
    assert.equal((await calls(page, "saveCustomOption")).length, 1);
  });
  await scenario({ actions: ["view", "operate"], writeError: true }, async page => {
    await choose(page);
    await page.getByText("分类候选项保存失败：缺少分类候选项操作权限，请联系管理员授权", { exact: true }).waitFor();
    assert.equal(await category(page).inputValue(), "新分类");
    await saveRecord(page);
  });
  await scenario({ actions: ["view"], readError: true }, async page => {
    await page.getByText("分类候选项未能加载", { exact: true }).waitFor();
    await page.getByText("分类候选项读取服务不可用", { exact: true }).waitFor();
    await choose(page);
    await saveRecord(page);
  });
  await scenario({ actions: ["view", "operate"], refreshError: true }, async page => {
    await choose(page);
    await page.getByText("分类候选项已保存，但重新加载失败：分类候选项读取服务不可用", { exact: true }).waitFor();
    await saveRecord(page);
    assert.equal((await calls(page, "saveCustomOption")).length, 1);
  });
  await scenario({ actions: ["view", "operate"], masterReadonly: true }, async page => {
    assert.equal(await category(page).isDisabled(), true);
    assert.equal(await page.getByRole("button", { name: "保存", exact: true }).count(), 0);
    assert.equal((await calls(page, "saveCustomOption")).length, 0);
  });
  await scenario({ actions: ["view", "operate"], masterConflict: true, writeError: true }, async page => {
    await page.locator("form.entity-form").evaluate(form => form.requestSubmit());
    await page.getByText("收款人已由其他用户更新，请重新加载。", { exact: true }).waitFor();
    await choose(page);
    await page.getByText("分类候选项保存失败：缺少分类候选项操作权限，请联系管理员授权", { exact: true }).waitFor();
    assert.equal(await page.locator(".concurrency-conflict-notice").count(), 1);
    await page.getByText("收款人已由其他用户更新，请重新加载。", { exact: true }).waitFor();
  });
  console.log(`Master-data custom options UI: ${passed} passed; ${output}`);
} finally { await context.close(); }
