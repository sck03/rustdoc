export const queryKeys = {
  dashboard: () => ["dashboard"] as const,
  crmDashboard: () => ["crm", "dashboard"] as const,
  worklistRoot: () => ["worklist"] as const,
  crmCustomers: (keyword: string, status: string, pageNumber: number, pageSize: number) =>
    ["crm-customers", { keyword, status, pageNumber, pageSize }] as const,
  crmCustomersRoot: () => ["crm-customers"] as const,
  backups: () => ["backups"] as const,
  fileStorage: () => ["file-storage"] as const,
  fileStoragePolicy: () => ["file-storage-policy"] as const,
  recoveryArchives: () => ["recovery-archives"] as const,
  recoveryRepository: () => ["recovery-repository-maintenance"] as const,
  portableRecoveryExports: () => ["portable-recovery-exports"] as const,
  backupPlan: () => ["scheduled-recovery-plan"] as const,
  auditLogs: (
    pageNumber: number,
    pageSize: number,
    filters: {
      invoiceKeyword: string;
      entityName: string;
      action: string;
      userId: string;
      keyword: string;
      startTime: string;
      endTime: string;
    },
  ) => ["audit-logs", { pageNumber, pageSize, filters }] as const,
  auditLogsRoot: () => ["audit-logs"] as const,
  invoice: (invoiceId: number) => ["invoice", invoiceId] as const,
  invoiceStatusHistory: (invoiceId: number) => ["invoice", invoiceId, "status-history"] as const,
  invoiceParties: () => ["master-data", "invoice-parties"] as const,
  invoices: (pageNumber: number, pageSize: number, keyword: string) => ["invoices", { pageNumber, pageSize, keyword }] as const,
  invoicesRoot: () => ["invoices"] as const,
  queryInvoices: (
    pageNumber: number,
    pageSize: number,
    filters: {
      startDate: string;
      endDate: string;
      customerId: string;
      exporterId: string;
      keyword: string;
      invoiceType: string;
      transportMode: string;
    },
  ) => ["query", "invoices", { pageNumber, pageSize, filters }] as const,
  queryInvoicesRoot: () => ["query", "invoices"] as const,
  jobs: (pageNumber: number, pageSize: number, keyword: string, status: string) =>
    ["jobs", { pageNumber, pageSize, keyword, status }] as const,
  jobsRoot: () => ["jobs"] as const,
  job: (id: string) => ["jobs", "detail", id] as const,
  containerPackingProjects: () => ["tools", "container-packing", "projects"] as const,
  containerPackingContainerTypes: () => ["tools", "container-packing", "container-types"] as const,
  customOptions: (optionType: string) => ["custom-options", optionType] as const,
  customOptionsGroup: (group: string) => ["custom-options", "group", group] as const,
  customOptionsRoot: () => ["custom-options"] as const,
  health: () => ["system", "health"] as const,
  licenseStatus: () => ["system", "license"] as const,
  emailStatus: () => ["tools", "email", "status"] as const,
  exchangeRatesRoot: () => ["tools", "exchange-rates"] as const,
  exchangeRates: (configuration: string | undefined) => ["tools", "exchange-rates", configuration] as const,
  emailDeliveries: () => ["tools", "email", "deliveries"] as const,
  excelToolBookingInvoices: (pageSize: number) => ["tools", "excel", "booking-invoices", { pageSize }] as const,
  disasterRecoveryStatus: () => ["backups", "disaster-recovery", "status"] as const,
  postgreSqlMaintenanceBackups: () => ["postgresql-maintenance", "backups"] as const,
  serverMigrationStatus: () => ["server-migration", "status"] as const,
  sharedDatabaseOwnership: () => ["shared-database", "ownership"] as const,
  masterDataList: (entityKey: string, pageNumber: number, pageSize: number, keyword: string) =>
    ["master-data", entityKey, "list", { pageNumber, pageSize, keyword }] as const,
  masterDataRecord: (entityKey: string, recordKey: string) => ["master-data", entityKey, "record", recordKey] as const,
  masterDataRoot: (entityKey: string) => ["master-data", entityKey] as const,
  payment: (paymentId: number) => ["payment", paymentId] as const,
  payments: (pageNumber: number, pageSize: number, keyword: string) => ["payments", { pageNumber, pageSize, keyword }] as const,
  paymentsRoot: () => ["payments"] as const,
  reportTemplates: (reportType: string) => ["reports", "templates", reportType] as const,
  userReportTemplates: (reportType: string) => ["reports", "user-templates", reportType] as const,
  userReportTemplateContent: (reportType: string, id: number) => ["reports", "user-templates", reportType, "content", id] as const,
  userReportTemplateVersions: (id: number) => ["reports", "user-templates", id, "versions"] as const,
  reportTemplateContent: (reportType: string, templatePath: string) =>
    ["reports", "templates", reportType, "content", templatePath] as const,
  reportTemplateFields: (reportType: string) => ["reports", "templates", reportType, "fields"] as const,
  reportTemplatePreviewSourcesRoot: () => ["reports", "templates", "preview-sources"] as const,
  settings: () => ["settings"] as const,
  users: () => ["users"] as const,
  organizationDirectory: () => ["organization-directory"] as const,
  permissionTemplates: () => ["permission-templates"] as const,
  unitMembers: () => ["unit-members"] as const,
  unitAccess: () => ["unit-access"] as const,
  unitSchemes: () => ["unit-schemes"] as const,
  unitWorkflowTasks: () => ["unit-workflow-tasks"] as const,
  unitWorkflowSummary: () => ["unit-workflow-summary"] as const,
  singleWindowAgentConsignmentDocument: (invoiceId: number) => ["single-window", "acd", invoiceId, "document"] as const,
  singleWindowAgentConsignmentExportReview: (invoiceId: number) =>
    ["single-window", "acd", invoiceId, "export-review"] as const,
  singleWindowClientProfiles: () => ["single-window", "client-profiles"] as const,
  singleWindowCustomsCooDocument: (invoiceId: number) => ["single-window", "coo", invoiceId, "document"] as const,
  singleWindowCustomsCooEditorOptions: () => ["single-window", "coo", "editor-options"] as const,
  singleWindowCustomsCooExportReview: (invoiceId: number) => ["single-window", "coo", invoiceId, "export-review"] as const,
  singleWindowCustomsCooIssuingAuthorities: () => ["single-window", "coo", "issuing-authorities"] as const,
  singleWindowCustomsCooProducerProfiles: (keyword: string) =>
    ["single-window", "coo", "producer-profiles", { keyword }] as const,
  singleWindowCustomsCooProducerProfilesRoot: () => ["single-window", "coo", "producer-profiles"] as const,
  singleWindowOperationCenter: (
    pageNumber: number,
    pageSize: number,
    keyword: string,
    businessType: string,
    status: string,
  ) => ["single-window", "operation-center", { pageNumber, pageSize, keyword, businessType, status }] as const,
  singleWindowOperationCenterDetail: (batchId: number) => ["single-window", "operation-center", batchId] as const,
  singleWindowReferenceCatalog: () => ["single-window", "reference-catalog"] as const,
  singleWindowOperationCenterRoot: () => ["single-window", "operation-center"] as const,
};

export const crmCustomerViews = [queryKeys.crmCustomersRoot(), ["crm-customer-options"],
  queryKeys.crmDashboard(), queryKeys.worklistRoot()] as const;

export const identityQueryRoots = [queryKeys.users(), queryKeys.organizationDirectory(), ["organization-managers"],
  queryKeys.permissionTemplates(), queryKeys.unitMembers(), queryKeys.unitAccess(), queryKeys.unitSchemes(),
  queryKeys.unitWorkflowTasks(), queryKeys.unitWorkflowSummary(), ["personnel-foundation"], ["permission-versions"], ["permission-version-definition"], ["permission-targets"]] as const;

export function officeResourceQueryRoots(kind: "rooms" | "supplies") {
  return [
    ["office", kind], ["office", "resource-request", kind], ["office", "history", kind],
    kind === "rooms" ? ["office", "availability"] : ["office", "history", "stock"],
    ["office", "oa", "hub"], ["office", "communication"], ["office", "approval-document"],
    ["office", "people", "clearance"], queryKeys.unitWorkflowTasks(), queryKeys.unitWorkflowSummary(),
  ] as const;
}

export function officeWorkflowQueryRoots(kind: string) {
  if (kind === "room" || kind === "bookings") return officeResourceQueryRoots("rooms");
  if (kind === "supply" || kind === "supply-requests") return officeResourceQueryRoots("supplies");
  const requestKind = kind.replace(/^oa-/, "");
  return [["office", "oa", requestKind], ["office", "oa", "hub"], ["office", "communication"],
    ["office", "people", "clearance"], queryKeys.unitWorkflowTasks(), queryKeys.unitWorkflowSummary(),
    ...(requestKind === "personnel" ? [["office", "people"], ...identityQueryRoots] : [])];
}
