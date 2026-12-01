import type { ExportDocManagerApiClient, OaActorSelector } from "../../api/index.ts";
import { ApprovalAccountPicker, type CandidateContext } from "./ApprovalAccountPicker.tsx";
import { OfficeField } from "../office/OfficeUi.tsx";
import { PagedReferencePicker } from "./PagedReferencePicker.tsx";
export const approvalSources: Record<OaActorSelector["source"],string>={Named:"指定人员",DepartmentManager:"任职部门主负责人",DepartmentLeaders:"部门负责人与分管负责人",LineManager:"直属负责人",FunctionalManagers:"职能负责人",CompanyExecutive:"公司主负责人",CompanyLeaders:"公司负责人与分管负责人",Position:"岗位承担人",Responsibility:"业务职责承担人",ProjectLeader:"项目负责人",Handlers:"办理分工",Requester:"申请人员"};
export function ApprovalSourcePicker({client,source,sourceId,unitId,onChange}:{client:ExportDocManagerApiClient;source:OaActorSelector["source"];sourceId?:string|null;unitId?:number;onChange:(id:string|null)=>void}) {
  if(source!=="Position"&&source!=="Responsibility"&&source!=="ProjectLeader")return null;
  return <PagedReferencePicker key={JSON.stringify([unitId,source])} queryKey={["office","routing-sources",unitId,source]} load={(pageNumber,pageSize,signal)=>client.getOaRoutingSources({source,unitId,pageNumber,pageSize},{signal})} label="岗位／职责／项目" required value={sourceId} onChange={onChange} emptyLabel="选择有效来源"/>;
}
export function EscalationTargetEditor({client,value,onChange,unitId,companyCode,context}:{companyCode?:string;context?:CandidateContext;client:ExportDocManagerApiClient;value:OaActorSelector;onChange:(value:OaActorSelector)=>void;unitId?:number}) {
  return <><OfficeField label="升级责任来源"><select value={value.source} onChange={e=>onChange({source:e.target.value as OaActorSelector["source"],sourceId:null,userIds:[]})}>{Object.entries(approvalSources).filter(([v])=>v!=="Requester"&&v!=="Handlers").map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></OfficeField><ApprovalSourcePicker client={client} source={value.source} sourceId={value.sourceId} unitId={unitId} onChange={sourceId=>onChange({...value,sourceId})}/>{value.source==="Named"&&<ApprovalAccountPicker client={client} companyCode={companyCode} context={context} label="升级责任人员" multiple required values={value.userIds??[]} onChange={userIds=>onChange({...value,userIds})}/>}</>;
}
