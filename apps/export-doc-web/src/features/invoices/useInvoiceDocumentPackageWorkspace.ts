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
import { documentOutputLimits } from "../../api/generated/documentOutput.ts";
import { useDocumentEmailDraft } from "./useDocumentEmailDraft.ts";
import {
  buildBatchExportConfigDraft,
  buildDocumentPackageDefaultFileName,
  buildPackageTemplateViewsFromItems,
  fileNameFromPath,
} from "./invoiceReportPreviewModel.ts";

type PackageTemplateState = { selected: boolean; withSeal: boolean };
type Feedback = {
  clear(): void;
  showError(message: string): void;
  showJob(message: string, jobId: string): void;
  showStatus(message: string): void;
};
type Options = {
  businessDate: string;
  customerId: number;
  rowVersion: string;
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
  const emailDraft = useDocumentEmailDraft({ ...options, settings: settingsResponse?.settings });
  const { toAddress: emailToAddress, subject: emailSubject, body: emailBody } = emailDraft;
  const [emailIncludeMergedPdf, setEmailIncludeMergedPdf] = useState(false);

  const configDefaults = useMemo(
    () => buildBatchExportConfigDraft(settingsResponse?.settings, templates),
    [settingsResponse?.settings, templates],
  );
  const packageTemplates = useMemo(
    () => buildPackageTemplateViewsFromItems(templates, configDefaults.items),
    [configDefaults.items, templates],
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
  const defaultFileName = buildDocumentPackageDefaultFileName(configDefaults, invoiceNo, customerName, options.businessDate);

  const emailAttachmentCount = selectedItems.length + Number(emailIncludeMergedPdf);
  const emailValidationMessage = emailDraft.needsRecipientConfirmation
    ? "客户或默认邮箱已变化，请核对并确认收件人。"
    : emailAttachmentCount > documentOutputLimits.maxEmailAttachments
      ? `邮件最多 ${documentOutputLimits.maxEmailAttachments} 个附件，当前 ${emailAttachmentCount} 个；请减少模板或取消合并 PDF。`
      : !options.rowVersion ? "请保存并刷新发票后发送邮件。" : null;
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
      if (!options.exportAllowed || !selectedItems.length || selectedItems.length > documentOutputLimits.maxTemplates) return null;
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
      if (!options.emailAllowed || !selectedItems.length || emailValidationMessage) return null;
      return client.startInvoiceDocumentEmailJob({
      invoiceId,
      "Idempotency-Key": deliveryAttempt.current.id,
      body: {
        items: selectedItems,
        includeMergedPdf: emailIncludeMergedPdf,
        rowVersion: options.rowVersion,
        ...emailDraft.request,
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
    emailValidationMessage,
    needsRecipientConfirmation: emailDraft.needsRecipientConfirmation,
    confirmEmailRecipient: emailDraft.confirmRecipient,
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
      emailDraft.changeRecipient(value);
      feedback.clear();
    },
    changeEmailSubject(value: string) {
      emailDraft.changeSubject(value);
      feedback.clear();
    },
    changeEmailBody(value: string) {
      emailDraft.changeBody(value);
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
