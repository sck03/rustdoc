import assert from 'node:assert/strict';
import { createReactUiFixture } from './lib/react-ui-fixture.mjs';
const {web, require, bundle, source:src, launch} = createReactUiFixture('recovery-tracking-exports-ui');
await require('esbuild').build({stdin:{resolveDir:web,loader:'tsx',contents:`
import React, {useState} from 'react'; import {createRoot} from 'react-dom/client';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {ConfirmationProvider} from ${src('ui/ConfirmationProvider.tsx')};
import {useTrackedJob} from ${src('features/jobs/useTrackedJob.ts')};
import {PortableRecoveryExportsPanel} from ${src('features/settings/PortableRecoveryExportsPanel.tsx')};
window.cancelled=[];window.removed=[];window.receiptStatus='Running';
window.rows=[{id:'edm-'+ 'a'.repeat(32)+'.edmpoint',revision:'b'.repeat(64),fileName:'test.edmpoint',createdAt:'2026-11-28T00:00:00Z',sizeBytes:1024}];
window.client={getJob:async({jobId})=>({jobId,status:window.receiptStatus}),cancelJob:async({jobId})=>window.cancelled.push(jobId),
 listPortableRecoveryExports:async()=>({items:window.rows,page:1,pageSize:20,totalCount:window.rows.length,totalBytes:window.rows.length*1024}),
 cleanupPortableRecoveryExports:async({body})=>{window.removed.push(body);window.rows=[];return {count:1,bytes:1024};}};
const affected=[];
function Tracking(){const [observed,setObserved]=useState('scheduled-job');window.setObserved=setObserved;const tracking=useTrackedJob(window.client,true,affected,observed);window.tracking=tracking;return <><output>{tracking.jobId}</output><button onClick={()=>tracking.track('export-job')}>导出</button><button onClick={()=>window.client.cancelJob({jobId:tracking.jobId})}>取消</button><button onClick={tracking.dismiss}>停止跟踪</button></>;}
const cache=new QueryClient({defaultOptions:{queries:{retry:false}}});window.cache=cache;
createRoot(document.getElementById('root')).render(<QueryClientProvider client={cache}><ConfirmationProvider><Tracking/><PortableRecoveryExportsPanel client={window.client} disabled={false}/></ConfirmationProvider></QueryClientProvider>);
`},outfile:bundle,bundle:true,platform:'browser',format:'iife',jsx:'automatic',logLevel:'silent'});
const browser=await launch();
try {
 const page=await browser.newPage();page.setDefaultTimeout(10000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('http://recovery.test/**',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><html lang="zh-CN"><div id="root"></div></html>'}));
 await page.goto('http://recovery.test/');await page.addScriptTag({path:bundle});
 await page.waitForFunction(()=>window.tracking?.jobId==='scheduled-job');
 await page.getByRole('button',{name:'导出',exact:true}).click();
 await page.waitForFunction(()=>window.tracking.jobId==='export-job');
 await page.getByRole('button',{name:'取消',exact:true}).click();
 assert.deepEqual(await page.evaluate(()=>window.cancelled),['export-job']);
 await page.evaluate(()=>{window.setObserved('');window.cache.setQueryData(['jobs','detail','export-job'],{jobId:'export-job',status:'Succeeded'});});
 await page.waitForFunction(()=>window.tracking.jobId==='export-job'&&!window.tracking.active);
 await page.evaluate(()=>window.setObserved('next-scheduled-job'));
 await page.waitForFunction(()=>window.tracking.jobId==='next-scheduled-job'&&window.tracking.active);
 await page.evaluate(()=>window.setObserved(''));
 assert.equal(await page.evaluate(()=>window.tracking.jobId),'next-scheduled-job','retain the last observed receipt');
 await page.evaluate(()=>window.setObserved('scheduled-job'));
 await page.getByRole('button',{name:'停止跟踪',exact:true}).click();
 await page.waitForFunction(()=>window.tracking.jobId==='scheduled-job');
 await page.locator('summary').filter({hasText:'本机便携副本'}).click();
 await page.getByRole('button',{name:'删除副本 test.edmpoint',exact:true}).click();
 const dialog=page.getByRole('dialog');await dialog.waitFor();
 assert.match(await dialog.innerText(),/仓库恢复点及手动另存的文件保留/);
 await dialog.getByRole('button',{name:'确认删除',exact:true}).click();
 await page.getByText('没有本机便携副本。',{exact:true}).waitFor();
 const request=await page.evaluate(()=>window.removed[0]);assert.equal(request.entries[0].revision,'b'.repeat(64));
 assert.equal(await page.evaluate(()=>window.removed.length),1);
 assert.deepEqual(errors,[]);
 console.log('Recovery tracking/export UI: explicit job priority, cancellation target, confirmation, revision binding and inventory refresh passed.');
} finally {await browser.close();}
