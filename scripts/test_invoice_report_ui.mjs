import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { officeReviewExecutable } from './lib/native-office-ui.mjs';
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { CdpClient, closeChrome, delay } from "./lib/chromium-cdp.mjs";
import { createChromeProfile, locateChromeForTesting } from "./lib/chromium-executable.mjs";
import { startChrome, createPageSession, evaluate, captureScreenshot } from "./lib/web-runtime-browser-session.mjs";
import { spawnProcessTree, stopProcessTree } from "./lib/child-process-tree.mjs";
import { verifyReportConditionsHttp } from "./lib/report-conditions-http.mjs";
import { verifyReportPdfPreview } from "./lib/report-pdf-preview-http.mjs";
import { verifyPackagePrint } from "./lib/report-package-print-checks.mjs";
import { normalizeReportScope } from "./lib/report-html-comparison.mjs";

// Real React + Rust HTTP regression. Uses the existing isolated review host.
const repo = path.resolve(import.meta.dirname, "..");
await using browserProfile = createChromeProfile(repo);
const appRoot = process.env.EXPORTDOCMANAGER_REVIEW_APP_ROOT ? path.resolve(process.env.EXPORTDOCMANAGER_REVIEW_APP_ROOT) : repo;
const withNativePdf = process.argv.includes('--with-native-pdf');
if (withNativePdf) {
  const library = process.platform === 'win32' ? 'pdfium.dll' : process.platform === 'darwin' ? 'libpdfium.dylib' : 'libpdfium.so';
  assert(fs.existsSync(path.join(appRoot, 'Resources/Pdf', library)), 'PDF preview regression requires governed PDFium resources in the selected application root; see scripts/README.md.');
}
const output = path.join(repo, "artifacts/invoice-report-ui", String(Date.now()));
fs.mkdirSync(output, { recursive: true });
const web = path.join(repo, "apps/export-doc-web");
const require = createRequire(path.join(web, "package.json"));
const model = path.join(output, "models.mjs");
await require("esbuild").build({ stdin: { loader: "ts", resolveDir: web, contents: `export {createEmptyInvoice} from ${JSON.stringify(path.join(web,"src/features/invoices/invoiceModel.ts"))}; export {createEmptyInvoiceItem} from ${JSON.stringify(path.join(web,"src/features/invoices/invoiceItemsEditorModel.ts"))}; export {buildDocumentPackagePrintHtml} from ${JSON.stringify(path.join(web,"src/features/invoices/invoiceReportPreviewModel.ts"))};` }, bundle: true, platform: "node", format: "esm", outfile: model });
const { createEmptyInvoice, createEmptyInvoiceItem, buildDocumentPackagePrintHtml } = await import(pathToFileURL(model).href);
const executable = officeReviewExecutable(repo);
const server = spawnProcessTree(executable, [path.join(output, "Data"), appRoot], { cwd: repo, windowsHide: true, stdio: ["ignore","pipe","pipe"] });
let chrome, cdp, page;
const run = async expression => (await evaluate(page, expression, true)).value;
async function wait(expression, message) {
  const end = Date.now() + 30000;
  while (Date.now() < end) { if (await run(`Boolean(${expression})`)) return; await delay(100); }
  throw new Error(`${message}\n${await run("document.body.innerText")}`);
}
async function click(text) {
  await wait(`[...document.querySelectorAll('button,a')].some(e=>e.textContent.trim()===${JSON.stringify(text)} && e.getClientRects().length && !e.disabled)`, `Control unavailable: ${text}`);
  await run(`(() => {const b=[...document.querySelectorAll('button,a')].find(e=>e.textContent.trim()===${JSON.stringify(text)} && e.getClientRects().length);if(!b||b.disabled)throw Error('Control unavailable: '+${JSON.stringify(text)});b.click();})()`);
}
async function navigate(url) { await page.send("Page.navigate", { url }); }
try {
  const url = await new Promise((resolve,reject) => {
    let log="";
    const timer=setTimeout(()=>reject(Error(log)),60000);
    server.once("error",error=>{clearTimeout(timer);reject(error);});
    server.once("exit",code=>{clearTimeout(timer);reject(Error(`Review host exited ${code}: ${log}`));});
    server.stderr.on("data",chunk=>{log+=chunk;});
    server.stdout.on("data",chunk=>{log+=chunk;const match=log.match(/\{"url":"([^"]+)"\}/);if(match){clearTimeout(timer);resolve(match[1]);}});
  });
  const login = await fetch(`${url}/api/auth/login`, { method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({username:"oa-review",password:"Review-2026-Test"}) }).then(r=>r.json());
  const headers={authorization:`Bearer ${login.accessToken}`,"content-type":"application/json"};
  const api=async (route,body) => {
    const response=await fetch(`${url}${route}`,{headers,method:body?"POST":"GET",body:body?JSON.stringify(body):undefined});
    const result=await response.json();assert(response.ok,JSON.stringify(result));return result;
  };
  const draft={...createEmptyInvoice("2026-09-28"),invoiceNo:"UI-SEAL-001",exporterNameEN:"SAMPLE EXPORT COMPANY",customerNameEN:"SAMPLE CUSTOMER",currency:"EUR"};
  draft.items=[1,2,3].map(n=>({...createEmptyInvoiceItem(),styleNo:`STYLE-${n}`,styleName:`Sample product ${n}`,quantity:String(1000+n),cartons:String(100+n),unitEN:"PCS",ctnUnitEN:"CTNS",unitPrice:String(10+n),totalPrice:String((1000+n)*(10+n)),gwTotal:String(200+n),nwTotal:String(190+n),volume:String(1+n/100)}));
  const saved=await api("/api/invoices",draft);
  const invoiceId=saved.id;
  chrome=await startChrome({browserExecutable:locateChromeForTesting(repo),userDataDir:browserProfile.path,timeoutMs:30000});
  cdp=await CdpClient.connect(chrome.browserWebSocketUrl);page=await createPageSession(cdp);
  await navigate(url);
  await wait("document.querySelector('input[autocomplete=username]')","Login missing");
  await run(`(() => {for(const [selector,value] of [['input[autocomplete=username]','oa-review'],['input[autocomplete=current-password]','Review-2026-Test']]){const e=document.querySelector(selector);Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,value);e.dispatchEvent(new Event('input',{bubbles:true}));}})()`);
  await click("登录");
  await wait("!document.querySelector('.login-submit-button')","Login failed");
  const templates = [];
  for (const suffix of ['A','B','C']) templates.push(await api('/api/reports/user-templates', {reportType:'ExportDocument',name:`分页回归-${suffix}`,contentHtml:''}));
  const listed = await api('/api/reports/user-templates?reportType=ExportDocument&keyword='+encodeURIComponent('分页回归')+'&pageNumber=2&pageSize=1');
  assert.equal(listed.totalCount,3); assert.equal(listed.items[0].name,'分页回归-B');
  assert(!('contentHtml' in listed.items[0]));
  const history = await api(`/api/reports/user-templates/${templates[0].id}/versions?pageSize=1`);
  assert.equal(history.totalCount,1); assert(!('contentHtml' in history.items[0]));
  await navigate(`${url}/#/reports/templates/manage`);
  await wait(`document.querySelector('.template-select-field select option[value="user-template:${templates[0].id}"]')`,"Template metadata did not populate the directory");
  await run(`(() => {const select=document.querySelector('.template-select-field select');select.value='user-template:${templates[0].id}';select.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await wait("document.querySelector('.report-template-management-header h2')?.textContent.includes('分页回归-A')","Template metadata did not reach React");
  await run("document.querySelector('details[aria-label=\"我的和共享模板\"]').open=true");
  await wait("document.querySelector('.template-inline-details')","Template history control missing");
  await run("document.querySelector('.template-inline-details').open=true");
  await wait("document.querySelector('.template-version-row strong')?.textContent.includes('V1')","Template history did not reach React");
  await captureScreenshot(page,path.join(output,'template-metadata-history.png'));
  await navigate(`${url}/#/invoices/${invoiceId}`);
  await wait("document.querySelector('[aria-label=\"客户与出口商\"]')","Invoice missing");
  assert.equal(await run("[...document.querySelectorAll('select')].find(s=>[...s.options].some(o=>o.value==='报关数据'))?.value"), "报关数据");
  await click("生成实际数据");
  await wait("document.querySelector('[role=dialog],dialog[open]')", "Generation confirmation missing");
  await run("[...document.querySelector('[role=dialog],dialog[open]').querySelectorAll('button')].find(b=>b.textContent.trim()==='生成实际数据').click()");
  await wait(`location.hash !== '#/invoices/${invoiceId}' && document.body.innerText.includes('已生成同一发票号的实际数据')`, "Counterpart generation must navigate after saving");
  const counterpartId = await run("Number(location.hash.split('/').at(-1))");
  assert(counterpartId > 0 && counterpartId !== invoiceId);
  const counterpart = await api(`/api/invoices/${counterpartId}`);
  assert.equal(counterpart.type, "实际数据"); assert.equal(counterpart.invoiceNo, draft.invoiceNo);
  const duplicate = await fetch(`${url}/api/invoices/${invoiceId}/clone-type`, {method:'POST',headers,body:JSON.stringify({targetType:'实际数据',options:{}})});
  assert.equal(duplicate.status, 409);
  assert.equal((await api('/api/invoices?keyword='+encodeURIComponent(draft.invoiceNo))).totalCount, 2);
  await captureScreenshot(page,path.join(output,'invoice-counterpart.png'));
  await navigate(`${url}/#/invoices/${invoiceId}`);
  await wait("document.querySelector('[aria-label=\"客户与出口商\"]')","Source invoice missing");
  await run("[...document.querySelectorAll('details')].find(e=>e.querySelector('summary')?.textContent.includes('银行与印章')).open=true");
  const imageFile=path.join(output,"seal.png");
  fs.copyFileSync(path.join(repo,"tests/ReportTemplateFixtures/sample-seal.png"),imageFile);
  for(const label of ["单证章","报关章"]){
    const selector=`button[aria-label="上传${label}图片"]`;
    await wait(`document.querySelector(${JSON.stringify(selector)}) && !document.querySelector(${JSON.stringify(selector)}).disabled`,`${label} disabled without exporter`);
    await page.send("Page.setInterceptFileChooserDialog",{enabled:true});
    const chooser=cdp.waitForEvent("Page.fileChooserOpened");
    const position=await run(`(() => {const e=document.querySelector(${JSON.stringify(selector)});e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
    await page.send("Input.dispatchMouseEvent",{type:"mousePressed",button:"left",clickCount:1,...position});
    await page.send("Input.dispatchMouseEvent",{type:"mouseReleased",button:"left",clickCount:1,...position});
    const opened=await chooser;
    await page.send("DOM.setFileInputFiles",{backendNodeId:opened.backendNodeId,files:[imageFile]});
    await wait(`document.body.innerText.includes(${JSON.stringify(`${label}已上传`)})`,`${label} upload failed`);
  }
  await captureScreenshot(page,path.join(output,"invoice-seals.png"));
  await run("[...document.querySelectorAll('button')].find(e=>e.textContent.trim().startsWith('商品明细')).click()");
  await wait("document.querySelector('.invoice-special-terms-field textarea')", "Special terms editor missing");
  await run("(()=>{document.querySelector('.invoice-items-support-details').open=true;const e=document.querySelector('.invoice-special-terms-field textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(e,'BY APPOINTMENT\\nKEEP DRY');e.dispatchEvent(new Event('input',{bubbles:true}));})()");
  await click("保存发票");
  await wait("/发票已(保存|创建)/.test(document.body.innerText)","Invoice save failed");
  const reloaded=await api(`/api/invoices/${invoiceId}`);
  assert.equal(reloaded.specialTerms, "BY APPOINTMENT\nKEEP DRY");
  assert.equal(reloaded.totalGrossWeight,"606"); assert.equal(reloaded.totalNetWeight,"576"); assert.equal(reloaded.totalVolume,"3.06");
  for(let i=0;i<draft.items.length;i++) for(const field of ['gwTotal','nwTotal','volume']) assert.equal(reloaded.items[i][field],draft.items[i][field]);
  assert.equal(reloaded.exporterId,0);
  assert.match(reloaded.docSealPath,/^Files\/Seals\/img-/);
  assert.match(reloaded.customsSealPath,/^Files\/Seals\/img-/);
  await navigate(`${url}/#/invoices/${invoiceId}`);
  await wait("document.querySelector('[aria-label=\"客户与出口商\"]')","Invoice reload failed");
  assert(await run("[...document.querySelectorAll('input')].filter(e=>e.value.startsWith('Files/Seals/img-')).length===2"),"Both seal references reload in React");
  await navigate(`${url}/#/reports/templates?template=invoice_template.dtpl&invoiceId=${invoiceId}`);
  await wait("document.querySelector('.report-designer-v3-workspace')","Designer missing");
  await click("预览");
  await wait("document.querySelector('iframe[title=模板预览]')?.srcdoc.includes('<svg')","Native sample missing");
  const sample=await run("document.querySelector('iframe[title=模板预览]').srcdoc");
  assert.match(sample,/USD\d/);assert.doesNotMatch(sample,/{{/);
  assert.match(sample, /viewBox="0 0/);
  assert.doesNotMatch(sample, /<text/);
  fs.writeFileSync(path.join(output,"sample.html"),sample);
  await captureScreenshot(page,path.join(output,"sample.png"));
  await click("当前单据");
  await wait("[...document.querySelectorAll('.report-template-designer-toolbar button')].some(e=>e.textContent.trim()==='预览'&&!e.disabled)","Saved preview not ready");
  await click("预览");
  await wait("document.querySelector('iframe[title=模板预览]')?.srcdoc.includes('UI-SEAL-001')","Saved invoice preview missing");
  const real=await run("document.querySelector('iframe[title=模板预览]').srcdoc");
  assert.match(real,/EUR11\.00/);assert.match(real,/EUR11011\.00/);
  assert.match(real,/Special Terms: BY APPOINTMENT/);assert.match(real,/KEEP DRY/);
  assert.equal((real.match(/>EUR</g)||[]).length,0,"No detached currency heading");
  const pagePresentation = html => normalizeReportScope(html.slice(0,html.indexOf('<svg'))).replace(/@page report-\d+\{size:210mm 297mm\}#report-\d+\{page:report-\d+;width:210mm\}/g,'');
  assert.equal(pagePresentation(real),pagePresentation(sample),"Sample and saved source use identical A4 presentation with independent pagination");
  fs.writeFileSync(path.join(output,"saved.html"),real);
  await captureScreenshot(page,path.join(output,"saved.png"));
  await verifyReportConditionsHttp({ api, url, headers, invoiceId });
  if (withNativePdf) await verifyReportPdfPreview({ repo, output, api, url, headers, page, run, wait, click, captureScreenshot });
  await verifyPackagePrint({api,page,run,output,compose:buildDocumentPackagePrintHtml});
  console.log(`Invoice seals and native sample/saved preview passed: ${output}`);
} catch(error) {
  if(page){await captureScreenshot(page,path.join(output,"failure.png"));fs.writeFileSync(path.join(output,"failure.txt"),await run("document.body.innerText"));}
  throw error;
} finally {
  cdp?.close();if(chrome)await closeChrome(chrome.browserWebSocketUrl,chrome.process);await stopProcessTree(server,5000);
}
