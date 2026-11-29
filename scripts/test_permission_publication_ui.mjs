import assert from "node:assert/strict";
import { createReactUiFixture } from "./lib/react-ui-fixture.mjs";
const { web, output, require, bundle, source, launch } = createReactUiFixture("permission-publication-ui");
await require("esbuild").build({ stdin: { resolveDir: web, loader: "tsx", contents: `
import React from "react"; import {createRoot} from "react-dom/client";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {PermissionPublicationActions} from ${source("features/settings/PermissionPublicationActions.tsx")};
const cache=new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}});
window.requests=[];window.failTargets=true;
const targets=Array.from({length:31},(_,i)=>({kind:"Unit",id:String(i+1),expectedVersion:i+2,label:"身份"+(i+1)}));
const versions=Array.from({length:22},(_,i)=>({schemeId:"7",version:22-i,publishedAt:"2026-11-29T00:00:00Z"}));
const client={getPermissionSchemeTargets:async r=>{window.requests.push(r);if(window.failTargets)throw new Error("身份目录暂时不可用");const rows=targets.filter(t=>!r.keyword||t.label.includes(r.keyword));return {items:rows.slice((r.pageNumber-1)*r.pageSize,r.pageNumber*r.pageSize),totalCount:rows.length,pageNumber:r.pageNumber,pageSize:r.pageSize}},
getPermissionSchemeVersions:async r=>({items:versions.slice((r.pageNumber-1)*20,r.pageNumber*20),totalCount:22,pageNumber:r.pageNumber,pageSize:20}),
previewPermissionSchemeApplication:async r=>{window.preview=r.body;return {targets:r.body.targets}},applyPermissionSchemeVersion:async r=>{window.applied=r.body;return {targets:r.body.targets}}};
createRoot(document.getElementById("root")).render(<QueryClientProvider client={cache}><PermissionPublicationActions client={client} scheme={{id:7,publishedVersion:22,versionNumber:4}} targetKind="Unit" disabled={false} onPublished={()=>{}}/></QueryClientProvider>);
` }, outfile: bundle, bundle: true, platform: "browser", format: "iife", jsx: "automatic", logLevel: "silent" });
const context=await launch();
try {
  const page=await context.newPage();page.setDefaultTimeout(10000);const errors=[];page.on("pageerror",e=>errors.push(e.message));
  await page.setContent('<html lang="zh-CN"><title>Permission publication</title><div id="root"></div></html>');
  await page.addScriptTag({path:bundle});await page.getByText("发布版本与权限应用",{exact:true}).click();
  await page.getByRole("alert").filter({hasText:"身份目录暂时不可用"}).waitFor();
  assert.equal(await page.getByText(/尚无可应用/).count(),0);
  await page.evaluate(()=>window.failTargets=false);await page.getByRole("button",{name:"重试",exact:true}).click();
  await page.getByLabel("身份1",{exact:true}).check();await page.getByRole("button",{name:"下一页",exact:true}).click();
  await page.getByLabel("身份31",{exact:true}).check();await page.getByText(/已选 2 \/ 200/).waitFor();
  await page.getByRole("button",{name:"较早版本",exact:true}).click();
  await page.getByLabel("权限发布版本").selectOption("1");await page.getByLabel("发布或应用原因").fill("分页应用回归");
  await page.getByRole("button",{name:"预览所选身份影响"}).click();await page.waitForFunction(()=>window.preview);
  assert.deepEqual(await page.evaluate(()=>window.preview.targets),[{kind:"Unit",id:"1",expectedVersion:2},{kind:"Unit",id:"31",expectedVersion:32}]);
  assert.equal(await page.evaluate(()=>window.preview.version),1);
  await page.getByRole("button",{name:"应用所选发布版本",exact:true}).click();await page.waitForFunction(()=>window.applied);
  await page.getByRole("status").filter({hasText:"已应用到 2"}).waitFor();assert.deepEqual(errors,[]);
  console.log(`Permission publication UI passed: errors/retry, cross-page identities/version snapshots, older versions and application; ${output}`);
} finally { await context.close(); }
