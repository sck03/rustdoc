import { Link } from "react-router-dom";
import type { ApiUserDto, ExportDocManagerApiClient, PersonnelRecord } from "../../api/index.ts";
import { InlineNotice, PageState } from "../../ui/PageState.tsx";
import { readApiError } from "../../ui/formUtils.ts";
import { officeAccess, officeStatusLabels } from "./officeModel.ts";
import { usePersonnelClearance } from "./usePersonnelData.ts";

export function PersonnelClearancePanel({ client, user, record }: { client: ExportDocManagerApiClient; user: ApiUserDto; record: PersonnelRecord }) {
  const query = usePersonnelClearance(client, user, record.employee.id);
  if (query.isPending) return <PageState tone="loading" title="正在核对交接事项" />;
  if (query.isError) return <PageState tone="error" title="交接核对失败" description={readApiError(query.error)} action={<button className="command-button secondary" type="button" onClick={() => void query.refetch()}>重新核对</button>} />;
  const data = query.data;
  return <div className="personnel-clearance">
    <InlineNotice tone={data.canDepart ? "success" : "warning"} title={data.canDepart ? "交接已结清" : "还有事项需要交接"}>
      {data.canDepart ? "当前可办理离职、停用或解除账号绑定。" : "请完成以下事项后重新核对。"}
    </InlineNotice>
    {data.blockers.map(blocker => {
      const action = {
        meetings: officeAccess(user, "rooms").canSeeOthers ? [`/office/meeting-rooms?employeeId=${record.employee.id}`, "查看预约"] : null,
        supplies: officeAccess(user, "supplies").canSeeOthers ? [`/office/supplies?employeeId=${record.employee.id}`, "查看物品申请"] : null,
        approvals: ["/office/approvals", "查看申请与审批"],
        handling: user.capabilities.canManageUsers ? ["/office/approval-settings", "办理分工设置"] : null,
        business: user.capabilities.canManageUsers ? ["/system/maintenance?section=ownership", "改派业务归属"] : null,
        departments: user.capabilities.canManageUsers ? ["/system/organization", "组织架构"] : null,
        executive: user.capabilities.canManageUsers ? ["/system/organization", "组织架构"] : null,
        reporting: user.capabilities.canManageUsers ? ["/office/people", "人员档案"] : null,
      }[blocker.kind];
      return <InlineNotice key={blocker.kind} tone="warning">
        {blocker.message}
        {blocker.otherUnitCount > 0 && <> 其中 {blocker.otherUnitCount} 项属于其他单位，请联系相应单位管理员交接。</>}
        {blocker.kind === "departments" && data.managedDepartments.length > 0 && <> 本单位：{data.managedDepartments.map(item => item.name).join("、")}。</>}
        {blocker.kind === "handling" && Boolean(data.handlingServices?.length) && <> 本单位：{data.handlingServices?.join("、")}。</>}
        {action && <> <Link to={action[0]}>{action[1]}</Link></>}
      </InlineNotice>;
    })}
    {data.items.length > 0 && <ul>{data.items.map((item) => {
      const kind = item.kind === "rooms" ? "rooms" : "supplies";
      const path = kind === "rooms" ? "/office/meeting-rooms" : "/office/supplies";
      const label = `${item.resourceName} · #${item.requestId} · ${officeStatusLabels[item.status] ?? item.status}${item.outstandingQuantity ? ` · 待归还 ${item.outstandingQuantity}` : ""}`;
      return <li key={`${kind}-${item.requestId}`}>{officeAccess(user, kind).canSeeOthers ? <Link to={`${path}?requestId=${item.requestId}`}>{label}</Link> : label}</li>;
    })}</ul>}
    {(data.meetingCount > 20 || data.supplyCount > 20) && <p className="office-muted">每类显示前 20 笔，请在相应行政页面按申请人查看全部记录。</p>}
    <div className="office-card-actions"><button type="button" className="command-button secondary" disabled={query.isFetching} onClick={() => void query.refetch()}>重新核对</button>
      {(["rooms", "supplies"] as const).filter((kind) => officeAccess(user, kind).canSeeOthers).map((kind) =>
        <Link key={kind} to={`/office/${kind === "rooms" ? "meeting-rooms" : "supplies"}?employeeId=${record.employee.id}`}>{kind === "rooms" ? "全部预约记录" : "全部物品记录"}</Link>)}
    </div>
  </div>;
}
