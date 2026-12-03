import { useState } from "react";
import type { ApiUserDto, ExportDocManagerApiClient, OaApprovalSettings } from "../../api/index.ts";
import { Button } from "../../ui/Button.tsx";
import { InlineNotice } from "../../ui/PageState.tsx";
import { ResponsiveTableFrame } from "../../ui/ResponsiveTable.tsx";
import { formatErrorResponse } from "../../ui/formUtils.ts";
import { OfficeDialog, OfficeField } from "../office/OfficeUi.tsx";
import { EmployeeAppointmentPicker } from "../organization/EmployeeAppointmentPicker.tsx";
import { ApprovalSimulationDialog } from "./ApprovalSimulationDialog.tsx";
import { useApprovalDeployment } from "./useApprovalDeployment.ts";

export function ApprovalDeploymentDialog({ client, user, settings, action, onClose, onSaved }: {
  client: ExportDocManagerApiClient; user: ApiUserDto; settings: OaApprovalSettings;
  action: "Publish" | "Disable"; onClose: () => void; onSaved: (settings: OaApprovalSettings) => void;
}) {
  const publishing = action === "Publish";
  const verb = publishing ? "发布" : "停用";
  const model = useApprovalDeployment(client, settings, action, saved => { onSaved(saved); onClose(); });
  const { selected, result, operation, select, preview, ready, apply } = model;
  const [choosing, setChoosing] = useState(false);
  const [editing, setEditing] = useState<string>();
  const editingRule = settings.rules.find(rule => rule.key === editing);
  const [keyword, setKeyword] = useState("");
  const enabled = new Set(settings.publications.filter(row => row.enabled).map(row => row.key));
  const visible = settings.rules.filter(rule => (publishing || enabled.has(rule.key)) && rule.name.includes(keyword.trim()));
  const passed = result?.items.filter(item => item.ready) ?? [];
  return <><OfficeDialog title={`批量${verb}流程`} wide busy={operation.busy} error={operation.error} onClose={onClose}>
    {publishing ? <p className="office-muted">选择申请人及任职用于发布预检，后续业务仍由实际申请人发起。</p>
      : <InlineNotice tone="warning">所选流程停止接收新申请，在途申请继续按原发布版本办理。</InlineNotice>}
    <fieldset disabled={operation.busy}>
      <legend>选择流程（{selected.length}／50）</legend>
      <OfficeField label="搜索流程名称"><input type="search" value={keyword} maxLength={100} onChange={event => setKeyword(event.target.value)}/></OfficeField>
      <div className="office-card-actions"><Button type="button" disabled={!visible.length} onClick={() => select(visible.slice(0, 50).map(rule => rule.key))}>选择筛选结果（最多 50 个）</Button><Button type="button" disabled={!selected.length} onClick={() => select([])}>清除选择</Button></div>
      <div className="office-form-grid">{visible.map(rule => <label key={rule.key} className="checkbox-field"><input type="checkbox" checked={selected.includes(rule.key)} disabled={!selected.includes(rule.key) && selected.length >= 50} onChange={event => select(event.target.checked ? [...selected, rule.key] : selected.filter(key => key !== rule.key))}/>{rule.name}</label>)}</div>
      {!visible.length && <p>{keyword.trim() ? "没有匹配的流程" : "当前没有可选流程"}</p>}
      {publishing && <>
        <p><strong>申请人：{model.applicant?.name ?? "尚未选择"}</strong></p>
        <p>申请人任职：{model.applicant?.appointmentLabel ?? "尚未选择"}</p>
        <Button type="button" onClick={() => setChoosing(true)}>选择申请人</Button>
        {settings.rules.filter(rule => selected.includes(rule.key)).map(rule => <div key={rule.key} className="office-card-actions">
          <span>{rule.name} · 发布样例 {model.samples[rule.key]?.length ?? 0} 个</span>
          <Button type="button" disabled={!model.applicant} onClick={() => setEditing(rule.key)}>{`设置发布样例 · ${rule.name}`}</Button>
        </div>)}
      </>}
      <Button type="button" disabled={!model.canPreview} onClick={preview}>{publishing ? "预检流程配置" : "预检停用条件"}</Button>
    </fieldset>
    {result && <><ResponsiveTableFrame mobileLayout="cards"><table aria-label={`${verb}预检结果`}><thead><tr><th>流程</th><th>预检结果</th><th>原因与处理建议</th></tr></thead><tbody>{result.items.map(item => <tr key={item.definitionKey}><td data-label="流程">{item.name}</td><td data-label="预检结果">{item.ready ? `可${verb}` : "未通过"}</td><td data-label="原因与处理建议">{item.failure ? formatErrorResponse(item.failure, false) : "—"}</td></tr>)}</tbody></table></ResponsiveTableFrame>
      <p className="office-muted">确认后再次核对配置与权限；任一流程未通过，本批不会提交。</p>
      {!ready && passed.length > 0 && <Button type="button" onClick={() => select(passed.map(item => item.definitionKey))}>仅保留通过的流程</Button>}
      <Button type="button" variant="primary" busy={operation.busy} disabled={!ready} onClick={apply}>{`确认${verb} ${result.items.length} 个流程`}</Button>
    </>}
  </OfficeDialog>
    {choosing && <EmployeeAppointmentPicker title="选择申请人及任职" client={client} companyCode={user.companyScope} onClose={() => setChoosing(false)} onSelect={person => {
      model.chooseApplicant({ id: person.id, appointmentId: person.appointmentId, name: person.fullName, appointmentLabel: [user.companyScope, person.departmentName, person.jobTitle].filter(Boolean).join(" · ") }); setChoosing(false);
    }}/>}
    {editingRule && <ApprovalSimulationDialog key={editingRule.key} client={client} user={user} rule={editingRule} initialApplicant={model.applicant} initialSamples={model.samples[editingRule.key]} onClose={() => setEditing(undefined)} onCollect={samples => { model.collect(editingRule.key, samples); setEditing(undefined); }}/>}
  </>;
}
