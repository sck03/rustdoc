import { Navigate, Route } from "react-router";
import { isDesktopBridgeAvailable } from "../../desktop/desktopBridge.ts";
import { officeRoutes } from "../../features/office/officeRoutes.tsx";
import { hasPermission } from "../PermissionAccessContext.tsx";
import { permissionActions, permissionResources, resolveReportTemplateAccess } from "../permissionCatalog.ts";
import { lazyNamed } from "./lazyNamed.ts";
import { NoModuleAccessPage } from "./routePages.tsx";
import type { WorkspaceRouteContext } from "./types.ts";

const DashboardPage = lazyNamed(() => import("../../features/dashboard/DashboardPage.tsx"), "DashboardPage");
const PersonalPage = lazyNamed(() => import("../../features/personal/PersonalPage.tsx"), "PersonalPage");
const PersonalReminder = lazyNamed(() => import("../../features/personal/PersonalReminder.tsx"), "PersonalReminder");
const InformationPage = lazyNamed(() => import("../../features/information/InformationPage.tsx"), "InformationPage");
const OrganizationDirectoryPage = lazyNamed(() => import("../../features/organization/OrganizationDirectoryPage.tsx"), "OrganizationDirectoryPage");
const CustomerFollowUpPage = lazyNamed(() => import("../../features/crm/CustomerFollowUpPage.tsx"), "CustomerFollowUpPage");
const SalesDashboardPage = lazyNamed(() => import("../../features/crm/SalesDashboardPage.tsx"), "SalesDashboardPage");
const SupplierDirectoryPage = lazyNamed(() => import("../../features/suppliers/SupplierDirectoryPage.tsx"), "SupplierDirectoryPage");
const EmailTemplatePage = lazyNamed(() => import("../../features/email-templates/EmailTemplatePage.tsx"), "EmailTemplatePage");
const SalesOpportunityPage = lazyNamed(() => import("../../features/opportunities/SalesOpportunityPage.tsx"), "SalesOpportunityPage");
const InvoiceListPage = lazyNamed(() => import("../../features/invoices/InvoiceListPage.tsx"), "InvoiceListPage");
const InvoiceEditorPage = lazyNamed(() => import("../../features/invoices/InvoiceEditorPage.tsx"), "InvoiceEditorPage");
const QueryPage = lazyNamed(() => import("../../features/query/QueryPage.tsx"), "QueryPage");
const PaymentListPage = lazyNamed(() => import("../../features/payments/PaymentListPage.tsx"), "PaymentListPage");
const PaymentEditorPage = lazyNamed(() => import("../../features/payments/PaymentEditorPage.tsx"), "PaymentEditorPage");
const MasterDataRoute = lazyNamed(() => import("../../features/master-data/MasterDataPages.tsx"), "MasterDataRoute");
const MasterDataEditorRoute = lazyNamed(() => import("../../features/master-data/MasterDataPages.tsx"), "MasterDataEditorRoute");
const HsCodeKnowledgePage = lazyNamed(() => import("../../features/master-data/HsCodeKnowledgePage.tsx"), "HsCodeKnowledgePage");
const ReportTemplateDesignerPage = lazyNamed(() => import("../../features/reports/ReportTemplateDesignerPage.tsx"), "ReportTemplateDesignerPage");
const ReportTemplateManagementPage = lazyNamed(() => import("../../features/reports/ReportTemplateManagementPage.tsx"), "ReportTemplateManagementPage");
const JobCenterPage = lazyNamed(() => import("../../features/jobs/JobCenterPage.tsx"), "JobCenterPage");
const ExcelToolsPage = lazyNamed(() => import("../../features/tools/excel/ExcelToolsPage.tsx"), "ExcelToolsPage");
const SmartOcrPage = lazyNamed(() => import("../../features/tools/SmartOcrPage.tsx"), "SmartOcrPage");
const ContainerPackingPage = lazyNamed(() => import("../../features/tools/container-packing/ContainerPackingPage.tsx"), "ContainerPackingPage");
const ExchangeRatePage = lazyNamed(() => import("../../features/tools/ExchangeRatePage.tsx"), "ExchangeRatePage");
const EmailPage = lazyNamed(() => import("../../features/tools/EmailPage.tsx"), "EmailPage");
const AuditLogPage = lazyNamed(() => import("../../features/audit-logs/AuditLogPage.tsx"), "AuditLogPage");
const AccessControlPage = lazyNamed(() => import("../../features/access-control/AccessControlPage.tsx"), "AccessControlPage");
const BackupRecoveryPage = lazyNamed(() => import("../../features/settings/BackupRecoveryPage.tsx"), "BackupRecoveryPage");
const SystemMaintenancePage = lazyNamed(() => import("../../features/settings/SystemMaintenancePage.tsx"), "SystemMaintenancePage");
const MeetingRoomsPage = lazyNamed(() => import("../../features/office/MeetingRoomsPage.tsx"), "MeetingRoomsPage");
const OfficeSuppliesPage = lazyNamed(() => import("../../features/office/OfficeSuppliesPage.tsx"), "OfficeSuppliesPage");
const PersonnelPage = lazyNamed(() => import("../../features/office/PersonnelPage.tsx"), "PersonnelPage");
const WorklistPage = lazyNamed(() => import("../../features/worklist/WorklistPage.tsx"), "WorklistPage");
const BusinessAttachmentsPage = lazyNamed(() => import("../../features/attachments/BusinessAttachmentsPage.tsx"), "BusinessAttachmentsPage");

export function createWorkspaceRouteExtras({ client, user }: WorkspaceRouteContext) {
  return (user.capabilities.availableFeatures ?? []).includes("personal") &&
    hasPermission(user.capabilities.permissions, "common.personal", "view") &&
    <PersonalReminder client={client} user={user} />;
}

export function createBusinessWorkspaceRoutes({ activeProduct, canManageAuditLogs, client, defaultRoute, user }: WorkspaceRouteContext) {
  const permissions = user.capabilities.permissions;
  const features = user.capabilities.availableFeatures ?? [];
  const canViewSalesDashboard = hasPermission(permissions, permissionResources.salesDashboard, permissionActions.view) &&
    hasPermission(permissions, permissionResources.crmCustomers, permissionActions.view) &&
    hasPermission(permissions, permissionResources.salesOpportunities, permissionActions.view);
  const reportTemplateAccess = resolveReportTemplateAccess((action) =>
    hasPermission(permissions, permissionResources.reportTemplates, action));
  return <>
    <Route path="/workbench" element={<PersonalPage client={client} user={user} />} />
    <Route path="/information" element={<InformationPage client={client} user={user} />} />
    <Route path="/dashboard" element={user.capabilities.canUseDocumentWorkspace
      ? <DashboardPage client={client} /> : <Navigate to={defaultRoute} replace />} />
    <Route path="/crm/dashboard" element={canViewSalesDashboard
      ? <SalesDashboardPage businessTimeZone={user.businessTimeZone} client={client} /> : <Navigate to={defaultRoute} replace />} />
    <Route path="/suppliers" element={hasPermission(permissions, permissionResources.suppliers, permissionActions.view)
      ? <SupplierDirectoryPage businessDate={user.businessDate} client={client} /> : <Navigate to={defaultRoute} replace />} />
    <Route path="/crm/email-templates" element={hasPermission(permissions, permissionResources.emailTemplates, permissionActions.view)
      ? <EmailTemplatePage client={client} /> : <Navigate to={defaultRoute} replace />} />
    <Route path="/crm/opportunities" element={hasPermission(permissions, permissionResources.salesOpportunities, permissionActions.view)
      && hasPermission(permissions, permissionResources.productReference, permissionActions.view)
      ? <SalesOpportunityPage businessTimeZone={user.businessTimeZone} client={client} /> : <Navigate to={defaultRoute} replace />} />
    <Route path="/crm/follow-ups" element={hasPermission(permissions, permissionResources.crmCustomers, permissionActions.view) ||
      hasPermission(permissions, permissionResources.crmFollowUps, permissionActions.view)
      ? <CustomerFollowUpPage businessTimeZone={user.businessTimeZone} client={client} /> : <Navigate to={defaultRoute} replace />} />
    <Route path="/worklist" element={features.includes("worklist") ? <WorklistPage client={client} user={user} /> : <NoModuleAccessPage />} />
    <Route path="/business-attachments" element={features.includes("business-attachments") ? <BusinessAttachmentsPage client={client} user={user} /> : <NoModuleAccessPage />} />
    <Route path="/invoices/:invoiceId/attachments" element={features.includes("business-attachments") ? <BusinessAttachmentsPage client={client} user={user} /> : <NoModuleAccessPage />} />
    <Route path="/invoices" element={<InvoiceListPage client={client} />} />
    <Route path="/office/meeting-rooms" element={<MeetingRoomsPage client={client} user={user} />} />
    <Route path="/office/supplies" element={<OfficeSuppliesPage client={client} user={user} />} />
    {officeRoutes(client, user)}
    <Route path="/office/people" element={<PersonnelPage key="records" client={client} user={user} />} />
    <Route path="/office/people/:employeeId" element={<PersonnelPage key="records" client={client} user={user} />} />
    <Route path="/office/directory" element={<PersonnelPage key="directory" client={client} user={user} directoryOnly />} />
    <Route path="/invoices/new" element={<InvoiceEditorPage businessDate={user.businessDate} client={client} mode="new" />} />
    <Route path="/invoices/:invoiceId" element={<InvoiceEditorPage businessDate={user.businessDate} client={client} mode="edit" attachmentsEnabled={features.includes("business-attachments")} />} />
    <Route path="/query/invoices" element={<QueryPage businessDate={user.businessDate} client={client} />} />
    <Route path="/payments" element={<PaymentListPage client={client} />} />
    <Route path="/payments/new" element={<PaymentEditorPage businessDate={user.businessDate} client={client} mode="new" />} />
    <Route path="/payments/:paymentId" element={<PaymentEditorPage businessDate={user.businessDate} client={client} mode="edit" />} />
    <Route path="/master-data" element={<MasterDataRoute client={client} />} />
    <Route path="/master-data/hs-knowledge/:section" element={<HsCodeKnowledgePage businessDate={user.businessDate} businessTimeZone={user.businessTimeZone} client={client} />} />
    <Route path="/master-data/:entityKey" element={<MasterDataRoute client={client} />} />
    <Route path="/master-data/:entityKey/new" element={<MasterDataEditorRoute client={client} mode="new" />} />
    <Route path="/master-data/:entityKey/:recordKey" element={<MasterDataEditorRoute client={client} mode="edit" />} />
    <Route path="/reports/templates/manage" element={reportTemplateAccess.view ? <ReportTemplateManagementPage
      client={client} templateAccess={reportTemplateAccess} canManageSettings={user.capabilities.canManageSettings === true}
    /> : <Navigate to={defaultRoute} replace />} />
    <Route path="/reports/templates" element={reportTemplateAccess.view ? <ReportTemplateDesignerPage
      client={client} templateAccess={reportTemplateAccess} canManageSettings={user.capabilities.canManageSettings === true}
    /> : <Navigate to={defaultRoute} replace />} />
    <Route path="/jobs" element={<JobCenterPage client={client} />} />
    <Route path="/tools/excel" element={<ExcelToolsPage client={client} />} />
    <Route path="/tools/ocr" element={<SmartOcrPage client={client} />} />
    <Route path="/tools/container-packing" element={<ContainerPackingPage client={client} />} />
    <Route path="/tools/exchange-rates" element={<ExchangeRatePage client={client} canManageSettings={user.capabilities.canManageSettings === true} />} />
    <Route path="/tools/email" element={<EmailPage client={client} businessTimeZone={user.businessTimeZone} />} />
    <Route path="/audit-logs" element={<AuditLogPage key={user.businessTimeZone} client={client} businessTimeZone={user.businessTimeZone} canManageAuditLogs={canManageAuditLogs} />} />
    <Route path="/system/organization" element={<OrganizationDirectoryPage client={client} user={user} />} />
    <Route path="/system/access-control" element={<AccessControlPage client={client} canManageUsers={user.capabilities.canManageUsers === true} />} />
    <Route path="/system/backup" element={<BackupRecoveryPage client={client} canManageSettings={user.capabilities.canManageSettings === true} />} />
    <Route path="/system/maintenance" element={<SystemMaintenancePage client={client}
      canManageSettings={user.capabilities.canManageSettings === true} canManageUsers={user.capabilities.canManageUsers === true}
      canUseDocumentWorkspace={user.capabilities.canUseDocumentWorkspace === true} isDesktopRuntime={isDesktopBridgeAvailable()} productName={activeProduct.productName} />} />
  </>;
}
