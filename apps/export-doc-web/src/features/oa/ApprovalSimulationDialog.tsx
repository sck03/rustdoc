import { Button } from "../../ui/Button.tsx";
import { useCallback, useState } from "react";
import type { ApiUserDto,ExportDocManagerApiClient,OaApprovalRule,OaSimulationResult,OaSimulationSample } from "../../api/index.ts";
import { OfficeDialog,OfficeField,OfficeSubmit } from "../office/OfficeUi.tsx";
import { useOfficeOperation } from "../office/useOfficeData.ts";
import { EmployeeAppointmentPicker } from "../organization/EmployeeAppointmentPicker.tsx";
import { OaApprovalSteps } from "./OaApprovalSteps.tsx";
import { businessDateTimeLocalInputToIso } from "../../ui/businessTime.ts";
import { readApiError } from "../../ui/formUtils.ts";
import { emptyOrganization, ReportingEditor } from "../office/PersonnelOrganizationEditor.tsx";
import { WorkflowProjectPicker } from "./WorkflowProjectPicker.tsx";
import { OaFormFields } from "./OaFormFields.tsx";
import { defaultGeneralCategory, workflowCategoryField } from "./oaCategories.ts";
import { HandlingServicePicker } from "./HandlingServicePicker.tsx";
import { addPublicationSample, type PublicationApplicant, type PublicationSample } from "./simulationSamples.ts";

export function ApprovalSimulationDialog({client,user,rule,onClose,onPublish,onCollect,initialApplicant=null,initialSamples=[],busy=false,error=""}:{client:ExportDocManagerApiClient;user:ApiUserDto;rule:OaApprovalRule;onClose:()=>void;onPublish?:(samples:OaSimulationSample[],activateAt?:string)=>Promise<void>;onCollect?:(samples:PublicationSample[])=>void;initialApplicant?:PublicationApplicant|null;initialSamples?:PublicationSample[];busy?:boolean;error?:string}) {
  const operation=useOfficeOperation([],false);
  const [choosing,setChoosing]=useState(false);
  const [applicant,setApplicant]=useState<PublicationApplicant|null>(initialApplicant);
  const collecting=!!onCollect||!!onPublish;
  const categoryField = workflowCategoryField(rule);
  const [category, setCategory] = useState(categoryField?.defaultValue ?? (rule.kind === "general" ? defaultGeneralCategory : ""));
  const [serviceId, setServiceId] = useState("");
  const [serviceRevision, setServiceRevision] = useState<number>();
  const [serviceReady, setServiceReady] = useState(false);
  const [amount,setAmount]=useState("0"),[currency,setCurrency]=useState("CNY"),[duration,setDuration]=useState("1");
  const hasAmount = rule.kind === "expense" || rule.kind === "purchase";
  const durationUnit = rule.kind === "overtime" ? "小时" : rule.kind === "leave" || rule.kind === "travel" ? "天" : null;
  const [isReturnable,setReturnable]=useState(true);
  const [formValues,setFormValues]=useState<import("../../api/index.ts").OaFormValues>({});
  const hiring=rule.kind==="personnel"&&rule.variant==="Hire";
  const [reporting,setReporting]=useState(emptyOrganization);
  const [projectId,setProjectId]=useState<string|null>(null);
  const [result,setResult]=useState<OaSimulationResult|null>(null);
  const updateServiceReady = useCallback((ready: boolean) => { setServiceReady(ready); if (!ready) setResult(null); }, []);
  const [samples,setSamples]=useState<PublicationSample[]>(initialSamples);
  const [timed,setTimed]=useState(false),[activateAt,setActivateAt]=useState("");
  const requiresService = rule.kind === "general" && rule.generalHandling?.[category as keyof NonNullable<typeof rule.generalHandling>] !== "ApprovalOnly";
  const canSimulate = Boolean(applicant) && (!requiresService || (serviceReady && serviceId && serviceRevision !== undefined));
  const submitted=applicant?{employeeId:applicant.id,appointmentId:applicant.appointmentId,amount,currency,duration,category,...(requiresService ? { serviceId, serviceRevision } : {}),isReturnable,projectId,formValues,...(hiring?{reporting:{managerEmployeeId:reporting.managerEmployeeId,managerAssignmentId:reporting.managerAssignmentId,functionalManagerEmployeeIds:reporting.functionalManagerEmployeeIds,functionalManagerAssignmentIds:reporting.functionalManagerAssignmentIds}}:{})}:null;
  return <><OfficeDialog title={`${onCollect?"设置发布样例":onPublish?"按样例发布":"模拟员工申请"} · ${rule.name}`} onClose={onClose} busy={busy||operation.busy} error={error||operation.error}>
    <p>选择员工及其任职，查看该员工发起申请时的路线。模拟不会创建正式申请。</p>
    {hiring&&<p>借用现有任职的单位与部门，按下面填写的拟入职汇报关系验证路线。</p>}
    <form onSubmit={event=>{event.preventDefault();if(!submitted||!canSimulate)return;void operation.run(signal=>client.simulateOaDefinition({body:{definition:rule,...submitted}},{signal}),setResult,false);}}>
      <fieldset disabled={busy||operation.busy} className="office-form-grid">
        <div className="office-field-wide"><strong>申请人：{applicant?.name??"尚未选择"}</strong><p>申请人任职：{applicant?.appointmentLabel??"尚未选择"}</p><Button type="button" onClick={()=>setChoosing(true)}>选择申请人</Button></div>
        {rule.form&&<OaFormFields required form={rule.form} values={formValues} client={client} company={user.companyScope} onChange={value=>{setFormValues(value);setResult(null);}}/>}
        {hiring&&<div className="office-field-wide"><ReportingEditor client={client} company={user.companyScope} personnel={false} label="拟入职汇报关系" value={reporting} onChange={next=>{setReporting(current=>({...current,...next}));setResult(null);}}/></div>}
        {!hiring&&<WorkflowProjectPicker client={client} user={user} kind={rule.kind} employeeId={applicant?.id} appointmentId={applicant?.appointmentId} value={projectId} onChange={value=>{setProjectId(value);setResult(null);}}/>}
        {hasAmount&&<><OfficeField label="原币金额"><input required inputMode="decimal" value={amount} onChange={e=>{setAmount(e.target.value);setResult(null);}}/></OfficeField><OfficeField label="币种"><select value={currency} onChange={e=>{setCurrency(e.target.value);setResult(null);}}>{["CNY","USD","EUR","HKD","JPY","GBP"].map(code=><option key={code}>{code}</option>)}</select></OfficeField></>}
        {durationUnit&&<OfficeField label={`时长（${durationUnit}）`}><input required inputMode="decimal" value={duration} onChange={e=>{setDuration(e.target.value);setResult(null);}}/></OfficeField>}
        {categoryField && <OfficeField label={categoryField.label}>
          <select value={category} onChange={event => { setCategory(event.target.value); setServiceId(""); setServiceRevision(undefined); setServiceReady(false); setResult(null); }}>
            {Object.entries(categoryField.options).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
          </select>
        </OfficeField>}
        {rule.kind === "general" && (!requiresService ? <p className="office-muted">此类别仅审批，无需办理事项。</p> : <HandlingServicePicker key={category} client={client} user={user} category={category as import("../../api/index.ts").OfficeHandlingService["category"]} value={serviceId} autoSelect expectedRevision={serviceRevision} onReadyChange={updateServiceReady} onChange={(value, revision) => { setServiceId(value); setServiceRevision(revision); setServiceReady(false); setResult(null); }}/>) }
        {rule.kind==="supply"&&<label className="checkbox-field"><input type="checkbox" checked={isReturnable} onChange={e=>{setReturnable(e.target.checked);setResult(null);}}/>模拟借用并归还</label>}
      </fieldset><OfficeSubmit busy={busy||operation.busy} disabled={!canSimulate} label="查看模拟路线"/>
    </form>
    {result&&<><OaApprovalSteps plan={result.approvalPlan} notes={result.notes} user={user}/>{collecting&&<Button type="button" variant="primary" disabled={busy||operation.busy||samples.length>=20} onClick={()=>{if(submitted)setSamples(current=>addPublicationSample(current,submitted,`${applicant!.name} · ${applicant!.appointmentLabel}`,result.catalogRevision));}}>保留此发布样例</Button>}</>}
    {collecting&&<form onSubmit={e=>{e.preventDefault();if(!samples.length)return;if(onCollect){onCollect(samples);return;}try{const at=timed?businessDateTimeLocalInputToIso(activateAt,user.businessTimeZone):undefined;if(timed&&!at)return;void onPublish?.(samples.map(s=>s.sample),at??undefined);}catch(cause){const input=e.currentTarget.querySelector<HTMLInputElement>('input[type="datetime-local"]');input?.setCustomValidity(readApiError(cause));input?.reportValidity();}}}>
      <fieldset disabled={busy||operation.busy}><legend>发布样例（{samples.length}／20）</legend><p>至少保留一个已通过的样例；建议覆盖默认分支、金额边界与不同申请任职。</p><ul>{samples.map((entry, i) => <li key={i}>
        {entry.name}
        {categoryField && entry.sample.category && ` · ${categoryField.options[entry.sample.category]}`}
        {hasAmount && ` · ${entry.sample.currency} ${entry.sample.amount}`}
        {durationUnit && ` · ${entry.sample.duration} ${durationUnit}`}
        <Button type="button" onClick={() => setSamples(current => current.filter((_, j) => i !== j))}>移除样例</Button>
      </li>)}</ul>
        {!onCollect&&<OfficeField label="启用方式"><select value={timed?"scheduled":"now"} onChange={e=>setTimed(e.target.value==="scheduled")}><option value="now">立即启用</option><option value="scheduled">定时启用</option></select></OfficeField>}
        {timed&&<OfficeField label={`启用时间（${user.businessTimeZone}）`}><input type="datetime-local" required value={activateAt} onChange={e=>setActivateAt(e.target.value)} onInput={e=>e.currentTarget.setCustomValidity("")}/></OfficeField>}
      </fieldset><OfficeSubmit busy={busy||operation.busy} disabled={!samples.length} label={onCollect?"确认发布样例":timed?"保存并定时启用":"保存并发布此流程"}/>
    </form>}
  </OfficeDialog>{choosing&&<EmployeeAppointmentPicker title="选择申请人及任职" client={client} companyCode={user.companyScope} onClose={()=>setChoosing(false)} onSelect={person=>{setApplicant({id:person.id,appointmentId:person.appointmentId,name:person.fullName,appointmentLabel:[user.companyScope,person.departmentName,person.jobTitle].filter(Boolean).join(" · ")});setProjectId(null);setResult(null);setChoosing(false);}}/>}</>;
}
