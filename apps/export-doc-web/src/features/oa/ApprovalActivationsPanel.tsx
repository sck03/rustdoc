import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { ExportDocManagerApiClient, OaActivation, OaApprovalSettings } from "../../api/index.ts";
import { Button } from "../../ui/Button.tsx";
import { InlineNotice, PageState } from "../../ui/PageState.tsx";
import { Pagination } from "../../ui/primitives/Pagination.tsx";
import { useServerPageNumber } from "../../ui/useServerPageNumber.ts";
import { formatBusinessDateTime } from "../../ui/businessTime.ts";
import { readApiError, formatErrorResponse } from "../../ui/formUtils.ts";

export function ApprovalActivationsPanel({ client, timeZone, rules, busy, onCancel }: {
  client: ExportDocManagerApiClient;
  timeZone: string;
  rules: OaApprovalSettings["rules"];
  busy: boolean;
  onCancel: (entry: OaActivation) => void;
}) {
  const [pageNumber, setPageNumber] = useState(1);
  const query = useQuery({ queryKey: ["office", "approval-activations", pageNumber], gcTime: 0,
    queryFn: ({ signal }) => client.listOaActivations({ pageNumber, pageSize: 20 }, { signal }) });
  useServerPageNumber(query, pageNumber, setPageNumber, 20);
  const names = new Map(rules.map(rule => [rule.key, rule.name]));
  return <section className="office-resource-card" aria-label="定时发布">
    <h3>定时发布与待处理</h3>
    {query.isPending ? <PageState tone="loading" title="正在读取发布调度" /> : query.isError ?
      <PageState tone="error" title="发布调度读取失败" description={readApiError(query.error)} action={<Button onClick={() => void query.refetch()}>重试</Button>} /> : <>
      <ul>{query.data.items.map(entry => <li key={entry.id}>
        {names.get(entry.definitionKey) ?? entry.definitionKey} · 版本 {entry.definitionVersion} · {formatBusinessDateTime(entry.activateAt, timeZone)} · {entry.state === "Blocked" ? "待处理" : "等待启用"}
        {entry.failure && <InlineNotice tone="error">{formatErrorResponse(entry.failure)}</InlineNotice>}
        <Button disabled={busy} onClick={() => onCancel(entry)}>取消定时启用</Button>
      </li>)}</ul>
      {!query.data.items.length && <p>暂无待启用或失败调度。</p>}
      <Pagination pageNumber={pageNumber} totalCount={query.data.totalCount} pageSize={20} isBusy={query.isFetching || busy} onPageChange={setPageNumber} />
    </>}
  </section>;
}
