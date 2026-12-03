import { RecordWorkspace } from "../../ui/layout/Workspaces.tsx";
import { PageHeader } from "../../ui/primitives/PageHeader.tsx";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { ApiUserDto, ExportDocManagerApiClient, PersonnelDepartmentRecord, PersonnelImageKind, PersonnelRecord } from "../../api/index.ts";
import { InlineNotice, PageState } from "../../ui/PageState.tsx";
import { formatBusinessDateTime } from "../../ui/businessTime.ts";
import { readApiError } from "../../ui/formUtils.ts";
import { OfficePager, OfficeQueryState } from "./OfficeUi.tsx";
import { useRouteQuery } from "../../ui/useRouteQuery.ts";
import { readRouteChoice } from "../../ui/routeQueryState.ts";
import { useUnsavedChangesGuard } from "../../ui/unsavedChangesGuard.tsx";
import { PersonnelClearancePanel } from "./PersonnelClearancePanel.tsx";
import { employmentStatusLabels, employmentTypeLabels, personnelHistoryLabels, personnelReminders, personnelWorkflows } from "./personnelModel.ts";
import { oaAccess, personnelChangeLabels } from "../oa/oaModel.ts";
import { usePersonnelHistory, usePersonnelOperation, usePersonnelRecord } from "./usePersonnelData.ts";
import { PersonnelFormDialog } from "./PersonnelFormDialog.tsx";
import { PersonnelAccountDialog } from "./PersonnelAccountDialog.tsx";
import { PersonnelUnlinkAccountDialog } from "./PersonnelUnlinkAccountDialog.tsx";
import { PersonnelImagesPanel } from "./PersonnelImagesPanel.tsx";
import { useConfirmation } from "../../ui/confirmationContext.ts";
import { RecordDeleteDialog } from "./RecordDeleteDialog.tsx";
import { PersonnelOrganizationFacts } from "./PersonnelOrganizationEditor.tsx";

type Props = { client: ExportDocManagerApiClient; user: ApiUserDto; id: number; departments: PersonnelDepartmentRecord[]; onClose: () => void };
export function PersonnelDetailsPage({ client, user, id, departments, onClose }: Props) {
  const query = usePersonnelRecord(client, user, id);
  const { params, update: updateRoute } = useRouteQuery();
  const tab = readRouteChoice(params.get("tab"), ["profile", "images", "history", "clearance"], "profile");
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => { title.current?.focus(); }, [id]);
  const [pendingImages, setPendingImages] = useState(new Set<PersonnelImageKind>());
  useEffect(() => setPendingImages(new Set()), [tab]);
  const imageOperation = usePersonnelOperation();
  const deleteOperation = usePersonnelOperation();
  const [deleting, setDeleting] = useState<PersonnelRecord | null>(null);
  const requestConfirmation = useConfirmation();
  const { confirmDiscardChanges } = useUnsavedChangesGuard({ isDirty: pendingImages.size > 0, message: "人员档案有尚未上传的图片。" });
  async function changeTab(next: string) {
    if (next === tab || imageOperation.busy) return;
    if (pendingImages.size && !await requestConfirmation({ title: "放弃未上传的图片？", description: "当前选择的图片尚未上传保存。", confirmLabel: "放弃并切换" })) return;
    setPendingImages(new Set());
    updateRoute({ tab: next }, false);
  }
  const [editing, setEditing] = useState<PersonnelRecord | null>(null);
  const [linking, setLinking] = useState(false);
  const [unlinking, setUnlinking] = useState<PersonnelRecord | null>(null);
  const record = query.data;
  return <>
    <RecordWorkspace className="office-workspace personnel-workspace personnel-detail-page" aria-label="人员档案详情">
      <PageHeader title={record ? `${record.employee.fullName} · 人员档案` : "人员档案"} headingRef={title}
        actions={<button type="button" className="command-button secondary" disabled={imageOperation.busy}
          onClick={async () => { if (await confirmDiscardChanges("返回人员目录")) onClose(); }}>返回人员目录</button>} />
      {query.isPending ? <PageState tone="loading" title="正在读取人员档案" /> : query.isError ? <PageState tone="error" title="档案加载失败" description={readApiError(query.error)}
        action={<button className="command-button secondary" type="button" onClick={() => void query.refetch()}>重新加载</button>} /> : record && <>
        <div className="office-card-heading"><span>{record.employee.employeeNumber} · {record.employee.departmentName} · {record.employee.jobTitle}</span>
          <span className="office-badge" data-state={record.employee.status}>{employmentStatusLabels[record.employee.status]}</span></div>
        <div className="office-card-actions">
          {record.canEdit && <button type="button" className="command-button" disabled={imageOperation.busy} onClick={() => setEditing(record)}>编辑档案</button>}
          {oaAccess(user, "personnel", "create") && personnelWorkflows(record).map(action => <Link className="command-button secondary" key={action} to={`/office/requests/personnel?change=${action}&employeeId=${id}`}>申请{personnelChangeLabels[action]}</Link>)}
          {record.canLinkAccount && <button type="button" className="command-button secondary" disabled={imageOperation.busy} onClick={() => setLinking(true)}>关联账号</button>}
          {record.canLinkAccount && record.account && <button type="button" className="command-button secondary" disabled={imageOperation.busy} onClick={() => setUnlinking(record)}>解除账号绑定</button>}
          {record.canDelete && <button type="button" className="command-button secondary" disabled={imageOperation.busy || Boolean(record.deleteRestriction)}
            aria-describedby={record.deleteRestriction ? "personnel-delete-restriction" : undefined}
            onClick={() => setDeleting(record)}>删除误录档案</button>}
        </div>
        {record.canDelete && record.deleteRestriction && <p id="personnel-delete-restriction" className="office-muted">当前账号有删除权限。{record.deleteRestriction}</p>}
        {record.canTransition && Boolean(record.approvalRequiredActions?.length) && !oaAccess(user, "personnel", "create") && <InlineNotice tone="warning">部分人员变动需要审批，但当前账号没有人员变动申请权限，请管理员检查权限方案与模块开关。</InlineNotice>}
        <nav className="office-tabs" aria-label="人员档案内容">{[["profile", "档案信息"], ["images", "照片与证件"], ["history", "任职与操作记录"], ["clearance", "交接事项"]].map(([key, label]) =>
          <button type="button" key={key} disabled={imageOperation.busy} aria-pressed={tab === key} onClick={() => void changeTab(key)}>{label}</button>)}</nav>
        <div hidden={tab !== "profile"}><PersonnelFacts record={record} user={user} /></div>
        {tab === "images" && <PersonnelImagesPanel client={client} user={user} record={record} operation={imageOperation}
          onPendingChange={(kind, pending) => setPendingImages((current) => { const next = new Set(current); if (pending) next.add(kind); else next.delete(kind); return next; })} />}
        {tab === "history" && <PersonnelHistory client={client} user={user} id={id} />}
        {tab === "clearance" && <PersonnelClearancePanel client={client} user={user} record={record} />}
      </>}
    </RecordWorkspace>
    {editing && <PersonnelFormDialog client={client} user={user} departments={departments} record={editing} onClose={() => setEditing(null)} onSaved={() => setEditing(null)} />}
    {linking && record && <PersonnelAccountDialog client={client} user={user} record={record} onClose={() => setLinking(false)} onUnlink={() => { setLinking(false); setUnlinking(record); }} />}
    {unlinking && <PersonnelUnlinkAccountDialog client={client} record={unlinking} onClose={() => setUnlinking(null)} />}
    {deleting && <RecordDeleteDialog name={`${deleting.employee.fullName} · ${deleting.employee.employeeNumber}`} version={deleting.versionNumber} operation={deleteOperation}
      description="仅可删除没有账号、业务及正式任职变动引用的误录档案。档案和所附照片会一起删除，删除审计保留。"
      onDelete={(body, signal) => client.deletePersonnel({ id, body }, { signal })} onClose={() => setDeleting(null)} onDeleted={onClose} />}
  </>;
}

function PersonnelFacts({ record, user }: { record: PersonnelRecord; user: ApiUserDto }) {
  const [showIdentity, setShowIdentity] = useState(false);
  const reminders = personnelReminders(record, user.businessDate);
  const employment = [
    ["用工类型", employmentTypeLabels[record.employmentType]], ["本次入职日期", record.hireDate],
    ["试用截止", record.probationEndsOn], ["合同截止", record.contractEndsOn], ["转正日期", record.confirmedOn], ["离职日期", record.departedOn],
    ["关联账号", record.account ? `${record.account.username}（${record.account.isActive ? "启用" : "停用"}）` : "未关联"],
  ];
  const contact = [["工作邮箱", record.profile.workEmail], ["工作电话", record.profile.workPhone], ["工作地点", record.profile.workLocation]];
  const personal = [
    ["个人电话", record.profile.personalPhone], ["紧急联系人", record.profile.emergencyContact], ["紧急联系电话", record.profile.emergencyPhone],
    ["签发机关", record.profile.identityAuthority], ["身份证住址", record.profile.registeredAddress],
    ["证件有效起始日", record.profile.identityValidFrom], ["证件有效截止日", record.profile.identityLongTerm ? "长期有效" : record.profile.identityValidUntil],
  ];
  const facts = (rows: (string | null | undefined)[][]) => <dl className="personnel-facts">{rows.map(([label, value]) =>
    <div key={label}><dt>{label}</dt><dd data-empty={!value}>{value || "未登记"}</dd></div>)}</dl>;
  return <div className="personnel-detail-stack">
    {reminders.length > 0 && <InlineNotice tone="warning" title="待关注">{reminders.join("；")}</InlineNotice>}
    <section className="personnel-fact-section"><h3>任职信息</h3>{facts(employment)}</section>
    <PersonnelOrganizationFacts value={record.organization} />
    {user.capabilities.canManageUsers && <p className="office-muted">{record.account
      ? <Link to={`/system/access-control?userId=${record.account.id}`}>管理关联账号与权限</Link>
      : <>员工档案不会自动创建登录账号。请在 <Link to="/system/access-control">账号与权限</Link> 保存本公司普通账号，再点击本页“关联账号”。</>}</p>}
    <section className="personnel-fact-section"><h3>工作联系</h3>{facts(contact)}</section>
    <details className="personnel-fact-section"><summary>个人资料与证件<span>私密资料 · 按需展开</span></summary>
    <dl className="personnel-facts"><div className="personnel-wide"><dt>居民身份证号码</dt><dd>{record.profile.identityNumber ? <>
      <span>{showIdentity ? record.profile.identityNumber : `${record.profile.identityNumber.slice(0, 6)}********${record.profile.identityNumber.slice(-4)}`}</span>{" "}
      <button className="command-button secondary" type="button" aria-pressed={showIdentity} onClick={() => setShowIdentity((value) => !value)}>{showIdentity ? "隐藏号码" : "查看完整号码"}</button>
    </> : "未登记"}</dd></div>
    </dl>
    {facts(personal)}</details>
    <details className="personnel-fact-section"><summary>人事备注</summary><p className="personnel-notes">{record.profile.notes || "暂无备注"}</p></details>
    <p className="office-muted">个人联系方式和人事记录仅对获授权的人员显示。</p>
  </div>;
}

function PersonnelHistory({ client, user, id }: { client: ExportDocManagerApiClient; user: ApiUserDto; id: number }) {
  const model = usePersonnelHistory(client, user, id);
  return <><OfficeQueryState query={model.query} emptyTitle="尚无操作记录" />
    {!model.query.isError && <ol className="office-history">{model.query.data?.items.map((item) => <li key={item.id}>
      <strong>{personnelHistoryLabels[item.action] ?? item.action} · 生效日期 {item.effectiveDate}</strong><p>{item.summary}</p>{item.note && <p>{item.note}</p>}
      {Boolean(item.currentAppointments?.length) && <details><summary>任职变更明细</summary>{([["变更前", item.previousAppointments, item.previousPrimaryAssignmentId], ["变更后", item.currentAppointments, item.primaryAssignmentId]] as const).map(([label, appointments, primaryId]) => <div key={label}><strong>{label}</strong><ul>{appointments?.map(appointment => <li key={appointment.id}>{appointment.id === primaryId ? "主职" : "兼任"} · {appointment.companyCode} · {appointment.departmentId} · {appointment.jobTitle}{appointment.startsOn ? ` · 自 ${appointment.startsOn}` : ""}{appointment.endsOn ? ` 至 ${appointment.endsOn}` : ""}</li>)}</ul></div>)}</details>}
      <time dateTime={item.createdAt}>{formatBusinessDateTime(item.createdAt, user.businessTimeZone)} · {item.actorName}</time>
    </li>)}</ol>}
    <OfficePager page={model.query.data} paging={model.paging} busy={model.query.isFetching} />
  </>;
}
