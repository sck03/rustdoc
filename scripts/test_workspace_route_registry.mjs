import assert from "node:assert/strict";
import path from "node:path";
import { createRequire } from "node:module";

const web = path.resolve(import.meta.dirname, "../apps/export-doc-web");
const require = createRequire(path.join(web, "package.json"));
const { build } = require("esbuild");
const { createRoutesFromChildren, Navigate } = require("react-router");
const directory = "src/app/workspace-routes/";
const stationPaths = [
  "/", "/system/update", "/system/license", "/system/about", "/access-denied", "/settings", "*",
  "/single-window", "/single-window/operation-center", "/single-window/operation-center/:batchId",
  "/single-window/reference-catalog", "/single-window/sources", "/single-window/coo/:sourceId", "/single-window/acd/:sourceId",
];
const excludedPages = [
  "invoices/InvoiceListPage.tsx", "invoices/InvoiceEditorPage.tsx", "reports/ReportTemplateDesignerPage.tsx",
  "tools/container-packing/ContainerPackingPage.tsx", "oa/OaRequestsPage.tsx", "personal/PersonalPage.tsx",
  "information/InformationPage.tsx", "jobs/JobCenterPage.tsx", "settings/BackupRecoveryPage.tsx", "settings/SystemMaintenancePage.tsx",
];
const context = {
  activeProduct: { productName: "测试产品" }, canManageAuditLogs: false, client: {}, sessionToken: "fixture-session",
  defaultRoute: "/single-window/operation-center",
  user: { businessDate: "2026-12-30", businessTimeZone: "Asia/Shanghai", capabilities: { permissions: [], availableFeatures: [] } },
};

async function registry(name) {
  const result = await build({
    absWorkingDir: web, entryPoints: [directory + name + ".tsx"], bundle: true, write: false,
    platform: "node", format: "cjs", packages: "external", jsx: "automatic", logLevel: "silent",
    plugins: [{ name: "keep-lazy-pages-unloaded", setup(builder) {
      builder.onResolve({ filter: /./ }, args => args.kind === "dynamic-import" ? { path: args.path, external: true } : undefined);
    } }],
  });
  const module = { exports: {} };
  new Function("require", "module", "exports", result.outputFiles[0].text)(require, module, module.exports);
  return module.exports;
}

const all = await registry("allRegistry"), station = await registry("stationRegistry"), fallback = await registry("registry");
const routes = registry => createRoutesFromChildren(registry.createWorkspaceRoutes(context));
const allRoutes = routes(all), stationRoutes = routes(station);
assert.deepEqual(stationRoutes.map(route => route.path), stationPaths);
assert.deepEqual(routes(fallback).map(route => route.path), allRoutes.map(route => route.path), "direct fixtures must keep the complete registry");
assert(allRoutes.some(route => route.path === "/office/approvals"));
assert.equal(station.createWorkspaceRouteExtras(context), null);
for (const routePath of ["/crm/dashboard", "/crm/opportunities", "/crm/follow-ups", "/reports/templates"]) {
  const element = allRoutes.find(route => route.path === routePath)?.element;
  assert.equal(element?.type, Navigate, routePath + " must retain its permission guard");
  assert.equal(element.props.to, context.defaultRoute);
}
for (const entry of ["allRegistry", "stationRegistry"]) {
  const graph = await build({
    absWorkingDir: web, entryPoints: [directory + entry + ".tsx"], bundle: true, write: false,
    platform: "browser", format: "esm", packages: "external", jsx: "automatic", logLevel: "silent",
    metafile: true, loader: { ".css": "empty" },
  });
  const inputs = Object.keys(graph.metafile.inputs).map(input => input.replaceAll("\\", "/"));
  assert(inputs.some(input => input.endsWith("single-window/SingleWindowOperationCenterPage.tsx")));
  assert(inputs.some(input => input.endsWith("settings/SettingsPage.tsx")));
  for (const page of excludedPages) {
    assert.equal(inputs.some(input => input.endsWith("features/" + page)), entry === "allRegistry", entry + ": " + page);
  }
}
process.stdout.write("workspace route registry contracts passed\n");
