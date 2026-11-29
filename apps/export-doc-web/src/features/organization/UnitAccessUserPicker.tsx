import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { ExportDocManagerApiClient, UnitUserOption } from "../../api/index.ts";
import { useDebouncedValue } from "../../ui/useDebouncedValue.ts";
import { Pagination } from "../../ui/primitives/Pagination.tsx";
import { useServerPageNumber } from "../../ui/useServerPageNumber.ts";
import { InlineNotice } from "../../ui/PageState.tsx";
import { readApiError } from "../../ui/formUtils.ts";
import { OfficeField } from "../office/OfficeUi.tsx";

export function UnitAccessUserPicker({ client, company, value, onChange }: {
  client: ExportDocManagerApiClient; company: string; value: UnitUserOption | null; onChange: (value: UnitUserOption | null) => void;
}) {
  const [keyword, setKeyword] = useState("");
  const search = useDebouncedValue(keyword.trim(), 300);
  const [cursor, setCursor] = useState({ search, page: 1 });
  const page = cursor.search === search ? cursor.page : 1;
  const setPage = (page: number) => setCursor({ search, page });
  const query = useQuery({ queryKey: ["unit-access-users", company, search, page],
    queryFn: ({ signal }) => client.getUnitAccessUserOptions({ companyCode: company, keyword: search, pageNumber: page, pageSize: 30 }, { signal }) });
  useServerPageNumber(query, page, setPage, 30);
  const options = query.data?.items ?? [];
  return <div className="office-field-wide">
    <OfficeField label="检索人员账号"><input type="search" value={keyword} onChange={event => setKeyword(event.target.value)} /></OfficeField>
    <OfficeField label="人员账号"><select required value={value?.id ?? ""} aria-busy={query.isFetching}
      onChange={event => onChange(options.find(option => option.id === Number(event.target.value)) ?? null)}>
      <option value="">选择账号</option>
      {value && !options.some(option => option.id === value.id) && <option value={value.id}>{value.name} · {value.companyCode}</option>}
      {options.map(option => <option key={option.id} value={option.id}>{option.name} · {option.companyCode}</option>)}
    </select></OfficeField>
    {query.isError && <InlineNotice tone="error">{readApiError(query.error)}</InlineNotice>}
    <Pagination pageNumber={page} pageSize={30} totalPages={query.data?.totalPages ?? 1} totalCount={query.data?.totalCount ?? 0} isBusy={query.isFetching} onPageChange={setPage} />
  </div>;
}
