import { useState } from "react";
import { Link } from "react-router-dom";
import { oaAccess } from "../oa/oaModel.ts";
import { employmentStatusLabels } from "../office/personnelModel.ts";
import { useQuery } from "@tanstack/react-query";
import type { ApiUserDto, ExportDocManagerApiClient } from "../../api/index.ts";
import { PageState } from "../../ui/PageState.tsx";
import { readApiError } from "../../ui/formUtils.ts";
import { PersonnelFoundationPanel } from "./PersonnelFoundationPanel.tsx";
import { Pagination } from "../../ui/primitives/Pagination.tsx";
import { useServerPageNumber } from "../../ui/useServerPageNumber.ts";

export function UnitMembersPanel({ client, user, company }: { client: ExportDocManagerApiClient; user: ApiUserDto; company: string }) {
  const [keyword, setKeyword] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [available, setAvailable] = useState(false);
  const query = useQuery({ queryKey: ["unit-members", company, search, page, available], queryFn: ({ signal }) => client.getUnitMembers({ companyCode: company, keyword: search, pageNumber: page, pageSize: 30, includeAvailable: available }, { signal }) });
  useServerPageNumber(query, page, setPage);
  const departmentNames = new Map(query.data?.departments.map(department => [department.code, department.name]));
  return <section aria-label="单位任职管理"><h3>单位任职</h3>
    <p>正式调岗与兼职调整由获授权人员提交人员变动申请，批准后生效。</p>
    <form className="office-search" onSubmit={event => { event.preventDefault(); setPage(1); setSearch(keyword); }}><input aria-label="搜索单位任职人员" maxLength={100} value={keyword} onChange={e => setKeyword(e.target.value)} /><button type="submit" className="command-button secondary">搜索</button><button type="button" className="command-button secondary" disabled={query.isFetching} onClick={()=>void query.refetch()}>刷新单位任职</button>
      {user.capabilities.canManageUsers && <label className="checkbox-field"><input type="checkbox" checked={available} onChange={e => { setAvailable(e.target.checked); setPage(1); }} />包含可分配的其他单位人员</label>}
    </form>
    {query.isPending ? <PageState tone="loading" title="正在加载单位任职" /> : query.isError ? <PageState tone="error" title="任职加载失败" description={readApiError(query.error)} action={<button type="button" onClick={() => void query.refetch()}>重试</button>} /> : <>
      {!query.data.items.length && <p>没有符合条件的任职人员。</p>}
      {query.data.items.map(member => <article className="office-resource-card" key={member.personId}>
        <strong>{member.fullName} · {member.employeeNumber}</strong>
        <p>{employmentStatusLabels[member.status as keyof typeof employmentStatusLabels] ?? member.status}</p>
        {member.appointments.length ? member.appointments.map((appointment, index) => <div key={appointment.id ?? index}>
          <p>{appointment.isPrimary ? "主职" : "兼任"}：{departmentNames.get(appointment.departmentId) ?? appointment.departmentId} · {appointment.jobTitle} · {appointment.isEffective ? "当前有效" : "当前无效"}</p>
          <p className="office-muted">任职期限：{appointment.startsOn || "未限定开始日期"} 至 {appointment.endsOn ? `${appointment.endsOn}（含当日）` : "未限定结束日期"}</p>
        </div>) : <p>尚无本单位任职</p>}
        {member.status !== "Departed" && oaAccess(user, "personnel", "create") && <Link to={`/office/requests/personnel?change=Transfer&employeeId=${member.personId}`}>申请任职变更</Link>}
      </article>)}
      <Pagination pageNumber={page} pageSize={30} totalCount={query.data.totalCount} isBusy={query.isFetching} onPageChange={setPage} />
      <PersonnelFoundationPanel key={query.data.unitId} client={client} user={user} unitId={query.data.unitId} />
    </>}
  </section>;
}
