import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const workspace = path.join(repoRoot, ".codex-runtime", "invoice-text-normalization-tests");
const entry = path.join(workspace, "entry.ts");
const bundle = path.join(workspace, "bundle.mjs");
fs.rmSync(workspace, { recursive: true, force: true });
fs.mkdirSync(workspace, { recursive: true });

const modelPath = path
  .join(repoRoot, "apps", "export-doc-web", "src", "features", "invoices", "invoiceModel.ts")
  .replaceAll("\\", "/");
const hsModelPath = path
  .join(repoRoot, "apps", "export-doc-web", "src", "features", "invoices", "invoiceHsKnowledgeModel.ts")
  .replaceAll("\\", "/");
const itemModelPath = path
  .join(repoRoot, "apps", "export-doc-web", "src", "features", "invoices", "invoiceItemsEditorModel.ts")
  .replaceAll("\\", "/");
const productLibraryPath = path
  .join(repoRoot, "apps", "export-doc-web", "src", "features", "invoices", "invoiceProductLibrary.ts")
  .replaceAll("\\", "/");
const formUtilsPath = path
  .join(repoRoot, "apps", "export-doc-web", "src", "ui", "formUtils.ts")
  .replaceAll("\\", "/");
const draftEqualityPath = path
  .join(repoRoot, "apps", "export-doc-web", "src", "features", "invoices", "invoiceDraftEquality.ts")
  .replaceAll("\\", "/");
const routeScopePath = path.join(repoRoot, "apps/export-doc-web/src/ui/routeDraftScope.ts").replaceAll("\\", "/");
const draftOwner = {};
fs.writeFileSync(entry, `import * as model from ${JSON.stringify(modelPath)}; import * as hsModel from ${JSON.stringify(hsModelPath)}; import * as itemModel from ${JSON.stringify(itemModelPath)}; import * as productLibrary from ${JSON.stringify(productLibraryPath)}; import * as formUtils from ${JSON.stringify(formUtilsPath)}; import * as draftEquality from ${JSON.stringify(draftEqualityPath)}; import * as routeScope from ${JSON.stringify(routeScopePath)}; globalThis.__model = model; globalThis.__hsModel = hsModel; globalThis.__itemModel = itemModel; globalThis.__productLibrary = productLibrary; globalThis.__formUtils = formUtils; globalThis.__draftEquality = draftEquality; globalThis.__routeScope = routeScope;`, "utf8");
const esbuild = require(path.join(repoRoot, "apps", "export-doc-web", "node_modules", "esbuild"));
await esbuild.build({ entryPoints: [entry], outfile: bundle, bundle: true, format: "esm", platform: "node", logLevel: "silent" });
await import(pathToFileURL(bundle).href);

const model = globalThis.__model;
const routeScope = globalThis.__routeScope;
const hsModel = globalThis.__hsModel;
const itemModel = globalThis.__itemModel;
const productLibrary = globalThis.__productLibrary;
const formUtils = globalThis.__formUtils;
const draftEquality = globalThis.__draftEquality;
const printRowsBundle = path.join(workspace, 'print-rows.mjs');
await esbuild.build({ entryPoints: [path.join(repoRoot, 'apps/export-doc-web/src/features/invoices/invoicePrintRows.ts')], outfile: printRowsBundle, bundle: true, format: 'esm', platform: 'node', logLevel: 'silent' });
const printRowModel = await import(pathToFileURL(printRowsBundle).href);
const assert = (condition, message) => { if (!condition) throw new Error(message); };
const entryItems = [
  { ...itemModel.createEmptyInvoiceItem(), quantity: "10", printRows: [{ kind: 'Item', text: '' }, { kind: 'Text', text: '自由说明' }] },
  { ...itemModel.createEmptyInvoiceItem(), quantity: "20", printRows: [{ kind: 'Item', text: '第二件' }] },
];
const moved = printRowModel.movePrintRow(entryItems, { item: 0, row: 1 }, 1);
assert(JSON.stringify(printRowModel.flattenPrintRows(moved.items).map(entry => entry.row.text)) === JSON.stringify(['', '第二件', '自由说明']), 'moving a note across items changes its actual print order');
assert(moved.selection.item === 1 && moved.selection.row === 1, 'selection follows moved note');
assert(moved.items[0].quantity === "10" && moved.items[1].quantity === "20" && entryItems[0].printRows.length === 2, 'moving text preserves amounts and immutable undo snapshots');
const back = printRowModel.movePrintRow(moved.items, moved.selection, -1);
const beforePrevious = printRowModel.movePrintRow(back.items, back.selection, -1);
assert(printRowModel.flattenPrintRows(beforePrevious.items)[0].row.text === '自由说明', 'notes can also cross upwards past the previous business row');
assert(!printRowModel.canMovePrintRow(entryItems, { item: 1, row: 0 }, -1), 'business rows cannot lose their item by crossing a boundary');
const notes = printRowModel.insertPrintNotes(entryItems[0].printRows, 0, '  KEEP CASE  \r\n\r\n任意内容\n');
assert(notes.length === 6 && notes[0].text === '  KEEP CASE  ' && notes[1].kind === 'Blank' && notes[3].kind === 'Blank', 'batch notes preserve whitespace, case and trailing blank rows');
assert(printRowModel.changePrintRow(entryItems[0].printRows, 0, 'duplicate') === entryItems[0].printRows, 'duplicating a note cannot duplicate business totals');
const full = Array.from({ length: 63 }, () => ({ kind: 'Blank', text: '' }));
full.unshift({ kind: 'Item', text: '' });
assert(printRowModel.changePrintRow(full, 1, 'duplicate') === full, 'row limit is checked before mutation');
const sourceRows = [{ kind: 'Item', text: '  Shared goods\n共同品名  ' }, { kind: 'Text', text: 'tail' }];
const splitRows = printRowModel.changePrintRow(sourceRows, 0, 'split');
assert(JSON.stringify(splitRows) === JSON.stringify([{ kind: 'Text', text: sourceRows[0].text }, { kind: 'Item', text: '' }, sourceRows[1]]), 'moving a description to a note preserves exact text and one business row');
assert(sourceRows[0].text && splitRows[2] === sourceRows[1], 'splitting preserves the undo snapshot and unaffected rows');
assert(printRowModel.changePrintRow(splitRows, 1, 'split') === splitRows && printRowModel.changePrintRow(full, 0, 'split') === full, 'empty descriptions and full layouts are unchanged');
const clamped = printRowModel.resolvePrintRowSelection(entryItems, { item: 5, row: 12 });
assert(clamped.item === 1 && clamped.row === 0, 'undo or deletion clamps selection to a remaining row');
const validSelection = { item: 0, row: 1 };
assert(printRowModel.resolvePrintRowSelection(entryItems, validSelection) === validSelection, 'valid selections keep their identity');
let rejected = false;
try { printRowModel.insertPrintNotes(full, 1, 'one more'); } catch { rejected = true; }
assert(rejected && full.length === 64, 'oversized batch leaves original rows untouched');
const totalOnly = { ...itemModel.createEmptyInvoiceItem(), styleNo: "TOTAL-ONLY", quantity: "505", cartons: "17", unitPrice: "8.22", gwTotal: "250", nwTotal: "233", volume: "1.252", purchaseTotal: "123.45" };
const savedTotalOnly = itemModel.normalizeInvoiceItemForSave(totalOnly);
assert(savedTotalOnly.gwTotal === "250" && savedTotalOnly.nwTotal === "233" && savedTotalOnly.volume === "1.252" && savedTotalOnly.purchaseTotal === "123.45", "saving preserves independent imported totals without pretending quantity was edited");
assert(savedTotalOnly.totalPrice === "4151.1", "saving still normalizes the active price calculation");
const pastedTotals = itemModel.recalculateInvoiceItem(totalOnly, ["quantity", "cartons", "gwTotal", "nwTotal", "volume"]);
assert(pastedTotals.gwTotal === "250" && pastedTotals.nwTotal === "233" && pastedTotals.volume === "1.252", "explicit pasted totals take priority over dependent calculations");
assert(itemModel.recalculateInvoiceItem({ ...totalOnly, gwPerCtn: "12" }, ["gwPerCtn"]).gwTotal === "204", "editing a real weight input still recalculates its total");
const empty = model.createEmptyInvoice("2026-10-09");
const printRows = [{ kind: "Text", text: "FREE TEXT\n任意说明" }, { kind: "Item", text: "" }, { kind: "Blank", text: "" }];
const entryDraft = model.normalizeInvoiceForSave({ ...empty, useEntryPrintRows: true, items: [{ ...totalOnly, printRows }] }, 0);
assert(entryDraft.useEntryPrintRows && JSON.stringify(entryDraft.items[0].printRows) === JSON.stringify(printRows), "normalization preserves entry order, blank descriptions and multiline notes");
assert(model.normalizeInvoiceForSave({ ...empty, items: [{ ...itemModel.createEmptyInvoiceItem(), printRows }] }, 0).items.length === 1, "a layout on an otherwise blank item must reach backend validation instead of silently disappearing");
assert(empty.type === "报关数据" && empty.supervisionMode === "一般贸易" && empty.transportMode === "BY SEA", "new invoice uses customs defaults");
assert(model.getCounterpartInvoiceType(empty.type) === "实际数据", "customs invoice generates actual data");
assert(model.normalizeInvoiceForSave({ ...empty, type: "实际数据" }, 0).type === "实际数据", "explicit existing actual data is preserved");
const draft = model.uppercaseInvoiceEnglishText({
  ...model.createEmptyInvoice("2026-07-29"),
  invoiceNo: "2026yh024",
  customerNameEN: "Peak Marketing",
  customerAddressEN: "1/40 Yarraman Place, Brisbane, Australia",
  exporterNameCN: "宁波布利杰进出口有限公司",
  destinationCountry: "australia",
  tradeTerms: "fob",
  items: [{
    id: 0,
    invoiceId: 0,
    styleNo: "tee-a1",
    styleName: "men's cotton t-shirt",
    styleNameCN: "棉制男式T恤衫",
    fabricComposition: "100% cotton",
    unitEN: "pcs",
    unitCN: "件",
    quantity: "10",
    unitPrice: "2",
    totalPrice: "20",
  }],
});
assert(draft.invoiceNo === "2026YH024", "invoice number uppercased");
assert(draft.customerNameEN === "PEAK MARKETING", "customer name uppercased");
assert(draft.customerAddressEN === "1/40 YARRAMAN PLACE, BRISBANE, AUSTRALIA", "address uppercased");
assert(draft.destinationCountry === "AUSTRALIA" && draft.tradeTerms === "FOB", "shipping fields uppercased");
assert(draft.exporterNameCN === "宁波布利杰进出口有限公司", "Chinese exporter name preserved");
assert(draft.items[0].styleName === "MEN'S COTTON T-SHIRT", "item description uppercased");
assert(draft.items[0].fabricComposition === "100% COTTON", "item composition uppercased");
assert(draft.items[0].styleNameCN === "棉制男式T恤衫" && draft.items[0].unitCN === "件", "Chinese item fields preserved");
const persistedDraft = model.normalizeInvoiceForSave(draft, 7);
const imageMarks = model.normalizeInvoiceForSave({ ...draft, shippingMarksType: " image ", shippingMarks: "stale text", shippingMarksImage: " Marks/mark.png " }, 7);
assert(imageMarks.shippingMarksType === "Image" && imageMarks.shippingMarks === "" && imageMarks.shippingMarksImage === "Marks/mark.png", "saving an image mark keeps only its canonical type and managed reference");
const textMarks = model.normalizeInvoiceForSave({ ...imageMarks, shippingMarksType: "text", shippingMarks: "N/M\nMADE IN CHINA" }, 7);
assert(textMarks.shippingMarksType === "Text" && textMarks.shippingMarksImage === "" && textMarks.shippingMarks === "N/M\nMADE IN CHINA", "switching back to text clears the persisted image reference");
const changedDraft = { ...persistedDraft, customerNameEN: "TEMPORARY CUSTOMER" };
const draftsEqual = draftEquality.createInvoiceDraftComparer();
assert(!draftsEqual(changedDraft, persistedDraft), "invoice dirty comparison detects a changed field");
const restoredDraft = { ...changedDraft, customerNameEN: persistedDraft.customerNameEN };
assert(draftsEqual(restoredDraft, persistedDraft), "invoice dirty comparison clears after restoring the saved value");
assert(!draftsEqual({ ...persistedDraft, items: [{ ...persistedDraft.items[0], quantity: "11" }] }, persistedDraft), "invoice dirty comparison detects nested item changes");
assert(formUtils.toDateInputValue("2026-07-29") === "2026-07-29", "business date keeps the DateOnly wire format");
assert(formUtils.toDateInputValue("2026-07-29T00:00:00") === "", "business date rejects date-time compatibility values");
assert(formUtils.dateInputToApiDate("2026-07-29") === "2026-07-29", "date inputs submit the DateOnly wire format");
assert(formUtils.currentLocalDateInputValue(new Date(2026, 6, 29, 0, 30, 0)) === "2026-07-29", "local date input uses the operator calendar day instead of UTC");

const imported = model.readRouteInvoiceDraft(
  routeScope.withRouteDraftScope(draftOwner, { invoiceDraft: { ...draft, customerNameEN: "mixed Case buyer" } }),
  "2026-07-29",
  draftOwner,
);
assert(imported?.customerNameEN === "MIXED CASE BUYER", "routed Excel draft uppercased automatically");
assert(model.canDeleteInvoiceStatus("Draft") === true, "draft invoice can be physically deleted");
assert(model.canDeleteInvoiceStatus("Verified") === false, "verified invoice cannot be physically deleted");
assert(model.canDeleteInvoiceStatus("Shipped") === false, "shipped invoice cannot be physically deleted");
assert(model.canDeleteInvoiceStatus("Completed") === false, "completed invoice cannot be physically deleted");
assert(model.canDeleteInvoiceStatus("Cancelled") === false, "cancelled invoice remains for audit");
assert(model.canUnverifyInvoiceStatus("Verified") === true, "verified invoice can return to draft through managed unverify");
assert(model.canUnverifyInvoiceStatus("Cancelled") === false, "cancelled invoice cannot return to draft and bypass audit retention");
assert(model.isInvoiceEditableStatus("Cancelled") === false, "cancelled invoice remains locked");
assert(hsModel.buildInvoiceHsQuery({ hsCode: "6110", styleNameCN: "化纤制套头衫" }) === "6110", "HS code prefix takes priority");
assert(hsModel.buildInvoiceHsQuery({ hsCode: "61", styleNameCN: "化纤制套头衫", styleName: "PULLOVER" }) === "化纤制套头衫 PULLOVER", "short HS code falls back to product names");
const feedbackContext = hsModel.buildInvoiceHsFeedbackContext({
  styleNo: "YLAW1320-2",
  styleNameCN: "化纤制针织女式非起绒套头衫",
  styleName: "LADIES PULLOVER",
  fabricComposition: "51%涤44%棉5%氨纶",
  brand: "PETROL INDUSTRIES",
}, "候选标准名称", "候选规格");
assert(feedbackContext.productName === "化纤制针织女式非起绒套头衫", "HS feedback learns the current invoice product name");
assert(feedbackContext.specification.includes("LADIES PULLOVER") && feedbackContext.specification.includes("51%涤44%棉5%氨纶") && feedbackContext.specification.includes("PETROL INDUSTRIES"), "HS feedback keeps reusable product attributes");
assert(!feedbackContext.specification.includes("YLAW1320-2"), "HS feedback does not split identical products by style number");
assert(itemModel.invoiceItemUnitPriceDisplayValue("12") === "12.00", "ordinary unit price uses two decimals");
assert(itemModel.invoiceItemUnitPriceDisplayValue("12.3") === "12.30", "ordinary fractional unit price uses two decimals");
assert(itemModel.invoiceItemUnitPriceDisplayValue("33.333333333333") === "33.33333", "derived unit price uses five decimals");
assert(itemModel.invoiceItemUnitPriceDisplayValue("14.2857") === "14.2857", "extended unit price trims insignificant trailing zeroes");
assert(itemModel.invoiceItemUnitPriceDisplayValue("14.225") === "14.225", "extended unit price keeps meaningful three decimals");
assert(itemModel.invoiceItemWeightDisplayValue("1.236") === "1.24", "gross/net weight uses two decimals");
assert(itemModel.invoiceItemVolumeDisplayValue("1.23456") === "1.235", "volume uses three decimals");
const productSourceItem = {
  ...itemModel.createEmptyInvoiceItem(7),
  styleNo: " SKU-001 ",
  styleName: "Existing product",
  styleNameCN: "已有商品",
};
const existingProduct = {
  id: 42,
  productCode: "SKU-001",
  nameEN: "Old product",
  nameCN: "旧商品",
  description: "Preserved description",
  rowVersion: "concurrency-token-42",
};
const updatedProductDraft = productLibrary.createProductDraftFromInvoiceItem(productSourceItem, existingProduct);
assert(updatedProductDraft.id === 42, "existing product update preserves id");
assert(updatedProductDraft.rowVersion === "concurrency-token-42", "existing product update preserves row version");
const newProductDraft = productLibrary.createProductDraftFromInvoiceItem(productSourceItem);
assert(newProductDraft.id === 0, "new product draft uses zero id");
assert(newProductDraft.rowVersion === "", "new product draft starts without a row version");
const libraryProduct = { ...newProductDraft, productCode: " P-001 ", nameEN: "Cotton coat", nameCN: "棉外套", material: "Cotton", defaultPrice: "123.45678", packageUnitEN: "CTNS", rowVersion: "native:2", description: "Master description" };
const libraryItem = productLibrary.createInvoiceItemFromProduct(libraryProduct, 123);
assert(libraryItem.styleNo === "P-001" && libraryItem.styleNameCN === "棉外套" && libraryItem.ctnUnitEN === "CTNS", "production product mapping preserves normalized names and packaging");
assert(libraryItem.unitPrice === "123.45678", "production product mapping retains five-decimal unit price");
const roundTripProduct = productLibrary.createProductDraftFromInvoiceItem(libraryItem, libraryProduct);
assert(roundTripProduct.rowVersion === "native:2" && roundTripProduct.description === "Master description" && roundTripProduct.defaultPrice === libraryItem.unitPrice, "production product round trip preserves concurrency, description and price");
process.stdout.write("invoice-text-normalization model tests passed\n");

const compareDrafts = draftEquality.createInvoiceDraftComparer();
assert(compareDrafts(restoredDraft, persistedDraft));
assert(!compareDrafts(changedDraft, persistedDraft));
assert(compareDrafts(restoredDraft, persistedDraft), "undo restores clean state with memoized row pairs");
const savedAgain = structuredClone(changedDraft);
assert(compareDrafts(changedDraft, savedAgain), "new save baseline replaces old baseline");
assert(!compareDrafts(restoredDraft, savedAgain), "continued edits are compared to the new baseline");
const largeDraft = { ...persistedDraft, items: Array.from({length:5000},()=>({...persistedDraft.items[0]})) };
const largeBaseline = structuredClone(largeDraft);
assert(compareDrafts(largeDraft,largeBaseline));
const started = performance.now();
for (let i=0;i<100;i++) assert(compareDrafts({...largeDraft,invoiceNo:largeDraft.invoiceNo},largeBaseline));
console.log(`Memoized 5000-row draft, 100 header-only renders: ${(performance.now()-started).toFixed(2)} ms`);
