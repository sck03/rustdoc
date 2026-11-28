import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ApiPortableRecoveryExport, ExportDocManagerApiClient } from "../../api/index.ts";
import { queryKeys } from "../../api/queryKeys.ts";
import { useScopedSave } from "../../ui/useScopedSave.ts";
import { useConfirmation } from "../../ui/confirmationContext.ts";
import { isAbortError } from "../../ui/useAbortableOperation.ts";
import { readApiError } from "../../ui/formUtils.ts";
import { formatBytes } from "./settingsFormatters.ts";

export function usePortableRecoveryExports(client: ExportDocManagerApiClient) {
  const cache = useQueryClient();
  const [page, setPage] = useState(1);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const requestConfirmation = useConfirmation();
  const command = useScopedSave("portable-recovery-cleanup", client);
  const query = useQuery({ queryKey: [...queryKeys.portableRecoveryExports(), page],
    queryFn: ({ signal }) => client.listPortableRecoveryExports({ page, pageSize: 20 }, { signal }) });
  useEffect(() => { setPage(1); setError(""); setMessage(""); }, [client]);
  useEffect(() => { if (query.data && query.data.page !== page) setPage(query.data.page); }, [query.data, page]);
  const cleanup = async (row: ApiPortableRecoveryExport) => {
    try { await command.run(async ({ signal, checkCurrent }) => {
      if (!await requestConfirmation({ title: "删除本机便携副本", description: `将删除 ${row.fileName}（${formatBytes(row.sizeBytes)}），对应任务将无法再次下载。请确认已保存所需副本。仓库恢复点及手动另存的文件保留。`, confirmLabel: "确认删除" })) return;
      checkCurrent(); setError(""); setMessage("");
      try {
        const result = await client.cleanupPortableRecoveryExports({ body: { entries: [{ id: row.id, revision: row.revision }] } }, { signal });
        checkCurrent(); setMessage(`已删除 ${result.count} 个副本，释放 ${formatBytes(result.bytes)}。`);
      } finally {
        void cache.invalidateQueries({ queryKey: queryKeys.portableRecoveryExports() });
        void cache.invalidateQueries({ queryKey: queryKeys.jobsRoot() });
      }
    }); } catch (cause) { if (!isAbortError(cause)) setError(readApiError(cause)); }
  };
  return { query, page, setPage, cleanup, busy: command.isSaving,
    message, error: error || (query.isError ? readApiError(query.error) : "") };
}
