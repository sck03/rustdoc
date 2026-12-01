import { Button } from "../../ui/Button.tsx";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { ApiUserDto, ExportDocManagerApiClient, UnitWorkflowTask, UnitTaskReassignment, UnitApproverOption } from "../../api/index.ts";
import { OfficeDialog, OfficeField, OfficeSubmit } from "../office/OfficeUi.tsx";
import { useOfficeOperation } from "../office/useOfficeData.ts";
import { formatBusinessDateTime } from "../../ui/businessTime.ts";
import { readApiError } from "../../ui/formUtils.ts";
import { PageState } from "../../ui/PageState.tsx";
import { ApprovalAccountPicker } from "./ApprovalAccountPicker.tsx";
import { Pagination } from "../../ui/primitives/Pagination.tsx";
import { useServerPageNumber } from "../../ui/useServerPageNumber.ts";

export function UnitWorkflowTasksPanel({ client, user }: { client: ExportDocManagerApiClient; user: ApiUserDto }) {
  const [opened, setOpened] = useState(false);
  const [page, setPage] = useState(1);
  const [assignee, setAssignee] = useState(0);
  const [editing, setEditing] = useState<UnitWorkflowTask | null>(null);
  const query = useQuery({ queryKey: ["unit-workflow-tasks", user.contextId, page, assignee], queryFn: ({ signal }) => client.getUnitWorkflowTasks({ pageNumber: page, pageSize: 20, assigneeId: assignee || undefined }, { signal }), enabled: opened });
  useServerPageNumber(query, page, setPage);
  return <details onToggle={event => setOpened(event.currentTarget.open)}><summary>在途任务与职责交接</summary><p>包含待激活的后续任务。交接只改变未签署任务，保留原流程版本、申请资料与历史签署。</p>
    {opened && <ApprovalAccountPicker client={client} purpose="Workflow" companyCode={user.companyScope} label="按责任人查看" values={[assignee]} onChange={ids=>{setAssignee(ids[0]??0);setPage(1);}}/>}
    {query.isError ? <PageState tone="error" title="在途任务读取失败" description={readApiError(query.error)} action={<Button type="button" onClick={() => void query.refetch()}>重试</Button>} /> : query.isPending ? <PageState tone="loading" title="正在读取在途任务" /> : <>
      {!query.data.items.length && <p>当前没有等待交接的在途任务。</p>}
      {query.data.items.map(task => <div className="office-resource-card" key={`${task.requestId}:${task.taskKey}`}><strong>事项 #{task.requestId} · {task.nodeKey}</strong><p>{task.assigneeName} · {task.active ? "当前待办" : "等待前序节点"}{task.dueAt && ` · 到期 ${formatBusinessDateTime(task.dueAt, user.businessTimeZone)}`}</p>{task.identityAvailable === false && <p role="status">签署身份已失效，请安排移交或重新审核授权。</p>}{task.authorizationEndsAt && <p>身份到期：{formatBusinessDateTime(task.authorizationEndsAt, user.businessTimeZone)}</p>}<Button type="button" onClick={() => setEditing(task)}>移交任务</Button></div>)}
      <Pagination pageNumber={page} pageSize={20} totalCount={query.data.totalCount} isBusy={query.isFetching} onPageChange={setPage} />
    </>}
    {editing && <Handover client={client} task={editing} onClose={() => setEditing(null)} onSaved={() => setEditing(null)} />}
  </details>;
}

function Handover({ client, task, onClose, onSaved }: { client: ExportDocManagerApiClient; task: UnitWorkflowTask; onClose: () => void; onSaved: () => void }) {
  const [toUserId, setToUserId] = useState(0);
  const [toContextId, setToContextId] = useState("");
  const [account, setAccount] = useState<UnitApproverOption>();
  const contexts = account?.contexts ?? [];
  const [note, setNote] = useState("");
  const operation = useOfficeOperation([["unit-workflow-tasks"], ["unit-workflow-summary"]]);
  return <OfficeDialog title={`移交事项 #${task.requestId} 的任务`} onClose={onClose} {...operation} protectChanges hasChanges={toUserId > 0 || note !== ""}>
    <form onSubmit={event => { event.preventDefault(); void operation.run(signal => client.reassignUnitWorkflowTask({ body: { requestId: task.requestId, requestKind: task.requestKind as UnitTaskReassignment["requestKind"], expectedVersion: task.versionNumber, taskKey: task.taskKey, fromUserId: task.assigneeId, toUserId, toContextId, note } }, { signal }), onSaved); }}>
      <fieldset disabled={operation.busy}><p>原责任人：{task.assigneeName}</p><ApprovalAccountPicker client={client} context={{kind:task.requestKind,requestId:task.requestId,taskKey:task.taskKey}} label="接任人" required values={[toUserId]} onChange={(ids,option)=>{setToUserId(ids[0]??0);setAccount(option);setToContextId(option?.contexts[0]?.id??"");}}/><OfficeField label="接任身份"><select value={toContextId} onChange={e => setToContextId(e.target.value)}>{contexts.map(c => <option key={c.id} value={c.id}>{c.name} · {c.departmentName || c.departmentId}</option>)}</select></OfficeField><OfficeField label="移交原因"><textarea required maxLength={500} value={note} onChange={e => setNote(e.target.value)} /></OfficeField></fieldset><OfficeSubmit busy={operation.busy} disabled={!toUserId || !toContextId} label="确认移交" />
    </form>
  </OfficeDialog>;
}
