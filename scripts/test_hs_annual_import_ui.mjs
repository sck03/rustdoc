import assert from 'node:assert/strict';
import path from 'node:path';
import { createReactUiFixture } from './lib/react-ui-fixture.mjs';

const { web, output, require, source, launch } = createReactUiFixture('hs-annual-import-ui');
const result = await require('esbuild').build({ write: false, bundle: true, format: 'iife', platform: 'browser', jsx: 'automatic',
  loader: { '.css': 'empty' }, logLevel: 'silent', stdin: { resolveDir: web, loader: 'tsx', contents: `
import React from 'react';import {createRoot} from 'react-dom/client';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {HsAnnualImport} from ${source('features/master-data/HsCodeToolsPanel.tsx')};
import createMasterDataApi from ${source('api/generated/domains/masterData.ts')};
window.calls=[];window.cache=new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}});
const deferred=(owner,method,request,options,wire={})=>new Promise((resolve,reject)=>window.calls.push({owner,method,request,signal:options?.signal,...wire,resolve,reject}));
const clients=[0,1].map(owner=>{
  const api=createMasterDataApi({request:(verb,url,options)=>deferred(owner,'discardHsCodeImportPreview',{token:decodeURIComponent(url.split('/').at(-1))},options?.init,{verb,url,body:options?.body})});
  return new Proxy(api,{get:(api,method)=>method==='discardHsCodeImportPreview'?api[method]:(request,options)=>deferred(owner,method,request,options)});
});
const root=createRoot(document.getElementById('root'));
window.hide=()=>root.unmount();
window.render=(owner=0)=>root.render(<React.StrictMode><QueryClientProvider client={window.cache}><HsAnnualImport client={clients[owner]} disabled={false} businessYear={2026}/></QueryClientProvider></React.StrictMode>);
window.render();
` } });
const context = await launch();
let passed = 0;
async function scenario(name, check) {
  console.log(`HS annual import: ${name}`);
  const page = await context.newPage(), errors = [];
  page.setDefaultTimeout(10000); page.on('pageerror', error => errors.push(error.message));
  try {
    await page.setContent('<!doctype html><html lang="zh-CN"><title>年度税则导入回归</title><div id="root"></div></html>');
    await page.addScriptTag({ content: result.outputFiles[0].text });
    await check(page); assert.deepEqual(errors, []); passed++;
  } catch (error) {
    await page.screenshot({ path: path.join(output, `${name}-failure.png`) });
    throw new Error(`${name}: ${error.message}; page errors: ${errors.join('; ')}`, { cause: error });
  } finally { await page.close(); }
}
const count = (page, method) => page.evaluate(method => window.calls.filter(call => call.method === method).length, method);
async function assertDiscards(page, tokens) {
  assert.deepEqual(await page.evaluate(() => window.calls.filter(call => call.method === 'discardHsCodeImportPreview').map(call => ({
    verb: call.verb, url: call.url, token: call.request.token, hasBody: call.body !== undefined,
  }))), tokens.map(token => ({ verb: 'DELETE', url: `/api/master-data/hs-codes/import-previews/${encodeURIComponent(token)}`, token, hasBody: false })));
}
async function waitCall(page, method, n = 1) {
  await page.waitForFunction(({ method, n }) => window.calls.filter(call => call.method === method && (method !== 'listHsCodeImportPreviewItems' || !call.signal.aborted)).length === n, { method, n });
}
async function preview(page, token, requiresClearConfirmation = true) {
  const n = await count(page, 'previewHsCodesImportUpload') + 1;
  await page.locator('input[type=file]').setInputFiles({ name: 'annual.csv', mimeType: 'text/csv', buffer: Buffer.from('编码,名称\n5208,棉布') });
  await waitCall(page, 'previewHsCodesImportUpload', n);
  assert.equal(await page.locator('input[type=file]').inputValue(), '', 'The browser must release the selected upload');
  await page.evaluate(({ token, requiresClearConfirmation, n }) => window.calls.filter(call => call.method === 'previewHsCodesImportUpload')[n - 1].resolve({
    token, recognizedColumnCount: 2, unmappedColumns: [], clearedFieldCount: requiresClearConfirmation ? 3 : 0,
    clearedRowCount: requiresClearConfirmation ? 2 : 0, requiresClearConfirmation, fileName: 'annual.csv', mode: 'Incremental',
    sourceName: '税则', effectiveYear: 2026, worksheetName: 'Sheet1', headerRowNumber: 1, confidence: 100,
    columns: [{ field: 'code', columnNumber: 1, header: '编码' }, { field: 'name', columnNumber: 2, header: '名称' }],
    addCount: 0, updateCount: 2, unchangedCount: 0, suspectedObsoleteCount: 0, conflictCount: 0, invalidCount: 0,
    warnings: [], storagePolicy: '预检有效期内确认',
  }), { token, requiresClearConfirmation, n });
  await waitCall(page, 'listHsCodeImportPreviewItems', n);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const request = await page.evaluate(n => window.calls.filter(call => call.method === 'listHsCodeImportPreviewItems' && !call.signal.aborted)[n - 1].request, n);
  assert.equal(request.token, token); assert.equal(request.pageSize, 50); assert.equal(request.pageNumber, 1);
}
async function detail(page, n = 1) {
  await page.evaluate(n => window.calls.filter(call => call.method === 'listHsCodeImportPreviewItems' && !call.signal.aborted)[n - 1].resolve({
    items: [{ changeType: 'Update', rowNumber: 2, item: { code: '5208', name: '棉布' }, changes: [{ field: 'elements', before: '原要素', after: '' }], replacementCandidates: [], message: '更新已有编码' }],
    totalCount: 1, totalPages: 1, pageNumber: 1, pageSize: 50,
  }), n);
  await page.getByRole('cell', { name: /更新已有编码/ }).waitFor();
}
try {
  await scenario('clear-confirmation', async page => {
    await preview(page, 'clear-1');
    const commit = page.getByRole('button', { name: '确认导入', exact: true });
    assert(await commit.isDisabled(), 'Details must finish loading before confirmation');
    await detail(page);
    assert(await commit.isDisabled(), 'Existing fields cannot be cleared without confirmation');
    await page.getByLabel('确认清空 2 行中的 3 个已有字段', { exact: true }).check();
    await commit.click(); await waitCall(page, 'commitHsCodesImport');
    assert.deepEqual(await page.evaluate(() => window.calls.find(call => call.method === 'commitHsCodesImport').request.body), { token: 'clear-1', confirmClears: true });
    await page.evaluate(() => window.calls.find(call => call.method === 'commitHsCodesImport').resolve({ message: '导入已完成' }));
    await page.getByText('导入已完成', { exact: true }).waitFor();
    await page.evaluate(() => window.hide());
    assert.equal(await count(page, 'discardHsCodeImportPreview'), 0, 'A consumed token must not be discarded again');
    assert.equal(await page.evaluate(() => window.cache.getMutationCache().getAll().length), 0);
  });
  await scenario('no-clears', async page => {
    await preview(page, 'safe-1', false); await detail(page);
    assert.equal(await page.getByLabel(/确认清空/).count(), 0);
    await page.getByRole('button', { name: '确认导入', exact: true }).click(); await waitCall(page, 'commitHsCodesImport');
    assert.deepEqual(await page.evaluate(() => window.calls.find(call => call.method === 'commitHsCodesImport').request.body), { token: 'safe-1', confirmClears: false });
  });
  await scenario('discard-retry', async page => {
    await preview(page, 'first'); await detail(page);
    const back = page.getByRole('button', { name: '重新选择', exact: true });
    await back.click(); await waitCall(page, 'discardHsCodeImportPreview');
    assert.deepEqual(await page.evaluate(() => window.calls.find(call => call.method === 'discardHsCodeImportPreview').request), { token: 'first' });
    await page.evaluate(() => window.calls.find(call => call.method === 'discardHsCodeImportPreview').reject(Error('文件库暂不可用，请恢复连接后重试')));
    await page.getByText('释放预检：文件库暂不可用，请恢复连接后重试', { exact: true }).waitFor();
    assert.equal(await page.locator('input[type=file]').count(), 0, 'A failed release must retain the current preview');
    await back.click(); await waitCall(page, 'discardHsCodeImportPreview', 2);
    assert.deepEqual(await page.evaluate(() => window.calls.filter(call => call.method === 'discardHsCodeImportPreview')[1].request), { token: 'first' });
    await page.evaluate(() => window.calls.filter(call => call.method === 'discardHsCodeImportPreview')[1].resolve({}));
    await page.getByRole('button', { name: '选择 Excel 或 CSV 文件', exact: true }).waitFor();
    await preview(page, 'second'); await detail(page, 2);
    assert.equal(await page.getByLabel('确认清空 2 行中的 3 个已有字段', { exact: true }).isChecked(), false);
    await page.evaluate(() => window.hide()); await waitCall(page, 'discardHsCodeImportPreview', 3);
    await assertDiscards(page, ['first', 'first', 'second']);
  });
  await scenario('unmount-details', async page => {
    await preview(page, 'leaving');
    await page.evaluate(() => window.hide()); await waitCall(page, 'discardHsCodeImportPreview');
    assert.equal(await page.evaluate(() => window.calls.filter(call => call.method === 'listHsCodeImportPreviewItems').at(-1).signal.aborted), true);
    assert.deepEqual(await page.evaluate(() => window.calls.find(call => call.method === 'discardHsCodeImportPreview').request), { token: 'leaving' });
    await assertDiscards(page, ['leaving']);
    await page.evaluate(() => window.calls.find(call => call.method === 'discardHsCodeImportPreview').reject(Error('session ended')));
    assert.equal(await count(page, 'commitHsCodesImport'), 0);
  });
  await scenario('commit-failure', async page => {
    await preview(page, 'retained'); await detail(page);
    await page.getByLabel('确认清空 2 行中的 3 个已有字段', { exact: true }).check();
    await page.getByRole('button', { name: '确认导入', exact: true }).click(); await waitCall(page, 'commitHsCodesImport');
    await page.evaluate(() => window.calls.find(call => call.method === 'commitHsCodesImport').reject(Error('税则版本已变化，请重新预检')));
    await page.getByText('税则确认导入：税则版本已变化，请重新预检', { exact: true }).waitFor();
    assert.equal(await count(page, 'commitHsCodesImport'), 1, 'A failed write must not be automatically replayed');
    await page.getByRole('button', { name: '重新选择', exact: true }).click(); await waitCall(page, 'discardHsCodeImportPreview');
    assert.deepEqual(await page.evaluate(() => window.calls.find(call => call.method === 'discardHsCodeImportPreview').request), { token: 'retained' });
  });
  await scenario('owner-change', async page => {
    await preview(page, 'old-owner'); await detail(page);
    await page.getByLabel('确认清空 2 行中的 3 个已有字段', { exact: true }).check();
    await page.evaluate(() => window.render(1)); await waitCall(page, 'discardHsCodeImportPreview');
    await page.getByRole('button', { name: '选择 Excel 或 CSV 文件', exact: true }).waitFor();
    assert.equal(await page.getByRole('button', { name: '确认导入', exact: true }).count(), 0);
    assert.deepEqual(await page.evaluate(() => { const call = window.calls.find(call => call.method === 'discardHsCodeImportPreview'); return { owner: call.owner, token: call.request.token }; }), { owner: 0, token: 'old-owner' });
    await preview(page, 'new-owner'); await detail(page, 2);
    assert.equal(await page.evaluate(() => window.calls.filter(call => call.method === 'previewHsCodesImportUpload')[1].owner), 1);
    assert.equal(await page.getByLabel('确认清空 2 行中的 3 个已有字段', { exact: true }).isChecked(), false);
    await page.getByLabel('确认清空 2 行中的 3 个已有字段', { exact: true }).check();
    await page.getByRole('button', { name: '确认导入', exact: true }).click(); await waitCall(page, 'commitHsCodesImport');
    assert.deepEqual(await page.evaluate(() => { const call = window.calls.find(call => call.method === 'commitHsCodesImport'); return { owner: call.owner, ...call.request.body }; }), { owner: 1, token: 'new-owner', confirmClears: true });
  });
  console.log(`HS annual import: ${passed} scenarios passed; ${output}`);
} finally { await context.close(); }
