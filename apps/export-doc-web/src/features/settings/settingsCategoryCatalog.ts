import { Archive, Coins, Database, FileSliders, FileSpreadsheet, Mail, Network, Wrench, type LucideIcon } from "lucide-react";
import { hasPermission } from "../../app/PermissionAccessContext.tsx";
import type { ProductEdition } from "../../app/productEdition.ts";
import type { WorkspacePermissionRequirement } from "../../app/workspaceNavigationCatalog.ts";

export type SettingsCategoryKey = "runtime" | "documents" | "excel-import" | "exchange-rate" | "communication" | "backup" | "ai" | "maintenance";
export type SettingsCategoryConfig = {
  key: SettingsCategoryKey;
  label: string;
  section: string;
  icon: LucideIcon;
  requiresDocumentWorkspace?: boolean;
  requiredPermissions?: WorkspacePermissionRequirement[];
  excludedEditions?: readonly ProductEdition[];
};

export type SettingsCategoryCapabilities = {
  canUseDocumentWorkspace: boolean;
  permissions: Parameters<typeof hasPermission>[0];
  productEdition?: string;
};

const invoiceSettingsPermission = { resourceKey: "document.invoices", action: "view" };
const declarationSettingsPermission = { resourceKey: "document.single-window", action: "view" };
const documentSettingsPermissions = [invoiceSettingsPermission, declarationSettingsPermission];
export const documentSettingsSections = [
  { key: "documentDefaults" as const, label: "录入默认值", requiredPermissions: [invoiceSettingsPermission] },
  { key: "documentFields" as const, label: "字段名称", requiredPermissions: [invoiceSettingsPermission] },
  { key: "singleWindow" as const, label: "申报默认值", requiredPermissions: [declarationSettingsPermission] },
];

export function filterDocumentSettingsSections(permissions: SettingsCategoryCapabilities["permissions"]) {
  return documentSettingsSections.filter(section => section.requiredPermissions.some(({ resourceKey, action }) => hasPermission(permissions, resourceKey, action)));
}

export const settingsCategories: SettingsCategoryConfig[] = [
  { key: "runtime", label: "运行与数据库", section: "system", icon: Database, excludedEditions: ["SingleWindow"] },
  { key: "documents", label: "单据设置", section: "documents", icon: FileSliders, requiresDocumentWorkspace: true, requiredPermissions: documentSettingsPermissions },
  { key: "excel-import", label: "Excel 导入", section: "excelImport", icon: FileSpreadsheet, requiresDocumentWorkspace: true, requiredPermissions: documentSettingsPermissions },
  { key: "exchange-rate", label: "汇率与币制", section: "exchangeRate", icon: Coins, requiredPermissions: [{ resourceKey: "common.exchange-rates", action: "view" }] },
  { key: "communication", label: "邮件设置", section: "email", icon: Mail, requiredPermissions: [{ resourceKey: "system.email-policy", action: "configure" }] },
  { key: "ai", label: "AI 服务", section: "ai", icon: Network, requiresDocumentWorkspace: true, requiredPermissions: [{ resourceKey: "document.invoices", action: "view" }] },
];
export const allSettingsCategories: SettingsCategoryConfig[] = [...settingsCategories,
  { key: "backup", label: "备份与恢复", section: "plan", icon: Archive, requiredPermissions: [{ resourceKey: "system.backup", action: "manage" }] },
  { key: "maintenance", label: "系统维护", section: "diagnostics", icon: Wrench },
];

export function filterSettingsCategories(capabilities: SettingsCategoryCapabilities) {
  return settingsCategories.filter(category => hasSettingsCategoryAccess(category, capabilities));
}

export function hasSettingsCategoryAccess(category: SettingsCategoryConfig, capabilities: SettingsCategoryCapabilities) {
  if (category.excludedEditions?.some(edition => edition === capabilities.productEdition)) return false;
  if (category.requiresDocumentWorkspace && !capabilities.canUseDocumentWorkspace) return false;
  return !category.requiredPermissions || category.requiredPermissions.some(({ resourceKey, action }) => hasPermission(capabilities.permissions, resourceKey, action));
}
