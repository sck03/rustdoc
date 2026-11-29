import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { ExportDocManagerApiClient, PermissionSchemeTarget } from "../../api/index.ts";
import { useDebouncedValue } from "../../ui/useDebouncedValue.ts";
import { useServerPageNumber } from "../../ui/useServerPageNumber.ts";
import { Pagination } from "../../ui/primitives/Pagination.tsx";
import { readApiError } from "../../ui/formUtils.ts";
import { OfficeField } from "../office/OfficeUi.tsx";

export function PermissionTargetPicker({ client, schemeId, kind, selected, onChange, disabled }: {
  client: ExportDocManagerApiClient; schemeId: number; kind: "Account" | "Unit"; disabled: boolean;
  selected: PermissionSchemeTarget[]; onChange: (targets: PermissionSchemeTarget[]) => void;
}) {
  const [keyword, setKeyword] = useState("");
  const search = useDebouncedValue(keyword.trim(), 300);
  const [cursor, setCursor] = useState({ search, page: 1 });
  const page = cursor.search === search ? cursor.page : 1;
  const setPage = (page: number) => setCursor({ search, page });
  const query = useQuery({ queryKey: ["permission-targets", schemeId, kind, search, page],
    queryFn: ({ signal }) => client.getPermissionSchemeTargets({ schemeId: String(schemeId), kind,
      keyword: search, pageNumber: page, pageSize: 30 }, { signal }) });
  useServerPageNumber(query, page, setPage, 30);
  const includes = (target: PermissionSchemeTarget) => selected.some(row => row.kind === target.kind && row.id === target.id);
  const remove = (target: PermissionSchemeTarget) => onChange(selected.filter(row => row.kind !== target.kind || row.id !== target.id));
  return <fieldset disabled={disabled}><legend>明确选择已绑定身份</legend>
    <OfficeField label="搜索已绑定身份"><input maxLength={100} value={keyword} onChange={event => setKeyword(event.target.value)} /></OfficeField>
    {query.isError ? <p role="alert">{readApiError(query.error)} <button type="button" disabled={query.isFetching} onClick={() => void query.refetch()}>重试</button></p>
      : query.isPending ? <p role="status">正在加载身份…</p>
      : !query.data.items.length ? <p>{search ? "没有匹配的已绑定身份。" : "尚无可应用的已绑定身份。新身份在账号或单位授权中选择发布版本。"}</p>
      : query.data.items.map(target => <label className="checkbox-field" key={`${target.kind}:${target.id}`}>
        <input type="checkbox" checked={includes(target)} disabled={query.isFetching || (!includes(target) && selected.length >= 200)}
          onChange={event => event.target.checked ? onChange([...selected, target]) : remove(target)} />{target.label}
      </label>)}
    <Pagination pageNumber={page} pageSize={30} totalCount={query.data?.totalCount ?? 0} isBusy={query.isFetching || query.isError} onPageChange={setPage} />
    {selected.length > 0 && <div><p>已选 {selected.length} / 200 个身份 <button type="button" onClick={() => onChange([])}>清空选择</button></p>
      {selected.filter(target => !query.data?.items.some(row => row.kind === target.kind && row.id === target.id)).map(target =>
        <button type="button" key={`${target.kind}:${target.id}`} onClick={() => remove(target)}>移除 {target.label}</button>)}
    </div>}
  </fieldset>;
}
