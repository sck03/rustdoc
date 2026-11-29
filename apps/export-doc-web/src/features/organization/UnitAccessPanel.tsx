import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { ApiUserDto, ExportDocManagerApiClient, UnitAccessRecord } from "../../api/index.ts";
import { PageState } from "../../ui/PageState.tsx";
import { readApiError } from "../../ui/formUtils.ts";
import { Pagination } from "../../ui/primitives/Pagination.tsx";
import { useServerPageNumber } from "../../ui/useServerPageNumber.ts";
import { formatBusinessDateTime } from "../../ui/businessTime.ts";
import { UnitPermissionSchemes } from "./UnitPermissionSchemes.tsx";
import { UnitAccessEditor } from "./UnitAccessEditor.tsx";

export function UnitAccessPanel({ client, user, company }: { client: ExportDocManagerApiClient; user: ApiUserDto; company: string }) {
  const [editing, setEditing] = useState<{ record?: UnitAccessRecord } | null>(null);
  const [page, setPage] = useState(1);
  const query = useQuery({ queryKey: ["unit-access", company, page], enabled: Boolean(company),
    queryFn: ({ signal }) => client.getUnitAccessDirectory({ companyCode: company, pageNumber: page, pageSize: 30 }, { signal }) });
  useServerPageNumber(query, page, setPage, 30);
  const group = query.data?.companies.find(item => item.code === company)?.unitKind === "Group";
  return <section className="organization-section" aria-label="单位身份与授权">
    <div className="organization-heading"><h3>单位身份与授权</h3>
      {(!group || user.capabilities.canManageUsers) && <button type="button" className="command-button" disabled={!query.data} onClick={() => setEditing({})}>新增单位身份</button>}
    </div>
    {query.data && <UnitPermissionSchemes client={client} company={company} directory={query.data} />}
    {query.isError && <PageState tone="error" title="单位授权加载失败" description={readApiError(query.error)} action={<button type="button" onClick={() => void query.refetch()}>重试</button>} />}
    {query.data?.items.map(item => <div className="office-resource-card" key={item.id}>
      <strong>{item.userName} · {item.name}</strong>
      <p>{item.mode === "Administration" ? "单位管理" : item.mode === "Collaboration" ? "临时审批协作" : "业务任职"} · {item.isActive ? "启用" : "停用"}{item.endsAt ? ` · 到期 ${formatBusinessDateTime(item.endsAt, user.businessTimeZone)}` : ""}</p>
      <button type="button" className="text-button" disabled={item.mode === "Administration" && !user.capabilities.canManageUsers || item.userId === user.id && !user.capabilities.canManageUsers} onClick={() => setEditing({ record: item })}>编辑授权</button>
    </div>)}
    <Pagination pageNumber={page} pageSize={30} totalPages={query.data?.totalPages ?? 1} totalCount={query.data?.totalCount ?? 0} isBusy={query.isFetching} onPageChange={setPage} />
    {editing && query.data && <UnitAccessEditor client={client} user={user} company={company} directory={query.data} record={editing.record} onClose={() => setEditing(null)} onSaved={() => setEditing(null)} />}
  </section>;
}
