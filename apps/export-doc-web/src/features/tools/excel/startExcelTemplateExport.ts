import type { ExportDocManagerApiClient } from "../../../api/index.ts";
import { isDesktopBridgeAvailable, selectSaveExcelPath } from "../../../desktop/desktopBridge.ts";

export async function startExcelTemplateExport(client: ExportDocManagerApiClient, kind: "invoice" | "coo",
  { signal, checkCurrent }: { signal: AbortSignal; checkCurrent: () => void }, defaultDirectory?: string) {
  const fileName = kind === "coo" ? "单一窗口产地证导入模板.xlsx" : "invoice-import-template.xlsx";
  const desktop = isDesktopBridgeAvailable();
  const path = desktop ? await selectSaveExcelPath(fileName, defaultDirectory) : undefined;
  checkCurrent();
  if (desktop && !path) return null;
  const request = { body: { destinationPath: path! } }, init = { signal };
  const job = kind === "coo"
    ? path ? await client.startSingleWindowExcelTemplateSaveToPathJob(request, init) : await client.startSingleWindowExcelTemplateDownloadJob(init)
    : path ? await client.startExcelTemplateSaveToPathJob(request, init) : await client.startExcelTemplateDownloadJob(init);
  checkCurrent();
  return { job, fileName, desktop };
}
