import { allSettingsCategories, documentSettingsSections } from "./settingsCategoryCatalog.ts";

const sections = [
  ["runtime", "system", "常规与目录", "运行参数 数据目录"],
  ["runtime", "database", "数据库连接", "SQLite PostgreSQL"],
  ["documents", "documentDefaults", "发票录入默认值", "空白行 备用列 显示列"],
  ["documents", "documentFields", "单据字段名称", "发票表头 商品明细 付款 备用字段"],
  ["documents", "singleWindow", "申报默认值", "单一窗口 申报员 签证机构 领证"],
  ["excel-import", "excelImport", "Excel 导入方案", "出口商 映射"],
  ["exchange-rate", "exchangeRate", "汇率与币制", "币种 汇率"],
  ["communication", "email", "邮件设置", "SMTP 发件人 收件人规则"],
  ["backup", "plan", "日常灾备", "自动备份 定时 全量 保留"],
  ["backup", "destination", "备份位置", "WebDAV S3 NAS MinIO 目录 移动硬盘"],
  ["backup", "points", "恢复点", "去重 加密 保留 清理 下载"],
  ["backup", "recovery", "恢复与校验", "数据库 还原 PostgreSQL SQLite"],
  ["backup", "migration", "整机迁移", "完整迁移 换机"],
  ["ai", "ai", "AI 服务", "模型 API Key 提示词"],
  ["maintenance", "logs", "日志管理", "审计留存 运行日志 清理"],
  ["maintenance", "diagnostics", "运行诊断", "依赖 浏览器"],
  ["maintenance", "ownership", "数据归属改派", "人员 公司 部门 移交"],
  ["maintenance", "invoice-cleanup", "发票清理", "作废 单据清理"],
  ["maintenance", "support", "问题诊断包", "支持 故障"],
] as const;

export const settingsFeatureLinks = sections.map(([categoryKey, section, label, keywords]) => {
  const category = allSettingsCategories.find((item) => item.key === categoryKey);
  const pathname = categoryKey === "backup" || categoryKey === "maintenance" ? `/system/${categoryKey}` : "/settings";
  const to = `${pathname}?section=${section}`;
  const requiredPermissions = section === "invoice-cleanup"
    ? [{ resourceKey: "document.invoices", action: "view" }]
    : documentSettingsSections.find(item => item.key === section)?.requiredPermissions ?? category?.requiredPermissions;
  return {
    label, keywords, to, search: to.split("?")[1] ?? "",
    description: `${category?.label ?? label} / ${label}`,
    ...(category?.excludedEditions ? { excludedEditions: category.excludedEditions } : {}),
    ...(category?.requiresDocumentWorkspace || section === "invoice-cleanup" ? { workspace: "document" as const } : {}),
    ...(section === "ownership" ? { requiresSystemAdministration: true } : {}),
    ...(requiredPermissions ? {
      requiredPermissions,
      permissionMatch: "any" as const,
    } : {}),
  };
});
