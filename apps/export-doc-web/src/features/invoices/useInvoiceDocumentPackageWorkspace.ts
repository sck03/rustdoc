import { useEffect, useMemo, useRef, useState } from "react";
import type {
  ApiReportTemplateDto,
  ApiSettingsResponse,
  ExportDocManagerApiClient,
} from "../../api/index.ts";
import { queryKeys } from "../../api/queryKeys.ts";
import { selectDirectory, selectSaveZipPath } from "../../desktop/desktopBridge.ts";
import { useJobAutoDownload } from "../jobs/useJobAutoDownload.ts";
import { readApiError } from "../../ui/formUtils.ts";
import { useTransientPreview } from "../../ui/useTransientPreview.ts";
import { useScopedMutation } from "../../ui/useScopedMutation.ts";
import { createRequestKey } from "../../ui/createRequestKey.ts";
import {
  buildBatchExportConfigDraft,
  buildDocumentEmailBody,
  buildDocumentEmailSubject,
  buildDocumentPackageDefaultFileName,
  buildPackageTemplateViewsFromItems,
  fileNameFromPath,
  formatDateForBatchExport,
} from "./invoiceReportPreviewModel.ts";

type PackageTemplateState = { selected: boolean; withSeal: boolean };
type Feedback = {
  clear(): void;
  showError(message: string): void;
  showJob(message: string, jobId: string): void;
  showStatus(message: string): void;
};
type Options = {
  client: ExportDocManagerApiClient;
  invoiceId: number;
  sourceRevision?: unknown;
  catalogRevision?: number;
  previewAllowed: boolean;
  exportAllowed: boolean;
  emailAllowed: boolean;
  invoiceNo?: string;
  customerName?: string;
  defaultToAddress?: string;
  templates: ApiReportTemplateDto[];
  settingsResponse?: ApiSettingsResponse;
  desktopAvailable: boolean;
  defaultExportDirectory: string;
  feedback: Feedback;
  onPreviewGenerated(): void;
};

export function useInvoiceDocumentPackageWorkspace(options: Options) {
  const {
    client,
    invoiceId,
    invoiceNo,
    customerName,
    defaultToAddress,
    templates,
    settingsResponse,
    desktopAvailable,
    defaultExportDirectory,
    feedback,
    onPreviewGenerated,
  } = options;
  const [destinationPath, setDestinationPath] = useState("");
  const [createZip, setCreateZip] = useState(true);
  const [createZipTouched, setCreateZipTouched] = useState(false);
  const [includeMergedPdf, setIncludeMergedPdf] = useState(true);
  const [mergePdfTouched, setMergePdfTouched] = useState(false);
  const [templateState, setTemplateState] = useState<Record<string, PackageTemplateState>>({});
  const [emailToAddress, setEmailToAddress] = useState(defaultToAddress ?? "");
  const [emailSubject, setEmailSubject] = useState("");
  const [emailSubjectTouched, setEmailSubjectTouched] = useState(false);
  const [emailBody, setEmailBody] = useState("");
  const [emailBodyTouched, setEmailBodyTouched] = useState(false);
  const [emailIncludeMergedPdf, setEmailIncludeMergedPdf] = useState(false);

  const configDefaults = useMemo(
    () => buildBatchExportConfigDraft(settingsResponse?.settings, templates),
    [settingsResponse?.settings, templates],
  );
  const packageTemplates = useMemo(
    () => buildPackageTemplateViewsFromItems(templates, configDefaults.items),
    [configDefaults.items, templates],
  );
  const documentEmailDate = useMemo(() => formatDateForBatchExport(new Date()), [invoiceId]);
  const defaultEmailSubject = useMemo(
    () => buildDocumentEmailSubject(settingsResponse?.settings, invoiceNo, customerName, documentEmailDate),
    [customerName, documentEmailDate, invoiceNo, settingsResponse?.settings],
  );
  const defaultEmailBody = useMemo(
    () => buildDocumentEmailBody(settingsResponse?.settings, invoiceNo, customerName, documentEmailDate),
    [customerName, documentEmailDate, invoiceNo, settingsResponse?.settings],
  );

  useEffect(() => {
    setTemplateState((current) => {
      const next: Record<string, PackageTemplateState> = {};
      for (const entry of packageTemplates) {
        next[entry.template.templatePath] = current[entry.template.templatePath] ?? {
          selected: entry.initiallySelected,
          withSeal: entry.withSealDefault,
        };
      }
      return next;
    });
  }, [packageTemplates]);

  useEffect(() => {
    const nextAddress = defaultToAddress?.trim() ?? "";
    if (nextAddress) setEmailToAddress((current) => current || nextAddress);
  }, [defaultToAddress]);
  useEffect(() => {
    if (!emailSubjectTouched) setEmailSubject(defaultEmailSubject);
  }, [defaultEmailSubject, emailSubjectTouched]);
  useEffect(() => {
    if (!emailBodyTouched) setEmailBody(defaultEmailBody);
  }, [defaultEmailBody, emailBodyTouched]);
  useEffect(() => {
    if (!mergePdfTouched) setIncludeMergedPdf(configDefaults.mergePdf);
  }, [configDefaults.mergePdf, mergePdfTouched]);
  useEffect(() => {
    if (!createZipTouched) setCreateZip(configDefaults.zipAfterExport);
  }, [configDefaults.zipAfterExport, createZipTouched]);

  const selectedTemplates = packageTemplates
    .filter((entry) => templateState[entry.template.templatePath]?.selected)
    .map((entry) => ({
      displayName: entry.displayName,
      templatePath: entry.template.templatePath,
      withSealDefault: entry.withSealDefault,
    }));
  const selectedItems = selectedTemplates.map((template) => ({
    name: template.displayName || fileNameFromPath(template.templatePath),
    reportType: "ExportDocument",
    templatePath: template.templatePath,
    withSeal: templateState[template.templatePath]?.withSeal ?? template.withSealDefault,
  }));
  const defaultFileName = buildDocumentPackageDefaultFileName(configDefaults, invoiceNo, customerName, invoiceId);

  const selectionKey = JSON.stringify(selectedItems);
  const previewScope = useMemo(() => ({}), [client, invoiceId, options.sourceRevision,
    options.catalogRevision, options.previewAllowed, selectionKey, templates]);
  const packagePreview = useTransientPreview(previewScope, (signal) =>
    client.previewInvoiceDocumentPackageHtml({ invoiceId, body: { items: selectedItems } }, { signal }),
    (error) => feedback.showError(readApiError(error)), () => {
      onPreviewGenerated();
      feedback.clear();
    });
  const exportScope = useMemo(() => ({}), [previewScope, options.exportAllowed, createZip, includeMergedPdf, desktopAvailable]);
  const autoDownload = useJobAutoDownload(client, options.exportAllowed && !desktopAvailable, feedback.showError, { scope: exportScope });
  const packageMutation = useScopedMutation(`invoice-package:${invoiceId}`, exportScope, {
    mutationFn: async (mode: "pick" | "generate", signal, { checkCurrent }) => {
      if (!options.exportAllowed || !selectedItems.length || selectedItems.length > 20) return null;
      feedback.clear();
      if (mode === "pick") {
        const selected = createZip
          ? await selectSaveZipPath(defaultFileName, defaultExportDirectory)
          : await selectDirectory(defaultExportDirectory);
        checkCurrent();
        if (selected) setDestinationPath(selected);
        return null;
      }
      const job = desktopAvailable
        ? await client.startInvoiceDocumentPackageSaveToPathJob({
            invoiceId,
            body: { items: selectedItems, includeMergedPdf, createZip, destinationPath: destinationPath.trim() },
          }, { signal })
        : await client.startInvoiceDocumentPackageDownloadJob({
            invoiceId,
            body: { items: selectedItems, includeMergedPdf, createZip: true, destinationPath: "" },
          }, { signal });
      checkCurrent();
      if (!desktopAvailable) {
        const downloadName = defaultFileName.toLowerCase().endsWith(".zip") ? defaultFileName : `${defaultFileName}.zip`;
        autoDownload(job, downloadName);
      }
      return job;
    },
    onSuccess: (job) => {
      if (!job) return;
      feedback.showJob(
        desktopAvailable
          ? `已创建${createZip ? "单据包 ZIP" : "单据文件夹导出"}任务：${job.jobId}`
          : `已创建单据包任务：${job.jobId}，完成后将自动下载。`,
        job.jobId,
      );
    },
    refreshKeys: job => job ? [queryKeys.jobsRoot()] : [],
    onError: (error) => feedback.showError(readApiError(error)),
  });
  const emailScope = useMemo(() => ({}), [client, invoiceId, options.sourceRevision, selectionKey,
    options.emailAllowed, options.catalogRevision, templates, emailIncludeMergedPdf, emailToAddress, emailSubject, emailBody]);
  const deliveryAttempt = useRef({ scope: emailScope, id: createRequestKey() });
  if (deliveryAttempt.current.scope !== emailScope) deliveryAttempt.current = { scope: emailScope, id: createRequestKey() };
  const emailMutation = useScopedMutation(`invoice-email:${invoiceId}`, emailScope, {
    mutationFn: async (_: void, signal) => {
      if (!options.emailAllowed || !selectedItems.length || selectedItems.length > 20) return null;
      return client.startInvoiceDocumentEmailJob({
      invoiceId,
      "Idempotency-Key": deliveryAttempt.current.id,
      body: {
        items: selectedItems,
        includeMergedPdf: emailIncludeMergedPdf,
        toAddress: emailToAddress.trim(),
        subject: emailSubject.trim(),
        body: emailBody,
      },
    }, { signal });
    },
    onSuccess: (job) => {
      if (!job) return;
      deliveryAttempt.current.id = createRequestKey();
      feedback.showJob(`已创建单据邮件任务：${job.jobId}`, job.jobId);
    },
    refreshKeys: job => job ? [queryKeys.jobsRoot()] : [],
    onError: (error) => feedback.showError(readApiError(error)),
  });
  function clearGeneratedOutput() {
    packagePreview.clear();
    feedback.clear();
  }
  return {
    preview: packagePreview.preview,
    destinationPath,
    createZip,
    includeMergedPdf,
    templateState,
    packageTemplates,
    selectedTemplates,
    defaultFileName,
    emailToAddress,
    emailSubject,
    emailBody,
    emailIncludeMergedPdf,
    isPending: packagePreview.isPending || packageMutation.isPending || emailMutation.isPending,
    clearPreview: packagePreview.clear,
    changeTemplateSelected(templatePath: string, selected: boolean) {
      setTemplateState((current) => ({
        ...current,
        [templatePath]: { selected, withSeal: current[templatePath]?.withSeal ?? true },
      }));
      clearGeneratedOutput();
    },
    changeTemplateSeal(templatePath: string, withSeal: boolean) {
      setTemplateState((current) => ({
        ...current,
        [templatePath]: { selected: current[templatePath]?.selected ?? true, withSeal },
      }));
      clearGeneratedOutput();
    },
    previewPackage: () => { if (options.previewAllowed) void packagePreview.generate(); },
    generatePackage: () => packageMutation.mutate("generate"),
    pickDestination: () => packageMutation.mutateAsync("pick"),
    changeDestination(value: string) {
      setDestinationPath(value);
      clearGeneratedOutput();
    },
    changeCreateZip(value: boolean) {
      setCreateZip(value);
      setCreateZipTouched(true);
      setDestinationPath("");
      clearGeneratedOutput();
    },
    changeIncludeMergedPdf(value: boolean) {
      setIncludeMergedPdf(value);
      setMergePdfTouched(true);
      clearGeneratedOutput();
    },
    changeEmailToAddress(value: string) {
      setEmailToAddress(value);
      feedback.clear();
    },
    changeEmailSubject(value: string) {
      setEmailSubject(value);
      setEmailSubjectTouched(true);
      feedback.clear();
    },
    changeEmailBody(value: string) {
      setEmailBody(value);
      setEmailBodyTouched(true);
      feedback.clear();
    },
    changeEmailIncludeMergedPdf(value: boolean) {
      setEmailIncludeMergedPdf(value);
      feedback.clear();
    },
    sendEmail: () => emailMutation.mutate(),
  };
}

export type InvoiceDocumentPackageWorkspace = ReturnType<typeof useInvoiceDocumentPackageWorkspace>;
