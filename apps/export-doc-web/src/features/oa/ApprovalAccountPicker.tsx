import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { ExportDocManagerApiClient, UnitApproverOption, GetUnitApproverOptionsRequest } from "../../api/index.ts";
import { Button } from "../../ui/Button.tsx";
import { InlineNotice } from "../../ui/PageState.tsx";
import { readApiError } from "../../ui/formUtils.ts";
import { useDebouncedValue } from "../../ui/useDebouncedValue.ts";
import { OfficeField } from "../office/OfficeUi.tsx";

export type CandidateContext = Pick<GetUnitApproverOptionsRequest, "kind" | "phase" | "nodeKind" | "handlingAction" | "requestId" | "taskKey">;
type Props = {
  context?: CandidateContext;
  client: ExportDocManagerApiClient;
  companyCode?: string;
  purpose?: GetUnitApproverOptionsRequest["purpose"];
  label: string;
  values: number[];
  excludedIds?: number[];
  multiple?: boolean;
  required?: boolean;
  onChange(values: number[], option?: UnitApproverOption): void;
};

export function ApprovalAccountPicker({ client, companyCode, purpose = "Approval", context, ...props }: Props) {
  // Reset search and cursors when the identity scope or candidate purpose changes.
  return <AccountOptions key={JSON.stringify([companyCode, purpose, context])} client={client} companyCode={companyCode} purpose={purpose} context={context} {...props} />;
}

function AccountOptions({ client, companyCode, purpose, context, label, values, excludedIds = [], multiple, required, onChange }: Props) {
  const [keyword, setKeyword] = useState("");
  const search = useDebouncedValue(keyword, 250);
  const [navigation, setNavigation] = useState<{ search: string; cursors: (number | undefined)[] }>({ search: "", cursors: [undefined] });
  const cursors = navigation.search === search ? navigation.cursors : [undefined];
  const selectedIds = [...new Set(values.filter(id => id > 0))].sort((a, b) => a - b);
  const query = useQuery({
    gcTime: 0,
    queryKey: ["office", "approval-accounts", companyCode, purpose, context, search, cursors.at(-1), selectedIds.join(",")],
    queryFn: ({ signal }) => client.getUnitApproverOptions({ ...context, companyCode, purpose, keyword: search, beforeId: cursors.at(-1), pageSize: 20, selectedIds: selectedIds.join(",") }, { signal }),
  });
  const rows = new Map([...(query.data?.selected ?? []), ...(query.data?.items ?? [])].map(row => [row.id, row]));
  const ids = [...new Set([...selectedIds, ...(query.data?.items ?? []).map(row => row.id)])];
  return <fieldset className="office-field-wide"><legend>{label}</legend>
    <OfficeField label="查找姓名或账号"><input type="search" maxLength={100} value={keyword} onChange={event => setKeyword(event.target.value)} /></OfficeField>
    {query.isError && <InlineNotice tone="error">{readApiError(query.error)} <Button type="button" onClick={() => void query.refetch()}>重试</Button></InlineNotice>}
    <OfficeField label={label}><select multiple={multiple} required={required} value={multiple ? selectedIds.map(String) : String(selectedIds[0] ?? "")}
      onChange={event => {
        const next = Array.from(event.target.selectedOptions, option => Number(option.value)).filter(id => id > 0);
        if (next.length <= 200) onChange(next, rows.get(next[0]));
      }}>
      {!multiple && <option value="">请选择账号</option>}
      {ids.map(id => { const row = rows.get(id); return <option key={id} value={id} disabled={excludedIds.includes(id) || (!selectedIds.includes(id) && selectedIds.length >= 200)}>
        {row ? `${row.fullName} · ${row.username}` : query.isFetching || query.isError ? `已选账号 ${id}（未核验）` : `原人员不可用（${id}）`}
      </option>; })}
    </select></OfficeField>
    {!query.isFetching && !query.isError && !query.data?.items.length && <p className="office-muted">本页没有符合条件的人员。</p>}
    <div className="office-card-actions">
      <Button type="button" disabled={cursors.length === 1 || query.isFetching} onClick={() => setNavigation({ search, cursors: cursors.slice(0, -1) })}>上一页</Button>
      <span aria-live="polite">{query.isFetching ? "正在查询…" : `第 ${cursors.length} 页`}</span>
      <Button type="button" disabled={!query.data?.nextCursor || query.isFetching} onClick={() => setNavigation({ search, cursors: [...cursors, query.data!.nextCursor!] })}>下一页</Button>
    </div>
  </fieldset>;
}
