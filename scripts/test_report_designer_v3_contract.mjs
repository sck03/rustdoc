import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { inflateRawSync } from "node:zlib";
import { fileURLToPath, pathToFileURL } from "node:url";
import { verifyDesignerEditingMutations } from "./lib/report-designer-editing-contracts.mjs";
import { verifyGridAuthoringContracts } from "./lib/report-designer-grid-contracts.mjs";
import { verifyGridTextImport } from "./lib/report-designer-grid-text-contracts.mjs";
import { verifyDetailTableContracts } from "./lib/report-designer-detail-contracts.mjs";
import { verifyConditionalContracts } from "./lib/report-designer-condition-contracts.mjs";
import { createShippingMarksScenario } from "./lib/report-shipping-marks-fixture.mjs";
import { defaultReportDesigns } from "./lib/default-report-designs.mjs";
import { rebuildDesignerDocument } from "./lib/report-designer-rebuild.mjs";

const require = createRequire(import.meta.url);
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const workspaceRoot = path.join(repoRoot, ".codex-runtime", "report-designer-v3-contract");
const entryPath = path.join(workspaceRoot, "entry.ts");
const bundlePath = path.join(workspaceRoot, "bundle.mjs");
const esbuild = require(path.join(repoRoot, "apps", "export-doc-web", "node_modules", "esbuild"));

fs.mkdirSync(workspaceRoot, { recursive: true });
const sourceRoot = path.join(repoRoot, "apps/export-doc-web/src/features/report-designer");
const workspaceSource = fs.readFileSync(path.join(sourceRoot, "ReportDesignerV3Workspace.tsx"), "utf8");
const canvasSource = fs.readFileSync(path.join(sourceRoot, "ReportDesignerV3Canvas.tsx"), "utf8");
const canvasElementSource = fs.readFileSync(path.join(sourceRoot, "ReportDesignerCanvasElement.tsx"), "utf8");
const panelsSource = fs.readFileSync(path.join(sourceRoot, "ReportDesignerV3Panels.tsx"), "utf8");
const imagePropertiesSource = fs.readFileSync(path.join(sourceRoot, "ReportDesignerV3ImageProperties.tsx"), "utf8");
const resourcePanelsSource = fs.readFileSync(path.join(sourceRoot, "ReportDesignerV3ResourcePanels.tsx"), "utf8");
const gridPropertiesSource = fs.readFileSync(path.join(sourceRoot, "ReportDesignerGridProperties.tsx"), "utf8");
const layerResizersSource = fs.readFileSync(path.join(sourceRoot, "ReportDesignerLayerResizers.tsx"), "utf8");
const conditionalPropertiesSource = fs.readFileSync(path.join(sourceRoot, "ReportDesignerConditionalProperties.tsx"), "utf8");
const propertyControlsSource = fs.readFileSync(path.join(sourceRoot, "ReportDesignerPropertyControls.tsx"), "utf8");
const colorFieldSource = fs.readFileSync(path.join(sourceRoot, "ReportDesignerV3ColorField.tsx"), "utf8");
const canvasCss = fs.readFileSync(path.join(repoRoot, "apps/export-doc-web/src/styles/report/designer-v3.css"), "utf8");
const gridCss = fs.readFileSync(path.join(repoRoot, "apps/export-doc-web/src/styles/report/designer-v3-grid.css"), "utf8");
const inspectorCss = fs.readFileSync(path.join(repoRoot, "apps/export-doc-web/src/styles/report/designer-v3-inspector.css"), "utf8");
const bandsCss = fs.readFileSync(path.join(repoRoot, "apps/export-doc-web/src/styles/report/designer-v3-bands.css"), "utf8");
const importSpecifier = (name) => {
  const relative = path.relative(workspaceRoot, path.join(sourceRoot, name)).replaceAll("\\", "/");
  return relative.startsWith(".") ? relative : `./${relative}`;
};
fs.writeFileSync(entryPath, `
export * from ${JSON.stringify(importSpecifier("reportDesignerV3Validation.ts"))};
export * from ${JSON.stringify(importSpecifier("reportDesignerV3Schema.ts"))};
export * from ${JSON.stringify(importSpecifier("reportDesignerV3Mutations.ts"))};
export * from ${JSON.stringify(importSpecifier("reportDesignerV3Layers.ts"))};
export * from ${JSON.stringify(importSpecifier("reportDesignerV3TemplateParser.ts"))};
export * from ${JSON.stringify(path.join(repoRoot, "scripts/lib/report-designer-v3-html-fixture.ts"))};
export * from ${JSON.stringify(importSpecifier("reportDesignerBlockRenderer.ts"))};
export * from ${JSON.stringify(path.join(repoRoot, "scripts/lib/report-preview-html-fixture.ts"))};
export * from ${JSON.stringify(importSpecifier("reportDesignerGridMutations.ts"))};
export * from ${JSON.stringify(importSpecifier("reportDesignerGridFields.ts"))};
export * from ${JSON.stringify(importSpecifier("reportDesignerGridSelection.ts"))};
export * from ${JSON.stringify(importSpecifier("reportDesignerGridTextImport.ts"))};
export * from ${JSON.stringify(importSpecifier("reportDesignerBlockFactories.ts"))};
export * from ${JSON.stringify(importSpecifier("reportDesignerConditions.ts"))};
export * from ${JSON.stringify(importSpecifier("reportDesignerV3ElementFactories.ts"))};
export * from ${JSON.stringify(importSpecifier("reportDesignerV3Regions.ts"))};
export * from ${JSON.stringify(importSpecifier("reportDesignerTableMutations.ts"))};
export * from ${JSON.stringify(importSpecifier("reportDesignerDetailWidths.ts"))};
export * from ${JSON.stringify(importSpecifier("reportDesignerLayerBands.ts"))};
export * from ${JSON.stringify(importSpecifier("reportDesignerV3WorkspaceHelpers.tsx"))};
export * from ${JSON.stringify(importSpecifier("reportDesignerFields.ts"))};
export * from ${JSON.stringify(importSpecifier("reportDesignerProductFields.ts"))};
export * from ${JSON.stringify(importSpecifier("reportDesignerV3Insertion.ts"))};
export * from ${JSON.stringify(importSpecifier("reportDesignerPage.ts"))};
export * from ${JSON.stringify(importSpecifier("reportDesignerBlockCopy.ts"))};
export * from ${JSON.stringify(importSpecifier("reportDesignerCanvasText.ts"))};
export * from ${JSON.stringify(importSpecifier("reportDesignerRowMutations.ts"))};
export { resolveDefaultTemplatePath } from ${JSON.stringify(importSpecifier("../reports/reportTemplateDesignerModel.ts"))};
`);
await esbuild.build({ entryPoints: [entryPath], outfile: bundlePath, bundle: true, format: "esm", platform: "node", logLevel: "silent" });
const api = await import(pathToFileURL(bundlePath).href);
verifyDesignerEditingMutations(api);
verifyGridAuthoringContracts(api);
verifyGridTextImport(api);
verifyDetailTableContracts(api);
verifyConditionalContracts(api, repoRoot);
for (const [name, reference] of defaultReportDesigns()) {
  const rebuilt = rebuildDesignerDocument(api, reference);
  const directory = path.join(repoRoot, 'artifacts/report-designer-blank-rebuilds');
  fs.mkdirSync(directory, { recursive: true });
  fs.writeFileSync(path.join(directory, path.basename(name, '.dtpl') + '.json'), JSON.stringify(rebuilt));
}
const assert = (condition, message) => { if (!condition) throw new Error(message); };
for (const factory of [api.createV3TextElement, api.createV3RectangleElement, api.createV3LineElement, api.createV3PageNumberElement, api.createV3ProductSpacerElement]) {
  const schema = api.parseReportDesignerV3Source("", "ExportDocument").schema;
  schema.layers.forEach(layer => { layer.elements = []; });
  schema.layers.find(layer => layer.role === "Body").elements.push(factory(1500, 1500));
  assert(api.hasValidReportDesignerV3Schema(JSON.stringify(schema)), "palette constructor must obey saved-template limits: " + factory.name + JSON.stringify(api.validateReportDesignerV3Draft(schema).issues));
}
for (const invalid of ["12garbage", "12", "", true, null, Infinity, -1]) {
  const schema = api.parseReportDesignerV3Source("", "ExportDocument").schema;
  schema.page.fontSizePt = invalid;
  assert(!api.hasValidReportDesignerV3Schema(JSON.stringify(schema)), `模板数字必须与 Rust JSON 类型一致: ${String(invalid)}`);
}
{
  const schema = api.parseReportDesignerV3Source("", "ExportDocument").schema;
  schema.detailRowHeightHundredthMm = 1200.5;
  assert(!api.hasValidReportDesignerV3Schema(JSON.stringify(schema)), "整数布局字段不能被静默四舍五入");
}
let productState = api.createReportDesignerV3DocumentState(api.parseReportDesignerV3Source("", "ExportDocument").schema);
for (const name of ["StyleName", "Cartons", "Quantity", "UnitEN", "UnitPrice", "TotalPrice"]) {
  const next = api.insertProductField(productState, { label: name, value: `item.${name}` });
  assert(!next.notice, "常用商品字段应自动找到同行空位");
  productState = next.state;
}
const productElements = productState.schema.layers.flatMap(l=>l.elements);
assert(productElements.every((e,i)=>e.yHundredthMm===productElements[0].yHundredthMm && (!i||e.xHundredthMm>=productElements[i-1].xHundredthMm+productElements[i-1].widthHundredthMm)), "点击添加商品字段不能重叠，且应同一行");
assert(api.insertProductField(productState,{label:"箱数",value:"item.Cartons"}).state.schema===productState.schema, "重复点击已有字段只定位，不新增组件");
const fullRow = api.insertProductField(productState,{label:"PO",value:"item.PoNumber"});
assert(fullRow.state===productState && fullRow.notice, "满行必须保留原稿并提示，不能挤到页边重叠");
assert(api.resolveDefaultTemplatePath({ templates: [{templatePath:"builtin:Export/invoice.dtpl"},{templatePath:"user:Export/invoice.dtpl"}], reportType:"ExportDocument", requestedTemplateFileName:"user:Export/invoice.dtpl", currentTemplatePath:"", userTemplateSelected:false }) === "user:Export/invoice.dtpl", "完整模板引用必须区分同名内置模板与用户副本");

function assertFixedRightMetadataLayout(source, templatePath) {
  assert(
    /class=["']meta-row["'][\s\S]*class=["']meta-label["'][\s\S]*class=["']meta-value["']/u.test(source),
    `${templatePath} 的单据元数据必须使用固定标签列，空合同号不能导致标签漂移`,
  );
  assert(
    source.includes("--meta-label-column: 8em") && source.includes("--meta-value-column: 9em") &&
      source.includes("grid-template-columns: minmax(0, var(--meta-label-column)) minmax(0, var(--meta-value-column))") &&
      source.includes("justify-items: end"),
    `${templatePath} 的元数据必须使用固定列并整体靠右`,
  );
  assert(
    source.includes(".inline-info .right > .meta-row { display: grid;") &&
      source.includes(".inline-info .right .meta-label { min-width: 0; white-space: nowrap; text-align: right; }") &&
      source.includes(".inline-info .right .meta-value { min-width: 0; overflow-wrap: anywhere; text-align: right; }") &&
      !source.includes("meta-row { display: contents"),
    `${templatePath} 的标签和值必须相邻右对齐，不能依赖 display: contents`,
  );
}

const landscapeSchema = api.parseReportDesignerV3Source("", "ExportDocument").schema;
for (const missing of ["print", "repeatOnEveryPage", "keepTogether", "pinToPageBottom", "minHeightHundredthMm"]) {
  const draft = structuredClone(landscapeSchema);
  if (missing === "print") delete draft.layers[0].print;
  else delete draft.layers[0].print[missing];
  const result = api.normalizeReportDesignerV3Schema(draft);
  assert(result.issues.some(issue => issue.severity === "error" && issue.path.includes("print")), "缺失当前打印设置必须明确拒绝，不能静默补全旧模板");
}
Object.assign(landscapeSchema.page, {orientation: "Landscape", widthHundredthMm: 29700, heightHundredthMm: 21000});
landscapeSchema.layers = landscapeSchema.layers.filter(layer => layer.role === "Body").map(layer => ({ ...layer, elements: [] }));
landscapeSchema.layers[0].elements.push({ ...api.createV3TextElement(1000, 1000), id: "title", text: "标题" });
assert(landscapeSchema.page.widthHundredthMm === 29700 && landscapeSchema.page.heightHundredthMm === 21000, "横版 A4 尺寸错误");

for (const family of ["Noto Sans CJK SC", "Noto Serif CJK SC", "Arial, sans-serif", "SimSun"]) {
  const draft = structuredClone(landscapeSchema);
  draft.page.fontFamily = family;
  draft.layers[0].elements[0].style = { fontFamily: family };
  const result = api.normalizeReportDesignerV3Schema(draft);
  const expected = family.startsWith("Noto ") ? family : "Noto Sans CJK SC";
  assert(result.schema.page.fontFamily === expected && result.schema.layers[0].elements[0].style.fontFamily === expected, "页面和组件应统一使用随包字体");
  draft.layers[0].elements[0].style.bold = true;
  const html = api.renderReportDesignerV3HtmlFixture(draft);
  assert(/class="edm-v3-element edm-v3-element-text" style="[^"]*font-family: Noto Sans CJK SC;[^\"]*font-weight: 700/.test(html), "衬线正文加粗应选择已有 Sans Bold 字体");
}

const pageCases = JSON.parse(fs.readFileSync(path.join(repoRoot, "tests/ReportTemplateFixtures/designer-page-cases.json"), "utf8"));
for (const sample of pageCases) {
  const draft = api.parseReportDesignerV3Source('', 'ExportDocument').schema;
  Object.assign(draft.page, sample.page);
  const result = api.validateReportDesignerV3Draft(draft);
  assert(result.blocked !== sample.valid, `前后端纸张规则一致：${sample.name}`);
  if (sample.valid) assert(JSON.stringify(result.schema.page) === JSON.stringify(draft.page), `纸张尺寸不得静默更改：${sample.name}`);
}
for (const preset of api.REPORT_PAPER_PRESETS) {
  let paper = api.createReportDesignerV3DocumentState(api.parseReportDesignerV3Source('', 'ExportDocument').schema);
  paper = api.updateV3Page(paper, { size: preset.size });
  assert(paper.schema.page.widthHundredthMm === preset.widthHundredthMm && paper.schema.page.heightHundredthMm === preset.heightHundredthMm, '纸张编辑使用生成的契约尺寸');
  paper = api.updateV3Page(paper, { orientation: 'Landscape' });
  assert(paper.schema.page.widthHundredthMm === preset.heightHundredthMm && paper.schema.page.heightHundredthMm === preset.widthHundredthMm, '横版交换标准纸张宽高');
}
let customPaper = api.createReportDesignerV3DocumentState(api.parseReportDesignerV3Source('', 'ExportDocument').schema);
customPaper = api.updateV3Page(customPaper, { size: 'Custom', widthHundredthMm: 8015, heightHundredthMm: 18025 });
const customLandscape = api.updateV3Page(customPaper, { orientation: 'Landscape' });
assert(customLandscape.schema.page.widthHundredthMm === 18025 && customLandscape.schema.page.heightHundredthMm === 8015, '自定义方向交换实际尺寸');
assert(api.updateV3Page(customPaper, { size: 'Custom' }) === customPaper, '未改变纸张不增加历史');
const changedFont = api.updateV3Page(customPaper, { fontSizePt: 12 });
assert(changedFont.schema.layers === customPaper.schema.layers, '字体修改不克隆全部图层和组件');

const marginCases = JSON.parse(fs.readFileSync(path.join(repoRoot, "tests/ReportTemplateFixtures/designer-margin-cases.json"), "utf8"));
for (const sample of marginCases) for (const side of ["Top", "Right", "Bottom", "Left"]) for (const orientation of ["Portrait", "Landscape"]) {
  const value = structuredClone(landscapeSchema);
  const dimensions = api.reportDesignerV3PageDimensions(orientation);
  Object.assign(value.page, { orientation, widthHundredthMm: dimensions.width, heightHundredthMm: dimensions.height, [`margin${side}HundredthMm`]: sample.value });
  const result = api.normalizeReportDesignerV3Schema(value);
  const accepted = !result.issues.some(issue => issue.severity === "error" && issue.path === `$.page.margin${side}HundredthMm`);
  assert(accepted === sample.valid, `前后端页边距样本不一致：${orientation}/${side}/${JSON.stringify(sample.value)}`);
}

const maliciousFlow = api.normalizeReportDesignerV3Schema({
  ...landscapeSchema,
  layers: [{
    ...landscapeSchema.layers[0],
    elements: [{
      ...landscapeSchema.layers[0].elements[0],
      type: "Flow",
      flowKind: "Conditional",
      block: {
        id: "unsafe-flow",
        type: "Conditional",
        conditions: [{ fieldPath: "Invoice.Nope;danger", operator: "HasValue", value: "" }],
        content: { kind: "Text", text: "unsafe", fieldPath: "" },
        style: {},
      },
    }],
  }, ...landscapeSchema.layers.slice(1)],
});
assert(maliciousFlow.issues.some((issue) => issue.severity === "error" && issue.path.includes("block")), "Flow 内嵌表达式必须经过统一白名单校验");

assert(propertyControlsSource.includes("selectOnly?: boolean"), "字段控件必须支持条件编辑的严格下拉模式");
assert(!conditionalPropertiesSource.includes("datalist") && !conditionalPropertiesSource.includes("表达式"), "条件编辑不得提供表达式输入，普通用户只能使用下拉字段");
assert(panelsSource.includes("CommitTextField"), "V3 属性面板的文本编辑必须使用完成后提交控件");
assert(propertyControlsSource.includes("当前值：") && propertyControlsSource.includes("需修正"), "V3 字段下拉必须保留非法当前值的可见修正提示");
assert(imagePropertiesSource.includes('type="file"') && imagePropertiesSource.includes("选择图片并上传"), "图片属性栏必须提供直接选择文件并上传的入口");
assert(imagePropertiesSource.includes("uploadReportTemplateV3ImageResource") && imagePropertiesSource.includes("已上传图片"), "图片属性栏必须调用受控资源 API 并支持下拉复用已绑定资源");
assert(inspectorCss.includes("report-designer-v3-upload-button") && inspectorCss.includes("report-designer-v3-upload-feedback.is-error"), "图片上传控件和错误反馈必须具有独立可见样式");
assert(workspaceSource.includes("setProductFieldsOnly(false); openFieldPanel();"), "工具栏的选择字段按钮必须打开普通字段面板而不是静默插入首个字段");
assert(workspaceSource.includes("report-designer-v3-zoom-select") && workspaceSource.includes("适合窗口"), "V3 工作区必须提供缩放预设和适合窗口操作");
assert(workspaceSource.includes("fitRequest") && workspaceSource.includes("showGuides") && workspaceSource.includes("onFitZoom={handleFitZoom}"), "V3 工作区必须把适合窗口和参考线状态传递到画布");
assert(canvasSource.includes("scroll.clientWidth - horizontalPadding") && canvasSource.includes("scroll.clientHeight - verticalPadding"), "适合窗口必须按画布真实内容区计算可用尺寸");
assert(api.fitReportDesignerV3Zoom(720, 560, 800, 1120) === 0.5, "适合窗口不得重复扣除画布内边距");
assert(api.fitReportDesignerV3Zoom(720, 560, 800, 1120, true) === 0.9, "适合宽度保持可读比例，不为整页高度缩小内容");
assert(
  /\.report-designer-v3-preview-flow-content table\s*\{[^}]*min-width:\s*0;[^}]*max-width:\s*100%;/u.test(gridCss),
  "画布内结构表格必须覆盖全站 table 最小宽度并限制在组件物理宽度内",
);
assert(
  /\.report-designer-v3-preview-flow-content th\s*\{[^}]*position:\s*static;/u.test(gridCss),
  "画布内表头必须隔离业务列表的 sticky 表头规则",
);

const conditionalText = "SPECIAL_TERMS_VISIBLE";
const conditionalBlock = {
  id: "conditional-export-domain",
  type: "Conditional",
  conditions: [{ fieldPath: "Invoice.SpecialTerms", operator: "HasValue", value: "" }],
  content: { kind: "Text", text: conditionalText, fieldPath: "", label: "", fallbackText: "" },
  style: { fontSizePt: 9 },
};
const bodyLayer = landscapeSchema.layers.find((layer) => layer.role === "Body");
assert(bodyLayer, "条件显示回归需要主体图层");
const conditionalFlow = {
  id: "conditional-export-flow",
  type: "Flow",
  flowKind: "Conditional",
  xHundredthMm: 1000,
  yHundredthMm: 5000,
  widthHundredthMm: 19000,
  heightHundredthMm: 1000,
  rotationDeg: 0,
  zIndex: 5,
  visible: true,
  locked: false,
  style: {},
  outputEnabled: true,
  block: conditionalBlock,
};
const conditionalSchema = {
  ...landscapeSchema,
  reportType: "ExportDocument",
  layers: landscapeSchema.layers.map((layer) => layer.id === bodyLayer.id
    ? { ...layer, elements: [...layer.elements, conditionalFlow] }
    : layer),
};
const conditionalValidation = api.normalizeReportDesignerV3Schema(conditionalSchema, "ExportDocument");
assert(!conditionalValidation.issues.some((issue) => issue.severity === "error" && issue.path.includes("conditional-export-flow")), "出口条件显示的合法字段应通过 V3 校验");
const conditionalHtml = api.renderReportDesignerV3HtmlFixture(conditionalSchema, "ExportDocument");
assert(conditionalHtml.includes(conditionalText), "设计画布保留可编辑条件内容；条件执行由 Rust 报表回归验证");

const conditionalFieldPreviewBlock = {
  ...conditionalBlock,
  id: "conditional-field-preview",
  content: { kind: "Field", text: "", label: "Invoice", fieldPath: "Invoice.InvoiceNo", fallbackText: "NO_INVOICE_NO" },
};
const editorConditionalPreview = api.renderReportDesignerBlockPreviewToHtml(conditionalFieldPreviewBlock);
assert(editorConditionalPreview.includes("{{ Invoice.InvoiceNo }}") && !editorConditionalPreview.includes("NO_INVOICE_NO"), "画布条件内容预览不得把字段占位文本和回退文本重复显示");

const paymentConditionalSchema = {
  ...conditionalSchema,
  reportType: "PaymentVoucher",
  layers: conditionalSchema.layers.map((layer) => layer.id === bodyLayer.id
    ? { ...layer, elements: layer.elements.map((element) => element.id === conditionalFlow.id
      ? { ...element, block: { ...conditionalBlock, conditions: [{ ...conditionalBlock.conditions[0], fieldPath: "Invoice.SpecialTerms" }] } }
      : element) }
    : layer),
};
const paymentConditionalValidation = api.normalizeReportDesignerV3Schema(paymentConditionalSchema, "PaymentVoucher");
assert(paymentConditionalValidation.issues.some((issue) => issue.severity === "error" && issue.path.includes("conditions[0].fieldPath")), "付款模板条件字段混用 Invoice.* 必须被业务域校验阻断");
assert(api.validateReportDesignerV3Draft(paymentConditionalSchema, "PaymentVoucher").blocked, "付款模板条件域错误必须阻断导出");

const manyElementsLayer = {
  ...landscapeSchema.layers[0],
  elements: Array.from({ length: api.REPORT_DESIGNER_V3_MAX_ELEMENTS_PER_LAYER + 20 }, (_, index) => ({
    ...landscapeSchema.layers[0].elements[0],
    id: `many-${index}`,
    type: "Text",
    text: String(index),
  })),
};
const capped = api.normalizeReportDesignerV3Schema({ ...landscapeSchema, layers: [manyElementsLayer, ...landscapeSchema.layers.slice(1)] });
assert(capped.schema === null && api.hasBlockingReportDesignerV3SchemaIssues(capped.issues), "V3 超出单图层容量必须拒绝，不能截断为可保存模板");

const manyLayers = Array.from({ length: api.REPORT_DESIGNER_V3_MAX_LAYER_COUNT + 4 }, (_, index) => ({
  ...landscapeSchema.layers[0],
  id: `layer-cap-${index}`,
  elements: [],
}));
const cappedLayers = api.normalizeReportDesignerV3Schema({ ...landscapeSchema, layers: manyLayers });
assert(cappedLayers.schema === null && api.hasBlockingReportDesignerV3SchemaIssues(cappedLayers.issues), "超出图层容量必须明确拒绝，不能丢弃图层");
const totalOverflow = api.normalizeReportDesignerV3Schema({
  ...landscapeSchema,
  layers: Array.from({ length: Math.floor(api.REPORT_DESIGNER_V3_MAX_TOTAL_ELEMENTS / api.REPORT_DESIGNER_V3_MAX_ELEMENTS_PER_LAYER) + 1 }, (_, index) => ({
    ...manyElementsLayer,
    id: `total-cap-${index}`,
    elements: manyElementsLayer.elements.slice(0, api.REPORT_DESIGNER_V3_MAX_ELEMENTS_PER_LAYER),
  })),
});
assert(totalOverflow.schema === null && api.hasBlockingReportDesignerV3SchemaIssues(totalOverflow.issues), "跨图层总容量超限必须拒绝");
const resourceOverflow = api.normalizeReportDesignerV3Schema({
  ...landscapeSchema, resources: Array.from({ length: api.REPORT_DESIGNER_V3_MAX_RESOURCES + 1 }, () => ({})),
});
assert(resourceOverflow.schema === null && api.hasBlockingReportDesignerV3SchemaIssues(resourceOverflow.issues), "图片清单超限必须拒绝，不能截断资源引用");

let state = api.createReportDesignerV3DocumentState(landscapeSchema);
const layerId = state.activeLayerId;
assert(layerId, "模板应有活动图层");
const first = state.schema.layers[0].elements[0];
const selectedAgain = api.toggleV3Selection({ ...state, selectedIds: [first.id] }, first.id, false);
assert(selectedAgain.selectedIds.length === 1 && selectedAgain.selectedIds[0] === first.id, "普通点击当前选中元素不得意外清空选择");
const toggledOff = api.toggleV3Selection(selectedAgain, first.id, true);
assert(toggledOff.selectedIds.length === 0, "Shift/Ctrl/⌘ 点击已选元素应明确切换选择");
state = api.insertV3Element(state, layerId, api.createV3TextElement(29000, 20500));
const insertedId = state.selectedIds[0];
const inserted = api.findV3Element(state.schema, insertedId);
assert(inserted?.element.xHundredthMm + inserted.element.widthHundredthMm <= 29700, "新增元素不得越出横版页面");
const layerIdCollision = api.insertV3Element(state, layerId, { ...api.createV3TextElement(), id: layerId });
assert(layerIdCollision.selectedIds[0] !== layerId, "新增元素 ID 不得与图层 ID 冲突");
state = { ...state, selectedIds: [first.id, insertedId] };
const moved = api.moveSelectedV3Elements(state, 20000, 20000, false);
for (const id of moved.selectedIds) {
  const found = api.findV3Element(moved.schema, id);
  assert(found.element.xHundredthMm + found.element.widthHundredthMm <= 29700 && found.element.yHundredthMm + found.element.heightHundredthMm <= 21000, "多选移动必须整体限制在页面内");
}
const lockedState = api.updateV3Element(moved, first.id, { locked: true });
const lockedMoved = api.moveSelectedV3Elements({ ...lockedState, selectedIds: [first.id] }, 500, 500, false);
assert(api.findV3Element(lockedMoved.schema, first.id).element.xHundredthMm === api.findV3Element(lockedState.schema, first.id).element.xHundredthMm, "锁定元素不得移动");
const resized = api.resizeV3Element({ ...moved, selectedIds: [insertedId] }, insertedId, "se", -50000, -50000);
const resizedElement = api.findV3Element(resized.schema, insertedId).element;
assert(resizedElement.widthHundredthMm >= 400 && resizedElement.heightHundredthMm >= 400, "缩放必须保留最小尺寸");
const rotatedResizeElement = {
  ...api.createV3TextElement(5000, 5000),
  id: "rotated-resize",
  widthHundredthMm: 4000,
  heightHundredthMm: 1000,
  rotationDeg: 45,
};
const rotatedResizeSchema = {
  ...landscapeSchema,
  layers: landscapeSchema.layers.map((layer, index) => index === 0
    ? { ...layer, elements: [rotatedResizeElement] }
    : { ...layer, elements: [] }),
};
const rotatedResizeState = { ...api.createReportDesignerV3DocumentState(rotatedResizeSchema), selectedIds: [rotatedResizeElement.id] };
const rotatedResized = api.resizeV3Element(rotatedResizeState, rotatedResizeElement.id, "e", 707, 707);
const rotatedResizedElement = api.findV3Element(rotatedResized.schema, rotatedResizeElement.id).element;
assert(rotatedResizedElement.widthHundredthMm >= rotatedResizeElement.widthHundredthMm + 990, "旋转元素沿自身东侧手柄缩放必须沿局部轴增加宽度");
assert(rotatedResizedElement.heightHundredthMm === rotatedResizeElement.heightHundredthMm, "旋转元素单边水平缩放不得意外改变高度");
const rotatedResizeBounds = api.reportDesignerV3ElementBounds(rotatedResizedElement);
assert(rotatedResizeBounds.left >= -1 && rotatedResizeBounds.top >= -1 && rotatedResizeBounds.right <= landscapeSchema.page.widthHundredthMm + 1 && rotatedResizeBounds.bottom <= landscapeSchema.page.heightHundredthMm + 1, "旋转元素缩放后视觉边界必须保持在 A4 内");
const extremeRatio = {
  ...rotatedResizeElement,
  id: "rotated-extreme-ratio",
  xHundredthMm: 12000,
  yHundredthMm: 8000,
  widthHundredthMm: 18000,
  heightHundredthMm: 500,
  rotationDeg: 89,
};
const extremeRatioState = {
  ...api.createReportDesignerV3DocumentState({ ...rotatedResizeSchema, layers: rotatedResizeSchema.layers.map((layer, index) => index === 0 ? { ...layer, elements: [extremeRatio] } : { ...layer, elements: [] }) }),
  selectedIds: [extremeRatio.id],
};
const extremeRatioResized = api.resizeV3Element(extremeRatioState, extremeRatio.id, "sw", -50000, 50000);
const extremeRatioElement = api.findV3Element(extremeRatioResized.schema, extremeRatio.id).element;
const extremeRatioBounds = api.reportDesignerV3ElementBounds(extremeRatioElement);
assert(extremeRatioElement.widthHundredthMm >= 400 && extremeRatioElement.heightHundredthMm >= 400, "极端宽高比旋转缩放必须保留最小尺寸");
assert(extremeRatioBounds.left >= -1 && extremeRatioBounds.top >= -1 && extremeRatioBounds.right <= landscapeSchema.page.widthHundredthMm + 1 && extremeRatioBounds.bottom <= landscapeSchema.page.heightHundredthMm + 1, "极端宽高比旋转缩放必须保持视觉边界");
const rotated = api.clampReportDesignerV3ElementToPage({ ...inserted, rotationDeg: 45 }, landscapeSchema.page);
const rotatedBounds = api.reportDesignerV3ElementBounds(rotated);
assert(rotatedBounds.left >= -1 && rotatedBounds.top >= -1 && rotatedBounds.right <= landscapeSchema.page.widthHundredthMm + 1 && rotatedBounds.bottom <= landscapeSchema.page.heightHundredthMm + 1, "旋转元素的视觉边界必须限制在 A4 页面内");
const oversizedRotated = api.clampReportDesignerV3ElementToPage({
  ...inserted,
  xHundredthMm: -5000,
  yHundredthMm: -5000,
  widthHundredthMm: landscapeSchema.page.widthHundredthMm,
  heightHundredthMm: landscapeSchema.page.heightHundredthMm,
  rotationDeg: 45,
}, landscapeSchema.page);
const oversizedRotatedBounds = api.reportDesignerV3ElementBounds(oversizedRotated);
assert(oversizedRotated.widthHundredthMm < landscapeSchema.page.widthHundredthMm && oversizedRotated.heightHundredthMm < landscapeSchema.page.heightHundredthMm, "超大旋转元素必须先按视觉包围盒缩放");
assert(oversizedRotatedBounds.left >= -1 && oversizedRotatedBounds.top >= -1 && oversizedRotatedBounds.right <= landscapeSchema.page.widthHundredthMm + 1 && oversizedRotatedBounds.bottom <= landscapeSchema.page.heightHundredthMm + 1, "超大旋转元素缩放后必须完全位于 A4 页面内");
const rotatedLayoutElements = [
  { ...api.createV3TextElement(1000, 2000), id: "rotated-left", rotationDeg: 45, widthHundredthMm: 3000, heightHundredthMm: 1200 },
  { ...api.createV3TextElement(9000, 7000), id: "rotated-right", rotationDeg: -30, widthHundredthMm: 2600, heightHundredthMm: 1800 },
  { ...api.createV3TextElement(15000, 12000), id: "rotated-third", rotationDeg: 180, widthHundredthMm: 2200, heightHundredthMm: 1400 },
];
const rotatedLayoutSchema = {
  ...landscapeSchema,
  layers: landscapeSchema.layers.map((layer, index) => index === 0 ? { ...layer, elements: rotatedLayoutElements } : { ...layer, elements: [] }),
};
const rotatedLayoutState = { ...api.createReportDesignerV3DocumentState(rotatedLayoutSchema), selectedIds: rotatedLayoutElements.map((element) => element.id) };
const rotatedMoved = api.moveSelectedV3Elements(rotatedLayoutState, 50000, 50000, false);
for (const id of rotatedMoved.selectedIds) {
  const movedElement = api.findV3Element(rotatedMoved.schema, id).element;
  const movedBounds = api.reportDesignerV3ElementBounds(movedElement);
  assert(movedBounds.left >= -1 && movedBounds.top >= -1 && movedBounds.right <= landscapeSchema.page.widthHundredthMm + 1 && movedBounds.bottom <= landscapeSchema.page.heightHundredthMm + 1, "旋转元素多选移动必须限制视觉边界");
}
const rotatedAligned = api.alignSelectedV3Elements(rotatedLayoutState, "center-horizontal");
const rotatedCenters = rotatedLayoutElements.map((element) => {
  const alignedElement = api.findV3Element(rotatedAligned.schema, element.id).element;
  const alignedBounds = api.reportDesignerV3ElementBounds(alignedElement);
  return (alignedBounds.left + alignedBounds.right) / 2;
});
assert(Math.max(...rotatedCenters) - Math.min(...rotatedCenters) <= 1, "旋转元素水平居中对齐必须使用视觉中心线");
const duplicated = api.duplicateSelectedV3Elements({ ...moved, selectedIds: [insertedId] });
assert(duplicated.selectedIds.length === 1 && duplicated.selectedIds[0] !== insertedId, "复制必须生成新 ID 并选中新元素");
assert(!duplicated.schema.layers.some((layer) => layer.id === duplicated.selectedIds[0]), "复制生成的元素 ID 不得与图层 ID 冲突");

const invalidOrientation = api.updateV3Page({ ...state }, { orientation: "Diagonal" });
assert(invalidOrientation.schema.page.orientation === "Landscape" && invalidOrientation.schema.page.widthHundredthMm === 29700 && invalidOrientation.schema.page.heightHundredthMm === 21000, "运行时非法页面方向必须保持当前有效 A4 方向");
const normalizedBodyPrint = api.updateV3Layer(
  invalidOrientation,
  invalidOrientation.schema.layers.find((layer) => layer.role === "Body").id,
  { print: { repeatOnEveryPage: true, keepTogether: true, pinToPageBottom: true, minHeightHundredthMm: 999999 } },
);
const normalizedBodyLayer = normalizedBodyPrint.schema.layers.find((layer) => layer.role === "Body");
assert(normalizedBodyLayer.print.repeatOnEveryPage === false && normalizedBodyLayer.print.pinToPageBottom === false && normalizedBodyLayer.print.minHeightHundredthMm === 26000, "图层打印设置必须按角色和资源上限归一化");

const bandState = {
  ...invalidOrientation,
  schema: {
    ...invalidOrientation.schema,
    layers: [
      { id: "band-header", name: "页眉", role: "Header", designHeightHundredthMm: 1800, print: { repeatOnEveryPage: true, keepTogether: true, pinToPageBottom: false, minHeightHundredthMm: 0 }, visible: true, locked: false, elements: [] },
      ...invalidOrientation.schema.layers,
      { id: "band-footer", name: "页脚", role: "Footer", designHeightHundredthMm: 1400, print: { repeatOnEveryPage: true, keepTogether: true, pinToPageBottom: true, minHeightHundredthMm: 0 }, visible: true, locked: false, elements: [] },
    ],
  },
};
const initialBands = api.resolveReportDesignerLayerBands(bandState.schema);
const hiddenHeaderState = api.updateV3Layer(bandState, "band-header", { visible: false });
const hiddenHeaderBands = api.resolveReportDesignerLayerBands(hiddenHeaderState.schema);
assert(hiddenHeaderBands.headerHeight === 0 && hiddenHeaderBands.bodyHeight > initialBands.bodyHeight, "隐藏页眉必须折叠设计带并把空间归还主体");
const resizedHeader = api.setReportDesignerLayerRoleHeight(bandState, "Header", 4200);
assert(api.setReportDesignerLayerRoleHeight(resizedHeader, "Header", 4200) === resizedHeader, "未改变高度不应生成新草稿或撤销步骤");
assert(api.resolveReportDesignerLayerBands(resizedHeader.schema).headerHeight === 4200, "页眉设计带必须支持独立精确高度");
const clampedHeader = api.setReportDesignerLayerRoleHeight(bandState, "Header", 999999);
const clampedBands = api.resolveReportDesignerLayerBands(clampedHeader.schema);
assert(clampedBands.headerHeight + clampedBands.footerHeight + clampedBands.bodyHeight === bandState.schema.page.heightHundredthMm && clampedBands.bodyHeight >= api.REPORT_DESIGNER_MIN_BODY_BAND_HUNDREDTH_MM, "图层拖动必须保留 A4 页面边界和最小主体设计区");

const baseGrid = {
  id: "grid-contract",
  type: "Grid",
  columns: [{ id: "c1", widthPercent: 50 }, { id: "c2", widthPercent: 50 }],
  rows: [
    { id: "r1", heightMm: 9, cells: [{ id: "a", contentKind: "Text", text: "A", colSpan: 1, rowSpan: 1, fieldPath: "", checkboxOptions: [], style: {} }, { id: "b", contentKind: "Text", text: "B", colSpan: 1, rowSpan: 1, fieldPath: "", checkboxOptions: [], style: {} }] },
    { id: "r2", heightMm: 9, cells: [{ id: "c", contentKind: "Text", text: "C", colSpan: 1, rowSpan: 1, fieldPath: "", checkboxOptions: [], style: {} }, { id: "d", contentKind: "Text", text: "D", colSpan: 1, rowSpan: 1, fieldPath: "", checkboxOptions: [], style: {} }] },
  ],
  border: { color: "#333333", widthPx: 1, style: "Solid", top: true, right: true, bottom: true, left: true },
  defaultCellStyle: {},
};
assert(api.mergeGridCellRight(baseGrid, "a") === baseGrid && api.mergeGridCellDown(baseGrid, "a") === baseGrid, "合并必须保留有多份内容的原稿并拒绝静默丢失内容");
const mergeableGrid = { ...baseGrid, rows: baseGrid.rows.map(row => ({ ...row, cells: row.cells.map(cell => cell.id === "a" ? cell : { ...cell, text: "" }) })) };
const mergedRight = api.mergeGridCellRight(mergeableGrid, "a");
assert(mergedRight.rows[0].cells.length === 1 && mergedRight.rows[0].cells[0].colSpan === 2, "普通表格必须支持向右合并并移除被覆盖单元格");
const splitRight = api.splitGridCell(mergedRight, "a");
assert(splitRight.rows[0].cells.length === 2 && api.getGridCellLocations(splitRight).filter((cell) => cell.rowIndex === 0).length === 2, "合并单元格必须可恢复为独立单元格");
const mergedDown = api.mergeGridCellDown(mergeableGrid, "a");
assert(mergedDown.rows[0].cells[0].rowSpan === 2 && mergedDown.rows[1].cells.length === 1, "普通表格必须支持向下合并且保持目标行有效");
const formGrid = api.applyGridPreset(baseGrid, "Form");
assert(formGrid.rows.length === 3 && formGrid.columns.length === 4 && formGrid.rows[2].cells[1].colSpan === 3, "标签/内容预设必须生成可编辑的 4 列合并表单");
assert(api.getGridCellLocations(formGrid).filter((location) => location.rowIndex === 0).map((location) => location.columnIndex).join(",") === "0,1,2,3", "普通表格同一行的后续列必须保留独立可选位置");
const selectedBorder = { color: "#123456", widthPx: 2, style: "Dashed", top: true, right: false, bottom: true, left: false };
const borderSyncedGrid = api.updateGridCellBorder(baseGrid, "b", selectedBorder);
assert(borderSyncedGrid.rows[0].cells[1].border.right === false, "当前单元格边框开关必须写回所选单元格");
assert(borderSyncedGrid.rows[0].cells[0].border.right === false, "折叠表格共享边必须同步相邻单元格，关闭边框后画布必须立即可见");
assert(borderSyncedGrid.rows[1].cells[1].border.top === true && borderSyncedGrid.rows[1].cells[1].border.style === "Dashed", "共享边必须同步线型，虚线不能被相邻单元格的实线覆盖");
const selectedGridPreview = api.renderReportDesignerBlockPreviewToHtml(borderSyncedGrid);
assert(selectedGridPreview.includes('data-report-grid-cell-id="a"') && selectedGridPreview.includes('data-report-grid-cell-id="b"'), "画布预览必须为每个普通表格单元格提供稳定命中标识");
assert(!selectedGridPreview.includes('class="is-designer-selected-cell"') && selectedGridPreview.includes("border-right: 0") && selectedGridPreview.includes("2px dashed #123456"), "预览 HTML 只承载内容与边框，选区由画布更新，不能重建整表");
{
  const flowSchemaFor = (block) => {
    const flow = api.createV3FlowElement(block, 1000, 1000);
    return {
      ...landscapeSchema,
      layers: landscapeSchema.layers.map((layer) => layer.role === "Body"
        ? { ...layer, elements: [flow] }
        : { ...layer, elements: [] }),
    };
  };
  const coveredRows = {
    ...baseGrid,
    rows: [
      { ...baseGrid.rows[0], cells: [{ ...baseGrid.rows[0].cells[0], id: "covered", rowSpan: 2, colSpan: 1 }] },
      { ...baseGrid.rows[1], cells: [{ ...baseGrid.rows[1].cells[1], id: "right-cell" }] },
    ],
  };
  const covered = api.normalizeReportDesignerV3Schema(flowSchemaFor(coveredRows));
  assert(!covered.issues.some((issue) => issue.severity === "error"), "被 rowSpan 完整覆盖的空行必须是合法的 V3 普通表格");

  const columnOverflow = {
    ...baseGrid,
    rows: [{ ...baseGrid.rows[0], cells: [{ ...baseGrid.rows[0].cells[0], colSpan: 3 }] }],
  };
  const overflow = api.normalizeReportDesignerV3Schema(flowSchemaFor(columnOverflow));
  assert(overflow.issues.some((issue) => issue.severity === "error" && issue.message.includes("越界")), "普通表格 colSpan 越界必须在保存前被拒绝");

  const overlap = {
    ...baseGrid,
    rows: [
      { ...baseGrid.rows[0], cells: [
        { ...baseGrid.rows[0].cells[0], id: "wide" },
        { ...baseGrid.rows[0].cells[1], id: "tail", rowSpan: 2 },
      ] },
      { ...baseGrid.rows[1], cells: [{ ...baseGrid.rows[1].cells[0], id: "overlap", colSpan: 2 }] },
    ],
  };
  const overlapping = api.normalizeReportDesignerV3Schema(flowSchemaFor(overlap));
  assert(overlapping.issues.some((issue) => issue.severity === "error" && issue.message.includes("重叠")), "普通表格合并范围重叠必须在保存前被拒绝");
}

const styledGrid = api.applyGridDefaultCellStyle({ ...baseGrid, defaultCellStyle: { fontSizePt: 15, bold: true, align: "Center", marginTopMm: 2, marginBottomMm: 3 } });
const styledGridHtml = api.renderReportDesignerBlockPreviewToHtml(styledGrid);
assert(styledGridHtml.includes("font-size: 15pt") && styledGridHtml.includes("font-weight: 700") && styledGridHtml.includes("text-align: center"), "整表字号、粗体和对齐必须立即进入每个单元格输出");
assert(styledGridHtml.includes("padding-top: 2mm") && styledGridHtml.includes("padding-bottom: 3mm") && !styledGridHtml.includes("margin-top: 2mm"), "表格单元格上下距必须按有效内边距渲染，不能使用无效的 table-cell margin");
assert(styledGridHtml.indexOf("padding: 2mm") < styledGridHtml.indexOf("padding-top: 2mm"), "单元格自定义内边距必须排在边框默认留白之后并取得最终优先级");
const diagonalGrid = {
  ...baseGrid,
  rows: baseGrid.rows.map((row, rowIndex) => rowIndex === 0
    ? {
        ...row,
        cells: row.cells.map((cell, cellIndex) => cellIndex === 0
          ? { ...cell, diagonalHeader: { upperLeftText: "项目", lowerRightText: "金额" } }
          : cell),
      }
    : row),
};
const diagonalGridHtml = api.renderReportDesignerBlockPreviewToHtml(diagonalGrid);
assert(diagonalGridHtml.includes("edm-report-grid-diagonal") && diagonalGridHtml.includes("项目") && diagonalGridHtml.includes("金额"), "斜线表头必须进入普通表格正式 HTML 输出");
const diagonalFlow = api.createV3FlowElement(diagonalGrid, 1000, 1000);
const normalizedDiagonalGrid = api.normalizeReportDesignerV3Schema({
  ...landscapeSchema,
  layers: landscapeSchema.layers.map((layer) => layer.role === "Body"
    ? { ...layer, elements: [diagonalFlow] }
    : { ...layer, elements: [] }),
});
const diagonalHeader = normalizedDiagonalGrid.schema?.layers.find((layer) => layer.role === "Body")?.elements[0]?.block?.rows[0]?.cells[0]?.diagonalHeader;
assert(diagonalHeader?.upperLeftText === "项目" && diagonalHeader?.lowerRightText === "金额", "斜线表头必须通过 V3 规范化并保持两侧文字");

const barrierElements = [
  { ...api.createV3TextElement(1000, 1000), id: "barrier-a", zIndex: 10 },
  { ...api.createV3TextElement(3000, 1000), id: "barrier-locked", zIndex: 20, locked: true },
  { ...api.createV3TextElement(5000, 1000), id: "barrier-b", zIndex: 30 },
  { ...api.createV3TextElement(7000, 1000), id: "barrier-c", zIndex: 40 },
];
const barrierSchema = {
  ...landscapeSchema,
  layers: landscapeSchema.layers.map((layer, index) => index === 0 ? { ...layer, elements: barrierElements } : { ...layer, elements: [] }),
};
const barrierState = { ...api.createReportDesignerV3DocumentState(barrierSchema), selectedIds: ["barrier-c"] };
const barrierMoved = api.setV3ElementZIndex(barrierState, "barrier-c", "back");
const lockedBarrier = api.findV3Element(barrierMoved.schema, "barrier-locked").element;
assert(lockedBarrier.zIndex === 20, "图层排序不得重编号或移动锁定元素");
assert(api.findV3Element(barrierMoved.schema, "barrier-c").element.zIndex === 30, "锁定元素必须形成 z-order barrier");
assert(api.findV3Element(barrierMoved.schema, "barrier-b").element.zIndex === 40, "同一可编辑区内排序应交换 z-order 槽位");
const frontWithinSegment = api.setV3ElementZIndex({ ...barrierMoved, selectedIds: ["barrier-c"] }, "barrier-c", "front");
assert(api.findV3Element(frontWithinSegment.schema, "barrier-locked").element.zIndex === 20, "置顶操作不得跨越锁定元素");

const layoutElements = [
  api.createV3TextElement(1000, 1800),
  api.createV3TextElement(6500, 4200),
  api.createV3TextElement(14000, 7600),
].map((element, index) => ({
  ...element,
  id: `layout-${index + 1}`,
  widthHundredthMm: 2400 + index * 600,
  heightHundredthMm: 800 + index * 200,
}));
const layoutSchema = {
  ...landscapeSchema,
  layers: landscapeSchema.layers.map((layer, index) => index === 0
    ? { ...layer, elements: layoutElements }
    : { ...layer, elements: [] }),
};
let layoutState = { ...api.createReportDesignerV3DocumentState(layoutSchema), selectedIds: layoutElements.map((element) => element.id) };
const alignedLeft = api.alignSelectedV3Elements(layoutState, "left");
const alignedLeftXs = layoutElements.map((element) => api.findV3Element(alignedLeft.schema, element.id).element.xHundredthMm);
assert(new Set(alignedLeftXs).size === 1 && alignedLeftXs[0] === 1000, "多选左对齐必须对齐到选区边界");
const alignedMiddle = api.alignSelectedV3Elements(layoutState, "center-vertical");
const middleCenters = layoutElements.map((element) => {
  const found = api.findV3Element(alignedMiddle.schema, element.id).element;
  return found.yHundredthMm + found.heightHundredthMm / 2;
});
assert(new Set(middleCenters).size === 1, "多选垂直居中必须使用同一中心线");
const distributed = api.distributeSelectedV3Elements(layoutState, "horizontal");
const distributedElements = layoutElements.map((element) => api.findV3Element(distributed.schema, element.id).element);
const distributedGaps = distributedElements.slice(1).map((element, index) => element.xHundredthMm - (distributedElements[index].xHundredthMm + distributedElements[index].widthHundredthMm));
assert(Math.abs(distributedGaps[0] - distributedGaps[1]) <= 1, "水平分布必须保持相等边缘间距");
const verticalDistributed = api.distributeSelectedV3Elements(layoutState, "vertical");
const verticalElements = layoutElements.map((element) => api.findV3Element(verticalDistributed.schema, element.id).element);
assert(verticalElements[0].yHundredthMm === 1800 && verticalElements[2].yHundredthMm + verticalElements[2].heightHundredthMm <= 29700, "垂直分布必须保留外边界并限制在页面内");

const exported = api.renderReportDesignerV3HtmlFixture(landscapeSchema);
assert(exported.includes("@page { size: 297mm 210mm"), "V3 导出必须输出横版 A4");
assert(!exported.includes("http://") && !exported.includes("https://"), "V3 导出不得产生外部图片 URL");
const parsedRoundtrip = api.parseReportDesignerV3Source(JSON.stringify(landscapeSchema), "ExportDocument");
assert(parsedRoundtrip.schema.page.size === "A4" && parsedRoundtrip.schema.page.orientation === "Landscape", "V3 JSON roundtrip 必须保留 A4 横版");
const rejectedHtml = api.parseReportDesignerV3Source("<style>@page { size: A4 landscape; }</style>", "ExportDocument");
assert(rejectedHtml.issues.some((issue) => issue.message.includes(".dtpl V3 JSON")), "HTML 模板必须被明确拒绝");

for (const classicPath of [
  "Templates/Export/customs_declaration_template.dtpl",
  "Templates/Export/packing_list_template.dtpl",
  "Templates/Export/invoice_template.dtpl",
  "Templates/Export/contract_template.dtpl",
  "Templates/Internal/payment_voucher_template.dtpl",
  "Templates/Internal/expense_reimbursement_template.dtpl",
  "Templates/Internal/factory_payment_template.dtpl",
]) {
  const source = fs.readFileSync(path.join(repoRoot, classicPath));
  assert(source.subarray(0, 11).toString("ascii") === "EXPORTDOCDT", "default template must use the project-owned .dtpl container");
  assert(source[0] !== 0x7b, "default template must not be directly editable JSON");
  const payload = source.subarray(49);
  const start = 30 + payload.readUInt16LE(26) + payload.readUInt16LE(28);
  const document = JSON.parse(inflateRawSync(payload.subarray(start, start + payload.readUInt32LE(18))).toString("utf8"));
  const parsed = api.parseReportDesignerV3Source(JSON.stringify(document), document.reportType);
  assert(parsed.issues.length === 0, `${classicPath}: ${JSON.stringify(parsed.issues)}`);
  const catalogFile = document.reportType === "PaymentVoucher" ? "report-fields-payment.json" : "report-fields.json";
  const catalog = JSON.parse(fs.readFileSync(path.join(repoRoot, "crates/export-doc-engine/resources", catalogFile), "utf8"));
  const selectableFields = new Set(api.buildReportDesignerFieldGroups(catalog, document.reportType).flatMap(group => group.fields.map(field => field.value)));
  const pending = [document];
  while (pending.length) {
    const value = pending.pop();
    if (!value || typeof value !== "object") continue;
    if (typeof value.fieldPath === "string" && value.fieldPath) assert(selectableFields.has(value.fieldPath), `${classicPath}: ${value.fieldPath} must be selectable when designing from blank`);
    pending.push(...Object.values(value));
  }
  const geometry = value => value.layers.map(layer => [layer.id, layer.role, layer.designHeightHundredthMm ?? 0, layer.elements.map(element => [element.id, element.xHundredthMm, element.yHundredthMm, element.widthHundredthMm, element.heightHundredthMm])]);
  assert(JSON.stringify(geometry(parsed.schema)) === JSON.stringify(geometry(document)), `${classicPath}: opening must not resize elements or alter design bands`);
  assert(!api.validateReportDesignerV3Draft(parsed.schema, document.reportType).blocked, `${classicPath} must remain editable`);
  const originalDetails = document.layers.flatMap(layer => layer.elements).filter(element => element.flowKind === "DetailTable");
  const parsedDetails = parsed.schema.layers.flatMap(layer => layer.elements).filter(element => element.flowKind === "DetailTable");
  assert(JSON.stringify(parsedDetails.map(e => e.block.columns.map(c => c.widthMm))) === JSON.stringify(originalDetails.map(e => e.block.columns.map(c => c.widthMm))), `${classicPath}: opening in the designer must preserve column geometry`);
  assert(JSON.stringify(parsedDetails.map(e => e.block.introRow?.cells.map(c => c.fieldPath))) === JSON.stringify(originalDetails.map(e => e.block.introRow?.cells.map(c => c.fieldPath))), `${classicPath}: introductory bindings survive normalization`);
  fs.writeFileSync(path.join(workspaceRoot, path.basename(classicPath).replace(/\.dtpl$/, ".json")), JSON.stringify(parsed.schema, null, 2));
}

const brokenV3 = api.parseReportDesignerV3Source("{ this-is-not-json }", "ExportDocument");
assert(brokenV3.issues.some(issue => issue.severity === "error") && !brokenV3.migrated, "损坏的 V3 JSON 必须停留在只读错误状态");
assert(brokenV3.issues.some((issue) => issue.severity === "error"), "损坏的 V3 schema 必须产生阻断错误");

const paymentCrossDomain = {
  ...landscapeSchema,
  reportType: "PaymentVoucher",
  layers: landscapeSchema.layers.map((layer, index) => index === 0
    ? {
        ...layer,
        elements: [{
          ...layer.elements[0],
          id: "payment-cross-domain",
          type: "Field",
          fieldPath: "Invoice.TotalAmount",
          text: undefined,
        },],
      }
    : { ...layer, elements: [] }),
};
const paymentValidation = api.normalizeReportDesignerV3Schema(paymentCrossDomain, "PaymentVoucher");
assert(paymentValidation.issues.some((issue) => issue.severity === "error" && issue.path.includes("fieldPath")), "付款模板混用 Invoice.* 字段必须阻断");
assert(api.renderReportDesignerV3HtmlFixture(paymentCrossDomain, "PaymentVoucher") === "", "有字段域阻断错误时不得导出可保存 HTML");
assert(api.validateReportDesignerV3Draft(paymentCrossDomain, "PaymentVoucher").blocked, "导出状态必须暴露字段域阻断错误");

const exportCrossDomain = {
  ...landscapeSchema,
  reportType: "ExportDocument",
  layers: landscapeSchema.layers.map((layer, index) => index === 0
    ? {
        ...layer,
        elements: [{
          ...layer.elements[0],
          id: "export-cross-domain",
          type: "Field",
          fieldPath: "Payment.Amount",
          text: undefined,
        },],
      }
    : { ...layer, elements: [] }),
};
const exportValidation = api.normalizeReportDesignerV3Schema(exportCrossDomain, "ExportDocument");
assert(exportValidation.issues.some((issue) => issue.severity === "error" && issue.path.includes("fieldPath")), "出口模板混用 Payment.* 字段必须阻断");
assert(api.validateReportDesignerV3Draft(exportCrossDomain, "ExportDocument").blocked, "出口模板导出状态必须暴露字段域阻断错误");
assert(workspaceSource.includes("当前草稿不能保存"), "V3 工作区必须明确提示阻断草稿不能保存");
assert(workspaceSource.includes("exportValidation.blocked") && workspaceSource.includes("isDirty: draftDirty") && workspaceSource.includes("isValid: sourceValid && !exportValidation.blocked"), "阻断导出时必须独立报告修改状态与校验状态");

const v3NeedsReview = api.parseReportDesignerV3Source(
  JSON.stringify({...landscapeSchema,page:{...landscapeSchema.page,size:"Letter"}}),
  "ExportDocument",
);
assert(v3NeedsReview.schema.version === 3 && v3NeedsReview.migrated, "带规范化警告的 V3 模板必须要求显式确认");

const featureBase = {
  xHundredthMm: 1000,
  yHundredthMm: 700,
  widthHundredthMm: 19000,
  heightHundredthMm: 700,
  rotationDeg: 0,
  zIndex: 0,
  visible: true,
  locked: false,
  style: {},
  outputEnabled: true,
};
const featureSchema = {
  version: 3,
  astKind: "ReportDocument",
  coordinateUnit: "hundredth-mm",
  contractVersion: "3.0",
  reportType: "ExportDocument",
  page: {
    size: "A4",
    orientation: "Portrait",
    widthHundredthMm: 21000,
    heightHundredthMm: 29700,
    marginTopHundredthMm: 1000,
    marginRightHundredthMm: 1000,
    marginBottomHundredthMm: 1000,
    marginLeftHundredthMm: 1000,
    fontFamily: "Noto Sans CJK SC",
    fontSizePt: 9,
  },
  grid: { enabled: true, sizeHundredthMm: 500, snap: true },
  layers: [
    {
      id: "feature-header",
      name: "页眉",
      role: "Header",
      print: { repeatOnEveryPage: true, keepTogether: true, pinToPageBottom: false, minHeightHundredthMm: 1200 },
      visible: true,
      locked: false,
      elements: [{ ...featureBase, id: "feature-header-text", type: "Text", text: "HEADER" }],
    },
    {
      id: "feature-body",
      name: "主体",
      role: "Body",
      print: { repeatOnEveryPage: false, keepTogether: false, pinToPageBottom: false, minHeightHundredthMm: 0 },
      visible: true,
      locked: false,
      elements: [{
        ...featureBase,
        id: "feature-page-break",
        yHundredthMm: 4200,
        heightHundredthMm: 500,
        type: "Flow",
        flowKind: "PageBreak",
        block: { id: "feature-page-break-block", type: "PageBreak" },
      }],
    },
    {
      id: "feature-footer",
      name: "页脚",
      role: "Footer",
      print: { repeatOnEveryPage: true, keepTogether: true, pinToPageBottom: true, minHeightHundredthMm: 900 },
      visible: true,
      locked: false,
      elements: [{ ...featureBase, id: "feature-footer-text", yHundredthMm: 28600, heightHundredthMm: 600, type: "Text", text: "FOOTER" }],
    },
    { id: "feature-overlay", name: "覆盖层", role: "Overlay", print: { repeatOnEveryPage: false, keepTogether: false, pinToPageBottom: false, minHeightHundredthMm: 0 }, visible: true, locked: false, elements: [] },
  ],
};
const featureHtml = api.renderReportDesignerV3HtmlFixture(featureSchema, "ExportDocument");
assert(featureHtml.includes("edm-v3-repeat-layer-header") && featureHtml.includes("edm-v3-repeat-layer-footer"), "重复页眉/页脚必须生成固定重复层");
assert(featureHtml.includes("edm-v3-layer-keep-together"), "保持整段属性必须生成 keep-together 类");
assert(featureHtml.includes("edm-v3-flow-item-pagebreak"), "Flow 页面断点必须保留结构化输出");
assert(featureHtml.includes("top: 291mm"), "贴底页脚必须把内容底边对齐到 A4 物理页底");
assert(featureHtml.includes("edm-v3-line-horizontal") && featureHtml.includes("height: 1px"), "线元素输出必须保持与预览一致的细线厚度");
assert(canvasSource.includes("data-v3-layer-name={layer.name}") && canvasElementSource.includes("report-designer-v3-preview-line-"), "V3 画布必须标识图层并使用独立细线预览");
assert(canvasSource.includes("createV3RegionMoveConstraint") && canvasSource.includes("findReportDesignerElementNodes") && canvasSource.includes("translate3d"), "复杂模板拖动必须预计算边界、缓存元素节点并使用合成层位移");
assert(canvasSource.includes("--v3-page-ratio") && canvasCss.includes("aspect-ratio: var(--v3-page-ratio"), "V3 画布必须按 A4 物理宽高比渲染横竖版页面");
assert(bandsCss.includes("report-designer-layer-tabs") && canvasCss.includes("report-designer-v3-preview-line-horizontal"), "V3 画布必须提供独立图层导航和细线方向");
assert(resourcePanelsSource.includes('label="普通表格"') && resourcePanelsSource.includes("商品字段（逐行输出）") && resourcePanelsSource.includes("高级排版"), "组件入口必须区分自由商品字段、普通表格和高级组合表格");
assert(!gridPropertiesSource.includes("套用样式") && !gridPropertiesSource.includes("套用边框"), "整表样式和边框不能依赖二次套用按钮；实际应用由网格交互回归验证");
assert(gridCss.includes("data-report-grid-cell-id") && gridCss.includes("is-designer-selected-cell"), "画布样式必须支持单元格直接命中和选中反馈");
assert(layerResizersSource.includes('role="separator"') && bandsCss.includes("report-designer-v3-band-resizer"), "页眉页脚设计带必须提供可访问的调整入口，拖动行为由真实界面回归验证");
assert(colorFieldSource.includes("type=\"color\"") && colorFieldSource.includes("常用颜色") && colorFieldSource.includes("高级色值"), "V3 颜色编辑必须提供色板、原生颜色选择器和可选高级色值");
assert(colorFieldSource.includes("aria-invalid={invalid}") && colorFieldSource.includes("请输入有效的颜色值"), "非法颜色值不能写入 schema，且必须给出明确提示");
assert(inspectorCss.includes("report-designer-v3-color-palette") && inspectorCss.includes("report-designer-v3-color-clear"), "V3 颜色控件样式必须集中在 inspector 样式模块");

const staticHeaderFlowSchema = {
  ...featureSchema,
  layers: featureSchema.layers.map((layer) => layer.role === "Header"
    ? {
        ...layer,
        elements: [{
          ...featureBase,
          id: "static-header-row",
          type: "Flow",
          flowKind: "Row",
          block: { id: "static-header-row-block", type: "Row", columns: [{ id: "header-row-column", contentKind: "Text", text: "页眉固定流", fieldPath: "", widthPercent: 100, style: {} }] },
        }],
      }
    : layer),
};
const staticHeaderFlowHtml = api.renderReportDesignerV3HtmlFixture(staticHeaderFlowSchema, "ExportDocument");
assert(staticHeaderFlowHtml.includes("edm-v3-flow-static"), "页眉/页脚/覆盖层中的固定 Flow 必须显式标记为静态图层内容");
const invalidOverlayFlowSchema = {
  ...staticHeaderFlowSchema,
  layers: staticHeaderFlowSchema.layers.map((layer) => layer.role === "Overlay"
    ? {
        ...layer,
        elements: [{
          ...featureBase,
          id: "invalid-overlay-pagebreak",
          type: "Flow",
          flowKind: "PageBreak",
          block: { id: "invalid-overlay-pagebreak-block", type: "PageBreak" },
        }],
      }
    : layer),
};
assert(api.validateReportDesignerV3Draft(invalidOverlayFlowSchema, "ExportDocument").blocked, "覆盖层中的分页 Flow 必须阻断而不是产生歧义输出");
const overlappingBodySchema = {
  ...featureSchema,
  layers: featureSchema.layers.map((layer) => layer.role === "Body"
    ? {
        ...layer,
        elements: [
          { ...featureBase, id: "overlap-flow", type: "Flow", flowKind: "Row", block: { id: "overlap-flow-block", type: "Row", columns: [{ id: "overlap-column", contentKind: "Text", text: "流", fieldPath: "", widthPercent: 100, style: {} }] } },
          { ...featureBase, id: "overlap-text", type: "Text", text: "静态覆盖", yHundredthMm: 800, heightHundredthMm: 1200 },
        ],
      }
    : layer),
};
assert(api.validateReportDesignerV3Draft(overlappingBodySchema, "ExportDocument").issues.some((issue) => issue.message.includes("视觉区域重叠")), "主体静态元素与 Flow 重叠必须给出明确打印提示");

const controlledImageSchema = {
  ...featureSchema,
  resources: [{
    id: `img-${"a".repeat(64)}.png`,
    mediaType: "image/png",
    byteLength: 68,
    sha256: "a".repeat(64),
    altText: "印章",
  }],
  layers: featureSchema.layers.map((layer, index) => index === 0
    ? {
        ...layer,
        elements: [{
          ...featureBase,
          id: "controlled-image",
          type: "Image",
          sourceKind: "Resource",
          purpose: "Image",
          resourceId: `img-${"a".repeat(64)}.png`,
          altText: "印章",
          hideWhenSourceEmpty: false,
        }],
      }
    : { ...layer, elements: [] }),
};
const controlledImageHtml = api.renderReportDesignerV3HtmlFixture(controlledImageSchema, "ExportDocument");
assert(controlledImageHtml.includes(`data-edm-v3-resource-id="img-${"a".repeat(64)}.png"`), "资源图片必须以受控 resourceId 标记输出");
assert(!controlledImageHtml.includes("src=\"http") && !controlledImageHtml.includes("src=\"https"), "受控图片不得产生任意外部 URL");

for (const unsafeFieldPath of ["Invoice.LogoUrl", "Customer.Logo", "http://evil.example/image.png", "https://evil.example/image.png", "ShowSeal"]) {
  const unsafeFieldSchema = {
    ...controlledImageSchema,
    layers: controlledImageSchema.layers.map((layer, index) => index === 0
      ? { ...layer, elements: [{ ...layer.elements[0], sourceKind: "Field", fieldPath: unsafeFieldPath, resourceId: undefined }] }
      : layer),
  };
  const unsafeFieldValidation = api.normalizeReportDesignerV3Schema(unsafeFieldSchema, "ExportDocument");
  assert(unsafeFieldValidation.issues.some((issue) => issue.severity === "error" && issue.path.includes("fieldPath")), `不受控图片字段 ${unsafeFieldPath} 必须阻断`);
  assert(api.renderReportDesignerV3HtmlFixture(unsafeFieldSchema, "ExportDocument") === "", `不受控图片字段 ${unsafeFieldPath} 不得导出`);
}
const safeFieldSchema = {
  ...controlledImageSchema,
  layers: controlledImageSchema.layers.map((layer, index) => index === 0
    ? { ...layer, elements: [{ ...layer.elements[0], sourceKind: "Field", fieldPath: "doc_seal_path", resourceId: undefined }] }
    : layer),
};
const safeFieldHtml = api.renderReportDesignerV3HtmlFixture(safeFieldSchema, "ExportDocument");
assert(safeFieldHtml.includes('src="{{ doc_seal_path }}"'), "受控 data URI 图片字段必须输出字段绑定");

const unsafeImageSchema = {
  ...controlledImageSchema,
  layers: controlledImageSchema.layers.map((layer, index) => index === 0
    ? { ...layer, elements: [{ ...layer.elements[0], resourceId: "https://evil.example/image.png" }] }
    : layer),
};
const unsafeImageHtml = api.renderReportDesignerV3HtmlFixture(unsafeImageSchema, "ExportDocument");
assert(!unsafeImageHtml.includes("evil.example") && !unsafeImageHtml.includes("https://"), "非法资源标识必须被清理，不能进入导出 HTML");

{
  const schema = api.parseReportDesignerV3Source("", "ExportDocument").schema;
  schema.layers.forEach(layer => { layer.elements = []; if (layer.role === "Header") layer.designHeightHundredthMm = 6000; });
  const header = schema.layers.find(layer => layer.role === "Header");
  const body = schema.layers.find(layer => layer.role === "Body");
  const overlay = schema.layers.find(layer => layer.role === "Overlay");
  const state = api.createReportDesignerV3DocumentState(schema);
  assert(state.activeLayerId === body.id, "工作区应默认在主体中开始编辑");
  const grid = api.createV3FlowElement(api.createGridBlock(), 1000, 700);
  const inserted = api.insertV3Element(state, header.id, grid);
  const moved = api.moveSelectedV3Elements(inserted, 0, 7000, false);
  const located = api.findV3Element(moved.schema, grid.id);
  assert(located.layer.role === "Body" && located.element.yHundredthMm === 7700, "跨分界拖动必须同步真实归属并保持页面坐标");
  assert(moved.activeLayerId === body.id && moved.selectedIds[0] === grid.id, "跨区域后选区和活动区域必须一致");
  assert(api.findV3Element(inserted.schema, grid.id).layer.role === "Header", "区域移动必须保留原快照供撤销使用");
  assert(api.renderReportDesignerV3HtmlFixture(moved.schema).includes('edm-v3-flow-item-grid'), "移到主体的普通表格必须进入正式流式输出");
  const coordinateMove = api.updateV3Element(moved, grid.id, { yHundredthMm: 700 });
  assert(api.findV3Element(coordinateMove.schema, grid.id).layer.role === "Body", "直接设置坐标必须保留当前打印图层；跨区拖动和显式图层切换另行处理");
  const incorrectOwnership = { ...inserted, schema: { ...inserted.schema, layers: inserted.schema.layers.map(layer => layer.id === header.id
    ? { ...layer, elements: [{ ...grid, yHundredthMm: 10000 }] } : layer) } };
  const repaired = api.moveV3SelectionToRegion(incorrectOwnership, body.id);
  assert(api.findV3Element(repaired.schema, grid.id).element.yHundredthMm === 10000, "明确切换区域不得让已在目标区域内的元素跳位");
  for (const block of [api.createDetailTableBlock(), api.createPageBreakBlock()]) {
    const flow = api.createV3FlowElement(block);
    const added = api.insertV3Element(state, header.id, flow);
    assert(api.findV3Element(added.schema, flow.id).layer.role === "Body", "主体业务组件不能继承页眉插入上下文");
    assert(api.findV3Element(added.schema, flow.id).element.yHundredthMm >= 6000, "主体业务组件必须位于真实主体分界之后");
    assert(api.moveV3SelectionToRegion(added, header.id) === added, "明细和分页符不能被显式移入页眉");
    const edited = api.updateV3Element(added, flow.id, { yHundredthMm: 0 });
    assert(api.findV3Element(edited.schema, flow.id).element.yHundredthMm >= 6000, "精确坐标不能把主体专属元素放到页眉");
    const pasted = api.pasteV3Elements(state, [flow], header.id);
    assert(api.findV3Element(pasted.schema, pasted.selectedIds[0]).layer.role === "Body", "粘贴同样必须保持主体专属约束");
  }
  const lockedBody = { ...inserted, schema: { ...inserted.schema, layers: inserted.schema.layers.map(layer => layer.id === body.id ? { ...layer, locked: true } : layer) } };
  assert(api.moveSelectedV3Elements(lockedBody, 0, 7000, false) === lockedBody, "目标区域锁定时不得部分提交移动");
  const fullBody = { ...inserted, schema: { ...inserted.schema, layers: inserted.schema.layers.map(layer => layer.id === body.id
    ? { ...layer, elements: Array.from({ length: 1000 }, (_, index) => ({ ...api.createV3TextElement(), id: 'capacity-'+index })) } : layer) } };
  assert(api.moveSelectedV3Elements(fullBody, 0, 7000, false) === fullBody, "跨区域容量失败必须保留完整原快照");
  const watermark = api.insertV3Element(state, overlay.id, api.createV3TextElement());
  const shifted = api.moveSelectedV3Elements(watermark, 0, 7000, false);
  assert(api.findV3Element(shifted.schema, shifted.selectedIds[0]).layer.id === overlay.id, "覆盖层元素不得因拖动自动改变打印语义");
}

{
  const block = api.createDetailTableBlock();
  block.rowSeparators = false;
  block.bodyStyle.verticalAlign = "Bottom";
  const schema = api.parseReportDesignerV3Source("", "ExportDocument").schema;
  schema.layers.find(layer => layer.role === "Body").elements = [api.createV3FlowElement(block)];
  const loaded = api.parseReportDesignerV3Source(JSON.stringify(schema), "ExportDocument").schema;
  const saved = loaded.layers.find(layer => layer.role === "Body").elements[0].block;
  assert(saved.rowSeparators === false && saved.bodyStyle.verticalAlign === "Bottom", "隐藏商品横线和底部对齐必须保存回读");
  const html = api.renderReportDesignerBlockPreviewToHtml(saved);
  assert(html.includes("vertical-align: bottom") && html.includes("border-top: 0") && html.includes("border-bottom: 0"), "设计画布必须执行明细横线与垂直对齐设置");
}

{
  const schema = api.parseReportDesignerV3Source("", "ExportDocument").schema;
  const body = schema.layers.find(layer => layer.role === "Body");
  const detail = api.createV3FlowElement(api.createDetailTableBlock());
  const pageBreak = api.createV3FlowElement(api.createPageBreakBlock(), 1500, 16000);
  for (const elements of [[detail, pageBreak], [pageBreak, detail]]) {
    assert(api.getV3ProductLayoutIssue(elements)?.includes("不能与独立分页符"));
    body.elements = elements;
    assert(api.normalizeReportDesignerV3Schema(schema).issues.some(issue => issue.severity === "error" && issue.message.includes("不能与独立分页符")));
  }
  assert(api.getV3ProductLayoutIssue([detail]) === null, "明细自动分页仍可用");
  assert(api.getV3ProductLayoutIssue([pageBreak]) === null, "普通正文仍支持独立分页符");
  assert(api.getV3ProductLayoutIssue([detail, { ...pageBreak, outputEnabled: false }]) === null, "不输出的分页符不影响明细");
}

const markSchema = createShippingMarksScenario(api);
const markHtml = api.renderReportDesignerV3HtmlFixture(markSchema, "ExportDocument");
assert(markHtml.length > 0, "唛头必须可用于自由画布、普通行、表格、条件内容和明细旁栏");
assert(!markHtml.includes("shipping_marks_image_data"), "模板只保存统一唛头绑定");
const markImagePreview = api.renderReportDesignerLocalPreviewSample(JSON.stringify(markSchema), "exportImageMarks");
assert((markImagePreview.match(/<img class="edm-shipping-marks-image"/g) ?? []).length === 5, "图片样例在全部五个位置显示图片");
assert(!markImagePreview.includes("ORDER SAMPLE"), "图片样例不能输出残留文字");
const markTextPreview = api.renderReportDesignerLocalPreviewSample(JSON.stringify(markSchema), "exportStandard");
assert(!markTextPreview.includes("<img") && (markTextPreview.match(/ORDER SAMPLE/g) ?? []).length === 5, "文字样例保留换行且不输出图片");
const markGroups = api.buildReportDesignerFieldGroups({ reportType: "ExportDocument", fields: [{ category: "单据信息", label: "唛头", value: "{{ Invoice.ShippingMarks }}" }] });
assert(markGroups.flatMap(group => group.fields).filter(field => field.label.includes("唛头")).length === 1, "字段目录只能提供一个唛头");
for (const flow of markSchema.layers.find(layer => layer.role === "Body").elements) {
  const preview = api.renderReportDesignerBlockPreviewToHtml(flow.block);
  assert(preview.includes("唛头（文字 / 图片自动）") && !preview.includes("N/M"), "画布显示统一唛头提示，不能把占位文本重复输出");
}
fs.writeFileSync(path.join(workspaceRoot, "shipping-marks-template.html"), markHtml);
fs.writeFileSync(path.join(workspaceRoot, "shipping-marks-image.html"), markImagePreview);
fs.writeFileSync(path.join(workspaceRoot, "shipping-marks-text.html"), markTextPreview);
console.log("report-designer-v3-contract test passed");
