import { useState } from "react";
import type { ExportDocManagerApiClient, OaRequest, UnitApproverOption, UnitTaskReassignment } from "../../api/index.ts";
import { officeWorkflowQueryRoots } from "../../api/queryKeys.ts";
import { OfficeDialog, OfficeField, OfficeSubmit } from "../office/OfficeUi.tsx";
import { useOfficeOperation } from "../office/useOfficeData.ts";
import { ApprovalAccountPicker } from "./ApprovalAccountPicker.tsx";
import type { OfficeRequestRow } from "../office/officeModel.ts";

export function ApprovalReassignDialog({ client, row: currentRow, onClose }: { client: ExportDocManagerApiClient; row: OaRequest | OfficeRequestRow; onClose: () => void }) {
  const [row] = useState(currentRow);
  const kind = "meetingRoomId" in row ? "room" : "officeSupplyId" in row ? "supply" : row.kind;
  const operation = useOfficeOperation(officeWorkflowQueryRoots(kind),false);
  const requestKind: UnitTaskReassignment["requestKind"] = "meetingRoomId" in row ? "bookings" : "officeSupplyId" in row ? "supply-requests" : `oa-${row.kind}`;
  const waiting = row.approvalPlan?.steps.filter(step => step.status === "Waiting") ?? [];
  const [taskKey, setTaskKey] = useState(waiting[0]?.taskKey ?? "");
  const from=waiting.find(s=>s.taskKey===taskKey)?.approverUserId??0;
  const [to, setTo] = useState(0);
  const [account, setAccount] = useState<UnitApproverOption>();
  const [context,setContext] = useState("");
  const contexts = account?.contexts ?? [];
  const selectedContext = contexts.find(item => item.id === context);
  const [note, setNote] = useState("");
  return <OfficeDialog title="移交未完成审批" onClose={onClose} {...operation} protectChanges>
    <p>仅替换未完成的审批人，保留已签意见和原审批事件。接任人须有对应查看与审批权限，并符合本人回避和独立复核规则。</p>
    <form onSubmit={event => { event.preventDefault(); if (!selectedContext) return; void operation.run(signal => client.reassignUnitWorkflowTask({body:{requestId:row.id,requestKind,expectedVersion:row.versionNumber,fromUserId:from,toUserId:to,toContextId:selectedContext.id,note,taskKey}},{signal}), onClose); }}>
      <fieldset disabled={operation.busy}><OfficeField label="待移交任务"><select required value={taskKey} onChange={event => setTaskKey(event.target.value)}>{waiting.map(step => <option value={step.taskKey} key={step.taskKey}>{row.approvalPlan?.nodes[step.stage].name} · {step.approverName}</option>)}</select></OfficeField>
      <ApprovalAccountPicker client={client} companyCode={row.companyScope} label="接任审批人" required values={[to]} excludedIds={[row.ownerUserId]} onChange={(ids, option) => { setTo(ids[0] ?? 0); setAccount(option); setContext(option?.contexts[0]?.id ?? ""); }} />
      <OfficeField label="接任身份"><select value={context} onChange={event=>setContext(event.target.value)}>{contexts.map(item=><option key={item.id} value={item.id}>{item.name} · {item.departmentName || item.departmentId}</option>)}</select></OfficeField>
      <OfficeField label="移交原因"><textarea required maxLength={500} value={note} onChange={event => setNote(event.target.value)} /></OfficeField></fieldset>
      <OfficeSubmit busy={operation.busy} disabled={!from || !to || !selectedContext} label="确认移交审批" />
    </form>
  </OfficeDialog>;
}
