import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { CdpClient, delay } from './lib/chromium-cdp.mjs';
import { captureScreenshot, evaluate, getFreePort } from './lib/web-runtime-browser-session.mjs';
import { waitFor } from './lib/web-runtime-smoke-common.mjs';
import { spawnProcessTree, stopProcessTree } from './lib/child-process-tree.mjs';
import { productEditionCatalog } from './lib/product-editions.mjs';
import { verifyDesktopOfficePermissions } from './lib/native-office-permissions.mjs';
import { verifyDesktopDetailDesigner } from './lib/native-detail-designer.mjs';
import { verifyDesktopListPagination } from './lib/native-list-pagination.mjs';
import { verifyDesktopConditionalReports } from './lib/native-conditional-reports.mjs';
import { verifyDesktopBlankGrid } from './lib/native-blank-grid-designer.mjs';
import { verifyDesktopBlankDetails } from './lib/native-blank-detail-designer.mjs';
import { verifyDesktopBookingExport } from './lib/native-booking-export.mjs';
import { verifyDesktopBusinessAttachments } from './lib/native-business-attachments.mjs';
import { verifyDesktopOcr } from './lib/native-ocr-ui.mjs';
import { verifyDesktopEntryRows } from './lib/native-entry-print-rows.mjs';
import { verifyDesktopSingleWindow } from './lib/native-single-window.mjs';
import { verifyDesktopPersonnelDeletion } from './lib/native-personnel-deletion.mjs';
import { verifyDesktopMaintenance } from './lib/native-maintenance-workflow.mjs';
import { verifyDesktopBackupSave } from './lib/native-backup-save-checks.mjs';
import { verifyDesktopHsExamples } from './lib/native-hs-examples.mjs';
import { verifySharedControlLayout } from './lib/shared-control-layout.mjs';
import { verifyDesktopPacking } from './lib/native-packing-consistency.mjs';
import { verifyDesktopSupplierOverview } from './lib/native-supplier-overview.mjs';
import { verifyDesktopSalesConsistency } from './lib/native-sales-consistency.mjs';
import { verifyDesktopPersonalWorkspace } from './lib/native-personal-workspace.mjs';
import { verifyDesktopSingleWindowStation } from './lib/native-single-window-station.mjs';

assert.equal(process.platform, 'win32', 'This gate exercises Windows WebView2 packages.');
const repo = path.resolve(import.meta.dirname, '..');
const packages = path.resolve(process.argv[2] || path.join(repo, 'artifacts/native-desktop'));
const output = path.resolve(process.env.EXPORTDOCMANAGER_DESKTOP_VALIDATION_OUTPUT_ROOT || path.join(repo, 'artifacts/edition-validation'), `desktop-${Date.now()}`);
fs.mkdirSync(output, { recursive: true });
const openapi = JSON.parse(fs.readFileSync(path.join(repo, 'crates/export-doc-contracts/src/openapi.json'), 'utf8'));
const operations = new Map(Object.entries(openapi.paths).flatMap(([url, methods]) =>
  Object.entries(methods).filter(([, value]) => value.operationId).map(([method, value]) => [value.operationId, {
    url, method, parameters: value.parameters ?? [], request: value.requestBody?.content?.['application/json']?.schema,
    timeoutMs: value['x-exportdoc-timeout-seconds'] * 1000,
  }])));
const results = [];
const catalog = { ...productEditionCatalog.editions, ...productEditionCatalog.localTestEditions, ...productEditionCatalog.companionEditions };
const selected = process.argv[3] ? [process.argv[3]] : Object.keys(productEditionCatalog.editions);
assert(selected.every(edition => catalog[edition]), 'Unknown desktop test edition');
const withoutOcr = process.argv.includes('--without-ocr');
const salesOnly = process.argv.includes('--sales-only');
if (salesOnly) assert.deepEqual(selected, ['Full'], 'The isolated sales and diagnostics gate uses Full.');

for (const edition of selected) {
  const name = `ExportDocManager.Tauri.${edition}`;
  const appRoot = path.join(output, name);
  // Startup removes used WebView installers; preserve the complete release directory.
  fs.cpSync(path.join(packages, name), appRoot, { recursive: true, errorOnExist: true });
  const marker = JSON.parse(fs.readFileSync(path.join(appRoot, 'exportdoc-native-package.json'), 'utf8'));
  assert.equal(marker.edition, edition);
  assert.equal(marker.ocr, !withoutOcr && catalog[edition].resourceProfile.ocr);
  assert.equal(marker.reportResources, catalog[edition].resourceProfile.reportResources);
  assert.equal(marker.uiFontProfile, catalog[edition].resourceProfile.uiFontProfile);
  assert.equal(marker.frontendRoutes, catalog[edition].resourceProfile.frontendRoutes);
  for (const relative of ['Resources/Pdf/pdfium.dll', ...['NotoSansCJKsc-Regular.otf', 'NotoSansCJKsc-Bold.otf', 'NotoSerifCJKsc-Regular.otf'].map(font => `Resources/Fonts/OpenSource/${font}`)]) {
    assert.equal(fs.existsSync(path.join(appRoot, relative)), marker.reportResources, `${edition}: ${relative}`);
  }
  assert.equal(fs.existsSync(path.join(appRoot, 'Resources/Fonts/OpenSource/NotoSansCJKsc-Medium.otf')), false);
  assert.equal(fs.existsSync(path.join(appRoot, 'WebView2Runtime/webview2-runtime.json')), marker.webView2Installer);
  if (edition === 'Full') { assert.equal(marker.localTest, true); assert.equal(marker.database, 'SQLite'); }
  assert.equal(fs.existsSync(path.join(appRoot, 'sidecar/ocr/exportdoc-ocr.exe')), marker.ocr);
  assert.equal(fs.existsSync(path.join(appRoot, 'Resources/ExcelTemplates/invoice-import-template.xlsx')), marker.documentResources);
  assert.equal(fs.existsSync(path.join(appRoot, 'Resources/ExcelTemplates/single-window-coo-template.xlsx')), marker.documentResources || marker.singleWindowResources === true);
  const port = await getFreePort();
  const child = spawnProcessTree(path.join(appRoot, 'ExportDocManager.exe'), ['--app-root', appRoot, '--data-root', path.join(output, edition)], {
    cwd: appRoot, windowsHide: true, stdio: 'ignore', env: { ...process.env,
      EXPORTDOCMANAGER_DESKTOP_SMOKE: '1', EXPORTDOCMANAGER_DESKTOP_TOKEN: 'isolated-edition-test',
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-address=127.0.0.1 --remote-debugging-port=${port}` },
  });
  let cdp, failure;
  child.once('error', error => { failure = error; });
  const run = async expression => (await evaluate(cdp, expression, true)).value;
  const wait = (expression, message, timeout = 15000) => waitFor(() => run(expression), timeout, `${edition}: ${message}`);
  async function signIn(username, password) {
    const fields = [['username', username]];
    if (password) fields.push(['current-password', password]);
    for (const [field, text] of fields) {
      await run(`document.querySelector('input[autocomplete="${field}"]').focus()`);
      for (const type of ['keyDown', 'keyUp']) {
        await cdp.send('Input.dispatchKeyEvent', { type, key: 'a', code: 'KeyA', modifiers: 2, windowsVirtualKeyCode: 65 });
      }
      await cdp.send('Input.insertText', { text });
    }
    await run("document.querySelector('button[type=submit]').click(); true");
    await wait("!document.querySelector('input[autocomplete=username]') && !!document.querySelector('#workspace-primary-navigation')",
      'React login did not reach the workspace', operations.get('Login').timeoutMs);
  }
  try {
    const deadline = Date.now() + 60000;
    while (Date.now() < deadline) {
      if (failure) throw failure;
      assert.equal(child.exitCode, null, `${edition}: host exited before opening a window`);
      try {
        const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(1000) })).json();
        const page = pages.find(page => page.type === 'page' && /tauri\.localhost/.test(page.url));
        if (page) { cdp = await CdpClient.connect(page.webSocketDebuggerUrl); break; }
      } catch { /* WebView may still be starting. */ }
      await delay(200);
    }
    assert(cdp, `${edition}: packaged WebView did not open`);
    await wait("!!document.querySelector('input[autocomplete=username]')", 'login missing', deadline - Date.now());
    assert.equal(await run('document.title'), catalog[edition].productName, `${edition}: login title matches the package`);
    if (marker.uiFontProfile === 'system-ui') {
      assert.equal(await run("document.documentElement.dataset.interfaceFontProfile"), 'system-ui');
      assert.equal(await run("[...document.fonts].length"), 0, 'The station uses installed Windows UI fonts');
      assert.match(await run("getComputedStyle(document.body).fontFamily"), /system-ui/);
    }
    await captureScreenshot(cdp, path.join(output, `${edition}-login.png`));
    const context = await run("window.__TAURI_INTERNALS__.invoke('get_desktop_runtime_context')");
    assert.equal(context.productEdition, edition);
    const sealBytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==', 'base64');
    const sealPath = path.join(output, `${edition}-seal.png`);
    fs.writeFileSync(sealPath, sealBytes);
    const sealResponse = await run(`(async()=>{const bytes=await window.__TAURI_INTERNALS__.invoke('read_exporter_seal_image_file',{path:${JSON.stringify(sealPath)}});return {binary:bytes instanceof ArrayBuffer,bytes:Array.from(new Uint8Array(bytes))};})()`);
    assert.equal(sealResponse.binary, true, 'seal IPC must return raw bytes');
    assert.deepEqual(sealResponse.bytes, [...sealBytes]);
    const mismatchedSeal = path.join(output, `${edition}-seal.jpg`);
    fs.writeFileSync(mismatchedSeal, sealBytes);
    const sealError = await run(`window.__TAURI_INTERNALS__.invoke('read_exporter_seal_image_file',{path:${JSON.stringify(mismatchedSeal)}}).then(()=>'',error=>String(error))`);
    assert.match(sealError, /扩展名与实际图片格式不一致/);
    const request = async (id, token, body, parameters = {}) => {
      const operation = operations.get(id);
      assert(operation, `Unknown contract operation: ${id}`);
      const schema = operation.request?.$ref ? openapi.components.schemas[operation.request.$ref.split('/').at(-1)] : operation.request;
      if (body && schema?.required?.includes('commandKey') && !body.commandKey) body = { ...body, commandKey: randomUUID() };
      const route = operation.url.replace(/\{([^}]+)\}/gu, (_, key) => encodeURIComponent(parameters[key]));
      const query = new URLSearchParams(operation.parameters.filter(p => p.in === 'query' && parameters[p.name] !== undefined).map(p => [p.name, String(parameters[p.name])]));
      const response = await fetch(context.apiBaseUrl + route + (query.size ? '?' + query : ''), {
        method: operation.method, signal: AbortSignal.timeout(operation.timeoutMs),
        headers: { 'Content-Type': 'application/json', 'X-ExportDocManager-Desktop-Token': context.desktopAccessToken,
          ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      return { status: response.status, body: await response.json() };
    };
    const login = await request('Login', '', { username: 'admin', password: '' });
    assert.equal(login.status, 200);
    assert.equal(login.body.user.capabilities.productEdition, edition);
    const statuses = {};
    for (const [id, editions] of [
      ['ListInvoices', ['Document', 'Full']], ['GetCrmDashboard', ['Sales', 'Full']],
      ['ListPersonnel', ['Full']], ['ListGeneralRequest', ['Full']], ['ListUsers', ['Full']],
      ['ListAnnouncements', ['Full']], ['ListNotifications', ['Full']],
    ]) {
      statuses[id] = (await request(id, login.body.accessToken)).status;
      assert.equal(statuses[id], editions.includes(edition) ? 200 : 403, `${edition} ${id}`);
    }
    if (edition !== 'Full') {
      const unauthorized = await request('CreatePersonnel', login.body.accessToken, {});
      assert.equal(unauthorized.status, 403);
    }
    assert.equal(login.body.user.capabilities.canManageUsers, edition === 'Full');
    assert(!Object.hasOwn(login.body.user.capabilities, "usesOfficeRegister"));
    await signIn('admin');
    const expectedHome = edition === 'SingleWindow' ? '/single-window/operation-center' : '/workbench';
    if (edition === 'SingleWindow') {
      await verifyDesktopSingleWindowStation({ run, request, token: login.body.accessToken, cdp, output, appRoot, dataRoot: path.join(output, edition) });
      await run(`location.hash=${JSON.stringify('#' + expectedHome)};true`);
      await wait("!!document.querySelector('[aria-label=单一窗口操作中心]')", 'station home missing');
    } else {
      await wait("!!document.querySelector('.personal-planner')", 'personal workbench missing');
      await verifyDesktopPersonalWorkspace({run,request,token:login.body.accessToken,cdp,output,businessDate:login.body.user.businessDate});
      assert.equal(await run('location.hash'), `#${expectedHome}`, `${edition}: authorized personal home`);
      await run(`location.hash=${JSON.stringify(edition==='Sales'?'#/crm/dashboard':'#/dashboard')};true`);
      await wait("!!document.querySelector('.dashboard-metric-grid > *')", 'dashboard metrics missing');
      assert.equal(await run("getComputedStyle(document.querySelector('.dashboard-metric-grid')).display"), 'grid', `${edition}: initial dashboard loads its own metric layout`);
      await run("location.hash='#/workbench';true");await wait("!!document.querySelector('.personal-planner')",'personal home did not reopen');
    }
    const text = await run('document.body.innerText');
    assert(!text.includes('当前页面不可用'), `${edition}: first login must not show a permission redirect warning`);
    assert(text.includes(catalog[edition].displayName), `${edition}: wrong product title`);
    await captureScreenshot(cdp, path.join(output, `${edition}.png`));
    const health = await request('getHealth', login.body.accessToken);
    assert.equal(health.status, 200);
    assert.equal(health.body.productVersion, marker.version, 'the package label must match the running Rust binary');
    await run("location.hash='#/system/about'; true");
    await wait(`document.querySelector('.about-detail-grid')?.textContent.includes(${JSON.stringify(health.body.informationalVersion)})`, 'build version missing from About');
    assert(await run(`document.querySelector('.about-detail-grid')?.textContent.includes(${JSON.stringify('v' + marker.version)})`));
    await captureScreenshot(cdp, path.join(output, `${edition}-about.png`));
    if(edition==='Full') await verifySharedControlLayout({run,station:true,capture:name=>captureScreenshot(cdp,path.join(output,`${edition}-${name}.png`))});
    if (marker.ocr && !salesOnly && !process.argv.includes('--blank-grid-only') && !process.argv.includes('--entry-rows-only')) await verifyDesktopOcr({ run, cdp, repo, output, context, token: login.body.accessToken, operations });
    if (edition === 'SingleWindow') {
      assert.equal(marker.ocr, false);
      assert.equal(marker.documentResources, false);
      assert.equal(marker.singleWindowResources, true);
    } else if (salesOnly) {
      await verifyDesktopSalesConsistency({ run, request, token: login.body.accessToken, businessDate: login.body.user.businessDate, cdp, output });
    } else if (process.argv.includes('--entry-rows-only')) {
      const { invoiceId } = await verifyDesktopEntryRows({ run, request, token: login.body.accessToken, cdp, output });
      if (edition === 'Full') {
        await verifyDesktopSingleWindow({ run, cdp, output, token: login.body.accessToken, invoiceId });
        await verifyDesktopPersonnelDeletion({ run, request, token: login.body.accessToken, cdp, output });
      }
    } else if (process.argv.includes('--blank-grid-only')) {
      await verifyDesktopBlankGrid({ run, request, token: login.body.accessToken, businessDate: login.body.user.businessDate, cdp, output });
    } else if (edition === 'Full') {
      await verifyDesktopPacking({ run, request, token: login.body.accessToken, cdp, output,
        listTimeoutMs: operations.get('ListContainerPackingProjects').timeoutMs });
      await verifyDesktopSupplierOverview({ run, request, token: login.body.accessToken, businessDate: login.body.user.businessDate, cdp, output });
      await verifyDesktopHsExamples({ run, request, token: login.body.accessToken, cdp, output });
      await verifyDesktopBackupSave({run,request,token:login.body.accessToken,cdp,output,dataRoot:path.join(output,edition)});
      assert(text.includes('行政与人事') && text.includes('通知与公告'));
      await verifyDesktopMaintenance({run,request,token:login.body.accessToken,businessDate:login.body.user.businessDate,cdp,output});
      await verifyDesktopListPagination({ run, request, token: login.body.accessToken, cdp, output });
      await verifyDesktopDetailDesigner({ run, request, token: login.body.accessToken, cdp, output,
        previewTimeoutMs: operations.get('PreviewReportTemplateContent').timeoutMs });
      const invoice = await verifyDesktopConditionalReports({ run, request, token: login.body.accessToken, cdp, output });
      const { invoiceId } = await verifyDesktopEntryRows({ run, request, token: login.body.accessToken, cdp, output });
      await verifyDesktopSingleWindow({ run, cdp, output, token: login.body.accessToken, invoiceId });
      await verifyDesktopPersonnelDeletion({ run, request, token: login.body.accessToken, cdp, output });
      await verifyDesktopBlankDetails({ run, request, token: login.body.accessToken, invoice, cdp, output });
      await verifyDesktopBookingExport({ run, request, token: login.body.accessToken, invoice, cdp, output });
      await verifyDesktopBusinessAttachments({ run, request, token: login.body.accessToken, invoice, cdp, output });
      await verifyDesktopBlankGrid({ run, request, token: login.body.accessToken, businessDate: login.body.user.businessDate, cdp, output });
      await run("location.hash='#/office/announcements'; true");
      await wait("!!document.querySelector('[aria-label=公司公告]')", 'SQLite announcement page missing');
      await captureScreenshot(cdp, path.join(output, `${edition}-announcements.png`));
      await verifyDesktopOfficePermissions({ run, wait, signIn, request, token: login.body.accessToken, cdp, output, edition });
    } else { assert(!text.includes('行政与人事') && !text.includes('申请与审批') && !text.includes('账号与权限')); }
    results.push({ edition, home: expectedHome, version: health.body.productVersion, build: health.body.informationalVersion, ocr: marker.ocr, documentResources: marker.documentResources, statuses, screenshot: `${edition}.png` });
    await run("setTimeout(() => window.__TAURI_INTERNALS__.invoke('request_app_exit'), 100); true");
    const exitDeadline = Date.now() + 50000;
    while (child.exitCode === null && Date.now() < exitDeadline) await delay(100);
    assert.equal(child.exitCode, 0, `${edition}: graceful exit failed`);
    await assert.rejects(fetch(context.apiBaseUrl + '/health', { signal: AbortSignal.timeout(1000) }));
  } catch (error) {
    console.error(error);
    if (cdp) {
      await captureScreenshot(cdp, path.join(output, `${edition}-failure.png`)).catch(diagnostic => console.error('Failure screenshot unavailable:', diagnostic));
      const text = await run('document.body.innerText').catch(() => 'WebView did not respond.');
      fs.writeFileSync(path.join(output, `${edition}-failure.txt`), `${error.stack || error}\n${text}`);
    }
    throw error;
  } finally {
    cdp?.close();
    await stopProcessTree(child);
  }
}
fs.writeFileSync(path.join(output, 'results.json'), JSON.stringify(results, null, 2));
console.log(`${selected.join(', ')} Windows desktop editions passed: ${output}`);
