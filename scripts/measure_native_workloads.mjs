import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { spawnProcessTree, stopProcessTree } from './lib/child-process-tree.mjs';
import { officeReviewExecutable, officeReviewOperations, officeReviewInvoke } from './lib/native-office-ui.mjs';
import { cargoExampleExecutable } from './lib/cargo-paths.mjs';
import { measureProcessTree } from './lib/workload-memory.mjs';
import { measureHsAnnualImports } from './lib/hs-annual-workload.mjs';

const repo = path.resolve(import.meta.dirname, '..');
const app = path.resolve(process.argv[2] ?? 'artifacts/review-desktop/ExportDocManager.Tauri.Full');
const configuration = process.env.EXPORTDOC_WORKLOAD_CONFIGURATION ?? 'Release';
assert(['Debug', 'Release'].includes(configuration), 'Unknown measured build configuration');
const binary = process.env.EXPORTDOC_OFFICE_REVIEW_BINARY ? officeReviewExecutable(repo)
  : cargoExampleExecutable(repo, 'office_review', process.env, process.platform, configuration.toLowerCase());
const output = path.join(repo, 'artifacts/native-workload-measurement', String(Date.now()));
const data = path.join(output, 'Data'); fs.mkdirSync(data, { recursive: true });
const require = createRequire(path.join(repo, 'apps/export-doc-web/package.json'));
const spec = JSON.parse(fs.readFileSync(path.join(repo, 'crates/export-doc-contracts/src/openapi.json'), 'utf8'));
const operations = officeReviewOperations(spec), sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const annualOnly = process.argv.includes('--annual-only');
const measurements = [], auditRows = annualOnly ? 0 : 100000;
const auditBatchLimit = spec.components.schemas.ApiAuditLogMaintenanceLimitsContract.properties.maxBatch.const;
assert(Number.isSafeInteger(auditBatchLimit) && auditBatchLimit > 0);
const environment = { ...process.env, TEMP: path.join(repo, '.codex-runtime/temp'), TMP: path.join(repo, '.codex-runtime/temp') };
const server = spawnProcessTree(binary, [data, app], { cwd: repo, env: environment, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
try {
  const url = await new Promise((resolve, reject) => {
    let log = ''; const timer = setTimeout(() => reject(Error(`Fixture startup timeout: ${log}`)), 60000);
    server.once('error', error => { clearTimeout(timer); reject(error); });
    server.once('exit', code => { clearTimeout(timer); reject(Error(`Fixture exited ${code}: ${log}`)); });
    server.stderr.on('data', chunk => { log += chunk; });
    server.stdout.on('data', chunk => { log += chunk; const match = log.match(/\{"url":"([^"]+)"\}/u); if (match) { clearTimeout(timer); resolve(match[1]); } });
  });
  const invoke = officeReviewInvoke(url, spec, operations);
  const session = await invoke('Login', { username: 'oa-review', password: 'Review-2026-Test' });
  const token = session.accessToken;
  const api = (name, body, parameters) => invoke(name, body, parameters, token);
  async function request(name, body, parameters = {}, signal = AbortSignal.timeout(180000)) {
    const op = operations.get(name); assert(op);
    const route = op.route.replace(/\{([^}]+)\}/gu, (_, key) => encodeURIComponent(parameters[key]));
    const query = new URLSearchParams(Object.entries(parameters).filter(([key]) => !op.route.includes(`{${key}}`)));
    const raw = body instanceof Uint8Array;
    const response = await fetch(url + route + (query.size ? '?' + query : ''), { method: op.method,
      signal, headers: { authorization: `Bearer ${token}`, 'content-type': raw ? 'application/octet-stream' : 'application/json' },
      body: body === undefined ? undefined : raw ? body : JSON.stringify(body) });
    if (!response.ok) throw Error(`${name}: ${response.status} ${await response.text()}`);
    return response;
  }
  async function idle() {
    const deadline = Date.now() + 30000;
    while (Date.now() < deadline) {
      const metrics = await api('GetRuntimeMetrics');
      if (metrics.jobs.active === 0 && metrics.storage.leased === 0 &&
        metrics.http.availableRequestSlots === metrics.http.requestCapacity &&
        metrics.http.availableBulkSlots === metrics.http.bulkCapacity) return metrics;
      await sleep(20);
    }
    throw Error('Resources did not return to idle');
  }
  async function measure(name, run) {
    const measured = await measureProcessTree(server.pid, run);
    measurements.push({ name, ...measured });
    fs.writeFileSync(path.join(output, 'result.json'), JSON.stringify({ platform: process.platform, configuration,
      target: process.env.CARGO_BUILD_TARGET || 'host', binary, app, auditRows, measurements }, null, 2));
    console.log(`${name}: ${measured.elapsedMs.toFixed(1)} ms; sampled RSS ${(measured.peakRss / 1048576).toFixed(1)} MiB`);
  }
  async function cancelObserved(operation, body, parameters = {}, read = response => response.arrayBuffer()) {
    const baseline = await idle(), controller = new AbortController(), started = performance.now();
    let settled = false, canceledAt;
    const work = request(operation, body, parameters, controller.signal).then(read)
      .then(value => ({ status: 'completed', value }), error => ({ status: 'rejected', error }))
      .finally(() => { settled = true; });
    try {
      const deadline = Date.now() + 30000;
      while (!settled && Date.now() < deadline) {
        const metrics = await api('GetRuntimeMetrics');
        if (settled) break;
        if (metrics.http.availableRequestSlots < baseline.http.availableRequestSlots ||
          metrics.http.availableBulkSlots < baseline.http.availableBulkSlots || metrics.storage.leased > baseline.storage.leased) {
          canceledAt = performance.now(); controller.abort(); break;
        }
        await sleep(5);
      }
      assert(settled || canceledAt !== undefined, `${operation}: no observable execution phase within 30 seconds`);
      const outcome = await work, metrics = await idle();
      if (outcome.status === 'rejected' && outcome.error.name === 'AbortError') {
        assert(canceledAt !== undefined); outcome.status = 'canceled';
      }
      return { ...outcome, cancelAfterMs: canceledAt === undefined ? null : canceledAt - started,
        recoveryMs: canceledAt === undefined ? null : performance.now() - canceledAt, metrics };
    } finally { if (!settled) controller.abort(); }
  }
  if (!annualOnly) {
    const db = path.join(data, 'Database/exportdoc-native.db');
    const exportLimit = 50000;
    const auditTime = index => new Date(Date.UTC(2020, 0, 1) + index * 1000).toISOString().replace('.000Z', 'Z');
    const exportFilter = count => {
      const start = Math.floor((auditRows - count) / 2);
      return { startTime: auditTime(start), endTime: auditTime(start + count - 1), maxCount: count };
    };
    async function verifyExportRows(count) {
      const { startTime, endTime } = exportFilter(count);
      assert.equal((await api('ListAuditLogs', undefined, { startTime, endTime, pageSize: 1 })).totalCount, count);
    }
    await promisify(execFile)('python', ['-c', `import sqlite3,json,sys,datetime
con=sqlite3.connect(sys.argv[1]); body=json.dumps({'newValues':{'notes':'SAMPLE-'+'X'*2048,'status':'Draft'}})
start=datetime.datetime(2020,1,1,tzinfo=datetime.timezone.utc)
con.executemany('INSERT INTO audit_logs(kind,record_id,version,action,actor_id,occurred_at,body) VALUES(?,?,?,?,?,?,?)',
 (('invoices',n+1,1,'update',1,(start+datetime.timedelta(seconds=n)).isoformat().replace('+00:00','Z'),body) for n in range(int(sys.argv[2]))));con.commit();con.close()`, db, String(auditRows)], { windowsHide: true, env: environment, timeout: 120000 });
    const auditCount = async () => (await api('ListAuditLogs', undefined, { endTime: '2020-12-31T00:00:00Z', pageSize: 1 })).totalCount;
    assert.equal(await auditCount(), auditRows);
    await verifyExportRows(20000);
    for (const [name, operation, body] of [
      ['audit-cancel', 'CleanupAuditLogs', { daysToKeep: 1, maxCount: auditBatchLimit, confirmed: true }],
      ['excel-cancel', 'DownloadAuditLogs', exportFilter(20000)],
    ]) await measure(name, async () => {
      const before = await auditCount();
      const outcome = await cancelObserved(operation, body, {}, response => operation === 'CleanupAuditLogs' ? response.json() : response.arrayBuffer());
      const after = await auditCount(), affected = before - after;
      assert.notEqual(outcome.status, 'rejected', outcome.error?.message);
      if (operation === 'CleanupAuditLogs') {
        assert([0, Math.min(before, auditBatchLimit)].includes(affected), 'Cleanup commits one complete batch or rolls back');
        if (outcome.status === 'completed') assert.equal(affected, outcome.value.affectedCount);
      } else {
        assert.equal(affected, 0);
        if (outcome.status === 'completed') assert.equal(Buffer.from(outcome.value).subarray(0, 2).toString(), 'PK');
      }
      return { outcome: outcome.status, affectedCount: affected, cancelAfterMs: outcome.cancelAfterMs, recoveryMs: outcome.recoveryMs, metrics: outcome.metrics };
    });
    await measure('excel-export-row-limit', async () => {
      const matchingRows = await auditCount();
      assert(matchingRows > exportLimit);
      await assert.rejects(request('DownloadAuditLogs', { endTime: '2020-12-31T00:00:00Z', maxCount: exportLimit }), /导出上限 50000 条/);
      return { matchingRows, requestedRows: exportLimit, metrics: await idle() };
    });
    await measure('excel-50000-capacity-rejection', async () => {
      await verifyExportRows(exportLimit);
      await assert.rejects(request('DownloadAuditLogs', exportFilter(exportLimit)), /120 MiB/);
      return { rows: exportLimit, rejectedAtExpandedMiB: 120, metrics: await idle() };
    });
    await measure('excel-20000-audit-rows', async () => {
      await verifyExportRows(20000);
      const response = await request('DownloadAuditLogs', exportFilter(20000));
      const bytes = Buffer.from(await response.arrayBuffer()); assert.equal(bytes.subarray(0, 2).toString(), 'PK');
      return { rows: 20000, bytes: bytes.length, metrics: await idle() };
    });
    await measure('audit-cleanup-100000', async () => {
      const initialRows = await auditCount(); let remaining = initialRows, batches = 0;
      while (remaining > 0) {
        const result = await api('CleanupAuditLogs', { daysToKeep: 1, maxCount: auditBatchLimit, confirmed: true });
        const next = await auditCount();
        assert.equal(result.affectedCount, Math.min(remaining, auditBatchLimit));
        assert.equal(remaining - next, result.affectedCount);
        remaining = next; batches++;
      }
      return { initialRows, batches, maxBatch: auditBatchLimit, metrics: await idle() };
    });
    const modelFile = path.join(output, 'model.mjs');
    await require('esbuild').build({ stdin: { loader: 'ts', resolveDir: path.join(repo, 'apps/export-doc-web'), contents:
      "export {createEmptyInvoice} from './src/features/invoices/invoiceModel.ts'; export {createEmptyInvoiceItem} from './src/features/invoices/invoiceItemsEditorModel.ts';" },
      bundle: true, platform: 'node', format: 'esm', outfile: modelFile, logLevel: 'silent' });
    const model = await import(pathToFileURL(modelFile).href), invoices = [];
    for (let index = 0; index < 10; index++) {
      const draft = { ...model.createEmptyInvoice(session.user.businessDate), invoiceNo: `MEASURE-${index}`, exporterNameEN: 'SAMPLE EXPORTER', customerNameEN: 'SAMPLE CUSTOMER', currency: 'USD',
        items: Array.from({ length: 40 }, (_, row) => ({ ...model.createEmptyInvoiceItem(), styleNo: `STYLE-${row}`, styleName: 'Sample product / 匿名测量商品', quantity: "20", cartons: "2", unitEN: 'PCS', ctnUnitEN: 'CTNS', unitPrice: "5", totalPrice: "100" })) };
      const saved = await api('CreateInvoice', draft); invoices.push({ id: saved.id, rowVersion: saved.invoice.rowVersion });
    }
    const templates = await api('ListReportTemplates', undefined, { reportType: 'ExportDocument' });
    const batch = { sources: invoices, templatePaths: ['invoice_template.dtpl', 'packing_list_template.dtpl'].map(name => {
      const template = templates.find(item => item.templatePath.endsWith(name)); assert(template, name); return template.templatePath;
    }), reportType: 'ExportDocument', withSeal: false };
    const terminal = job => ['Succeeded', 'Failed', 'Canceled'].includes(job.status);
    async function waitJob(job) {
      const deadline = Date.now() + 180000;
      while (!terminal(job) && Date.now() < deadline) { await sleep(50); job = await api('GetJob', undefined, { jobId: job.jobId }); }
      assert(terminal(job), 'Job timed out'); return job;
    }
    await measure('pdf-batch-cancel', async () => {
      let job = await api('StartInvoiceReportPdfZipDownloadJob', batch);
      const deadline = Date.now() + 30000;
      while (!terminal(job) && job.status !== 'Running' && Date.now() < deadline) {
        await sleep(10); job = await api('GetJob', undefined, { jobId: job.jobId });
      }
      let canceledAt;
      if (!terminal(job)) { canceledAt = performance.now(); await api('CancelJob', undefined, { jobId: job.jobId }); }
      job = await waitJob(job); assert(['Canceled', 'Succeeded'].includes(job.status), job.errorMessage);
      if (job.status === 'Succeeded') assert.equal(Buffer.from(await (await request('DownloadJobResult', undefined, {jobId:job.jobId})).arrayBuffer()).subarray(0,2).toString(), 'PK');
      const metrics = await idle();
      return { reports: 20, outcome: job.status, recoveryMs: canceledAt === undefined ? null : performance.now() - canceledAt, job, metrics };
    });
    await measure('pdf-batch-20-reports', async () => {
      const job = await waitJob(await api('StartInvoiceReportPdfZipDownloadJob', batch));
      assert.equal(job.status, 'Succeeded', job.errorMessage);
      const bytes = Buffer.from(await (await request('DownloadJobResult', undefined, { jobId: job.jobId })).arrayBuffer());
      const end = bytes.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06])); assert(end >= 0); assert.equal(bytes.readUInt16LE(end + 10), 20);
      fs.writeFileSync(path.join(output, 'reports.zip'), bytes);
      return { reports: 20, rowsPerInvoice: 40, bytes: bytes.length, metrics: await idle() };
    });
    const image = fs.readFileSync(path.join(repo, 'tests/OcrFixtures/dense_lines.png'));
    await measure('ocr-cancel', async () => {
      const outcome = await cancelObserved('UploadOcrImage', image, { sourceName: 'dense_lines.png', sourceMimeType: 'image/png' }, response => response.json());
      assert.notEqual(outcome.status, 'rejected', outcome.error?.message);
      if (outcome.status === 'completed') { assert.equal(outcome.value.lines.length, 16); assert(outcome.value.fullText.includes('ITEM 16')); }
      return { outcome: outcome.status, cancelAfterMs: outcome.cancelAfterMs, recoveryMs: outcome.recoveryMs, metrics: outcome.metrics };
    });
    await measure('ocr-batch-8-images', async () => {
      for (let index = 0; index < 8; index++) {
        const result = await (await request('UploadOcrImage', image, { sourceName: 'dense_lines.png', sourceMimeType: 'image/png' })).json();
        assert.equal(result.lines.length, 16); assert(result.fullText.includes('ITEM 16'));
      }
      return { images: 8, linesPerImage: 16, concurrency: 1, metrics: await idle() };
    });
    const hsRows = 5000, queryText = '实验专用硅胶连接管';
    const initialExamples = (await api('ListHsCodeKnowledgeExamples', undefined, {pageSize:1})).totalCount;
    const tariffCodes = (await api('ListHsCodes', undefined, {pageSize:1})).totalCount;
    for (let start = 0; start < hsRows; start += 4) {
      await Promise.all(Array.from({ length: Math.min(4, hsRows - start) }, async (_, offset) => {
        const index = start + offset, code = '39' + String(index).padStart(8, '0');
        await api('SaveHsCodeKnowledgeExample', { id: 0, rawReportedHsCode: code,
          productName: index === 0 ? queryText : '普通包装薄膜样例' + index, specification: '匿名性能样例',
          source: 'PerformanceFixture', sourceYear: Number(session.user.businessDate.slice(0, 4)), isManuallyVerified: false });
        if (index < 1000) await api('RecordHsCodeKnowledgeFeedback', { queryText: '无关查询' + index,
          productName: '匿名性能样例', specification: '', candidateCode: code, accepted: false });
      }));
      if ((start + 4) % 500 === 0) console.log('Prepared HS examples: ' + (start + 4) + '/' + hsRows);
    }
    await measure('hs-5000-examples-1000-feedback', async () => {
      const times = [];
      for (let round = 0; round < 12; round++) {
        const started = performance.now();
        const result = await api('SearchHsCodeKnowledge', undefined, { query: queryText, maxResults: 1 });
        times.push(performance.now() - started);
        assert.equal(result.localExampleCount, initialExamples + hsRows);
        assert.equal(result.items[0].name, queryText, 'The oldest low-use example remains searchable');
      }
      times.sort((a,b) => a-b);
      return { examples: initialExamples + hsRows, addedFeedbackRows: 1000, tariffCodes, rounds: times.length,
        medianMs: times[6], p95Ms: times[11], metrics: await idle() };
    });
  }
  await measureHsAnnualImports({ invoke: async (...args) => (await request(...args)).json(), measure, idle,
    year: Number(session.user.businessDate.slice(0, 4)) });
  console.log(`Workload evidence: ${output}`);
} finally { await stopProcessTree(server); }
