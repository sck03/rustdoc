import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { captureScreenshot } from './web-runtime-browser-session.mjs';
import { waitFor } from './web-runtime-smoke-common.mjs';
import { withNativeFilePicker } from './native-file-picker.mjs';
import { verifyDesktopClientDirectories } from './native-single-window-directories.mjs';

export async function verifyDesktopSingleWindowStation({ run, request, token, cdp, output, appRoot, dataRoot }) {
  const repo = path.resolve(import.meta.dirname, '../..');
  const web = path.join(repo, 'apps/export-doc-web');
  const require = createRequire(path.join(web, 'package.json'));
  const bundle = path.join(output, 'station-api.mjs');
  await require('esbuild').build({
    stdin: { resolveDir: web, contents: "export {createExportDocManagerApiClient} from './src/api/index.ts';" },
    bundle: true, platform: 'node', format: 'esm', outfile: bundle, logLevel: 'silent',
  });
  const { createExportDocManagerApiClient } = await import(pathToFileURL(bundle).href);
  const context = await run("window.__TAURI_INTERNALS__.invoke('get_desktop_runtime_context')");
  const client = createExportDocManagerApiClient({ baseUrl: context.apiBaseUrl, accessToken: token, desktopAccessToken: context.desktopAccessToken });
  const wait = expression => waitFor(() => run(`Boolean(${expression})`), 30000, expression);
  const button = label => `[...document.querySelectorAll('button:enabled')].find(e=>e.textContent.trim()===${JSON.stringify(label)})`;
  const click = async label => { await wait(button(label)); await run(`${button(label)}.click(); true`); };
  const fill = async (selector, text) => {
    await wait(selector);
    await run(`${selector}.focus(); ${selector}.select(); true`);
    await cdp.send('Input.insertText', { text });
    await wait(`${selector}.value===${JSON.stringify(text)}`);
  };
  const screenshot = name => captureScreenshot(cdp, path.join(output, `SingleWindow-${name}.png`), { captureBeyondViewport: false });
  await wait("location.hash==='#/single-window/operation-center' && document.querySelector('[aria-label=单一窗口操作中心]')");
  const fontFaces = await run(`(async()=>{
    const sans='Noto Sans CJK SC';
    for(const weight of [400,500,700]) await document.fonts.load(weight+' 14px "'+sans+'"','中文申报');
    return [...document.fonts].map(face=>({family:face.family.replace(/^["']|["']$/g,''),weight:face.weight,status:face.status}));
  })()`);
  for (const weight of ['400', '500', '700']) assert(fontFaces.some(face => face.family === 'Noto Sans CJK SC' && face.weight === weight && face.status === 'loaded'), `Missing interface font weight ${weight}`);
  assert(!fontFaces.some(face => face.family === 'Noto Serif CJK SC'), 'The station must not register report-only Serif fonts');
  const links = await run("[...document.querySelectorAll('#workspace-primary-navigation a')].map(a=>a.getAttribute('href'))");
  assert(links.length > 0);
  for (const route of ['#/workbench', '#/worklist', '#/information', '#/invoices', '#/tools/excel', '#/tools/ocr', '#/tools/email', '#/jobs', '#/system/backup', '#/system/maintenance', '#/crm/follow-ups', '#/office/approvals']) {
    assert(!links.includes(route), `Station must hide ${route}`);
  }
  assert(!await run(`Boolean(document.querySelector('#workspace-primary-navigation [data-nav-group="resources"], #workspace-primary-navigation [title="资料与工具"]'))`), 'The station must hide the empty resources group');
  for (const operation of ['ListInvoices', 'ListDatabaseBackups', 'GetBackupPlan', 'GetDisasterRecoveryStatus', 'GetServerMigrationStatus']) {
    assert.equal((await request(operation, token)).status, 403, `Station must deny ${operation}`);
  }
  for (const route of ['#/jobs', '#/system/backup?section=points', '#/system/maintenance']) {
    await run(`location.hash=${JSON.stringify(route)}; true`);
    await wait("location.hash==='#/single-window/operation-center' && document.querySelector('.workspace-global-notice')?.textContent.includes('当前页面不可用')");
    await click('关闭提示');
    await wait("!document.querySelector('.workspace-global-notice')");
  }
  const settingsCategory = "document.querySelector('.settings-category-nav button[aria-current=page] span')?.textContent.trim()";
  const verifySettingsBoundary = async () => {
    assert.deepEqual(await run("[...document.querySelectorAll('.settings-category-nav button span')].map(e=>e.textContent.trim())"), ['单据设置', 'Excel 导入']);
    const settingsText = await run("document.querySelector('.settings-surface').textContent");
    assert(!/运行与数据库|文件与存储|数据库连接|S3|迁移|回收/u.test(settingsText), 'Station settings must not mount runtime or file-storage maintenance controls');
  };
  for (const route of ['#/settings', '#/settings?section=system', '#/settings?section=database']) {
    await run("location.hash='#/single-window/operation-center'; true");
    await wait("document.querySelector('[aria-label=单一窗口操作中心]')");
    await run(`location.hash=${JSON.stringify(route)}; true`);
    await wait(`${settingsCategory}==='单据设置' && document.querySelector('.settings-category-panel [aria-label="申报默认值"]')`);
    await verifySettingsBoundary();
  }
  await screenshot('settings');
  await click('Excel 导入');
  await wait(`${settingsCategory}==='Excel 导入' && document.querySelector('.settings-category-panel [aria-label="Excel 导入方案"]')`);
  await verifySettingsBoundary();
  await run("location.hash='#/single-window/operation-center'; true");
  await wait("document.querySelector('[aria-label=单一窗口操作中心]')");
  const dataRelative = path.relative(appRoot, dataRoot);
  assert(dataRelative === '..' || dataRelative.startsWith('..' + path.sep) || path.isAbsolute(dataRelative), 'Test data must be outside the release package');
  await screenshot('home');
  await run("location.hash='#/single-window/sources'; true");
  const sourceField = "[...document.querySelectorAll('label')].find(e=>e.textContent.includes('资料编号 / 客户发票号'))?.querySelector('input')";
  await wait(sourceField);
  const templatePath = path.join(output, 'station-coo-template.xlsx');
  await withNativeFilePicker({ run, command: 'select_save_excel_path', destination: templatePath }, async () => {
    await click('下载产地证 Excel 模板');
    const jobId = await waitFor(() => run("document.body.textContent.match(/已创建模板任务：([^，\\s]+)/u)?.[1]"), 30000, 'Template job missing');
    const job = await waitFor(async () => {
      const result = await client.getJob({ jobId });
      return ['Succeeded', 'Failed', 'Canceled'].includes(result.status) && result;
    }, 30000, 'Template download did not complete');
    assert.equal(job.status, 'Succeeded', job.errorMessage || job.detailText);
  });
  assert(fs.readFileSync(templatePath).equals(fs.readFileSync(path.join(appRoot, 'Resources/ExcelTemplates/single-window-coo-template.xlsx'))));

  async function importWorkbook(fileName, referenceNo, previewText) {
    await run("location.hash='#/single-window/sources'; true");
    await wait(sourceField);
    await fill(sourceField, referenceNo);
    const workbook = path.join(repo, 'crates/export-doc-excel/tests/fixtures', fileName);
    const { root } = await cdp.send('DOM.getDocument');
    const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: 'input[type=file]' });
    assert(nodeId, 'Excel file input missing');
    await cdp.send('DOM.setFileInputFiles', { nodeId, files: [workbook] });
    await wait(`document.body.textContent.includes(${JSON.stringify(previewText)})`);
    assert.equal(await run("document.querySelector('[data-file-selection]').textContent"), fileName);
    assert(await run("(()=>{const form=document.querySelector('.single-window-source-form');return form.scrollWidth<=form.clientWidth+1;})()"), 'Excel preview must scroll inside its table without widening the import form');
    await screenshot(`${referenceNo}-preview`);
    await click('创建申报资料');
    await wait("document.body.textContent.includes('申报资料已创建')");
    const sources = await client.listSingleWindowSources({ keyword: referenceNo });
    assert.equal(sources.items.length, 1);
    assert.equal(sources.items[0].sourceKind, 'Excel');
    return sources.items[0].id;
  }
  const sourceId = await importWorkbook('single-window-coo.xlsx', 'STATION-COO-XLSX', '已识别 1 行商品');
  const document = await client.getCustomsCooDocument({ sourceId });
  assert.equal(document.certType, 'RC');
  assert.equal(document.fobValue, '90.12345');
  assert.equal(document.items.length, 1);
  const item = document.items[0];
  for (const [key, expected] of Object.entries({ prdcEtpsName: '测试工厂', prdcEtpsConcEr: '张三', prdcEtpsTel: '0574-12345678', ciqRegNo: '012345678', goodsUnit: '件', goodsOriginCountryEn: 'CHINA' })) assert.equal(item[key], expected, key);
  assert.match(item.producer, /TEST FACTORY LTD\./);
  assert.equal((await client.getAgentConsignmentDocument({ sourceId })).declTotal, '101.25');
  await run(`location.hash=${JSON.stringify(`#/single-window/coo/${sourceId}`)}; true`);
  const consignee = "[...document.querySelectorAll('label')].find(e=>e.querySelector('span')?.textContent.trim()==='收货人')?.querySelector('textarea')";
  await fill(consignee, '目的地收货人 / STATION CUSTOMER');
  await click('保存草稿');
  await waitFor(async () => (await client.getCustomsCooDocument({ sourceId })).consignee === '目的地收货人 / STATION CUSTOMER', 30000, 'Chinese consignee was not saved');
  await screenshot('coo-saved');
  const xlsId = await importWorkbook('last-row-formulas.xls', 'STATION-CUSTOMER-XLS', '已识别 3 行商品');
  assert.equal((await client.getCustomsCooDocument({ sourceId: xlsId })).items.length, 3);
  const manual = await client.createSingleWindowSource({ body: { referenceNo: 'STATION-MANUAL' } });
  assert.equal((await client.getCustomsCooDocument({ sourceId: manual.id })).sourceId, manual.id);
  const { profile } = await verifyDesktopClientDirectories({ run, cdp, output, client });
  const acd = await client.getAgentConsignmentDocument({ sourceId: manual.id });
  const saved = await client.saveAgentConsignmentDocument({ sourceId: manual.id, body: { ...acd, expectedDraftRevision: acd.draftRevision, copCusCode: 'TEST000001', gName: '测试货物', codeTS: '6109100010', declTotal: '100', ieDate: '20261109', tradeMode: '0110', oriCountry: '142', tradeCode: '1234567890', agentCode: '0987654321' } });
  const packagePath = path.join(output, 'station-manual.swpkg');
  const handoff = await client.saveAgentConsignmentSubmitPackageToPath({ sourceId: manual.id, body: { packagePath, stationAssignmentCode: profile.stationAssignmentCode, expectedDraftRevision: saved.document.draftRevision } });
  assert(fs.statSync(packagePath).size > 0);
  await client.importSingleWindowSubmitPackage({ body: { packagePath } });
  const dispatch = await client.dispatchSingleWindowBatchToClient({ body: { batchId: handoff.trackingBatchId } });
  assert.equal(path.resolve(dispatch.targetDirectory), path.resolve(profile.agentConsignmentDirectories.outBox));
  assert.equal(fs.readdirSync(dispatch.targetDirectory).filter(name => name.endsWith('.xml')).length, 1);
  fs.writeFileSync(path.join(output, 'station-results.json'), JSON.stringify({ navigationBoundaries: true, directRouteBoundaries: true, settingsBoundaries: true, backupRecoveryDenied: true, templateDownload: true, cooExcelUiRoundtrip: true, customerXlsUiRoundtrip: true, previewLayout: true, chineseEditing: true, manualSource: true, isolatedPackageHandoff: true, officialOnlineSubmissionTested: false }, null, 2));
}
