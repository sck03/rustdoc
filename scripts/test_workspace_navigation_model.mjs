import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const workspace = path.join(repoRoot, ".codex-runtime", "workspace-navigation-model-tests");
const entry = path.join(workspace, "entry.ts");
const bundle = path.join(workspace, "bundle.mjs");
fs.rmSync(workspace, { recursive: true, force: true });
fs.mkdirSync(workspace, { recursive: true });

const modelPath = path
  .join(repoRoot, "apps", "export-doc-web", "src", "app", "workspaceNavigation.ts")
  .replaceAll("\\", "/");
const productEditionPath = path
  .join(repoRoot, "apps", "export-doc-web", "src", "app", "productEdition.ts")
  .replaceAll("\\", "/");
const routeQueryPath = path.join(repoRoot, "apps/export-doc-web/src/ui/routeQueryState.ts").replaceAll("\\", "/");
const permissionNavigationPath = path.join(repoRoot, "apps/export-doc-web/src/features/settings/permissionNavigationModel.ts").replaceAll("\\", "/");
const permissionAccessPath = path
  .join(repoRoot, "apps", "export-doc-web", "src", "app", "PermissionAccessContext.tsx")
  .replaceAll("\\", "/");
const workspaceDevicePath = path
  .join(repoRoot, "apps", "export-doc-web", "src", "app", "workspaceDevice.ts")
  .replaceAll("\\", "/");
const schemePath = path.join(repoRoot, "apps/export-doc-web/src/features/settings/permissionSchemeModel.ts").replaceAll("\\", "/");
fs.writeFileSync(entry, `import * as model from ${JSON.stringify(modelPath)}; import * as product from ${JSON.stringify(productEditionPath)}; import * as permission from ${JSON.stringify(permissionAccessPath)}; import * as device from ${JSON.stringify(workspaceDevicePath)}; import * as scheme from ${JSON.stringify(schemePath)}; globalThis.__model = model; globalThis.__product = product; globalThis.__permission = permission; globalThis.__device = device; globalThis.__scheme = scheme;`, "utf8");
fs.appendFileSync(entry, `import * as routeQuery from ${JSON.stringify(routeQueryPath)}; import * as permissionNavigation from ${JSON.stringify(permissionNavigationPath)}; globalThis.__routeQuery = routeQuery; globalThis.__permissionNavigation = permissionNavigation;`);
fs.appendFileSync(entry, `import * as routeAccess from ${JSON.stringify(path.join(repoRoot, "apps/export-doc-web/src/app/routeAccess.ts").replaceAll("\\", "/"))}; globalThis.__routeAccess = routeAccess;`);
fs.appendFileSync(entry, `import * as workspaceAccess from ${JSON.stringify(path.join(repoRoot, "apps/export-doc-web/src/app/workspaceAccess.ts").replaceAll("\\", "/"))}; globalThis.__workspaceAccess = workspaceAccess;`);
const esbuild = require(path.join(repoRoot, "apps", "export-doc-web", "node_modules", "esbuild"));
await esbuild.build({ entryPoints: [entry], outfile: bundle, bundle: true, format: "esm", platform: "node", logLevel: "silent" });
await import(pathToFileURL(bundle).href);

const model = globalThis.__model;
const product = globalThis.__product;
const permission = globalThis.__permission;
const device = globalThis.__device;
const assert = (condition, message) => { if (!condition) throw new Error(message); };
const permissionGrant = (resourceKey, action, dataScope = "own") => ({ resourceKey, action, dataScope });
const moduleGrants = enabledModules => ({ enabledModules, moduleAccess: enabledModules.map(moduleKey => ({ moduleKey, accessLevel: "manage" })) });
const scheme = globalThis.__scheme;
const savedGrants = [permissionGrant("sales.customers", "view", "department"), permissionGrant("common.product-reference", "view", "all")];
const originalGrants = JSON.stringify(savedGrants);
const editableGrants = scheme.getEditableSchemeGrants(savedGrants, new Map([
  ["sales.customers", { isTechnical: false }], ["common.product-reference", { isTechnical: true }],
]));
assert(editableGrants[scheme.grantKey("sales.customers", "view")] === "department", "scheme drafts retain configured business scopes");
assert(!(scheme.grantKey("common.product-reference", "view") in editableGrants), "copy/save payloads must exclude read-only technical grants");
assert(JSON.stringify(savedGrants) === originalGrants, "scheme projections must not mutate the server snapshot");
assert(scheme.grantKey("unknown", "view") in scheme.getEditableSchemeGrants([permissionGrant("unknown", "view")], new Map()), "unknown grants must reach server validation rather than being silently discarded");
const salesPermissions = [
  permissionGrant("system.about", "view"),
  permissionGrant("sales.dashboard", "view"),
  permissionGrant("sales.customers", "view"),
  permissionGrant("sales.follow-ups", "view"),
  permissionGrant("sales.opportunities", "view"),
  permissionGrant("common.product-reference", "view"),
  permissionGrant("sales.email-templates", "view", "department"),
  permissionGrant("sales.suppliers", "view", "company"),
];
assert(model.getWorkspaceContext("/invoices/12").title === "发票编辑", "invoice editor context");
assert(model.getWorkspaceContext("/payments/new").title === "新建付款报销", "payment create context");
assert(model.getWorkspaceContext("/single-window/coo/8").section === "单证与申报", "single-window context");
assert(model.getWorkspaceContext("/crm/follow-ups").title === "客户与跟进", "sales workspace context");
assert(model.getWorkspaceContext("/crm/dashboard").title === "业务概览", "sales dashboard context");
assert(model.getWorkspaceContext("/crm/email-templates").title === "邮件中心", "email template context");
assert(model.getWorkspaceContext("/crm/opportunities").title === "商机与报价", "sales opportunity context");
assert(model.getWorkspaceContext("/suppliers").title === "供应商管理", "supplier workspace context");
assert(model.getWorkspaceContext("/system/access-control").title === "账号与权限", "access control context");
assert(model.findWorkspaceNavItem("/crm/follow-ups")?.workspace === "sales", "sales route access model");
assert(model.findWorkspaceNavItem("/suppliers")?.workspace === "sales", "supplier route access model");
assert(model.findWorkspaceNavItem("/crm/email-templates")?.workspace === "sales", "email template route access model");
assert(model.findWorkspaceNavItem("/crm/opportunities")?.workspace === "sales", "sales opportunity route access model");
assert(model.findWorkspaceNavItem("/invoices/12")?.workspace === "document", "document route access model");
assert(model.findActiveWorkspaceNavGroupKey("/tools/ocr") === "resources", "tools navigation group");
assert(model.findActiveWorkspaceNavGroupKey("/master-data/hs-knowledge/search") === "documents", "classification belongs to document work");
assert(model.findActiveWorkspaceNavGroupKey("/business-attachments") === "documents", "business files belong to document work");
assert(model.findActiveWorkspaceNavGroupKey("/jobs") === "resources", "file progress belongs to tools");
for (const route of ["/tools/email", "/crm/email-templates"]) {
  assert(model.findActiveWorkspaceNavGroupKey(route) === "resources", "mail shares the tools navigation group");
  assert(model.getWorkspaceContext(route).section === "资料与工具", "mail title follows its navigation group");
}
assert(model.workspaceNavGroups.length === 6, "navigation groups tasks, business, administration, tools and system maintenance");
assert(model.createInitialWorkspaceNavGroupState("/settings").size === 1, "only the current group starts expanded");
assert(model.createInitialWorkspaceNavGroupState("/settings").has("system"), "active group starts expanded");
const navigationItems = model.workspaceNavGroups.flatMap((group) => group.items);
const routeItems = model.getWorkspaceRouteItems();
assert(new Set(navigationItems.map(item => item.to)).size === navigationItems.length, "primary entries have one authoritative navigation location");
assert(model.findActiveWorkspaceNavGroupKey("/office/requests/personnel") === "personnel", "applications belong to administration");
assert(model.findActiveWorkspaceNavGroupKey("/system/organization") === "personnel", "organization and appointments share the people workspace");
assert(model.findWorkspaceNavItem("/office/approval-settings").unitManagement.includes("workflows"), "flow management retains its own management authorization");
const allModules = [...new Set(routeItems.flatMap((item) => item.moduleKey ? [item.moduleKey] : []))];
const allPermissions = [...routeItems, ...routeItems.flatMap(item => item.searchItems ?? [])].flatMap((item) => item.requiredPermissions ?? (item.moduleKey ? [{ resourceKey: item.moduleKey, action: "view" }] : []))
  .map((requirement) => permissionGrant(requirement.resourceKey, requirement.action));
const fullNavigationGrants = { ...moduleGrants(allModules), permissions: allPermissions };
const userGroups = model.filterWorkspaceNavGroups({ canUseDocumentWorkspace: true, ...fullNavigationGrants });
const salesGroups = model.filterWorkspaceNavGroups({
  productEdition: "Full",
  canUseSalesWorkspace: true,
  ...moduleGrants(["sales.dashboard", "sales.crm", "sales.opportunities", "sales.email-templates", "sales.suppliers", "system.about"]),
  permissions: salesPermissions,
});
const salesEditionAdminGroups = model.filterWorkspaceNavGroups({ productEdition: "Sales", canManageSettings: true, canUseSalesWorkspace: true, isDesktopRuntime: true, ...fullNavigationGrants });
const browserAdminGroups = model.filterWorkspaceNavGroups({ productEdition: "Full", canManageSettings: true, canManageUsers: true, canUseDocumentWorkspace: true, canUseSalesWorkspace: true, isDesktopRuntime: false, ...fullNavigationGrants });
const fullTeamCapabilities = { productEdition: "Full", canManageSettings: true, canManageUsers: true, canUseDocumentWorkspace: true, canUseSalesWorkspace: true, isDesktopRuntime: false, ...fullNavigationGrants };
const newFeatures = {...fullTeamCapabilities,availableFeatures:["personal","information","worklist","business-attachments"]};
assert(product.getDefaultWorkspaceRoute(newFeatures)==="/workbench","authorized personal planning is the new home");
assert(model.workspaceNavGroups.map(group=>group.items.length).join("/")==="4/6/3/6/7/7","six agreed menu groups");
for(const route of ["/workbench","/information"])assert(navigationItems.filter(item=>item.isActive(route)).length===1,"new routes have one owner");
assert(model.searchWorkspaceNavGroups("笔记",model.filterWorkspaceNavGroups(newFeatures)).some(group=>group.items.some(item=>item.to==="/workbench?view=notes")),"search locates the authorized notes view");
assert(!model.filterWorkspaceNavGroups({...newFeatures,permissions:newFeatures.permissions.filter(p=>p.resourceKey!=="common.personal")}).flatMap(group=>group.items).some(item=>item.to==="/workbench"),"business-only access never exposes personal views");
const adminGroups = model.filterWorkspaceNavGroups(fullTeamCapabilities);
assert(!adminGroups.some(group => group.key === "office"), "application categories no longer duplicate the approval centre");
assert(adminGroups.find((group) => group.key === "personnel")?.items.length === 6, "administration combines applications, people and resources");
assert(navigationItems.length === 33 && model.workspaceNavGroups.every(group => group.items.length <= 7), "navigation stays within the agreed entry budget");
assert(navigationItems.flatMap(item => item.children ?? [item]).length === 41, "regular leaves retain the agreed page budget");
assert(product.getDefaultWorkspaceRoute(fullTeamCapabilities) === "/dashboard", "Full team edition retains its business home");
for (const item of navigationItems) {
  assert(navigationItems.filter((candidate) => candidate.isActive(item.to)).length === 1, `each route has one navigation owner: ${item.to}`);
  for (const route of item.children ?? [item]) assert((model.findWorkspaceNavItem(route.to)?.moduleKey ?? null) === (route.moduleKey ?? null), `leaf route keeps its permission module: ${route.to}`);
  assert(model.getWorkspaceContext(item.to).title === item.label, `page and menu use the same name: ${item.to}`);
}
assert(model.findActiveWorkspaceNavGroupKey("/master-data/hs-codes") === "documents", "HS catalogue must not activate basic data navigation");
assert(model.searchWorkspaceNavGroups("任务中心", adminGroups)[0]?.items[0]?.to === "/jobs", "familiar feature names remain searchable");
assert(model.searchWorkspaceNavGroups("ＥＸＣＥＬ 模板", adminGroups).some((group) => group.items.some((item) => item.to === "/tools/excel")), "search normalizes case, width and whitespace");
assert(model.searchWorkspaceNavGroups("系统设置", salesGroups).length === 0, "search cannot expose unavailable system functions");
assert(model.searchWorkspaceNavGroups("", []).length === 0, "empty permissions never become search results");
const financeModules = [
  "document.payments",
  "document.query",
  "document.ocr",
  "document.reports",
  "document.payment-reports",
  "document.custom-options",
  "document.reference-data",
  "common.exchange-rates",
  "common.email",
  "system.about",
];
const financePermissions = [
  ...financeModules.map(key => permissionGrant(key, "view")),
  permissionGrant("document.report-templates", "view", "department"),
  permissionGrant("common.email-delivery", "send"),
  permissionGrant("common.email-delivery", "view-delivery"),
];
const financeGroups = model.filterWorkspaceNavGroups({
  canUseDocumentWorkspace: true,
  ...moduleGrants(financeModules),
  permissions: financePermissions,
});
const documentClerkRoutes = model.filterWorkspaceNavGroups({
  canUseDocumentWorkspace: true,
  ...moduleGrants(["document.invoices", "document.hs-knowledge", "document.master-data", "system.about"]),
  permissions: ["document.invoices", "document.hs-knowledge", "document.master-data", "system.about"].map(key => permissionGrant(key, "view")),
}).flatMap((group) => group.items.flatMap((item) => item.children ?? [item])).map((item) => item.to);
const noPermissionGroups = model.filterWorkspaceNavGroups({ canUseDocumentWorkspace: false, canUseSalesWorkspace: false, ...moduleGrants([]) });
const unresolvedPermissionGroups = model.filterWorkspaceNavGroups({
  canManageSettings: true, canUseDocumentWorkspace: true, canUseSalesWorkspace: true, productEdition: "Full",
});
assert(unresolvedPermissionGroups.length === 0, "missing module grants must not expose navigation even with broad workspace flags");
const partialCrmGroups = model.filterWorkspaceNavGroups({
  canUseSalesWorkspace: true,
  ...moduleGrants(["sales.crm"]),
  permissions: [permissionGrant("sales.customers", "view")],
});
const sendOnlyEmailRoutes = model.filterWorkspaceNavGroups({
  ...moduleGrants(["common.email"]),
  permissions: [permissionGrant("common.email-delivery", "send")],
}).flatMap((group) => group.items.flatMap((item) => item.children ?? [item])).map((item) => item.to);
const deliveryOnlyEmailRoutes = model.filterWorkspaceNavGroups({
  ...moduleGrants(["common.email"]),
  permissions: [permissionGrant("common.email-delivery", "view-delivery")],
}).flatMap((group) => group.items.flatMap((item) => item.children ?? [item])).map((item) => item.to);
const noEmailCapabilityRoutes = model.filterWorkspaceNavGroups({
  ...moduleGrants(["common.email"]),
  permissions: [],
}).flatMap((group) => group.items.flatMap((item) => item.children ?? [item])).map((item) => item.to);
const financeRoutes = financeGroups.flatMap((group) => group.items.flatMap((item) => item.children ?? [item])).map((item) => item.to);
assert(!userGroups.flatMap((group) => group.items.flatMap((item) => item.children ?? [item])).some((item) => item.to === "/audit-logs"), "audit hidden for normal user");
assert(!userGroups.flatMap((group) => group.items.flatMap((item) => item.children ?? [item])).some((item) => item.to === "/crm/follow-ups"), "sales hidden for document user");
assert(salesGroups.flatMap((group) => group.items.flatMap((item) => item.children ?? [item])).some((item) => item.to === "/crm/follow-ups"), "sales workspace visible for salesperson");
assert(salesGroups.flatMap((group) => group.items.flatMap((item) => item.children ?? [item])).some((item) => item.to === "/crm/dashboard"), "sales dashboard visible for salesperson");
assert(!salesGroups.flatMap((group) => group.items.flatMap((item) => item.children ?? [item])).some((item) => item.to === "/dashboard"), "duplicate generic dashboard hidden for salesperson");
assert(salesGroups.flatMap((group) => group.items.flatMap((item) => item.children ?? [item])).some((item) => item.to === "/suppliers"), "supplier workspace visible for salesperson");
assert(salesGroups.flatMap((group) => group.items.flatMap((item) => item.children ?? [item])).some((item) => item.to === "/crm/email-templates"), "email templates visible for salesperson");
assert(salesGroups.flatMap((group) => group.items.flatMap((item) => item.children ?? [item])).some((item) => item.to === "/crm/opportunities"), "sales opportunities visible for salesperson");
const opportunityOnly = model.filterWorkspaceNavGroups({ productEdition: "Full", canUseSalesWorkspace: true,
  ...moduleGrants(["sales.opportunities"]), permissions: [permissionGrant("sales.opportunities", "view")] });
assert(!opportunityOnly.flatMap(group => group.items.flatMap(item => item.children ?? [item])).some(item => item.to === "/crm/opportunities"), "opportunities require product reference access");
assert(!salesGroups.flatMap((group) => group.items.flatMap((item) => item.children ?? [item])).some((item) => item.to === "/invoices"), "documents hidden for salesperson");
assert(!salesGroups.flatMap((group) => group.items.flatMap((item) => item.children ?? [item])).some((item) => item.to === "/master-data"), "document master data hidden for salesperson");
assert(!salesGroups.flatMap((group) => group.items.flatMap((item) => item.children ?? [item])).some((item) => ["/reports/templates/manage", "/tools/excel", "/tools/ocr", "/tools/container-packing"].includes(item.to)), "document-only tools hidden for salesperson");
assert(!salesGroups.flatMap((group) => group.items.flatMap((item) => item.children ?? [item])).some((item) => ["/system/update", "/system/license", "/audit-logs", "/settings"].includes(item.to)), "administrative navigation hidden for salesperson account");
assert(salesGroups.flatMap((group) => group.items.flatMap((item) => item.children ?? [item])).some((item) => item.to === "/system/about"), "about remains visible for salesperson account");
assert(salesEditionAdminGroups.flatMap((group) => group.items.flatMap((item) => item.children ?? [item])).some((item) => item.to === "/settings"), "sales edition administrator keeps settings");
assert(salesEditionAdminGroups.flatMap((group) => group.items.flatMap((item) => item.children ?? [item])).some((item) => item.to === "/system/update"), "desktop administrator keeps updater");
assert(!salesEditionAdminGroups.flatMap((group) => group.items.flatMap((item) => item.children ?? [item])).some((item) => item.to === "/audit-logs"), "audit hidden outside full edition");
assert(!browserAdminGroups.flatMap((group) => group.items.flatMap((item) => item.children ?? [item])).some((item) => item.to === "/system/update"), "browser administrator does not see desktop updater");
assert(browserAdminGroups.flatMap((group) => group.items.flatMap((item) => item.children ?? [item])).some((item) => item.to === "/settings"), "browser administrator keeps server settings");
assert(browserAdminGroups.flatMap((group) => group.items.flatMap((item) => item.children ?? [item])).some((item) => item.to === "/system/access-control"), "browser administrator sees access control");
assert(adminGroups.flatMap((group) => group.items.flatMap((item) => item.children ?? [item])).some((item) => item.to === "/audit-logs"), "audit visible for admin");
assert(financeRoutes.includes("/payments"), "finance payments visible");
assert(financeRoutes.includes("/query/invoices"), "finance query visible");
assert(financeRoutes.includes("/tools/ocr"), "finance OCR visible");
assert(financeRoutes.includes("/reports/templates/manage"), "finance report template management visible");
assert(financeRoutes.includes("/tools/exchange-rates"), "finance exchange rate visible");
assert(financeRoutes.includes("/tools/email"), "finance email visible");
assert(financeRoutes.includes("/system/about"), "finance about visible");
assert(!financeRoutes.some((route) => ["/dashboard", "/invoices", "/master-data", "/tools/excel", "/tools/container-packing", "/crm/dashboard"].includes(route)), "finance hidden modules stay hidden");
assert(documentClerkRoutes.includes("/master-data/hs-knowledge/search"), "document clerk sees HS knowledge query");
assert(documentClerkRoutes.includes("/master-data"), "document clerk sees scoped master-data maintenance");
assert(noPermissionGroups.length === 0, "explicit empty permission template exposes no navigation");
assert(partialCrmGroups.flatMap((group) => group.items.flatMap((item) => item.children ?? [item])).some((item) => item.to === "/crm/follow-ups"), "customer view alone exposes its directory within the customer workspace");
assert(sendOnlyEmailRoutes.includes("/tools/email"), "email send capability exposes the email page");
assert(deliveryOnlyEmailRoutes.includes("/tools/email"), "delivery-history capability exposes the email page");
assert(!noEmailCapabilityRoutes.includes("/tools/email"), "legacy email module alone cannot expose the email page");
assert(globalThis.__workspaceAccess.hasWorkspaceItemPermission(model.findWorkspaceNavItem("/tools/email"), [permissionGrant("common.email-delivery", "send")]), "direct email URL accepts send capability");
assert(globalThis.__workspaceAccess.hasWorkspaceItemPermission(model.findWorkspaceNavItem("/tools/email"), [permissionGrant("common.email-delivery", "view-delivery")]), "direct email URL accepts delivery-history capability");
assert(!globalThis.__workspaceAccess.hasWorkspaceItemPermission(model.findWorkspaceNavItem("/tools/email"), []), "direct email URL fails closed without a capability");
assert(globalThis.__workspaceAccess.hasWorkspaceItemPermission(model.findWorkspaceNavItem("/crm/follow-ups"), [permissionGrant("sales.customers", "view")]), "customer directory needs its own view capability");
assert(!globalThis.__workspaceAccess.hasWorkspaceItemPermission(model.findWorkspaceNavItem("/crm/follow-ups"), []), "customer route denies absent capabilities");
assert(globalThis.__workspaceAccess.hasWorkspaceItemPermission(model.findWorkspaceNavItem("/crm/follow-ups"), [permissionGrant("sales.customers", "view"), permissionGrant("sales.follow-ups", "view")]), "direct URL accepts complete page capabilities");
assert((model.findWorkspaceNavItem("/payments/8")?.moduleKey ?? null) === "document.payments", "payment route module guard");
assert((model.findWorkspaceNavItem("/crm/follow-ups")?.moduleKey ?? null) === "sales.crm", "sales route module guard");
assert((model.findWorkspaceNavItem("/master-data/hs-knowledge/search")?.moduleKey ?? null) === "document.hs-knowledge", "HS knowledge uses its own route guard");
assert((model.findWorkspaceNavItem("/master-data/hs-codes")?.moduleKey ?? null) === "document.hs-knowledge", "HS catalogue uses its own route guard");
assert(model.getRequiredRouteAccessLevel("/invoices/new") === "operate", "new invoice route requires operate");
assert(model.getRequiredRouteAccessLevel("/master-data/products/new") === "operate", "new master-data route requires operate");
assert(model.getRequiredRouteAccessLevel("/single-window/coo/8") === "operate", "COO editor route requires operate");
assert(model.getRequiredRouteAccessLevel("/single-window/acd/8") === "operate", "ACD editor route requires operate");
assert(model.getRequiredRouteAccessLevel("/invoices/8") === "view", "invoice detail route permits view");
assert(product.getDefaultWorkspaceRoute({ productEdition: "Document", canUseDocumentWorkspace: true, ...moduleGrants(financeModules), permissions: financePermissions }) === "/access-denied", "single-user edition retains its fixed home");
assert(product.getDefaultWorkspaceRoute({ productEdition: "Sales", canUseSalesWorkspace: true, ...moduleGrants(["sales.dashboard"]), permissions: salesPermissions }) === "/crm/dashboard", "sales edition fixed home");
assert(product.getDefaultWorkspaceRoute({ productEdition: "Sales", canUseSalesWorkspace: true, ...moduleGrants(["sales.opportunities"]), permissions: [permissionGrant("sales.opportunities", "view")] }) === "/access-denied", "custom permissions do not change the fixed edition home");
assert(product.getDefaultWorkspaceRoute({ ...moduleGrants([]) }) === "/access-denied", "empty permission template uses access denied route");
assert(product.getDefaultWorkspaceRoute({ ...moduleGrants([]), availableFeatures: ["worklist"] }) === "/access-denied", "feature availability alone does not expose business navigation");
assert(product.getProductEditionPresentation("Document").displayName === "外贸单证管理（单证版）", "document edition brand name");
assert(product.getProductEditionPresentation("Sales").displayName === "外贸业务工作台（业务员版）", "sales edition brand name");
assert(product.getProductEditionPresentation("Full").displayName === "业务协同平台", "full web and Docker brand name");
const desktopNames = JSON.parse(fs.readFileSync(path.join(repoRoot, "scripts/product-editions.json"), "utf8"));
for (const [edition, metadata] of Object.entries({...desktopNames.editions, ...desktopNames.localTestEditions, ...desktopNames.companionEditions})) {
  assert(product.getProductEditionPresentation(edition, true).displayName === metadata.productName, `${edition} shell, login and desktop package use the same name`);
}
assert(product.getProductEditionPresentation("Administration").edition === "Full", "retired editions have no active presentation");
const editionPermissions = JSON.parse(fs.readFileSync(path.join(repoRoot, "crates/export-doc-contracts/src/generated_contract.json"), "utf8")).permissions;
const stationResources = editionPermissions.resources.filter(resource => editionPermissions.editions.SingleWindow.includes(resource.key));
const stationCapabilities = {
  productEdition: "SingleWindow", isDesktopRuntime: true, canManageSettings: true, canUseDocumentWorkspace: true,
  availableFeatures: ["worklist", "business-attachments"],
  ...moduleGrants([...new Set(stationResources.map(resource => resource.moduleKey))]),
  permissions: stationResources.flatMap(resource => resource.actions.map(action => permissionGrant(resource.key, action.key, "all"))),
};
const stationGroups = model.filterWorkspaceNavGroups(stationCapabilities);
const stationRoutes = model.getWorkspaceRouteItems(stationGroups).map(item => item.to);
assert(product.getDefaultWorkspaceRoute(stationCapabilities) === "/single-window/operation-center", "station opens the authorized operation center");
for (const route of ["/single-window/operation-center", "/settings", "/system/about", "/system/update", "/system/license"]) assert(stationRoutes.includes(route), `station retains ${route}`);
for (const route of ["/workbench", "/worklist", "/information", "/invoices", "/tools/excel", "/tools/ocr", "/tools/email", "/crm/follow-ups", "/office/approvals", "/jobs", "/system/backup", "/system/maintenance"]) assert(!stationRoutes.includes(route), `station hides unavailable ${route}`);
assert(stationCapabilities.enabledModules.includes("document.jobs"), "station keeps background template download tasks without exposing their general workspace");
assert(!stationGroups.some(group => group.key === "resources"), "station has no empty resources and tools group");
for (const term of ["文件任务", "WebDAV", "恢复点", "运行诊断", "问题诊断包", "常规与目录", "数据库连接"]) assert(model.searchWorkspaceNavGroups(term, stationGroups).length === 0, `station search excludes ${term}`);
const employeeGrants = editionPermissions.roles.find(role => role.code === "OfficeEmployee").grants;
const employeeCapabilities = { productEdition: "Full", availableFeatures: ["worklist"], permissions: employeeGrants,
  ...moduleGrants([...new Set(employeeGrants.map(grant => editionPermissions.resources.find(resource => resource.key === grant.resourceKey).moduleKey))]) };
const employeeGroups = model.filterWorkspaceNavGroups(employeeCapabilities);
assert(!model.getWorkspaceRouteItems(employeeGroups).some(item => item.to === "/payments"), "ordinary employees need explicit payment printing authorization");
assert(!employeeGroups.find(group => group.key === "office")?.items.some(item => item.to === "/payments"), "administration keeps applications separate from voucher printing");
assert(!model.searchWorkspaceNavGroups("PDF", employeeGroups).some(group => group.items.some(item => item.to === "/payments")), "search does not reveal ungranted payment printing");
assert(product.getDefaultWorkspaceRoute(employeeCapabilities) === "/office/approvals", "employees land on their own office work instead of a forbidden document dashboard");
assert(!model.getWorkspaceRouteItems(model.filterWorkspaceNavGroups(employeeCapabilities)).some(item => item.to === "/office/people"), "directory access does not expose private personnel records");
for (const edition of ["Full", "Document", "Sales"]) {
  const resources = editionPermissions.resources.filter(resource => edition === "Full" || editionPermissions.editions[edition].includes(resource.key));
  const enabledModules = [...new Set(resources.map(resource => resource.moduleKey))];
  const editionCapabilities = {
    productEdition: edition,
    ...moduleGrants(enabledModules), isDesktopRuntime: edition !== "Full", canManageSettings: true,
    canManageUsers: resources.some(resource => resource.key === "system.users"),
    canUseDocumentWorkspace: edition === "Full" || edition === "Document",
    canUseSalesWorkspace: edition === "Full" || edition === "Sales",
    availableFeatures: ["worklist", "business-attachments"],
    permissions: resources.flatMap(resource => resource.actions.map(action => permissionGrant(resource.key, action.key, "all"))),
  };
  const groups = model.filterWorkspaceNavGroups(editionCapabilities);
  assert(groups.find(group => group.key === "resources")?.items.some(item => item.label === "邮件中心"), `${edition}: email is reachable in the shared tools`);
  if (edition === "Document") assert(!groups.some(group => group.key === "customers"), "Document has no empty customer group after moving email");
  assert(product.getDefaultWorkspaceRoute(editionCapabilities) === product.getProductEditionPresentation(edition).defaultRoute, `${edition}: fixed home`);
  assert(globalThis.__routeAccess.isRouteAccessAllowed({ pathname: "/", user: { capabilities: editionCapabilities }, canManageSystem: true, isDesktopRuntime: edition !== "Full" }), `${edition}: root is a neutral landing redirect`);
  const routes = model.getWorkspaceRouteItems(groups).map(item => item.to);
  for (const route of ["/office/people", "/office/directory", "/office/meeting-rooms", "/office/supplies", "/office/approvals", "/office/requests/leave", "/office/requests/overtime", "/office/requests/expense", "/office/requests/travel", "/office/requests/purchase", "/office/requests/general"]) {
    assert(routes.includes(route) === (edition === "Full"), `${edition}: office and personnel route ${route}`);
  }
  for (const route of ["/system/access-control", "/system/organization", "/audit-logs"]) {
    assert(routes.includes(route) === (edition === "Full"), `${edition}: team administration route ${route}`);
  }
}
assert(new Set(["Document", "Sales", "Full"].map((edition) => product.getProductEditionPresentation(edition).productName)).size === 3, "edition names explain distinct workspaces");
assert(device.getWorkspaceDeviceCapabilities("phone").canUseDenseWorkbench === false, "phone blocks dense workbench");
assert(device.getWorkspaceDeviceCapabilities("phone").canImportExport === false, "phone blocks import and export operations");
assert(device.getWorkspaceDeviceCapabilities("phone").canUseAdvancedTools === false, "phone blocks advanced tools");
assert(device.getWorkspaceDeviceCapabilities("tablet").canImportExport === false, "touch-only tablet blocks file operations");
assert(device.getWorkspaceDeviceCapabilities("tablet").canUseAdvancedTools === false, "touch-only tablet blocks advanced tools");
assert(device.getWorkspaceDeviceCapabilities("tablet", true).canUseDenseWorkbench === true, "tablet with fine pointer enables dense workbench");
assert(device.getWorkspaceDeviceCapabilities("tablet", true).canImportExport === true, "tablet with fine pointer enables file operations");
assert(device.getWorkspaceDeviceCapabilities("desktop").canUseBatchOperations === true, "desktop enables batch operations");
assert(device.resolveWorkspaceDeviceProfile(false, false, true).capabilities.canImportExport === true, "medium fine-pointer profile enables file operations");
assert(device.resolveWorkspaceDeviceProfile(true, false, true).capabilities.canImportExport === false, "phone width blocks file operations even with a fine pointer");
assert(device.resolveWorkspaceDeviceMode(false, false, true) === "tablet", "medium viewport remains tablet even with a fine pointer");
assert(device.resolveWorkspaceDeviceMode(true, false, true) === "phone", "phone width remains phone even with a fine pointer");
assert(device.resolveWorkspaceDeviceMode(false, true, false) === "desktop", "desktop width remains desktop on touch hardware");
assert(device.resolveWorkspaceDeviceMode(false, false, false) === "tablet", "touch-only medium viewport uses tablet mode");
assert(device.resolveWorkspaceDeviceMode(true, false, false) === "phone", "touch-only narrow viewport uses phone mode");
assert(permission.hasModulePermission([{ moduleKey: "document.payments", accessLevel: "view" }], "document.payments", "view"), "view grant permits view");
assert(!permission.hasModulePermission([{ moduleKey: "document.payments", accessLevel: "view" }], "document.payments", "operate"), "view grant blocks operate");
assert(permission.hasModulePermission([{ moduleKey: "document.reports", accessLevel: "manage" }], "document.reports", "manage"), "manage grant permits report design");
assert(!permission.hasRouteModulePermission([], [], "system.about", "view"), "explicit empty grants deny route module");
assert(!permission.hasRouteModulePermission(undefined, undefined, "system.about", "view"), "missing grants fail closed");
for (const level of ["view", "operate", "manage"]) {
  assert(!permission.hasRouteModulePermission(undefined, ["document.payments"], "document.payments", level), "enabled modules alone cannot grant " + level);
  assert(!permission.hasRouteModulePermission([], ["document.payments"], "document.payments", level), "empty module grants cannot grant " + level);
}
assert(model.findWorkspaceNavItem("/settings")?.requiresAdmin === true, "settings route requires administrator");
assert(model.findWorkspaceNavItem("/system/access-control")?.requiresAdmin === true, "access control route requires administrator");
assert(model.findWorkspaceNavItem("/system/license")?.requiresAdmin === true, "license registration route requires administrator");
assert(model.findWorkspaceNavItem("/audit-logs")?.requiresSystemAdministration === true, "audit route requires system administration capability");
assert(model.findWorkspaceNavItem("/system/access-control")?.requiresSystemAdministration === true, "access control route requires system administration capability");
assert(model.findWorkspaceNavItem("/system/update")?.desktopOnly === true, "updater route requires desktop runtime");
const routes = model.searchWorkspaceNavGroups("WebDAV", adminGroups).flatMap(group => group.items);
assert(routes.some(item => item.to === "/system/backup?section=destination" && item.locationLabel.includes("系统管理 / 备份与恢复") && item.label === "备份位置"), "search resolves backup destinations and displays their location");
assert(model.searchWorkspaceNavGroups("恢复点", adminGroups).flatMap(group => group.items).some(item => item.to === "/system/backup?section=points" && item.label === "恢复点"), "search exposes recovery points");
assert(model.searchWorkspaceNavGroups("WebDAV", salesGroups).length === 0, "feature search preserves administrative boundaries");
assert(model.searchWorkspaceNavGroups("SMTP", adminGroups).flatMap(group => group.items).some(item => item.to === "/settings?section=email"), "email configuration searches use the declared configure action");
assert(model.searchWorkspaceNavGroups("SMTP", model.filterWorkspaceNavGroups({ ...fullTeamCapabilities, permissions: fullTeamCapabilities.permissions.filter(grant => grant.resourceKey !== "system.email-policy") })).length === 0, "email delivery grants do not expose email configuration search");
const dictionaryOnly = model.filterWorkspaceNavGroups({ canUseDocumentWorkspace: true, ...moduleGrants(["document.declaration-dictionary"]), permissions: [permissionGrant("document.declaration-dictionary", "view")] });
assert(dictionaryOnly[0].items[0].label === "单一窗口" && dictionaryOnly[0].items[0].to === "/single-window/reference-catalog", "a merged area opens its first authorized destination");
assert((model.findWorkspaceNavItem("/single-window/reference-catalog")?.moduleKey ?? null) === "document.declaration-dictionary", "merging navigation never merges dictionary permissions");
const routeQuery = globalThis.__routeQuery;
assert(routeQuery.patchRouteQuery("?page=3&keyword=ACME", { supplierId: 135, view: "profile" }) === "?page=3&keyword=ACME&supplierId=135&view=profile", "opening a record retains the list location");
assert(routeQuery.patchRouteQuery("?page=3&supplierId=135", { supplierId: null }) === "?page=3", "returning removes only the record selection");
for (const value of ["0", "-1", "1.5", "2147483648", "1e2", ""]) assert(routeQuery.readRouteId(value) === null, "invalid route IDs are rejected: " + value);
assert(routeQuery.readRouteId("135") === 135, "valid records outside the first page remain addressable");
const mailResources = ["sales.email-templates", "common.email-delivery"].map((key, index) => ({ key, name: index ? "邮件发送与投递" : "邮件模板", group: "邮件", moduleKey: index ? "common.email" : "sales.email-templates", actions: [] }));
assert(globalThis.__permissionNavigation.filterPermissionResources(mailResources, "资料与工具", "邮件中心").length === 2, "module search follows the merged page while preserving two resource keys");
const routeAllowed = (pathname, capabilities) => globalThis.__routeAccess.isRouteAccessAllowed({ pathname, user: { capabilities }, canManageSystem: capabilities.canManageSettings === true, isDesktopRuntime: capabilities.isDesktopRuntime === true });
for (const route of ["/jobs", "/system/backup", "/system/maintenance"]) {
  assert(!routeAllowed(route, stationCapabilities), `station denies direct access to ${route}`);
  assert(!routeAllowed(route, { ...fullTeamCapabilities, productEdition: "SingleWindow" }), `station edition restrictions override stale broad grants for ${route}`);
  assert(routeAllowed(route, fullTeamCapabilities), `Full administrators retain ${route}`);
}
assert(!routeAllowed("/system/backup", { ...fullTeamCapabilities, permissions: [] }), "administrator status does not replace backup permission");
for (const resource of editionPermissions.resources.filter(resource => !resource.isTechnical && resource.actions.some(action => action.key === "operate"))) {
  for (const actions of [[], ["view"], ["operate"], ["manage"], ["view", "manage"], ["view", "operate", "manage"]]) {
    const capabilities = { productEdition: "Full", canUseDocumentWorkspace: true, ...moduleGrants([resource.moduleKey]),
      moduleAccess: [{ moduleKey: resource.moduleKey, accessLevel: actions.includes("manage") ? "manage" : actions.includes("operate") ? "operate" : actions.includes("view") ? "view" : "none" }],
      permissions: actions.map(action => permissionGrant(resource.key, action)) };
    for (const item of routeItems.filter(item => item.moduleKey === resource.moduleKey)) {
      const visible = model.getWorkspaceRouteItems(model.filterWorkspaceNavGroups(capabilities)).some(route => route.to === item.to);
      assert(visible === routeAllowed(item.to, capabilities), `${resource.key}/${actions}: navigation and direct route must agree`);
    }
    if (resource.key === "document.invoices") {
      assert(routeAllowed("/invoices/new", capabilities) === (actions.includes("view") && actions.includes("operate")), "new invoice requires explicit view and operate; manage alone never enables edit");
      assert(!routeAllowed("/invoices", { ...capabilities, ...moduleGrants([]) }), "disabled module wins over stale module access");
    }
  }
}
assert(!routeAllowed("/office/approval-settings", employeeCapabilities), "employees cannot open administrator approval settings directly");
assert(routeAllowed("/office/approval-settings", fullTeamCapabilities), "Full administrators can configure approvals");
assert(!routeAllowed("/worklist", { ...moduleGrants([]), availableFeatures: ["worklist"] }), "empty grants also deny the direct worklist route");
assert(model.searchWorkspaceNavGroups("审批规则", model.filterWorkspaceNavGroups(employeeCapabilities)).length === 0, "settings search respects administrator rights");
const schemeResources = new Map(editionPermissions.resources.map(resource => [resource.key, { ...resource,
  actions: resource.actions.map(action => ({ ...action, presetLevel: action.navigationAccessLevel })) }]));
const employeeScheme = { id: 1, code: 'OfficeEmployee', isSystem: true, grants: employeeGrants, disabledModules: ['office.purchase'] };
for (const scope of ['department', 'company']) {
  const preset = editionPermissions.roles.find(role => role.code === (scope === 'department' ? 'DepartmentApprover' : 'CompanyApprover'));
  const starting = scheme.copyPermissionScheme({...preset,disabledModules:employeeScheme.disabledModules}, schemeResources);
  const grants = scheme.toPermissionGrants(starting.grants);
  assert(starting.disabledModules.includes('office.purchase'), 'Starting from an employee scheme preserves its disabled modules');
  for (const resource of schemeResources.values()) {
    if (resource.workspace !== 'office' || resource.isTechnical || !resource.actions.some(action => action.key === 'approve')) continue;
    assert(grants.some(grant => grant.resourceKey === resource.key && grant.action === 'view' && grant.dataScope === scope), 'Approvers can open records in their scope');
    assert(grants.some(grant => grant.resourceKey === resource.key && grant.action === 'approve' && grant.dataScope === scope), 'Each office approval is granted explicitly');
  }
  assert(!grants.some(grant => grant.resourceKey === 'office.people' && grant.action !== 'view'), 'Approving does not grant private HR maintenance');
  assert(!grants.some(grant => grant.resourceKey === 'system.users' || grant.action === 'complete'), 'Approving does not grant account management or financial handoff');
  assert(grants.some(grant => grant.resourceKey === 'office.leave' && grant.action === 'edit' && grant.dataScope === 'own'), 'Employee self-service keeps its own scope');
  const capabilities = { ...employeeCapabilities, permissions: grants, ...moduleGrants([...new Set(grants.map(grant => schemeResources.get(grant.resourceKey).moduleKey))]) };
  assert(routeAllowed('/office/requests/personnel', capabilities), 'Personnel approval is visible without private personnel records');
  assert(!routeAllowed('/office/people', capabilities), 'Personnel approval does not expose private dossiers');
}
const expenseResource = schemeResources.get('office.expenses');
const approvePreset = scheme.setResourcePreset({}, expenseResource, 'approve');
assert(Object.keys(approvePreset).length === 2 && Object.values(approvePreset).every(scope => scope === 'own'), 'Approval preset includes only view/approve and defaults to the minimum scope');
assert(scheme.detectPreset(approvePreset, expenseResource) === 'approve', 'Approval preset is recognized');
assert(Object.keys(scheme.setResourcePreset({}, { ...expenseResource, actions: [{ key: 'unexpected' }] }, 'view')).length === 0, 'Unknown preset metadata cannot grant an action');
const combined = scheme.combinePermissionSchemes(editionPermissions.roles.filter(role => ['PersonnelManager', 'OfficeManager', 'Finance'].includes(role.code)), schemeResources);
for (const [resource, action] of [['office.people', 'view-details'], ['office.general', 'approve'], ['office.expenses', 'complete']]) {
  assert(combined.grants[scheme.grantKey(resource, action)] === 'company', 'One scheme can contain HR, administration and finance duties');
}
assert(!scheme.toPermissionGrants(combined.grants).some(grant => ['system.users', 'system.settings'].includes(grant.resourceKey) || schemeResources.get(grant.resourceKey)?.isTechnical), 'Combining duties excludes administrator and technical permissions');
const salesLead = scheme.combinePermissionSchemes(editionPermissions.roles.filter(role => ['Sales', 'DepartmentApprover'].includes(role.code)), schemeResources);
assert(salesLead.grants[scheme.grantKey('sales.customers','edit')]==='own','Sales editing remains own');
assert(salesLead.grants[scheme.grantKey('office.general','approve')]==='department','Department review remains departmental');
const officeLead = scheme.combinePermissionSchemes(editionPermissions.roles.filter(role => ['PersonnelManager','OfficeManager','DepartmentApprover'].includes(role.code)), schemeResources);
assert(officeLead.grants[scheme.grantKey('office.people','edit')]==='company','HR management remains company');
assert(officeLead.grants[scheme.grantKey('office.general','approve')]==='company','a company administration approval already present must be visible for explicit review');
const narrowed = scheme.combinePermissionSchemes([{ grants: [{ resourceKey: 'office.leave', action: 'view', dataScope: 'department' }], disabledModules: ['office.leave'] },
  { grants: [{ resourceKey: 'office.leave', action: 'view', dataScope: 'company' }], disabledModules: [] }], schemeResources);
assert(narrowed.grants[scheme.grantKey('office.leave', 'view')] === 'company' && narrowed.disabledModules.includes('office.leave'), 'Scope union retains explicit module restrictions');
process.stdout.write("workspace-navigation-model tests passed\n");
