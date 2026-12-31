import assert from 'node:assert/strict';
import path from 'node:path';
import { createReactUiFixture } from './lib/react-ui-fixture.mjs';

const {web,output,require,source,launch}=createReactUiFixture('hs-transfer-ui');
const result=await require('esbuild').build({write:false,bundle:true,format:'iife',platform:'browser',jsx:'automatic',loader:{'.css':'empty'},logLevel:'silent',stdin:{resolveDir:web,loader:'tsx',contents:`
import React from 'react';import {createRoot} from 'react-dom/client';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {HsKnowledgeTransfer} from ${source('features/master-data/HsKnowledgeTransfer.tsx')};
import {HsAnnualImport,HsRemoteSearch} from ${source('features/master-data/HsCodeToolsPanel.tsx')};
import {ConfirmationProvider} from ${source('ui/ConfirmationProvider.tsx')};
import {ApiError} from ${source('api/index.ts')};
window.calls=[];window.downloads=[];window.cache=new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}});
document.addEventListener('click',event=>{if(event.target instanceof HTMLAnchorElement){event.preventDefault();window.downloads.push(event.target.download);}});
const clients=[0,1].map(owner=>new Proxy({}, {get:(_,method)=>(request,options)=>new Promise((resolve,reject)=>window.calls.push({owner,method,request,signal:options?.signal,resolve,reject}))}));
const root=createRoot(document.getElementById('root'));
window.ApiError=ApiError;
window.render=(owner=0,enabled=true)=>root.render(<React.StrictMode><QueryClientProvider client={window.cache}><ConfirmationProvider>{window.mode==='transfer'?<HsKnowledgeTransfer client={clients[owner]} businessTimeZone="Asia/Shanghai" canImport={enabled} canExport={enabled}/>:window.mode==='import'?<HsAnnualImport client={clients[owner]} disabled={!enabled} businessYear={2026}/>:<HsRemoteSearch client={clients[owner]} disabled={!enabled} readOnlySearch={window.mode==='read-only'}/>}</ConfirmationProvider></QueryClientProvider></React.StrictMode>);
window.hide=()=>root.unmount();window.render();
`}});
const context=await launch();
let passed=0;
async function scenario(mode,check){
  const page=await context.newPage();page.setDefaultTimeout(10000);const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  try{await page.setContent('<!doctype html><html lang="zh-CN"><title>文件操作回归</title><div id="root"></div></html>');await page.evaluate(mode=>window.mode=mode,mode);await page.addScriptTag({content:result.outputFiles[0].text});await check(page);assert.deepEqual(errors,[]);passed++;}
  catch(error){await page.screenshot({path:path.join(output,'failure-'+passed+'.png')});throw error;}
  finally{await page.close();}
}
async function startReferenceSave(page) {
  await page.getByLabel('联网查询 HS 编码').fill('棉布');
  await page.getByRole('button',{name:'查询',exact:true}).click();
  await page.waitForFunction(()=>window.calls.length===1);
  await page.evaluate(()=>window.calls[0].resolve({items:[{id:0,code:'5208',name:'远程棉布名称',elements:'',notes:'远程备注',rowVersion:'native:1',remoteRecordKind:'StandardCode'}]}));
  await page.getByRole('button',{name:'保存为本地参考资料'}).click();
  await page.waitForFunction(()=>window.calls.length===2);
  assert.equal(await page.evaluate(()=>window.calls[1].method),'getHsCode');
}
async function existingReference(page, status='ReferenceOnly') {
  await page.evaluate(status=>window.calls[1].resolve({id:7,code:'5208',name:'本地名称',elements:'人工申报要素',notes:'本地核验备注',sourceName:'本地来源',effectiveYear:2026,rowVersion:'native:4',status}),status);
}
try{
  for(const outcome of ['available','unavailable','error']) await scenario('remote',async page=>{
    assert.equal(await page.evaluate(()=>window.calls.length),0,'Connectivity checks must require an explicit action');
    await page.getByRole('button',{name:'检查联网状态',exact:true}).click();
    await page.waitForFunction(()=>window.calls.length===1);
    assert.equal(await page.evaluate(()=>window.calls[0].method),'getHsCodeRemoteHealth');
    assert(await page.getByRole('button',{name:'正在检查',exact:true}).isDisabled());
    await page.evaluate(outcome=>outcome==='error'?window.calls[0].reject(Error('联网状态读取失败，请检查网络后重试')):
      window.calls[0].resolve({available:outcome==='available',message:outcome==='available'?'联网服务可用':'联网服务暂不可用，请稍后重新检查'}),outcome);
    const message=outcome==='error'?'联网状态读取失败，请检查网络后重试':outcome==='available'?'联网服务可用':'联网服务暂不可用，请稍后重新检查';
    await page.getByText(message,{exact:true}).waitFor();
    assert.equal(await page.getByRole('button',{name:'检查联网状态',exact:true}).isDisabled(),false);
    assert.equal(await page.evaluate(()=>window.cache.getMutationCache().getAll().length),0);
  });
  for(const departure of ['owner','revoke','unmount']) for(const outcome of ['success','failure']) await scenario('remote',async page=>{
    await page.getByRole('button',{name:'检查联网状态',exact:true}).click();
    await page.waitForFunction(()=>window.calls.length===1);
    await page.evaluate(departure=>departure==='unmount'?window.hide():window.render(departure==='owner'?1:0,departure!=='revoke'),departure);
    await page.waitForFunction(()=>window.calls[0].request.signal.aborted);
    await page.evaluate(outcome=>outcome==='success'?window.calls[0].resolve({available:true,message:'旧会话联网结果'}):window.calls[0].reject(Error('旧会话联网错误')),outcome);
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    assert.doesNotMatch(await page.locator('body').innerText(),/旧会话联网结果|旧会话联网错误/);
    assert.equal(await page.evaluate(()=>window.calls.length),1);
    if(departure==='owner'){
      await page.getByRole('button',{name:'检查联网状态',exact:true}).click();
      await page.waitForFunction(()=>window.calls.length===2);
      assert.equal(await page.evaluate(()=>window.calls[1].owner),1);
      await page.evaluate(()=>window.calls[1].resolve({available:true,message:'当前会话联网结果'}));
      await page.getByText('当前会话联网结果',{exact:true}).waitFor();
    }
  });
  await scenario('remote',async page=>{
    await startReferenceSave(page);
    await page.evaluate(()=>window.calls[1].reject(new window.ApiError(404,'不存在','')));
    await page.waitForFunction(()=>window.calls.length===3);
    const created=await page.evaluate(()=>({method:window.calls[2].method,body:window.calls[2].request.body}));
    assert.equal(created.method,'createHsCode');assert.equal(created.body.id,0);assert.equal(created.body.rowVersion,'');
    await page.evaluate(()=>window.calls[2].resolve({...window.calls[2].request.body,id:7,rowVersion:'native:1'}));
    await page.getByText(/已保存为本地参考资料，导入年度税则后/).waitFor();
  });
  for(const status of [403,503]) await scenario('remote',async page=>{
    await startReferenceSave(page);
    await page.evaluate(status=>window.calls[1].reject(new window.ApiError(status,'Failed',JSON.stringify({message:'本地查询失败'}))),status);
    await page.getByText('本地查询失败',{exact:true}).waitFor();
    assert.equal(await page.evaluate(()=>window.calls.length),2,'Only a confirmed 404 allows creation');
  });
  for(const conflict of [false,true]) await scenario('remote',async page=>{
    await startReferenceSave(page);await existingReference(page);
    await page.getByRole('dialog',{name:'更新本地参考资料'}).waitFor();
    assert.equal(await page.evaluate(()=>window.calls.length),2);
    await page.getByRole('button',{name:'确认更新',exact:true}).click();
    await page.waitForFunction(()=>window.calls.length===3);
    const update=await page.evaluate(()=>({method:window.calls[2].method,body:window.calls[2].request.body}));
    assert.equal(update.method,'updateHsCode');
    assert.deepEqual([update.body.id,update.body.rowVersion,update.body.notes,update.body.sourceName,update.body.effectiveYear,update.body.elements,update.body.name],
      [7,'native:4','本地核验备注','本地来源',2026,'人工申报要素','远程棉布名称']);
    await page.evaluate(conflict=>conflict?window.calls[2].reject(new window.ApiError(409,'Conflict',JSON.stringify({message:'记录版本已变化',code:'ConcurrencyConflict'}))):window.calls[2].resolve({...window.calls[2].request.body,rowVersion:'native:5'}),conflict);
    await page.getByText(conflict?'记录版本已变化':/已更新本地参考资料/,{exact:conflict}).waitFor();
    assert.equal(await page.evaluate(()=>window.calls.length),3,'A conflicting write is never replayed');
    assert.equal(await page.evaluate(()=>window.cache.getMutationCache().getAll().length),0);
  });
  for(const departure of ['cancel','owner','revoke']) await scenario('remote',async page=>{
    await startReferenceSave(page);await existingReference(page);
    await page.getByRole('dialog',{name:'更新本地参考资料'}).waitFor();
    if(departure!=='cancel')await page.evaluate(departure=>window.render(departure==='owner'?1:0,departure!=='revoke'),departure);
    await page.getByRole('button',{name:departure==='cancel'?'取消':'确认更新',exact:true}).click();
    await page.getByRole('dialog').waitFor({state:'hidden'});
    assert.equal(await page.evaluate(()=>window.calls.length),2,'An obsolete or rejected confirmation must not write');
  });
  await scenario('remote',async page=>{
    await startReferenceSave(page);await existingReference(page,'Active');
    await page.getByText('此编码已有税则记录，请在本地 HS 编码中查看或编辑。',{exact:true}).waitFor();
    assert.equal(await page.evaluate(()=>window.calls.length),2);
  });
  for(const [mode,method] of [['read-only','searchRemoteHsCodes'],['capture','captureRemoteHsCodes']]) await scenario(mode,async page=>{
    await page.getByLabel('联网查询 HS 编码').fill('棉布');
    await page.getByRole('button',{name:'查询',exact:true}).click();
    await page.waitForFunction(()=>window.calls.length===1);
    assert.equal(await page.evaluate(()=>window.calls[0].method),method);
    await page.evaluate(()=>window.calls[0].resolve({items:[{code:'5208',name:'棉布',detailUrl:'https://example.test/hs/5208'}]}));
    const save=page.getByRole('button',{name:'保存为本地参考资料'});
    await save.waitFor();assert.equal(await save.isDisabled(),mode==='read-only');
    assert.equal(await page.evaluate(()=>window.calls.length),1);
    const detail=page.getByRole('button',{name:'补全详情',exact:true});
    assert.equal(await detail.isDisabled(),false);await detail.click();
    await page.waitForFunction(()=>window.calls.length===2);
    assert.equal(await page.evaluate(()=>window.calls[1].method),mode==='read-only'?'fetchRemoteHsCodeDetail':'resolveRemoteHsCodeDetail');
    assert.equal(await page.evaluate(()=>window.calls[1].request.body.code),'5208');
    await page.evaluate(mode=>{const item={...window.calls[1].request.body,elements:'成分含量、织造方法'};
      window.calls[1].resolve(mode==='read-only'?item:{items:[item],removedItems:[],updatedCount:1,removedCount:0,message:'远程详情已读取。'});},mode);
    await page.getByText('远程详情已读取。',{exact:true}).waitFor();
    await page.getByRole('button',{name:'查看详情',exact:true}).click();
    await page.getByText('成分含量、织造方法',{exact:true}).waitFor();
    assert.equal(await save.isDisabled(),mode==='read-only');
    assert.equal(await page.evaluate(()=>window.calls.length),2,'Reading detail must not implicitly save or capture it');
  });
  for(const departure of ['owner','revoke','unmount']) for(const outcome of ['success','failure']) await scenario('transfer',async page=>{
    await page.getByRole('button',{name:'导出 .edmhs',exact:true}).click();await page.waitForFunction(()=>window.calls.length===1);
    await page.evaluate(departure=>departure==='unmount'?window.hide():window.render(departure==='owner'?1:0,departure!=='revoke'),departure);
    await page.waitForFunction(()=>window.calls[0].signal.aborted);
    await page.evaluate(outcome=>outcome==='success'?window.calls[0].resolve(new Blob(['late'])):window.calls[0].reject(Error('late error')),outcome);
    await page.evaluate(()=>new Promise(resolve=>setTimeout(resolve,30)));
    assert.equal(await page.evaluate(()=>window.downloads.length),0);
    assert.equal(await page.getByText('late error',{exact:true}).count(),0);
  });
  await scenario('transfer',async page=>{
    for(let n=0;n<6;n++){
      await page.locator('input[type=file]').setInputFiles({name:'library.edmhs',mimeType:'application/octet-stream',buffer:Buffer.alloc(1024*1024)});
      await page.waitForFunction(n=>window.calls.length===n+1,n);
      assert.equal(await page.evaluate(n=>window.calls[n].request.fileName,n),'library.edmhs');
      await page.evaluate(n=>window.calls[n].resolve({result:{message:'imported '+n}}),n);
      await page.getByText('imported '+n,{exact:true}).waitFor();
      assert.equal(await page.locator('input[type=file]').inputValue(),'');
    }
    assert.equal(await page.evaluate(()=>window.cache.getMutationCache().getAll().length),0);
  });
  await scenario('transfer',async page=>{
    await page.getByLabel('增量起始时间').fill('2026-12-31T08:09:10');
    await page.getByRole('button',{name:'导出 .edmhs',exact:true}).click();
    await page.waitForFunction(()=>window.calls.length===1);
    assert.equal(await page.evaluate(()=>window.calls[0].request.since),'2026-12-31T00:09:10.000Z');
    await page.evaluate(()=>window.calls[0].resolve(new Blob(['package'])));
    await page.waitForFunction(()=>window.downloads.length===1);
    await page.locator('input[type=file]').setInputFiles({name:'library.edmhs',mimeType:'application/octet-stream',buffer:Buffer.from('zip')});
    await page.waitForFunction(()=>window.calls.length===2);
    await page.evaluate(()=>window.calls[1].resolve({result:{message:'已校验'},warnings:['旧资料已跳过：2 条。']}));
    await page.getByText('已校验 旧资料已跳过：2 条。',{exact:true}).waitFor();
  });
  await scenario('import',async page=>{
    const year=page.getByLabel('适用年份');
    for(const value of ['1999','2201','2027.5','']) {
      await year.fill(value);
      assert.equal(await page.locator('input[type=file]').isDisabled(),true);
    }
    await year.fill('2200');
    await page.getByText(/未来年度仅供参考/).waitFor();
    assert.equal(await page.locator('input[type=file]').getAttribute('accept'),'.csv,.xls,.xlsx,.xlsm');
    await page.locator('input[type=file]').setInputFiles({name:'codes.xls',mimeType:'application/octet-stream',buffer:Buffer.alloc(1024*1024)});
    await page.waitForFunction(()=>window.calls.length===1);
    assert.equal(await page.evaluate(()=>window.calls[0].request.effectiveYear),2200);
    await page.evaluate(()=>window.hide());await page.waitForFunction(()=>window.calls[0].signal.aborted);
    await page.evaluate(()=>window.calls[0].resolve({token:'old',items:[]}));
    await page.evaluate(()=>new Promise(resolve=>setTimeout(resolve,30)));
    assert.equal(await page.evaluate(()=>window.cache.getMutationCache().getAll().length),0);
  });
  console.log('HS file operations: '+passed+' scenarios passed; '+output);
}finally{await context.close();}

// Keep the ordinary regression fast; the final gate also verifies the real
// React client, binary HTTP adapter, package merge and persisted revisions.
if (process.env.EXPORTDOC_NATIVE_HTTP_TEST === '1') {
  const fs = await import('node:fs');
  const { withOfficeUi } = await import('./lib/native-office-ui.mjs');
  const code = '9999100000', productName = 'HTTP知识库迁移样本';
  let packageBytes, packageName;
  await withOfficeUi('hs-knowledge-export-http-ui', async ({ output, url, operations, invoke, openPage }) => {
    const session = await invoke('Login', { username: 'admin', password: '' });
    const token = session.accessToken, year = Number(session.user.businessDate.slice(0, 4));
    const endpoint = operations.get('PreviewHsCodesImportUpload');
    const query = new URLSearchParams({ fileName: 'synthetic-annual.csv', mode: 'Incremental', sourceName: '合成验收资料', effectiveYear: String(year) });
    const response = await fetch(`${url}${endpoint.route}?${query}`, { method: endpoint.method.toUpperCase(),
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/octet-stream' },
      body: `HS编码,商品名称,退税率,计量单位\n${code},合成棉衫,13%,件\n` });
    assert.equal(response.status, 200, await response.clone().text());
    const preview = await response.json();
    assert.equal(preview.invalidCount + preview.conflictCount, 0);
    await invoke('CommitHsCodesImport', { token: preview.token, confirmClears: false }, {}, token);
    await invoke('SaveHsCodeKnowledgeExample', { rawReportedHsCode: code, resolvedCurrentHsCode: code,
      productName, specification: '100%棉', source: '合成验收资料', sourceYear: year,
      resolutionStatus: 'ManuallyVerified', isManuallyVerified: true }, {}, token);
    const page = await openPage('admin', '');
    const fonts = await page.evaluate(() => performance.getEntriesByType('resource').filter(entry => /\.woff2(?:$|\?)/u.test(entry.name))
      .map(entry => ({ name: new URL(entry.name).pathname.split('/').at(-1), encodedBodySize: entry.encodedBodySize, transferSize: entry.transferSize })));
    fs.writeFileSync(path.join(output, 'cold-fonts.json'), JSON.stringify({ fonts,
      encodedBytes: fonts.reduce((total, font) => total + font.encodedBodySize, 0) }, null, 2));
    await page.goto(url + '/#/master-data/hs-knowledge/transfer');
    const pendingDownload = page.waitForEvent('download');
    await page.getByRole('button', { name: '导出 .edmhs', exact: true }).click();
    const download = await pendingDownload;
    packageName = download.suggestedFilename();
    assert(packageName.endsWith('.edmhs'));
    const destination = path.join(output, packageName);
    await download.saveAs(destination); packageBytes = fs.readFileSync(destination);
    assert.equal(packageBytes.subarray(0, 2).toString(), 'PK');
    await page.screenshot({ path: path.join(output, 'export.png'), fullPage: true });
  });
  await withOfficeUi('hs-knowledge-import-http-ui', async ({ output, url, operations, invoke, openPage }) => {
    const token = (await invoke('Login', { username: 'admin', password: '' })).accessToken;
    const page = await openPage('admin', '');
    await page.goto(url + '/#/master-data/hs-knowledge/transfer');
    const endpoint = operations.get('ImportHsCodeKnowledge');
    const upload = async (name, bytes) => {
      const pending = page.waitForResponse(response => new URL(response.url()).pathname === endpoint.route && response.request().method() === endpoint.method.toUpperCase());
      await page.locator('input[type=file][accept=".edmhs"]').setInputFiles({ name, mimeType: 'application/octet-stream', buffer: bytes });
      const response = await pending;
      assert.equal(new URL(response.url()).searchParams.get('fileName'), name);
      return response;
    };
    const first = await upload(packageName, packageBytes);
    assert.equal(first.status(), 200, await first.text());
    const imported = await first.json();
    assert.equal(imported.result.addedHsCodes, 1); assert.equal(imported.result.addedExamples, 1);
    await page.locator('.knowledge-transfer-message').filter({ hasText: imported.result.message }).waitFor();
    const savedCode = await invoke('GetHsCode', undefined, { code }, token);
    const savedExamples = await invoke('ListHsCodeKnowledgeExamples', undefined, { keyword: productName, pageSize: 20 }, token);
    const again = await upload(packageName, packageBytes);
    assert.equal(again.status(), 200);
    const repeated = await again.json();
    for (const key of ['addedHsCodes', 'updatedHsCodes', 'addedExamples', 'updatedExamples', 'addedReplacements', 'addedFeedback']) assert.equal(repeated.result[key], 0, key);
    assert.deepEqual(await invoke('GetHsCode', undefined, { code }, token), savedCode);
    assert.deepEqual(await invoke('ListHsCodeKnowledgeExamples', undefined, { keyword: productName, pageSize: 20 }, token), savedExamples);
    const corrupt = await upload('corrupt.edmhs', Buffer.from('invalid ZIP'));
    assert.equal(corrupt.status(), 400);
    assert.deepEqual(await invoke('GetHsCode', undefined, { code }, token), savedCode);
    await page.goto(url + '/#/master-data/hs-knowledge/annual');
    const previewEndpoint = operations.get('PreviewHsCodesImportUpload');
    const pendingPreview = page.waitForResponse(response => new URL(response.url()).pathname === previewEndpoint.route && response.request().method() === previewEndpoint.method.toUpperCase());
    await page.locator('input[type=file][accept=".csv,.xls,.xlsx,.xlsm"]').setInputFiles({
      name: 'abandoned.csv', mimeType: 'text/csv', buffer: Buffer.from(`HS编码,商品名称\n${code},放弃的预检修改\n`),
    });
    const previewResponse = await pendingPreview;
    assert.equal(previewResponse.status(), 200);
    const preview = await previewResponse.json();
    await page.getByRole('cell', { name: '放弃的预检修改', exact: true }).waitFor();
    const discardEndpoint = operations.get('DiscardHsCodeImportPreview');
    const discardRoute = discardEndpoint.route.replace('{token}', encodeURIComponent(preview.token));
    const pendingDiscard = page.waitForResponse(response => new URL(response.url()).pathname === discardRoute && response.request().method() === 'DELETE');
    await page.getByRole('button', { name: '重新选择', exact: true }).click();
    const discarded = await pendingDiscard;
    assert.equal(discarded.status(), 200); assert.equal(discarded.request().postData(), null);
    const repeatedDiscard = await fetch(url + discardRoute, { method: 'DELETE', headers: { authorization: `Bearer ${token}` } });
    assert.equal(repeatedDiscard.status, 200);
    await assert.rejects(invoke('ListHsCodeImportPreviewItems', undefined, { token: preview.token, pageSize: 1 }, token), /\(404\)/u);
    assert.deepEqual(await invoke('GetHsCode', undefined, { code }, token), savedCode);
    const denied = await fetch(`${url}${endpoint.route}?${new URLSearchParams({ fileName: packageName })}`, {
      method: endpoint.method.toUpperCase(), headers: { 'content-type': 'application/octet-stream' }, body: packageBytes });
    assert.equal(denied.status, 401);
    fs.writeFileSync(path.join(output, 'results.json'), JSON.stringify({ imported, repeated,
      corruptStatus: corrupt.status(), unauthenticatedStatus: denied.status, discardedStatus: discarded.status(),
      repeatedDiscardStatus: repeatedDiscard.status, savedCode, savedExamples }, null, 2));
    await page.screenshot({ path: path.join(output, 'import.png'), fullPage: true });
    console.log('Real React/Rust HTTP: export, empty database import, filename, idempotence, corrupt package, preview disposal and authentication passed.');
  });
}
