import { ResourceDraftEditor } from "./ResourceDraftEditor.tsx";
import { ResourceSubmissionHistory } from "./ResourceSubmissionHistory.tsx";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { ApiUserDto, ExportDocManagerApiClient } from "../../api/index.ts";
import { readApiError } from "../../ui/formUtils.ts";
import { InlineNotice } from "../../ui/PageState.tsx";
import { AttachmentUploadPanel } from "../../ui/AttachmentUploadPanel.tsx";
import { ApprovalDocument } from "../oa/ApprovalDocument.tsx";
import { ApprovalReassignDialog } from "../oa/ApprovalReassignDialog.tsx";
import { canReassignApproval } from "../oa/approvalPermissions.ts";
import { WorkflowOperations } from "../oa/WorkflowOperations.tsx";
import { WorkflowFulfillmentPanel } from "../oa/WorkflowFulfillmentPanel.tsx";
import { OfficeDialog, OfficeField, OfficeSubmit } from "./OfficeUi.tsx";
import { useOfficeResourceOperation } from "./useOfficeData.ts";
import { officeAccess, type OfficeKind, type OfficeRequestRow } from "./officeModel.ts";
import { officeRequestApi } from "./officeRequestApi.ts";

export function ResourceRequestDetails(props: {client: ExportDocManagerApiClient;user:ApiUserDto;kind:OfficeKind;row:OfficeRequestRow}) {
  const [opened,setOpened] = useState(false);
  return <details onToggle={event=>setOpened(event.currentTarget.open)}><summary>申请附件、审批单与任务移交</summary>{opened && <Details key={`${props.kind}:${props.user.id}:${props.user.contextId}:${props.row.id}`} {...props} />}</details>;
}
function Details({client,user,kind,row}: {client: ExportDocManagerApiClient;user:ApiUserDto;kind:OfficeKind;row:OfficeRequestRow}) {
  const api = officeRequestApi(client,kind);
  const operation = useOfficeResourceOperation(kind, client, row.id);
  const [editing,setEditing] = useState<OfficeRequestRow | null>(null);
  const [reassigning,setReassigning] = useState(false);
  const [removing,setRemoving] = useState<number|null>(null);
  const [note,setNote] = useState("");
  const query = useQuery({queryKey:["office","resource-request",kind,user.id,user.contextId,row.id],queryFn:({signal})=>api.get(row.id,{signal}),gcTime:0});
  const { refetch } = query;
  const detailVersion = query.data?.versionNumber;
  useEffect(() => {
    if (detailVersion !== undefined && detailVersion < row.versionNumber) void refetch();
  }, [detailVersion, row.versionNumber, refetch]);
  if (query.isPending) return <p>正在读取申请资料…</p>;
  if (!query.data) return <InlineNotice tone="error">{readApiError(query.error)} <button type="button" onClick={()=>void refetch()}>重试</button></InlineNotice>;
  const current = query.data;
  const editable = current.status === "Draft" && current.ownerUserId === user.id && officeAccess(user,kind).allows("create",current);
  return <section aria-label="资源申请资料">
    {query.isError && <InlineNotice tone="error">资料刷新失败：{readApiError(query.error)} <button type="button" onClick={()=>void refetch()}>重试</button></InlineNotice>}
    {editable && <div className="office-card-actions"><button type="button" className="command-button secondary" disabled={query.isFetching} onClick={()=>setEditing(current)}>继续编辑草稿</button><button type="button" className="command-button" disabled={operation.busy || query.isFetching} onClick={()=>void operation.run(signal=>api.submit(current.id,{expectedVersion:current.versionNumber,note:""},{signal}),()=>{})}>提交申请</button></div>}
    <p className="office-muted">附件随草稿保存，提交后冻结原件。修改已提交资料须取消后重新申请。</p>
    {"reservationState" in current && current.reservationState === "Insufficient" && <InlineNotice tone="warning" title="批准已保留，库存待协调">当前尚未预留库存。补充库存后，办理人可重新尝试发放，系统会再次核对数量。</InlineNotice>}
    {editable && <AttachmentUploadPanel record={current} operation={operation} upload={(record,body,signal)=>{body.set("purpose","Supporting");return api.upload(record.id,body,{signal});}} />}
    {current.materialAccess?.omittedFields.includes("attachments") && <p className="office-muted">附件未在当前材料权限内展示。</p>}
    <ul>{(current.attachments ?? []).map(file=><li className="office-card-actions" key={file.id}><span>{file.fileName} · {Math.ceil(file.sizeBytes/1024)} KiB</span><button type="button" className="command-button secondary" disabled={operation.busy} onClick={()=>void operation.run(signal=>api.download(current.id,file.id,file.fileName,{signal}),()=>{},false)}>下载附件</button>{editable && <button type="button" className="text-button" onClick={()=>{setRemoving(file.id);setNote("");}}>移除附件</button>}</li>)}</ul>
    <ApprovalDocument api={api} user={user} row={current} scope={kind} />
    <ResourceSubmissionHistory client={client} user={user} kind={kind} row={current}/>
    <WorkflowOperations client={client} row={current} disabled={query.isFetching}/>
    <WorkflowFulfillmentPanel client={client} user={user} row={current}/>
    {canReassignApproval(user, current) && <button type="button" className="command-button secondary" onClick={()=>setReassigning(true)}>移交未完成审批</button>}
    {operation.error && <InlineNotice tone="error">{operation.error}</InlineNotice>}
    {editing && <ResourceDraftEditor client={client} user={user} kind={kind} row={editing} onClose={()=>setEditing(null)} />}
    {reassigning && <ApprovalReassignDialog client={client} row={current} onClose={()=>setReassigning(false)} />}
    {removing !== null && <OfficeDialog title="移除申请附件" onClose={()=>setRemoving(null)} {...operation} protectChanges hasChanges={note !== ""}><form onSubmit={event=>{event.preventDefault();void operation.run(signal=>api.remove(current.id,removing,{expectedVersion:current.versionNumber,note},{signal}),()=>setRemoving(null));}}><OfficeField label="移除原因"><textarea required maxLength={500} value={note} onChange={event=>setNote(event.target.value)} /></OfficeField><OfficeSubmit busy={operation.busy} label="确认移除附件" /></form></OfficeDialog>}
  </section>;
}
