import assert from 'node:assert/strict';
import { createReactUiFixture } from './lib/react-ui-fixture.mjs';
const { web, require, bundle, source, launch } = createReactUiFixture('print-cancellation-ui');
await require('esbuild').build({ stdin: { resolveDir: web, loader: 'tsx', contents: `
import React from 'react'; import {createRoot} from 'react-dom/client';
import {MemoryRouter} from 'react-router-dom';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {printReportPreviewHtml} from ${source('features/reports/printReportPreview.ts')};
import {usePaymentReportOutput} from ${source('features/payments/usePaymentReportOutput.ts')};
import {UnitMembersPanel} from ${source('features/organization/UnitMembersPanel.tsx')};
window.printCalls=0;window.cancelled=false;window.failures=[];
const create=document.createElement.bind(document);
document.createElement=function(name,...args){const element=create(name,...args);if(name==='iframe'){
 const loaded=element.addEventListener.bind(element);
 element.addEventListener=function(type,handler,options){if(type==='load') return loaded(type,event=>{
   const doc=element.contentDocument,view=element.contentWindow;
   Object.defineProperty(doc,'fonts',{configurable:true,value:{ready:new Promise(resolve=>window.releasePrint=()=>{
     const active=element.contentWindow;if(active)active.print=()=>{window.printCalls++;active.dispatchEvent(new Event('afterprint'));};resolve();
   })}});
   view.print=()=>{window.printCalls++;view.dispatchEvent(new Event('afterprint'));};
   handler(event);
 },options);return loaded(type,handler,options);};
 }return element;};
const client={getUnitMembers:async()=>({unitId:'u',pageNumber:1,pageSize:30,totalCount:1,departments:[{code:'D',name:'业务部'}],items:[{
 personId:1,fullName:'任职测试',employeeNumber:'001',status:'Departed',appointments:[{id:'a',departmentId:'D',jobTitle:'经理',isPrimary:true,isEffective:false,startsOn:'2026-01-01',endsOn:'2026-11-28'}]}]})};
function Output({id}){window.output=usePaymentReportOutput(client,{paymentId:id,templatePath:'test',defaultFileName:'test',defaultExportDirectory:'',canPrint:true,canExport:true});return <button onClick={()=>window.output.print('<p>print</p>')}>打印测试</button>;}
const cache=new QueryClient({defaultOptions:{queries:{retry:false}}}),root=createRoot(document.getElementById('root'));
window.render=(id=1,members=false)=>root.render(<QueryClientProvider client={cache}><MemoryRouter>{members?<UnitMembersPanel client={client} user={{capabilities:{canManageUsers:false,permissions:[]}}} company='C'/>:<Output id={id}/>}</MemoryRouter></QueryClientProvider>);
window.startDirect=()=>{window.controller=new AbortController();window.pending=printReportPreviewHtml('<p>print</p>','test',window.controller.signal).then(()=>window.done=true,error=>{if(error.name==='AbortError')window.cancelled=true;else window.failures.push(error.message);});};
window.startBroken=()=>{window.controller=new AbortController();window.pending=printReportPreviewHtml('<img alt="票面印章" src="data:image/png;base64,AA==">','test',window.controller.signal).catch(error=>window.failures.push(error.message));};
window.render();
` }, outfile: bundle, bundle: true, platform: 'browser', format: 'iife', jsx: 'automatic', logLevel: 'silent' });
const browser=await launch();
try {
 const page=await browser.newPage();page.setDefaultTimeout(10000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('http://print.test/**',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><html lang="zh-CN"><div id="root"></div></html>'}));
 await page.goto('http://print.test');await page.addScriptTag({path:bundle});
 await page.evaluate(()=>window.startDirect());await page.waitForFunction(()=>Boolean(window.releasePrint));
 await page.evaluate(()=>{window.controller.abort();window.releasePrint();});
 await page.waitForFunction(()=>window.cancelled && document.querySelectorAll('iframe').length===0);
 assert.equal(await page.evaluate(()=>window.printCalls),0);
 await page.evaluate(()=>{window.releasePrint=null;window.startDirect();});
 await page.waitForFunction(()=>Boolean(window.releasePrint));await page.evaluate(()=>window.releasePrint());
 await page.waitForFunction(()=>window.done && document.querySelectorAll('iframe').length===0);
 assert.equal(await page.evaluate(()=>window.printCalls),1);
  await page.evaluate(()=>{window.releasePrint=null;window.startBroken();});
  await page.waitForFunction(()=>Boolean(window.releasePrint));await page.evaluate(()=>window.releasePrint());
  await page.waitForFunction(()=>window.failures.some(message=>message.includes('图片未能完整载入')));
  assert.equal(await page.evaluate(()=>window.printCalls),1,'a broken required image must not print');
  await page.evaluate(()=>{window.releasePrint=null;window.startDirect();});
  await page.waitForFunction(()=>window.failures.some(message=>message.includes('资源超时')));
  assert.equal(await page.evaluate(()=>window.printCalls),1,'unready resources must not print after timeout');
  assert.equal(await page.locator('iframe').count(),0);
  await page.evaluate(()=>window.failures=[]);
 await page.evaluate(()=>window.releasePrint=null);await page.getByRole('button',{name:'打印测试'}).click();
 await page.waitForFunction(()=>Boolean(window.releasePrint));await page.evaluate(()=>window.render(2));
 await page.waitForFunction(()=>document.querySelectorAll('iframe').length===0);await page.evaluate(()=>window.releasePrint());
 assert.equal(await page.evaluate(()=>window.printCalls),1,'switching payment cancels pending print');
 await page.evaluate(()=>window.render(2,true));
 await page.getByText('已离职',{exact:true}).waitFor();
 assert.match(await page.locator('#root').innerText(),/当前无效/);
 assert.match(await page.locator('#root').innerText(),/2026-11-28（含当日）/);
 assert.equal(await page.getByRole('link',{name:'申请任职变更'}).count(),0);
 assert.deepEqual(await page.evaluate(()=>window.failures),[]);assert.deepEqual(errors,[]);
 console.log('PASS: print cancellation before readiness, successful print, payment scope change and backend appointment state');
}finally{await browser.close();}
