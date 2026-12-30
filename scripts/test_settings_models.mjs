import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { runtimeDiagnosticsHealth } from "./lib/runtime-diagnostics-fixture.mjs";

const require = createRequire(import.meta.url);
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const workspace = path.join(repoRoot, ".codex-runtime", "settings-model-tests");
const entry = path.join(workspace, "entry.ts");
const bundle = path.join(workspace, "bundle.mjs");
fs.rmSync(workspace, { recursive: true, force: true });
fs.mkdirSync(workspace, { recursive: true });
const modelPath = path.join(repoRoot, "apps", "export-doc-web", "src", "features", "settings", "excelImportSettingsModel.ts").replaceAll("\\", "/");
const navigationPath = path.join(repoRoot, "apps", "export-doc-web", "src", "features", "settings", "settingsNavigationModel.ts").replaceAll("\\", "/");
const categoryCatalogPath = path.join(repoRoot, "apps", "export-doc-web", "src", "features", "settings", "settingsCategoryCatalog.ts").replaceAll("\\", "/");
const runtimeDiagnosticsPath = path.join(repoRoot, "apps", "export-doc-web", "src", "features", "settings", "runtimeDiagnosticsModel.ts").replaceAll("\\", "/");
const runtimeDependencyDiagnosticsPath = path.join(repoRoot, "apps", "export-doc-web", "src", "features", "settings", "runtimeDependencyDiagnosticsModel.ts").replaceAll("\\", "/");
const reportTemplateSelectionPath = path.join(repoRoot, "apps", "export-doc-web", "src", "features", "reports", "reportTemplateSelectionModel.ts").replaceAll("\\", "/");
const updaterEndpointModelPath = path.join(repoRoot, "apps", "export-doc-web", "src", "features", "system", "updaterEndpointModel.ts").replaceAll("\\", "/");
const masterDataModelPath = path.join(repoRoot, "apps", "export-doc-web", "src", "features", "master-data", "masterDataModel.ts").replaceAll("\\", "/");
fs.writeFileSync(entry, `import * as defaults from ${JSON.stringify(path.join(path.dirname(modelPath), "settingsDefaults.ts"))}; globalThis.__defaults = defaults; import * as draft from ${JSON.stringify(path.join(path.dirname(modelPath), "settingsDraftModel.ts"))}; globalThis.__draft = draft; import * as model from ${JSON.stringify(modelPath)}; import * as navigation from ${JSON.stringify(navigationPath)}; import * as categoryCatalog from ${JSON.stringify(categoryCatalogPath)}; import * as runtimeDiagnostics from ${JSON.stringify(runtimeDiagnosticsPath)}; import * as runtimeDependencyDiagnostics from ${JSON.stringify(runtimeDependencyDiagnosticsPath)}; import * as reportTemplateSelection from ${JSON.stringify(reportTemplateSelectionPath)}; import * as updaterEndpointModel from ${JSON.stringify(updaterEndpointModelPath)}; import * as masterDataModel from ${JSON.stringify(masterDataModelPath)}; globalThis.__model = model; globalThis.__navigation = navigation; globalThis.__categoryCatalog = categoryCatalog; globalThis.__runtimeDiagnostics = runtimeDiagnostics; globalThis.__runtimeDependencyDiagnostics = runtimeDependencyDiagnostics; globalThis.__reportTemplateSelection = reportTemplateSelection; globalThis.__updaterEndpointModel = updaterEndpointModel; globalThis.__masterDataModel = masterDataModel;`, "utf8");
const esbuild = require(path.join(repoRoot, "apps", "export-doc-web", "node_modules", "esbuild"));
await esbuild.build({ entryPoints: [entry], outfile: bundle, bundle: true, format: "esm", platform: "node", logLevel: "silent" });
await import(pathToFileURL(bundle).href);
const m = globalThis.__model;
const navigation = globalThis.__navigation;
const categoryCatalog = globalThis.__categoryCatalog;
const runtimeDiagnostics = globalThis.__runtimeDiagnostics;
const runtimeDependencyDiagnostics = globalThis.__runtimeDependencyDiagnostics;
const reportTemplateSelection = globalThis.__reportTemplateSelection;
const updaterEndpointModel = globalThis.__updaterEndpointModel;
const masterDataModel = globalThis.__masterDataModel;
const assert = (condition, message) => { if (!condition) throw new Error(message); };
const permissions = JSON.parse(fs.readFileSync(path.join(repoRoot, "crates/export-doc-contracts/src/openapi.json"), "utf8"))["x-exportdoc-permissions"];
for (const category of categoryCatalog.allSettingsCategories) {
  assert(category.requiredPermissions?.every(({ resourceKey, action }) => permissions.resources.some(resource => resource.key === resourceKey && resource.actions.some(item => item.key === action))) ?? true, `${category.key}: settings permissions must use declared resource actions`);
}

for (const provider of ["Sqlite", "PostgreSQL"]) {
  const runtime = { databaseProvider: provider, sqliteDatabaseFileName: "exportdoc-native.db" };
  for (const { path: settingPath, value } of globalThis.__defaults.systemDefaultPatches) {
    if (settingPath[0] === "system") runtime[settingPath[1]] = value;
  }
  assert(runtime.databaseProvider === provider && runtime.sqliteDatabaseFileName === "exportdoc-native.db", "restore defaults preserves runtime database identity");
  assert(!Object.keys(runtime).some(key => key.startsWith("postgreSql") || ["auditLogRetentionDays", "logFileSizeLimitMB", "backupRetentionDays"].includes(key)), "defaults do not revive retired settings");
}

const normalized = m.normalizeExcelImportSettings({ schemeName: "Custom", itemsStartRow: "25", invoiceNoCell: null });
assert(normalized.schemeName === "Custom", "current contract scheme name");
assert(normalized.itemsStartRow === 25, "numeric string conversion");
assert(normalized.invoiceNoCell === "O9", "null restores default");
assert(m.createDefaultExcelImportSettings(" ").schemeName === "Default", "blank default scheme name");
assert(m.createDefaultExcelImportSettings(" Custom ").schemeName === "Custom", "trim scheme name");

const settings = { excelImportSchemes: [
  { schemeName: "A", itemsStartRow: 21 },
  { schemeName: "A", itemsStartRow: 99 },
  { schemeName: "", itemsStartRow: 30 },
  { schemeName: "B", itemsStartRow: "31" },
] };
const schemes = m.readExcelImportSchemesForSettings(settings);
assert(schemes.length === 2 && schemes[0].itemsStartRow === 21 && schemes[1].itemsStartRow === 31, "scheme filtering and normalization");
assert(JSON.stringify(m.buildExcelSchemeOptions(schemes)) === JSON.stringify([{ value: "A", label: "A" }, { value: "B", label: "B" }]), "scheme options");
assert(m.readExcelImportRecordNumber({ itemsStartRow: "42" }, "itemsStartRow") === 42, "record number current contract");
assert(m.readExcelImportRecordNumber({}, "itemsStartRow") === 20, "record number default");
assert(navigation.readSettingsCategoryFromSearch("?section=paymentReports") === "runtime", "obsolete payment report category is not retained");
assert(navigation.readSettingsCategoryFromSearch("?section=documentOutput") === "runtime", "obsolete document output category is not retained");
assert(navigation.readSettingsPanelLabelFromSearch("?section=documentOutput") === null, "obsolete document output panel is removed");
assert(navigation.readSettingsPanelLabelFromSearch("?section=paymentReports") === null, "obsolete payment report panel is removed");
assert(navigation.readSettingsCategoryFromSearch("?section=paymentTemplates") === "runtime", "obsolete settings deep link is not retained");
assert(navigation.readSettingsCategoryFromSearch("?section=users") === "runtime", "users moved to independent access-control page");
assert(navigation.readSettingsCategoryFromSearch("?section=%20documents%20") === "documents", "trimmed category");
assert(navigation.readSettingsCategoryFromSearch("?section=updater") === "runtime", "updater belongs to runtime settings");
assert(navigation.readSettingsPanelLabelFromSearch("?section=updater") === "软件更新", "updater panel deep link");
assert(navigation.readSettingsPanelLabelFromSearch("?section=unknown") === null, "unknown panel");
const commonPermissions = [{ resourceKey: "system.email-policy", action: "configure", dataScope: "all" }, { resourceKey: "common.exchange-rates", action: "view", dataScope: "all" }];
const salesEditionCategories = categoryCatalog.filterSettingsCategories({ canUseDocumentWorkspace: false, permissions: commonPermissions });
assert(JSON.stringify(salesEditionCategories.map((item) => item.key)) === JSON.stringify(["runtime", "exchange-rate", "communication"]), "sales edition settings are focused on common runtime tasks");
const documentEditionCategories = categoryCatalog.filterSettingsCategories({ canUseDocumentWorkspace: true, permissions: [...commonPermissions, ...["document.invoices", "document.single-window"].map(resourceKey => ({ resourceKey, action: "view", dataScope: "all" }))] });
const stationCategories = categoryCatalog.filterSettingsCategories({ productEdition: "SingleWindow", canUseDocumentWorkspace: true, permissions: [{ resourceKey: "document.single-window", action: "view", dataScope: "all" }] });
const stationCategoryKeys = stationCategories.map(item => item.key);
assert(JSON.stringify(stationCategoryKeys) === JSON.stringify(["documents", "excel-import"]), "station retains declaration defaults and Excel schemes without runtime administration");
const defaults = globalThis.__defaults;
const declarationOnly = { productEdition: "SingleWindow", canUseDocumentWorkspace: true, permissions: [{ resourceKey: "document.single-window", action: "view", dataScope: "all" }] };
const invoiceOnly = { canUseDocumentWorkspace: true, permissions: [{ resourceKey: "document.invoices", action: "view", dataScope: "all" }] };
for (const [capabilities, expectedRoot] of [[declarationOnly, "singleWindow"], [invoiceOnly, "system"]]) {
  const patches = defaults.defaultPatchesForCategory("documents", true, capabilities);
  assert(patches.length > 0 && patches.every(patch => patch.path[0] === expectedRoot), "restoring document defaults preserves settings hidden by resource permissions");
}
assert(defaults.defaultPatchesForCategory("runtime", true, declarationOnly).length === 0, "station cannot restore excluded runtime settings");
assert(defaults.defaultPatchesForCategory("documents", true, { ...invoiceOnly, permissions: [] }).length === 0, "document defaults require a visible settings category");
assert(defaults.defaultPatchesForCategory("documents", true, { ...invoiceOnly, canUseDocumentWorkspace: false }).length === 0, "document defaults honor workspace availability");
assert(defaults.defaultPatchesForCategory("documents", true, { ...invoiceOnly, permissions: [...invoiceOnly.permissions, ...declarationOnly.permissions] }).length === defaults.systemDefaultPatches.filter(patch => patch.section).length, "full document permissions retain all document defaults");
for (const section of ["", "system", "database", "file-storage", "updater", "unknown"]) {
  assert(navigation.readSettingsCategoryFromSearch(`?section=${section}`, stationCategoryKeys) === "documents", `station redirects unavailable ${section} settings to its first category`);
}
assert(navigation.readSettingsCategoryFromSearch("?section=excelImport", stationCategoryKeys) === "excel-import", "station Excel settings remain reachable");
assert(categoryCatalog.filterSettingsCategories({ productEdition: "SingleWindow", canUseDocumentWorkspace: true, permissions: [] }).length === 0, "station without declaration grants has no settings categories");
assert(categoryCatalog.filterSettingsCategories({ canUseDocumentWorkspace: true, permissions: new Map() }).length === 1, "missing resource grants hide optional settings");
assert(categoryCatalog.filterSettingsCategories({ canUseDocumentWorkspace: false, permissions: [{ resourceKey: "common.email-delivery", action: "send", dataScope: "all" }] }).length === 1, "sending email does not grant email configuration");
assert(categoryCatalog.filterSettingsCategories({ canUseDocumentWorkspace: false, permissions: new Map([["system.email-policy\u001fconfigure", "all"]]) }).some(category => category.key === "communication"), "provider permission maps retain email settings even though their module key is common.email");
assert(documentEditionCategories.every(item => navigation.readSettingsPanelLabelFromSearch(`?section=${item.section}`) === null), "category navigation preserves the viewport while precise panel deep links remain available");
assert(!documentEditionCategories.some((item) => item.key === "report-output"), "settings center no longer exposes report and output settings");
assert(!documentEditionCategories.some((item) => item.key === "users"), "single-role edition hides user management");
assert(navigation.readSettingsCategoryFromSearch("?section=singleWindow", salesEditionCategories.map((item) => item.key)) === "runtime", "sales edition deep link falls back from document settings");
assert(updaterEndpointModel.readUpdaterEndpoint({ system: { updaterEndpoint: " http://updates.internal/latest.json " } }) === "http://updates.internal/latest.json", "updater endpoint normalization");
const separateNotifyParty = masterDataModel.normalizeCustomerRecord({
  id: 7,
  notifyPartyMode: "Separate",
  notifyPartyName: " Notify Ltd. ",
  notifyPartyAddress: " 1 Notify Road ",
}, 7);
assert(separateNotifyParty.notifyPartyMode === "Separate" && separateNotifyParty.notifyPartyName === "Notify Ltd." && separateNotifyParty.notifyPartyAddress === "1 Notify Road", "separate notify party normalization");
const sameAsConsignee = masterDataModel.normalizeCustomerRecord({
  id: 8,
  notifyPartyMode: "SameAsConsignee",
  notifyPartyName: "stale name",
  notifyPartyAddress: "stale address",
}, 8);
assert(sameAsConsignee.notifyPartyMode === "SameAsConsignee" && sameAsConsignee.notifyPartyName === "" && sameAsConsignee.notifyPartyAddress === "", "same-as-consignee stores no notify copy");
const clearedNotifyParty = masterDataModel.applyCustomerFieldChange({
  id: 9,
  notifyPartyMode: "Separate",
  notifyPartyName: "Notify Ltd.",
  notifyPartyAddress: "1 Notify Road",
}, "notifyPartyMode", "None");
assert(clearedNotifyParty.notifyPartyName === "" && clearedNotifyParty.notifyPartyAddress === "", "notify mode change clears separate fields");
assert(masterDataModel.normalizeCustomerRecord({ id: 10, notifyPartyMode: "Legacy" }, 10).notifyPartyMode === "None", "unknown notify mode is rejected at the UI boundary");

const templatePaths = [
  { templatePath: "builtin:Export/invoice_template.dtpl" },
  { templatePath: "user:Export/customer_invoice.html" },
];
assert(reportTemplateSelection.resolveReportTemplatePath({
  templates: templatePaths,
  currentPath: "",
  configuredPath: "user:Export/customer_invoice.html",
  fallbackFileName: "invoice_template.dtpl",
}) === "user:Export/customer_invoice.html", "configured report template wins");
assert(reportTemplateSelection.resolveReportTemplatePath({
  templates: templatePaths,
  currentPath: "builtin:Export/invoice_template.dtpl",
  configuredPath: "user:Export/customer_invoice.html",
  fallbackFileName: "invoice_template.dtpl",
}) === "builtin:Export/invoice_template.dtpl", "current user selection remains stable");
assert(reportTemplateSelection.readDefaultReportTemplatePath({
  reportTemplateDefaults: { paymentVoucherTemplatePath: "user:Internal/payment.html" },
}, "PaymentVoucher") === "user:Internal/payment.html", "payment default template setting");

const health = runtimeDiagnosticsHealth();
const runtimeGroups = runtimeDiagnostics.buildRuntimePathGroups(health);
assert(runtimeGroups.length === 2, "runtime path grouping");
assert(runtimeGroups[0].items.length === 1 && runtimeGroups[1].items.length === 3, "all four current runtime roots remain visible");
assert(runtimeDiagnostics.runtimePathAccessModeLabel("read") === "只读", "current read access label");
const runtimeSummary = runtimeDiagnostics.summarizeRuntimePathGroups(runtimeGroups);
assert(runtimeSummary.coreTotal === 4 && runtimeSummary.coreAvailable === 4 && runtimeSummary.invalidMetadata === 0, "current required root summary");
assert(runtimeDiagnostics.runtimePathRequirementLabel(runtimeGroups[0].items[0].requirement) === "核心必需", "required roots never labelled optional");
const runtimeDependencies = runtimeDependencyDiagnostics.buildRuntimeDependencyItems(health);
const runtimeDependencySummary = runtimeDependencyDiagnostics.summarizeRuntimeDependencies(runtimeDependencies);
assert(runtimeDependencies[0].requirement === "required", "SQLite is required");
assert(runtimeDependencySummary.total === 3 && runtimeDependencySummary.ready === 2, "runtime dependency summary");
assert(runtimeDependencySummary.requiredUnavailable === 0 && runtimeDependencySummary.optionalUnavailable === 1, "disabled OCR does not fail core readiness");
assert(runtimeDependencyDiagnostics.runtimeDependencyStatusLabel("incomplete") === "文件不完整", "runtime dependency status label");
health.runtimePaths[1].exists = false;
health.runtimeDependencies[0].ready = false; health.runtimeDependencies[0].status = "missing";
assert(runtimeDiagnostics.summarizeRuntimePathGroups(runtimeDiagnostics.buildRuntimePathGroups(health)).coreMissing === 1, "missing required directory is reported");
assert(runtimeDependencyDiagnostics.summarizeRuntimeDependencies(runtimeDependencyDiagnostics.buildRuntimeDependencyItems(health)).requiredUnavailable === 1, "missing SQLite is reported");
health.runtimePaths[0].storageClass = "unrecognized"; health.runtimePaths[0].requirement = "unrecognized"; health.runtimePaths[0].accessMode = "unrecognized";
const malformedGroups = runtimeDiagnostics.buildRuntimePathGroups(health);
assert(malformedGroups.flatMap(group => group.items).length === 4 && malformedGroups.at(-1).key === "unknown", "unknown directory metadata stays visible");
assert(runtimeDiagnostics.summarizeRuntimePathGroups(malformedGroups).invalidMetadata === 1, "unknown directory metadata is reported");
health.runtimeDependencies[0].requirement = "unrecognized"; health.runtimeDependencies[0].status = "unrecognized";
assert(runtimeDependencyDiagnostics.summarizeRuntimeDependencies(runtimeDependencyDiagnostics.buildRuntimeDependencyItems(health)).invalidMetadata === 1, "unknown dependency metadata is reported");
health.runtimeDependencies[0].requirement = "required"; health.runtimeDependencies[0].status = "ready";
assert(runtimeDependencyDiagnostics.summarizeRuntimeDependencies(runtimeDependencyDiagnostics.buildRuntimeDependencyItems(health)).invalidMetadata === 1, "contradictory readiness is reported");
const draft = globalThis.__draft;
for (const section of ["documents", "documentDefaults", "documentFields"]) {
  assert(navigation.readSettingsCategoryFromSearch("?section=" + section) === "documents", "document settings category");
  assert(navigation.readSettingsCategoryFromSearch("?section=" + section, salesEditionCategories.map(item => item.key)) === "runtime", "document deep link is filtered");
}
for (const section of ["backup", "backupPolicy", "webDav", "postgresql", "backupReplica", "backupMigration", "backupRecovery", "diagnostics", "logs", "ownership"]) {
  assert(navigation.readSettingsCategoryFromSearch("?section=" + section) === "runtime", "retired operation links do not select settings categories");
  assert(navigation.readSettingsPanelLabelFromSearch("?section=" + section) === null, "retired operation panels are not part of the settings editor");
}
assert(navigation.readDocumentFieldGroup("?group=payment") === "payment", "payment group deep link");
assert(navigation.readDocumentFieldGroup("?group=unknown") === "invoice", "invalid group fallback");
const before = { revision: 1, system: { logRetentionDays: 30, documentFieldLabels: { invoice: { spare1: "旧名" }, item: {}, payment: {} } }, email: { smtpHost: "old" } };
const after = structuredClone(before);
after.system.documentFieldLabels.invoice.spare1 = "新名"; after.email.smtpHost = "new";
assert(JSON.stringify(draft.changedSettingsCategories(before, after).map(item => item.key)) === JSON.stringify(["documents", "communication"]), "changes across categories");
after.system.documentFieldLabels.invoice.spare1 = "旧名"; after.email.smtpHost = "old"; after.revision = 2;
assert(draft.changedSettingsCategories(before, after).length === 0, "undo clears dirty categories and revision is not editable content");
assert(draft.settingsCategoryForPath(["webDav", "enabled"]) === "backup", "backup settings ownership");
assert(draft.settingsCategoryForPath(["system", "logRetentionDays"]) === "maintenance", "text log retention ownership");
// Secret-control visibility is exercised on the production settings panels in
// settings-workspace-ui-cases.mjs; it is not duplicated in a model-only wrapper.
process.stdout.write("settings-model tests passed\n");
