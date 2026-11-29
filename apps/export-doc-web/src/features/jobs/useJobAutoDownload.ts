import { useMemo } from "react";
import type { BackgroundJobSnapshot, ExportDocManagerApiClient } from "../../api/index.ts";
import { downloadJobResultWhenReady } from "../../ui/downloadJobResult.ts";
import { readApiError } from "../../ui/formUtils.ts";
import { isAbortError, useAbortableOperation } from "../../ui/useAbortableOperation.ts";

/** Download observation never holds a creation lock or resubmits an accepted job. */
export function useJobAutoDownload(client: ExportDocManagerApiClient, enabled: boolean, onError: (message: string) => void,
  options: { scope?: unknown; timeoutMs?: number; pollIntervalMs?: number } = {}) {
  const scope = useMemo(() => ({ client, enabled, owner: options.scope }), [client, enabled, options.scope]);
  const run = useAbortableOperation(scope);
  return (job: BackgroundJobSnapshot, fileName: string) => {
    if (!enabled) return;
    void run(signal => downloadJobResultWhenReady(client, job, fileName, { timeoutMs: options.timeoutMs, pollIntervalMs: options.pollIntervalMs, signal })).catch(error => {
      if (!isAbortError(error)) onError(`任务 ${job.jobId} 已受理。${readApiError(error)} 可在文件任务中查看或下载，请勿重复创建。`);
    });
  };
}
