import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const root = path.resolve(import.meta.dirname, ".."), web = path.join(root, "apps/export-doc-web");
const require = createRequire(path.join(web, "package.json"));
const output = path.join(root, ".codex-runtime/invoice-editing-models");
fs.mkdirSync(output, { recursive: true });
const bundle = path.join(output, "models.mjs");
const source = name => JSON.stringify(path.join(web, "src", name).replaceAll("\\", "/"));
await require("esbuild").build({ stdin: { resolveDir: web, loader: "ts", contents: `
export * as items from ${source("features/invoices/invoiceItemsEditorModel.ts")};
export * as table from ${source("features/invoices/invoiceItemTableModel.ts")};
export * as invoice from ${source("features/invoices/invoiceModel.ts")};
export * as feedback from ${source("features/invoices/invoiceHsFeedbackDraft.ts")};
export * as save from ${source("features/invoices/invoiceSaveModel.ts")};
export * as routeDraft from ${source("ui/routeDraftScope.ts")};
export * as grid from ${source("features/report-designer/reportDesignerGridTextImport.ts")};
export * as decimal from ${source("ui/decimalSum.ts")};` }, outfile: bundle, bundle: true, platform: "node", format: "esm", logLevel: "silent" });
const { items, table, invoice, save, feedback, grid, decimal, routeDraft } = await import(pathToFileURL(bundle).href);
const draftOwner = {};
const cases = JSON.parse(fs.readFileSync(path.join(root, "tests/ContractFixtures/invoice-arithmetic.json"), "utf8"));
for (const test of cases) {
  const input = { ...items.createEmptyInvoiceItem(), quantity: test.quantity, unitPrice: test.unitPrice };
  const result = items.recalculateInvoiceItem(input, ["quantity", "unitPrice"]);
  assert.equal(result.totalPrice, decimal.decimalText(test.expectedAmount), JSON.stringify(test));
  assert.equal(result.unitPrice, decimal.decimalText(test.expectedUnitPrice));
  assert.equal(items.normalizeInvoiceItemForSave(input).totalPrice, result.totalPrice);
}
const profitCases = JSON.parse(fs.readFileSync(path.join(root, "tests/ContractFixtures/invoice-profit.json"), "utf8"));
for (const test of profitCases) {
  const rows = test.items.map(row => items.recalculateInvoiceItem({ ...items.createEmptyInvoiceItem(),
    ...row }, ["unitPrice"]));
  const totals = items.calculateInvoiceTotals(rows, test.exchangeRate ?? null, test.currency);
  assert.equal(totals.totalProfit, decimal.decimalText(test.expectedProfit), test.name);
  assert.equal(totals.totalTaxRefundAmount, decimal.decimalText(test.expectedRefund), test.name);
}
assert.equal(items.roundMoney("-1.005"), "-1.01");
assert.equal(decimal.sumDecimalStrings(["0.1", "0.2"]), "0.3");
assert.equal(decimal.ExactDecimal.from("12345678901234567890.12345678").round(2).toString(), "12345678901234567890.12");
const cartons = items.recalculateInvoiceItem({ ...items.createEmptyInvoiceItem(), quantity: "0.14", pcsPerCtn: "0.01" }, ["quantity"]);
assert.equal(cartons.cartons, "14");
assert.equal(items.recalculateInvoiceItem({ ...items.createEmptyInvoiceItem(), quantity:"1", purchasePrice:"1.005" }, ["purchasePrice"]).purchaseTotal, "1.01");
const totals = items.calculateInvoiceTotals([{ ...items.createEmptyInvoiceItem(), totalPrice:"0.1" }, { ...items.createEmptyInvoiceItem(), totalPrice:"0.2" }], "1", "CNY");
assert.equal(totals.totalAmount, "0.3");
const mutable = { ...items.createEmptyInvoiceItem(), quantity:"1", unitPrice:"1.005", totalPrice:"1.01" };
const firstCopy = items.normalizeInvoiceItemForSave(mutable); firstCopy.totalPrice = "999";
assert.equal(items.normalizeInvoiceItemForSave(mutable).totalPrice, "1.01", "returned DTO mutation must not contaminate normalization cache");
mutable.unitPrice = "2.675"; mutable.totalPrice = "2.68";
assert.equal(items.normalizeInvoiceItemForSave(mutable).totalPrice, "2.68", "input mutations invalidate normalized rows");
assert.equal(items.calculateInvoiceTotals([mutable],"1","CNY").totalAmount,"2.68");
mutable.totalPrice="3.01";
assert.equal(items.calculateInvoiceTotals([mutable],"1","CNY").totalAmount,"3.01","input mutations invalidate exact row totals");
const quoted = '"Line 1\nLine 2"\t"a\tand\t\"\"b\"\""\t\r\n';
const expected = [["Line 1\nLine 2", 'a\tand\t"b"', ""]];
assert.deepEqual(items.parseInvoiceItemClipboardRows(quoted), expected);
assert.deepEqual(grid.parseGridText(quoted), expected);
assert.throws(() => items.parseInvoiceItemClipboardRows('"unfinished'), /引号/);
assert.throws(() => items.parseInvoiceItemClipboardRows(Array(5001).fill("item").join("\n")), /5000/);
assert.throws(() => grid.parseGridText("a\tb\nc"), /列数/);
const selectedColumns = table.invoiceItemEditableColumns;
const manyRows = Array.from({ length: 5000 }, (_, index) => ({ ...items.createEmptyInvoiceItem(), styleNo: `ROW-${index}` }));
const manyCells = manyRows.flatMap((_, rowIndex) => selectedColumns.map(column => ({ rowIndex, field: column.field })));
assert.equal(manyCells.length, 5000 * 38);
assert.equal(items.getInvoiceItemSelectionBounds(manyCells, selectedColumns).rowEnd, 4999);
assert.equal(items.buildSelectedCellsClipboardText(manyCells, manyRows, selectedColumns).split("\n").length, 5000);
const shortened = items.calculateInvoiceItemVirtualRange(300, 200000, 600, true);
assert.ok(shortened.startIndex < shortened.endIndex && shortened.endIndex <= 300);
assert.ok(shortened.topSpacerHeight < 300 * 42);
assert.equal(items.haveInvoiceTotalsInputsChanged(manyRows, manyRows.map((row, i) => i ? row : { ...row, styleName: "edited text" })), false);
assert.equal(items.haveInvoiceTotalsInputsChanged(manyRows, manyRows.map((row, i) => i ? row : { ...row, totalPrice: "1" })), true);
const project = invoice.createInvoiceDetailsProjector();
const draft = { items: manyRows, exchangeRate: "7", currency: "USD" };
const projected = project(draft);
assert.equal(project(draft), projected, "the same immutable detail snapshot reuses its exact calculation");
const edited = { ...draft, items: manyRows.map((row, i) => i === 4999 ? { ...row, styleName: "text edit" } : row) };
const next = project(edited);
assert.equal(next.items[0], projected.items[0], "unchanged rows retain their projection identity");
assert.notEqual(next.items[4999], projected.items[4999]);
assert.deepEqual(next, invoice.normalizeInvoiceDetailsForSave(edited));
for (const changed of [
  { ...edited, items: edited.items.map((row, i) => i === 4999 ? { ...row, quantity: "3", unitPrice: "1.005" } : row) },
  { ...edited, exchangeRate: "0", currency: "CNY" },
  { ...edited, items: [...edited.items, { ...items.createEmptyInvoiceItem(), printRows: [{ text: "print only" }] }] },
  draft,
]) assert.deepEqual(project(changed), invoice.normalizeInvoiceDetailsForSave(changed), "edits, print rows and undo preserve exact save semantics");
const numericTimings = [];
for (let i=0;i<20;i++) {
  const changed = {...draft,items:manyRows.map((row,index)=>index===4999?{...row,quantity:String(i+1),unitPrice:"1.005"}:row)};
  const start=performance.now(); const prepared=project(changed); const saved=project(changed); numericTimings.push(performance.now()-start);
  assert.equal(prepared,saved,"editing and save projection share one validated result");
  assert.deepEqual(saved,invoice.normalizeInvoiceDetailsForSave(changed));
}
numericTimings.sort((a,b)=>a-b);
console.log(`5000-row numeric edit + projection: median=${numericTimings[10].toFixed(2)}ms max=${numericTimings.at(-1).toFixed(2)}ms`);
const timings = [];
for (let i = 0; i < 24; i++) {
  const changed = { ...draft, items: manyRows.map((row, index) => index === 4999 ? { ...row, styleName: String(i) } : row) };
  const start = performance.now(); project(changed); timings.push(performance.now() - start);
}
timings.sort((a,b) => a-b);
console.log(`5000-row text projection: median=${timings[12].toFixed(2)}ms p95=${timings[22].toFixed(2)}ms`);
const before = { ...invoice.createEmptyInvoice("2026-10-25"), id:7, invoiceNo:"submitted", rowVersion:"native:1" };
const saved = { ...before, rowVersion:"native:2" };
const current = { ...before, invoiceNo:"new unsaved" };
const kept = save.reconcileSavedInvoice(current, invoice.normalizeInvoiceForSave(before, 7), saved);
assert.equal(kept.changed, true); assert.equal(kept.invoice.invoiceNo, "new unsaved"); assert.equal(kept.invoice.rowVersion, "native:2");
assert.equal(save.reconcileSavedInvoice(before, invoice.normalizeInvoiceForSave(before, 7), saved).changed, false);
const continuationState = routeDraft.withRouteDraftScope(draftOwner, { invoiceSaveContinuation:{invoice:kept.invoice} });
assert.equal(save.readInvoiceSaveContinuation(continuationState, saved, draftOwner).invoice.invoiceNo, "new unsaved");
assert.equal(save.readInvoiceSaveContinuation(continuationState, { ...saved, rowVersion:"native:3" }, draftOwner), null);
assert.equal(save.readInvoiceSaveContinuation(continuationState, saved, {}), null, "another authorization scope cannot restore a private continuation");
const importState = routeDraft.withRouteDraftScope(draftOwner, { invoiceDraft: before });
assert.equal(invoice.readRouteInvoiceDraft(importState, "2026-12-18", draftOwner).invoiceNo, before.invoiceNo.toUpperCase());
assert.equal(invoice.readRouteInvoiceDraft(importState, "2026-12-18", {}), null);
assert.equal(invoice.readRouteInvoiceDraft({invoiceDraft:before}, "2026-12-18", draftOwner), null);
console.log(`Invoice editing contracts passed; ${cases.length} shared Rust/React arithmetic cases, exact totals, TSV and save reconciliation.`);

{
  const row = { ...items.createEmptyInvoiceItem(7), styleName: "First" };
  const other = { ...items.createEmptyInvoiceItem(7), styleName: "Second" };
  const draft = { ...before, items: [row, other] };
  const projector = invoice.createInvoiceDetailsProjector();
  const submitted = invoice.normalizeInvoiceForSave(draft, 7, projector(draft));
  const savedRows = submitted.items.map((item, i) => ({ ...item, id: 39 + i, invoiceId: 7 }));
  // New HTTP rows do not contain editor metadata.
  const response = JSON.parse(JSON.stringify({ ...saved, items: savedRows }));
  const added = { ...items.createEmptyInvoiceItem(7), styleName: "Added while saving" };
  const continued = save.reconcileSavedInvoice({ ...draft, contractNo: "AFTER", items: [{ ...other, styleName: "Edited" }, added, row] }, submitted, response);
  assert.equal(continued.changed, true);
  assert.deepEqual(continued.invoice.items.map(item => item.id), [40, 0, 39], "edits, inserts and reordering retain server IDs without matching by row position");
  assert.equal(continued.invoice.items[0].styleName, "Edited");
  const restoredRoute = save.readInvoiceSaveContinuation(JSON.parse(JSON.stringify(routeDraft.withRouteDraftScope(draftOwner, { invoiceSaveContinuation: { invoice: continued.invoice } }))), response, draftOwner).invoice;
  const routeSubmission = invoice.normalizeInvoiceForSave(restoredRoute, 7);
  const routeSaved = { ...response, items: routeSubmission.items.map((item, i) => ({ ...item, id: item.id || 90 + i })) };
  const routeContinued = save.reconcileSavedInvoice({ ...restoredRoute, contractNo: "After navigation" }, routeSubmission, routeSaved);
  assert.equal(routeContinued.invoice.items[1].id, 91, "browser history restores draft identities for a row inserted during the first save");
  assert.equal(projector(draft).items[0].id, 39, "undo snapshots resolve an ID assigned after their projection was cached");
  assert.equal(invoice.normalizeInvoiceForSave(draft, 7).items[1].id, 40);
  const restored = continued.invoice.items[2];
  const restoredDraft = { ...before, items: [restored] };
  const restoredSubmission = invoice.normalizeInvoiceForSave(restoredDraft, 7);
  const remapped = save.reconcileSavedInvoice({ ...restoredDraft, contractNo: "After undo" }, restoredSubmission,
    { ...response, items: [{ ...response.items[0], id: 80 }] });
  assert.equal(remapped.invoice.items[0].id, 80, "an undo-restored deleted item accepts its new server identity");
  const removed = save.reconcileSavedInvoice({ ...draft, items: [] }, submitted, response);
  assert.deepEqual(removed.invoice.items, [], "a removed row is not restored by a late save");
  assert.equal(invoice.isInvoiceEditableStatus("Unknown"), false);
  assert.equal(invoice.isInvoiceEditableStatus("Cancelled"), false);
  assert.equal(invoice.isInvoiceEditableStatus("Draft"), true);
  assert.equal(invoice.canTransitionInvoiceStatus("Unknown", "Cancelled"), false);
  assert.equal(invoice.canTransitionInvoiceStatus(undefined, "Verified"), false);
  assert.equal(invoice.canUnverifyInvoiceStatus("verified"), false);
  assert.equal(invoice.getNextInvoiceStatus(undefined), "");
}

{
const confirmation = { queryText:"cotton",candidateCode:"6109100000",productName:"shirt",specification:"cotton",accepted:true };
const confirmed = feedback.attachInvoiceHsFeedback({ ...items.createEmptyInvoiceItem(),hsCode:confirmation.candidateCode,styleName:"shirt" },confirmation);
const draft = { ...before,items:[confirmed] };
assert.equal(invoice.normalizeInvoiceForSave(draft,7).pendingHsFeedback.length,1);
assert.equal("hsFeedbackDraft" in invoice.normalizeInvoiceForSave(draft,7).items[0],false);
for (const items of [[],[{...confirmed,hsCode:"6205200000"}],[{...confirmed,styleName:"other"}]]) {
  assert.equal(invoice.normalizeInvoiceForSave({...draft,items},7).pendingHsFeedback.length,0);
}
const submitted = invoice.normalizeInvoiceForSave(draft,7);
const continued = save.reconcileSavedInvoice({...draft,invoiceNo:"after"},submitted,{...saved,items:submitted.items});
assert.equal(continued.changed,true);
assert.equal(invoice.normalizeInvoiceForSave(continued.invoice,7).pendingHsFeedback.length,0);
const reselection = feedback.attachInvoiceHsFeedback(confirmed,{...confirmation,queryText:"new search"});
assert.equal(invoice.normalizeInvoiceForSave(save.reconcileSavedInvoice({...draft,items:[reselection]},submitted,saved).invoice,7).pendingHsFeedback[0].queryText,"new search");
}
