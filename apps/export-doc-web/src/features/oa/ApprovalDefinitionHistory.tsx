import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { ExportDocManagerApiClient, OaApprovalRule } from "../../api/index.ts";
import { largeDocumentQueryOptions } from "../../api/queryRetention.ts";
import { Button } from "../../ui/Button.tsx";
import { Pagination } from "../../ui/primitives/Pagination.tsx";
import { OfficeField } from "../office/OfficeUi.tsx";
import { useOfficeOperation } from "../office/useOfficeData.ts";
import { InlineNotice } from "../../ui/PageState.tsx";
import { readApiError } from "../../ui/formUtils.ts";
import { useApprovalDefinitionVersions } from "./useApprovalDefinitionVersions.ts";

type Props = { client: ExportDocManagerApiClient; definitionKey: string; onCopy: (rule: OaApprovalRule) => void };
export function ApprovalDefinitionHistory(props: Props) {
  return <DefinitionHistory key={props.definitionKey} {...props} />;
}

function DefinitionHistory({ client, definitionKey, onCopy }: Props) {
  const [opened, setOpened] = useState(false);
  const [from, setFrom] = useState(0), [to, setTo] = useState(0);
  const { query: versions, ...paging } = useApprovalDefinitionVersions(client, definitionKey, opened);
  const copy = useOfficeOperation([], false, 'approval-history:' + definitionKey + ':' + opened, client);
  const difference = useQuery({
    ...largeDocumentQueryOptions,
    queryKey: ["office", "approval-settings", "diff", definitionKey, from, to],
    enabled: opened && from > 0 && to > 0 && from !== to,
    queryFn: ({ signal }) => client.diffOaDefinitions({ definitionKey, fromVersion: from, toVersion: to }, { signal }),
    refetchOnWindowFocus: false,
  });
  const items = versions.data?.items ?? [];
  return <details onToggle={event => setOpened(event.currentTarget.open)}>
    <summary>发布版本与差异</summary>
    {versions.isError && <InlineNotice tone="error">{readApiError(versions.error)} <Button onClick={() => void versions.refetch()}>重试版本查询</Button></InlineNotice>}
    {opened && <>
      <ul>{items.map(version => <li key={version.id}>版本 {version.version} · {version.publishedAt}
        <Button disabled={copy.busy} onClick={() => void copy.run(signal => client.getOaDefinitionVersion({ definitionKey, version: version.version }, { signal }), result => onCopy(result.definition), false)}>复制此版本为当前草稿</Button>
      </li>)}</ul>
      {copy.error && <InlineNotice tone="error">{copy.error}</InlineNotice>}
      <Pagination pageNumber={paging.pageNumber} pageSize={paging.pageSize} totalCount={versions.data?.totalCount} isBusy={versions.isFetching} onPageChange={paging.setPageNumber} />
      <div className="office-form-grid">{([[from, setFrom, "比较起始版本"], [to, setTo, "比较目标版本"]] as const).map(([value, setValue, label]) => <OfficeField key={label} label={label}>
        <select value={value} onChange={event => setValue(Number(event.target.value))}>
          <option value={0}>选择版本</option>
          {value > 0 && !items.some(row => row.version === value) && <option value={value}>版本 {value}</option>}
          {items.map(version => <option key={version.id} value={version.version}>版本 {version.version}</option>)}
        </select>
      </OfficeField>)}</div>
      {difference.isError && <InlineNotice tone="error">{readApiError(difference.error)} <Button onClick={() => void difference.refetch()}>重试版本比较</Button></InlineNotice>}
      {from !== to && difference.data && <div style={{ overflow: "auto", maxHeight: 360 }}>
        <table className="office-table"><thead><tr><th>变更字段</th><th>之前</th><th>之后</th></tr></thead><tbody>{difference.data.changes.map(change => <tr key={change.path}><td>{change.path}</td><td><pre>{JSON.stringify(change.before, null, 2)}</pre></td><td><pre>{JSON.stringify(change.after, null, 2)}</pre></td></tr>)}</tbody></table>
        {!difference.data.changes.length && <p>两个版本内容一致。</p>}
      </div>}
    </>}
  </details>;
}
