import type { ApiInvoiceReportZipRequest, ExportDocManagerApiClient } from "../../api/index.ts";

export async function createInvoiceReportExport(client: ExportDocManagerApiClient, body: ApiInvoiceReportZipRequest, desktop: boolean, signal: AbortSignal) {
  const job = desktop ? await client.startInvoiceReportPdfZipSaveToPathJob({ body }, { signal })
    : await client.startInvoiceReportPdfZipDownloadJob({ body }, { signal });
  return job;
}
