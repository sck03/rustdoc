import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const workspace = path.join(repoRoot, ".codex-runtime", "api-client-contract-tests");
const entry = path.join(workspace, "entry.ts");
const bundle = path.join(workspace, "bundle.mjs");
fs.rmSync(workspace, { recursive: true, force: true });
fs.mkdirSync(workspace, { recursive: true });

try {
  const web = path.join(repoRoot, "apps/export-doc-web/src").replaceAll("\\", "/");
  fs.writeFileSync(entry, `
    export * as api from "${web}/api/generated/exportDocManagerApi.ts";
    export * as queryModel from "${web}/features/query/queryModel.ts";
    export { hsCodeRequest } from "${web}/features/master-data/masterDataRequests.ts";
    export { oaApi } from "${web}/features/oa/oaApi.ts";
    export { oaKinds } from "${web}/features/oa/oaModel.ts";
  `, "utf8");
  const esbuild = require(path.join(repoRoot, "apps", "export-doc-web", "node_modules", "esbuild"));
  await esbuild.build({ entryPoints: [entry], outfile: bundle, bundle: true, format: "esm", platform: "node", logLevel: "silent" });
  const { api, queryModel, hsCodeRequest, oaApi, oaKinds } = await import(pathToFileURL(bundle).href);
  const { createExportDocManagerApiClient } = api;
  const prefixedRequests = [];
  const prefixedClient = createExportDocManagerApiClient({ baseUrl:"https://example.invalid/exportdoc/", fetch:async url => {
    prefixedRequests.push(String(url)); return new Response(JSON.stringify({items:[]}),{headers:{"content-type":"application/json"}});
  }});
  await prefixedClient.listJobs();
  assert.equal(new URL(prefixedRequests[0]).pathname,"/exportdoc/api/jobs");
  assert.equal(prefixedClient.resolveUrl("/api/jobs/ticket?token=abc"),"https://example.invalid/exportdoc/api/jobs/ticket?token=abc");

  for (const kind of oaKinds) {
    const filters = { pageNumber: 2, pageSize: 20, mineOnly: false, approvalsOnly: false, status: "Approved" };
    if (kind === "expense") filters.financeOnly = true;
    else if (kind !== "personnel") filters.handlingOnly = true;
    if (kind === "general") filters.definitionKey = "general:travel";
    await oaApi(prefixedClient, kind).list(filters);
    const url = new URL(prefixedRequests.at(-1));
    assert.equal(url.pathname, `/exportdoc/api/office/${kind}-requests`);
    assert.deepEqual(Object.fromEntries(url.searchParams), Object.fromEntries(new URLSearchParams(filters)), kind);
  }
  await prefixedClient.getOaApprovalHub();
  assert.equal(new URL(prefixedRequests.at(-1)).search, "");
  const effectiveYear = value => hsCodeRequest({ id: 0, effectiveYear: value }).effectiveYear;
  assert.equal(effectiveYear(""), null);
  assert.equal(effectiveYear("2200"), 2200);
  assert.equal(effectiveYear(2000), 2000);
  for (const year of [1999, 2201, "2026.5", "2e3"]) assert.throws(() => effectiveYear(year), /2000 至 2200/);

  const respond = (body, media, status = 200) => createExportDocManagerApiClient({
    baseUrl: "https://example.invalid/", fetch: async () => new Response(body, { status, headers: { "content-type": media } }),
  });
  for (const [body, media] of [["<html>gateway</html>", "text/html"], ["{invalid", "application/json"], ["", "application/json"], ["file", "application/pdf"]]) {
    await assert.rejects(respond(body, media).getOaApprovalSettings(), error =>
      error instanceof api.ApiResponseFormatError && !error.message.includes("gateway"));
  }
  assert.deepEqual(await respond('{"ok":true}', "Application/JSON; charset=utf-8").getHealth(), {ok:true});
  assert.deepEqual(await respond('{"ok":true}', "application/vnd.example+json").getHealth(), {ok:true});
  await assert.rejects(respond("upstream unavailable", "text/html", 503).getHealth(), error =>
    error instanceof api.ApiError && error.status === 503 && error.responseText === "");
  await assert.rejects(respond("{}", "application/json", 403).getHealth(), error => error.responseText === "{}");
  assert.equal(await respond(null, "application/json", 204).getLiveness(), undefined);
  await assert.rejects(respond("<html>gateway</html>", "text/html").getLiveness(), api.ApiResponseFormatError);
  await assert.rejects(respond("<html>gateway</html>", "text/html").downloadAuditLogs({ body: {} }), api.ApiResponseFormatError);
  assert.equal(await (await respond("sample", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet").downloadAuditLogs({ body: {} })).text(), "sample");

  const queryFilters = queryModel.toApiQueryFilters({
    startDate: "2026-06-01",
    endDate: "2026-06-30",
    customerId: "0",
    exporterId: "12",
    keyword: "  QUERY-001  ",
    contractNo: "  CT-1  ",
    styleNo: " A-11 ",
    styleName: " cotton ",
    invoiceType: "实际数据",
    transportMode: "BY SEA",
  });
  assert.equal(queryFilters.startDate, "2026-06-01");
  assert.equal(queryFilters.endDateExclusive, "2026-07-01");
  assert.equal(queryFilters.exporterId, 12);
  assert.equal(queryFilters.keyword, "QUERY-001");
  assert.equal(queryFilters.contractNo, "CT-1");
  assert.equal(queryFilters.styleNo, "A-11");
  assert.equal(queryFilters.styleName, "cotton");
  assert.equal(JSON.stringify(queryFilters).includes("T00:00:00"), false, "DateOnly request fields must not contain time text");
  assert.equal(queryModel.nextCalendarDate("2024-02-29"), "2024-03-01", "leap-day query ranges must advance correctly");
  assert.equal(queryModel.nextCalendarDate("0001-01-01"), "0001-01-02", "DateOnly years below 100 must not be shifted into the twentieth century");
  assert.throws(
    () => queryModel.nextCalendarDate("2026-02-29"),
    /查询日期无效/,
    "invalid calendar dates must fail instead of being normalized or sent",
  );
  assert.throws(
    () => queryModel.nextCalendarDate("9999-12-31"),
    /查询结束日期超出支持范围/,
    "an exclusive end date beyond the DateOnly range must fail explicitly",
  );
  assert.throws(
    () => queryModel.createDefaultQueryFilters("2026-02-29"),
    /服务端业务日期无效/,
    "invalid server business dates must fail before a query is sent",
  );
  assert.doesNotThrow(
    () => queryModel.createDefaultQueryFilters("0001-01-01"),
    "the DateOnly minimum value must remain valid",
  );
  assert.throws(
    () => queryModel.toApiQueryFilters({ ...queryFilters, startDate: "2026-13-01" }),
    /查询日期无效/,
    "invalid query dates must fail before an API request is built",
  );
  const recoveredFilters = queryModel.readStoredQueryFilters(
    { startDate: "2026-02-29", endDate: "2026-06-30" },
    queryModel.createDefaultQueryFilters("2026-06-15"),
  );
  assert.equal(recoveredFilters.startDate, "2026-06-01", "invalid stored dates must fall back to the current business month");
  assert.equal(recoveredFilters.endDate, "2026-06-30", "valid stored dates must remain unchanged");
  const storedFilters = queryModel.readStoredQueryFilters({
    keyword: "current",
    contractNo: "legacy-contract",
    styleName: "legacy-style",
  }, queryModel.createDefaultQueryFilters("2026-06-15"));
  assert.equal(storedFilters.keyword, "current", "unreleased legacy fields must not be migrated into the current query model");
  const requests = [];
  let notifyRequestStarted;
  const fetchImpl = (_url, init) => new Promise((resolve, reject) => {
    requests.push(init);
    notifyRequestStarted?.();
    if (init.signal?.aborted) {
      reject(init.signal.reason ?? new DOMException("The operation was aborted.", "AbortError"));
      return;
    }
    init.signal?.addEventListener("abort", () => {
      reject(init.signal.reason ?? new DOMException("The operation was aborted.", "AbortError"));
    }, { once: true });
  });

  const client = createExportDocManagerApiClient({
    baseUrl: "https://api.example.test",
    defaultTimeoutMs: 20,
    fetch: fetchImpl,
  });

  await assert.rejects(client.getHealth(), { name: "TimeoutError" }, "default timeout must abort a hung request");
  assert.equal(requests.length, 1);
  assert.equal(requests[0].signal.aborted, true);

  const callerController = new AbortController();
  const callerRequestStarted = new Promise((resolve) => {
    notifyRequestStarted = resolve;
  });
  const callerRequest = client.getHealth({ signal: callerController.signal, timeoutMs: 0 });
  await callerRequestStarted;
  notifyRequestStarted = undefined;
  callerController.abort();
  await assert.rejects(callerRequest, { name: "AbortError" }, "caller cancellation must propagate when timeout is disabled");
  assert.equal(requests.length, 2);
  assert.equal(requests[1].signal.aborted, true);

  const timeoutController = new AbortController();
  const timeoutRequest = client.getHealth({ signal: timeoutController.signal, timeoutMs: 20 });
  await assert.rejects(timeoutRequest, { name: "TimeoutError" }, "internal timeout must remain active with a caller signal");
  assert.equal(timeoutController.signal.aborted, false, "internal timeout must not abort the caller's controller");

  const tokenClient = createExportDocManagerApiClient({
    baseUrl: "https://api.example.test",
    defaultTimeoutMs: 20,
    accessToken: () => new Promise(() => undefined),
    fetch: fetchImpl,
  });
  await assert.rejects(
    tokenClient.getHealth(),
    { name: "TimeoutError" },
    "request timeout must cover a token provider that never resolves",
  );
  assert.equal(requests.length, 3, "a stalled token provider must not start a fetch request");

  const tokenCallerController = new AbortController();
  const tokenCallerRequest = tokenClient.getHealth({ signal: tokenCallerController.signal, timeoutMs: 0 });
  tokenCallerController.abort();
  await assert.rejects(
    tokenCallerRequest,
    { name: "AbortError" },
    "caller cancellation must interrupt a token provider before fetch",
  );
  assert.equal(requests.length, 3, "caller cancellation during token resolution must not start a fetch request");

  const transferController = new AbortController();
  const transferStarted = new Promise(resolve => { notifyRequestStarted = resolve; });
  const transfer = client.getHealth({ signal: transferController.signal, timeoutMs: 24 * 60 * 60 * 1000 });
  await transferStarted;
  notifyRequestStarted = undefined;
  transferController.abort();
  await assert.rejects(transfer, { name: "AbortError" }, "long backup transfers must remain cancelable");
  await assert.rejects(client.getHealth({ timeoutMs: 24 * 60 * 60 * 1000 + 1 }), RangeError, "timeouts remain explicitly bounded");

  const template = new File([Uint8Array.from([0, 127, 255])], "模板.dtpl");
  const uploadClient = createExportDocManagerApiClient({ baseUrl: "https://api.example.test", fetch: async (_url, init) => {
    assert.equal(init.body, template, "template uploads pass the original binary File without copying or HTML conversion");
    assert.equal(new Headers(init.headers).get("Content-Type"), "application/octet-stream");
    return new Response("{}", { headers: { "content-type": "application/json" } });
  } });
  await uploadClient.uploadReportTemplateFile({ fileName: template.name, body: template });

  const scheduledTimeouts = [];
  const originalTimeout = globalThis.setTimeout;
  globalThis.setTimeout = (callback, delay, ...args) => {
    scheduledTimeouts.push(delay);
    return originalTimeout(callback, delay, ...args);
  };
  try {
    const budgetClient = createExportDocManagerApiClient({ baseUrl: "https://api.example.test", fetch: async url => {
      if (new URL(url).pathname === "/readyz") return new Response(null, { status: 204 });
      return new Response("{}", { headers: { "content-type": String(url).includes("/jobs/") ? "application/octet-stream" : "application/json" } });
    } });
    await budgetClient.getHealth();
    await budgetClient.getReadiness();
    await budgetClient.previewHsCodesImportUpload({ fileName: "hs.xlsx", body: template });
    await budgetClient.commitHsCodesImport({ body: {} }, { timeoutMs: undefined });
    await budgetClient.importCrmCustomers({ body: {} });
    await budgetClient.importSuppliers({ body: {} });
    await budgetClient.updateSingleWindowReferenceCatalog({ body: {} });
    await budgetClient.commitHsCodesImport({ body: {} }, { timeoutMs: 2345 });
    assert.deepEqual(scheduledTimeouts.splice(0), [60000, 1000, 610000, 610000, 610000, 610000, 610000, 2345]);
    await budgetClient.uploadLetterOfCreditDocument({ fileName: "credit.pdf", body: template });
    await budgetClient.reviewLetterOfCreditCompliance({ body: {} });
    await budgetClient.recognizeOcrImage({ body: {} });
    await budgetClient.testEmailConnection();
    await budgetClient.downloadJobResult({ jobId: "job" });
    await budgetClient.testEmailConnection({ timeoutMs: 1234 });
    assert.deepEqual(scheduledTimeouts, [610000, 135000, 105000, 75000, 86400000, 1234]);
  } finally {
    globalThis.setTimeout = originalTimeout;
  }

  await assert.rejects(client.commitHsCodesImport({ body: {} }, { timeoutMs: 20 }), {
    name: "TimeoutError", message: /核对处理回执或当前数据，避免重复提交/,
  });
  const customCancellation = new AbortController();
  const cancellationReason = new Error("caller changed workspace");
  const customRequest = tokenClient.getHealth({ signal: customCancellation.signal });
  customCancellation.abort(cancellationReason);
  await assert.rejects(customRequest, error => error === cancellationReason);

  console.log("API client query, OA, HS, timeout, cancellation and binary upload contracts passed.");
} finally {
  fs.rmSync(workspace, { recursive: true, force: true });
}
