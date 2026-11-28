import type { BackgroundJobSnapshot } from "../../api/index.ts";
import { useModulePermission, usePermission } from "../../app/PermissionAccessContext.tsx";
import { permissionActions, permissionResources } from "../../app/permissionCatalog.ts";

export function useJobPermissions() {
  const jobPermission = useModulePermission("document.jobs");
  const reportPermission = useModulePermission("document.reports");
  const invoicePermission = useModulePermission("document.invoices");
  const canReadReportCatalog = usePermission(permissionResources.reportCatalog, permissionActions.view).allowed;
  const canExportInvoiceZip = usePermission(permissionResources.invoiceOutput, permissionActions.exportZip).allowed;
  return {
    jobPermission,
    canReadReportCatalog,
    reportPermission,
    invoicePermission,
    canExportInvoiceZip,
    canRetryJob: (job: BackgroundJobSnapshot) => jobPermission.canOperate && job.canRetry,
  };
}
