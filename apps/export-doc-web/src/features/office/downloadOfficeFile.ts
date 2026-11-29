import type { ApiRequestInit, ExportDocManagerApiClient, OfficeDownloadTicketRequest } from "../../api/index.ts";
import { isDesktopBridgeAvailable, selectSaveFilePath } from "../../desktop/desktopBridge.ts";
import { startDownloadFromTicket } from "../../ui/downloadJobResult.ts";

export async function downloadOfficeFile(client: ExportDocManagerApiClient, source: OfficeDownloadTicketRequest, fileName: string, init?: ApiRequestInit) {
  if (isDesktopBridgeAvailable()) {
    const destinationPath = await selectSaveFilePath(fileName);
    init?.signal?.throwIfAborted();
    if (!destinationPath) return;
    await client.saveOfficeFileToPath({ body: { source, destinationPath } }, init);
    return;
  }
  const ticket = await client.createOfficeDownloadTicket({ body: source }, init);
  init?.signal?.throwIfAborted();
  startDownloadFromTicket(client, ticket, fileName);
}
