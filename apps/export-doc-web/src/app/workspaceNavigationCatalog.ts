import {
  Archive, Wrench, BookOpen, CalendarDays, CircleDollarSign, ClipboardList, ContactRound, CreditCard,
  Database, Factory, FileSpreadsheet, FileText, Info, KeyRound, LayoutDashboard, Mail,
  Network, Package, PackageCheck, RefreshCw, ScanText, ScrollText, Search, Settings,
  ShieldCheck, UsersRound, type LucideIcon,
} from "lucide-react";
import { permissionActions, permissionResources } from "./permissionCatalog.ts";
import { settingsFeatureLinks } from "../features/settings/settingsFeatureLinks.ts";
import { oaKinds, oaModules, type OaKind } from "../features/oa/oaModel.ts";
import type { ApiModuleAccessDto } from "../api/index.ts";
import type { ProductEdition } from "./productEdition.ts";

export type WorkspacePermissionRequirement = { resourceKey: string; action: string };
export type WorkspacePermissionGrant = WorkspacePermissionRequirement & { dataScope?: string };
export type WorkspaceNavItem = {
  label: string;
  description: string;
  keywords?: string;
  to: string;
  icon: LucideIcon;
  isActive: (pathname: string) => boolean;
  requiresAdmin?: boolean;
  desktopOnly?: boolean;
  excludedEditions?: readonly ProductEdition[];
  requiresSystemAdministration?: boolean;
  unitManagement?: ("organization" | "appointments" | "roles" | "workflows" | "analytics")[];
  workspace?: "document" | "sales" | "office";
  moduleKey?: string;
  requiredFeature?: string;
  requiredPermissions?: WorkspacePermissionRequirement[];
  permissionMatch?: "all" | "any";
  children?: WorkspaceNavItem[];
  searchItems?: WorkspaceNavItem[];
  hiddenRoutes?: WorkspaceNavItem[];
  showSectionNav?: boolean;
  locationLabel?: string;
  search?: string;
};
export type WorkspaceCapabilities = {
  moduleAccess?: ApiModuleAccessDto[];
  canManageSettings?: boolean;
  canManageUsers?: boolean;
  unitManagement?: { organization: boolean; appointments?: boolean; roles: boolean; workflows: boolean; analytics?: boolean };
  canUseDocumentWorkspace?: boolean;
  canUseSalesWorkspace?: boolean;
  isDesktopRuntime?: boolean;
  productEdition?: unknown;
  enabledModules?: string[];
  availableFeatures?: string[];
  permissions?: WorkspacePermissionGrant[];
};
export type WorkspaceNavGroupConfig = {
  key: string;
  label: string;
  shortLabel: string;
  icon: LucideIcon;
  items: WorkspaceNavItem[];
};
export type WorkspaceContext = { section: string; title: string; description: string; icon: LucideIcon };

const applicationRoutes = oaKinds.map(oaNavigation);
const navigationEntries = {
  overview: { label: "业务概览", keywords: "工作概览 单证概览 销售概览", description: "按业务权限查看单证与销售概况", to: "/dashboard", icon: LayoutDashboard,
        isActive: (path) => isDashboardRoute(path) || path.startsWith("/crm/dashboard"), showSectionNav: true, children: [
      { label: "单证概览", description: "查看业务金额、近期单据与单证进度", keywords: "仪表盘", to: "/dashboard", icon: LayoutDashboard,
        isActive: isDashboardRoute, workspace: "document", moduleKey: "document.dashboard",
        requiredPermissions: [{ resourceKey: "document.dashboard", action: "view" }, { resourceKey: "document.invoices", action: "view" }] },
      { label: "销售概览", description: "查看客户、商机和近期跟进情况", to: "/crm/dashboard", icon: LayoutDashboard,
        isActive: (path) => path.startsWith("/crm/dashboard"), workspace: "sales", moduleKey: "sales.dashboard",
        requiredPermissions: [
          { resourceKey: permissionResources.salesDashboard, action: permissionActions.view },
          { resourceKey: permissionResources.crmCustomers, action: permissionActions.view },
          { resourceKey: permissionResources.salesOpportunities, action: permissionActions.view },
        ] },
      ] },
  personal: { label: "我的工作台", description: "", keywords: "个人工作台 个人任务 日历 随手记 提醒", to: "/workbench", icon: CalendarDays,
    isActive: path => path === "/workbench", moduleKey: "common.personal", requiredFeature: "personal",
    requiredPermissions: [{resourceKey:"common.personal",action:"view"}],
    searchItems: ["today", "calendar", "notes"].map((view,index) => ({
      label: ["今天", "日历", "笔记"][index], description: "", to: `/workbench?view=${view}`, search: `view=${view}`,
      keywords: ["个人工作台 提醒 日常安排", "日历 日程 个人安排", "笔记 Markdown 记录 标签"][index],
      icon: CalendarDays, isActive: (path:string) => path === "/workbench", moduleKey: "common.personal",
      requiredPermissions: [{resourceKey:"common.personal",action:"view"}],
    })) },
  information: { label: "行业资讯", description: "", keywords: "RSS 行业新闻 政策资讯 外贸资讯", to: "/information", icon: BookOpen,
    isActive: path => path === "/information", moduleKey:"common.information", requiredFeature:"information",
    requiredPermissions:[{resourceKey:"common.information",action:"view"}] },
  worklist: { label: "业务待办", description: "查看需要办理的业务事项，进入对应业务继续处理", keywords:"我的待办", to: "/worklist", icon: ClipboardList,
        isActive: (path) => path === "/worklist", requiredFeature: "worklist", permissionMatch: "any",
        requiredPermissions: ["document.invoices", "sales.follow-ups", "office.rooms", "office.supplies", "office.personnel-changes", ...oaKinds.map(kind => oaModules[kind].resource)].map(resourceKey => ({ resourceKey, action: "view" })) },
  messages: { label: "通知与公告", description: "阅读通知和公司公告，查看关联事项", to: "/office/notifications", icon: Mail, isActive: path => path.startsWith("/office/notifications") || path.startsWith("/office/announcements"), showSectionNav: true, children: [{ label: "站内通知", description: "查看申请与审批动态、未读通知及关联业务", to: "/office/notifications", icon: Mail,
        isActive: path => path === "/office/notifications", workspace: "office", moduleKey: "office.notifications", requiredPermissions: [{ resourceKey: "office.notifications", action: "view" }] },{ label: "公司公告", description: "阅读公司公告，确认制度与安排，发布和管理公告", to: "/office/announcements", icon: Info,
        isActive: path => path === "/office/announcements", workspace: "office", moduleKey: "office.announcements", requiredPermissions: [{ resourceKey: "office.announcements", action: "view" }] }] },
  approvals: { label: "申请与审批", description: "查看行政和人事申请进度，办理审批与归档", to: "/office/approvals", icon: ClipboardList,
        isActive: (path) => path === "/office/approvals" || path.startsWith("/office/requests/"), workspace: "office", permissionMatch: "any", searchItems: applicationRoutes, hiddenRoutes: applicationRoutes,
        requiredPermissions: [...oaKinds.map((kind) => oaModules[kind].resource), "office.rooms", "office.supplies"].map(resourceKey => ({ resourceKey, action: "view" })) },
  jobs: { label: "文件任务", description: "查看导入、导出和报表处理进度，下载结果或重试失败任务", keywords: "任务中心 后台任务 PDF 合并 批量报表 ZIP",
        to: "/jobs", icon: ClipboardList, isActive: (path) => path.startsWith("/jobs"), moduleKey: "document.jobs", excludedEditions: ["SingleWindow"] },
  customers: { label: "客户与跟进", keywords: "客户联系人 联系人目录", description: "维护销售客户，记录沟通和下一步跟进", to: "/crm/follow-ups", icon: ContactRound,
        isActive: (path) => path.startsWith("/crm/follow-ups"), workspace: "sales", moduleKey: "sales.crm", permissionMatch: "any",
        requiredPermissions: [
          { resourceKey: permissionResources.crmCustomers, action: permissionActions.view },
          { resourceKey: permissionResources.crmFollowUps, action: permissionActions.view },
        ] },
  opportunities: { label: "商机与报价", description: "跟踪销售阶段、报价金额和下一步动作", keywords: "商机跟踪", to: "/crm/opportunities", icon: CircleDollarSign,
        isActive: (path) => path.startsWith("/crm/opportunities"), workspace: "sales", moduleKey: "sales.opportunities",
        requiredPermissions: [permissionResources.salesOpportunities, permissionResources.productReference].map(resourceKey => ({ resourceKey, action: permissionActions.view })) },
  suppliers: { label: "供应商管理", keywords: "供货商", description: "维护供应商、联系人、产品和评价", to: "/suppliers", icon: Factory,
        isActive: (path) => path.startsWith("/suppliers"), workspace: "sales", moduleKey: "sales.suppliers",
        requiredPermissions: [{ resourceKey: permissionResources.suppliers, action: permissionActions.view }] },
  invoices: { label: "发票管理", description: "新建和维护出口发票，核对并输出单据", to: "/invoices", icon: FileText,
        isActive: (path) => path.startsWith("/invoices") && !isBusinessAttachmentRoute(path), workspace: "document", moduleKey: "document.invoices" },
  payments: { label: "付款报销打印", description: "填写付款单或报销打印单，保存后打印或导出 PDF；申请审批在付款报销中办理", keywords: "付款单 报销单 凭证 PDF 打印", to: "/payments", icon: CreditCard,
        isActive: (path) => path.startsWith("/payments"), moduleKey: "document.payments" },
  invoiceQuery: { label: "统计查询", description: "按日期、客户和商品检索业务明细，汇总并导出数据", keywords: "单据查询", to: "/query/invoices", icon: Search,
        isActive: (path) => path.startsWith("/query"), workspace: "document", moduleKey: "document.query" },
  attachments: { label: "业务资料", description: "归档原始资料、确认文件与交付文件，查看历史版本", to: "/business-attachments", icon: FileText,
        isActive: isBusinessAttachmentRoute, workspace: "document", moduleKey: "document.invoices", requiredFeature: "business-attachments" },
  singleWindow: { label: "单一窗口", description: "准备申报资料，处理交接批次与回执", to: "/single-window/operation-center", icon: Network,
        isActive: (path) => path.startsWith("/single-window"), children: [
      { label: "申报业务", description: "准备申报资料，处理交接批次与回执", to: "/single-window/operation-center", icon: Network,
        isActive: (path) => path === "/single-window" || path.startsWith("/single-window/sources") || path.startsWith("/single-window/operation-center") || path.startsWith("/single-window/coo") || path.startsWith("/single-window/acd"),
        workspace: "document", moduleKey: "document.single-window" },
      { label: "申报词典", description: "维护申报代码、字段选项与参考数据", to: "/single-window/reference-catalog", icon: Database,
        isActive: (path) => path.startsWith("/single-window/reference-catalog"), workspace: "document", moduleKey: "document.declaration-dictionary" },
      ] },
  hsKnowledge: { label: "HS 编码知识", description: "查询和维护税则编码、归类与申报经验", to: "/master-data/hs-knowledge/search", icon: BookOpen,
        isActive: isHsKnowledgeRoute, workspace: "document", moduleKey: "document.hs-knowledge" },
  directory: { label: "公司通讯录", description: "查找同事的工作电话、邮箱和办公地点", keywords: "联系 同事 部门", to: "/office/directory", icon: ContactRound,
        isActive: (path) => path.startsWith("/office/directory"), workspace: "office", moduleKey: "office.people",
        requiredPermissions: [{ resourceKey: permissionResources.officePeople, action: permissionActions.view }] },
  people: { label: "人员档案", description: "查找人员，办理入职、转正、调岗和离职", keywords: "人员信息管理 人事 误录修正", to: "/office/people", icon: UsersRound,
        isActive: (path) => path.startsWith("/office/people"), workspace: "office", moduleKey: "office.people",
        requiredPermissions: [{ resourceKey: permissionResources.officePeople, action: "view-details" }] },
  organization: { label: "组织与任职", description: "维护经营单位、部门、岗位、雇佣任职和职责，查看交接与权限影响", keywords: "组织架构 公司部门 集团 项目 工号", to: "/system/organization", icon: Network,
        isActive: (path) => path.startsWith("/system/organization"), workspace: "office", unitManagement: ["organization", "appointments", "roles", "analytics"] },
  meetingRooms: { label: "会议室预约", description: "查看日程，办理会议室预约与钥匙交接", to: "/office/meeting-rooms", icon: CalendarDays,
        isActive: (path) => path.startsWith("/office/meeting-rooms"), workspace: "office", moduleKey: "office.rooms",
        requiredPermissions: [{ resourceKey: permissionResources.officeRooms, action: permissionActions.view }] },
  supplies: { label: "物品领用", description: "登记办公物品领用，办理发放、归还与库存补充", to: "/office/supplies", icon: Package,
        isActive: (path) => path.startsWith("/office/supplies"), workspace: "office", moduleKey: "office.supplies",
        requiredPermissions: [{ resourceKey: permissionResources.officeSupplies, action: permissionActions.view }] },
  masterData: { label: "基础资料", description: "维护制单使用的客户、出口商、商品、港口和单位", keywords: "主数据维护", to: "/master-data", icon: Database,
        isActive: (path) => path.startsWith("/master-data") && !isHsKnowledgeRoute(path), workspace: "document", moduleKey: "document.master-data" },
  reports: { label: "报表模板管理", description: "选择默认模板，维护模板文件、名称和版式", to: "/reports/templates/manage", icon: ScrollText,
        isActive: (path) => path.startsWith("/reports"), moduleKey: "document.reports",
        requiredPermissions: [{ resourceKey: permissionResources.reportTemplates, action: permissionActions.view }] },
  excel: { label: "Excel 模板与托单", description: "导出导入模板、空白托单和 Excel 转托单", keywords: "Excel 工具", to: "/tools/excel", icon: FileSpreadsheet,
        isActive: (path) => path.startsWith("/tools/excel"), workspace: "document", moduleKey: "document.excel" },
  ocr: { label: "文字识别", description: "从扫描件和图片中提取文字", keywords: "智能 OCR", to: "/tools/ocr", icon: ScanText,
        isActive: (path) => path.startsWith("/tools/ocr"), workspace: "document", moduleKey: "document.ocr" },
  packing: { label: "装柜模拟", description: "配置货物与柜型，查看装载方案和空间利用率", keywords: "装箱模拟", to: "/tools/container-packing", icon: PackageCheck,
        isActive: (path) => path.startsWith("/tools/container-packing"), workspace: "document", moduleKey: "document.container-packing" },
  exchange: { label: "今日汇率", description: "查看常用币种汇率与业务换算口径", to: "/tools/exchange-rates", icon: CircleDollarSign,
        isActive: (path) => path.startsWith("/tools/exchange-rates"), moduleKey: "common.exchange-rates" },
  mail: { label: "邮件中心", description: "写邮件、查询投递结果和维护业务模板", to: "/tools/email", icon: Mail,
        isActive: (path) => path.startsWith("/tools/email") || path.startsWith("/crm/email-templates"), showSectionNav: true, children: [
      { label: "邮件发送", description: "发送业务邮件和附件，查询投递记录", to: "/tools/email", icon: Mail,
        isActive: (path) => path.startsWith("/tools/email"), moduleKey: "common.email", permissionMatch: "any",
        requiredPermissions: [
          { resourceKey: permissionResources.emailDelivery, action: permissionActions.send },
          { resourceKey: permissionResources.emailDelivery, action: permissionActions.viewDelivery },
        ], searchItems: [
          { label: "写邮件", description: "填写邮件内容、选择附件并发送", to: "/tools/email?view=compose", search: "view=compose", icon: Mail,
            isActive: (path) => path.startsWith("/tools/email"), requiredPermissions: [{ resourceKey: permissionResources.emailDelivery, action: permissionActions.send }] },
          { label: "投递记录", description: "按收件人、主题和状态查询邮件投递历史", to: "/tools/email?view=deliveries", search: "view=deliveries", icon: Mail,
            isActive: (path) => path.startsWith("/tools/email"), requiredPermissions: [{ resourceKey: permissionResources.emailDelivery, action: permissionActions.viewDelivery }] },
        ] },
      { label: "邮件模板", description: "维护可重复使用的业务邮件内容", to: "/crm/email-templates", icon: Mail,
        isActive: (path) => path.startsWith("/crm/email-templates"), workspace: "sales", moduleKey: "sales.email-templates",
        requiredPermissions: [{ resourceKey: permissionResources.emailTemplates, action: permissionActions.view }] },
      ] },
  settings: { label: "系统设置", description: "设置运行环境、邮件与业务参数", to: "/settings", icon: Settings,
        isActive: (path) => path.startsWith("/settings"), requiresAdmin: true,
        searchItems: settingsFeatureLinks.filter(item => item.to.startsWith("/settings")).map((item) => ({ ...item, icon: Settings, isActive: (path: string) => path.startsWith("/settings") })) },
  accounts: { label: "账号与权限", description: "管理登录账号、权限方案和数据范围", to: "/system/access-control", icon: UsersRound,
        isActive: isAccessControlRoute, requiresAdmin: true, requiresSystemAdministration: true, searchItems: [
          { label: "权限方案与模块权限", description: "系统管理 / 账号与权限 / 权限方案", keywords: "资源 动作 数据范围 授权", to: "/system/access-control?view=templates", search: "view=templates", icon: ShieldCheck, isActive: isAccessControlRoute },
        ] },
  workflows: { label: "流程管理", description: "设计与发布审批流程，设置代理、办理分工和工作日历", keywords: "审批规则与代理 图形编排 流程版本 时限", to: "/office/approval-settings", icon: ShieldCheck,
        isActive: (path) => path === "/office/approval-settings", workspace: "office", unitManagement: ["workflows"] },
  audits: { label: "审计日志", description: "查阅和导出关键业务操作记录", to: "/audit-logs", icon: ShieldCheck,
        isActive: isAuditLogRoute, requiresAdmin: true, requiresSystemAdministration: true },
  about: { label: "关于与支持", description: "查看产品信息、授权注册和软件更新", to: "/system/about", icon: Info,
        isActive: (path) => path.startsWith("/system/about") || isLicenseRoute(path) || path.startsWith("/system/update"), showSectionNav: true, children: [
      { label: "关于系统", description: "查看产品版本、许可与技术支持信息", to: "/system/about", icon: Info,
        isActive: (path) => path.startsWith("/system/about"), moduleKey: "system.about" },
      { label: "软件更新", description: "检查版本、查看更新说明并安装更新", to: "/system/update", icon: RefreshCw,
        isActive: (path) => path.startsWith("/system/update"), requiresAdmin: true, desktopOnly: true },
      { label: "授权注册", description: "查看试用状态，办理软件授权", to: "/system/license", icon: KeyRound,
        isActive: isLicenseRoute, requiresAdmin: true },
      ] },
  backup: { label: "备份与恢复", description: "管理备份位置、恢复点与整机迁移", to: "/system/backup", icon: Archive, requiresAdmin: true, moduleKey: "system.about", requiredPermissions: [{ resourceKey: "system.backup", action: "manage" }], excludedEditions: ["SingleWindow"], isActive: path => path.startsWith("/system/backup"), searchItems: settingsFeatureLinks.filter(item => item.to.startsWith("/system/backup")).map(item => ({...item, icon: Archive, isActive: (path: string) => path.startsWith("/system/backup")})) },
  maintenance: { label: "系统维护", description: "检查运行状态，管理日志、数据归属和诊断", to: "/system/maintenance", icon: Wrench, requiresAdmin: true, excludedEditions: ["SingleWindow"], isActive: path => path.startsWith("/system/maintenance"), searchItems: settingsFeatureLinks.filter(item => item.to.startsWith("/system/maintenance")).map(item => ({...item, icon: Wrench, isActive: (path: string) => path.startsWith("/system/maintenance")})) },
} satisfies Record<string, WorkspaceNavItem>;

export const workspaceNavGroups: WorkspaceNavGroupConfig[] = [
  { key: "workspace", label: "工作台", shortLabel: "工作台", icon: LayoutDashboard, items: [
    {label:"我的工作台",description:"",to:"/workbench",icon:CalendarDays,isActive:path=>path==="/workbench"||path==="/worklist",showSectionNav:true,children:[navigationEntries.personal,navigationEntries.worklist]},
    navigationEntries.information, navigationEntries.messages, navigationEntries.overview] },
  { key: "documents", label: "单证与申报", shortLabel: "单证", icon: FileText, items: [navigationEntries.invoices, navigationEntries.payments, navigationEntries.invoiceQuery, navigationEntries.attachments, navigationEntries.singleWindow, navigationEntries.hsKnowledge] },
  { key: "customers", label: "客户与供应商", shortLabel: "客户", icon: ContactRound, items: [navigationEntries.customers, navigationEntries.opportunities, navigationEntries.suppliers] },
  { key: "personnel", label: "行政与人事", shortLabel: "人事", icon: UsersRound, items: [navigationEntries.approvals, navigationEntries.meetingRooms, navigationEntries.supplies, navigationEntries.directory, navigationEntries.people, navigationEntries.organization] },
  { key: "resources", label: "资料与工具", shortLabel: "工具", icon: Database, items: [navigationEntries.masterData,
    {label:"模板与输出",description:"",to:"/reports/templates/manage",icon:ScrollText,isActive:path=>path.startsWith("/reports")||path.startsWith("/tools/excel"),showSectionNav:true,children:[navigationEntries.reports,navigationEntries.excel]},
    navigationEntries.jobs, navigationEntries.mail, navigationEntries.exchange, navigationEntries.ocr, navigationEntries.packing] },
  { key: "system", label: "系统管理", shortLabel: "设置", icon: Settings, items: [navigationEntries.settings, navigationEntries.backup, navigationEntries.maintenance, navigationEntries.accounts, navigationEntries.workflows, navigationEntries.audits, navigationEntries.about] },
];

function oaNavigation(kind: OaKind): WorkspaceNavItem {
  const module = oaModules[kind];
  const to = `/office/requests/${kind}`;
  return { label: module.name, description: module.description, to, icon: ClipboardList,
    isActive: (path) => path === to, workspace: "office", moduleKey: module.resource,
    requiredPermissions: [{ resourceKey: module.resource, action: "view" }] };
}

export function isDashboardRoute(pathname: string) { return pathname.startsWith("/dashboard"); }
export function isLicenseRoute(pathname: string) { return pathname.startsWith("/system/license"); }
export function isAuditLogRoute(pathname: string) { return pathname.startsWith("/audit-logs"); }
export function isAccessControlRoute(pathname: string) { return pathname.startsWith("/system/access-control"); }
function isBusinessAttachmentRoute(pathname: string) { return pathname.startsWith("/business-attachments") || /^\/invoices\/\d+\/attachments$/.test(pathname); }
function isHsKnowledgeRoute(pathname: string) { return pathname.startsWith("/master-data/hs-knowledge") || pathname.startsWith("/master-data/hs-codes"); }
