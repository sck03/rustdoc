import { useMemo, useState } from "react";
import type { ApiUserDto, ExportDocManagerApiClient, PersonalSave } from "../../api/index.ts";
import { usePermission } from "../../app/PermissionAccessContext.tsx";
import { useScopedSave } from "../../ui/useScopedSave.ts";
import { useConfirmation } from "../../ui/confirmationContext.ts";
import { isAbortError } from "../../ui/useAbortableOperation.ts";
import { readApiError } from "../../ui/formUtils.ts";
import { PersonalEditor } from "./PersonalEditor.tsx";
import { newPersonal } from "./personalModel.ts";

function usePersonalLink(client:ExportDocManagerApiClient,origin:string,title:string,body:string,user?:ApiUserDto) {
  const canView=usePermission("common.personal","view").allowed;
  const canOperate=usePermission("common.personal","operate").allowed;
  const allowed=canView&&canOperate&&/^[a-z-]+:[1-9]\d*$/.test(origin);
  const owner=useMemo(()=>({client,origin,allowed,user:user?.id,context:user?.contextId}),[client,origin,allowed,user?.id,user?.contextId]);
  const command=useScopedSave(`personal-link:${origin}`,owner);
  const requestConfirmation=useConfirmation();
  const [editor,setEditor]=useState<{user:ApiUserDto;initial:PersonalSave}|null>(null);
  const [error,setError]=useState("");
  async function open() {
    if(!allowed)return;
    try{await command.run(async({signal,checkCurrent})=>{
      setError("");const current=user??await client.getCurrentUser({signal});checkCurrent();
      const existing=await client.listPersonalItems({view:"all",origin,pageSize:1},{signal});checkCurrent();
      if(existing.totalCount){const accepted=await requestConfirmation({title:"已有个人事项",description:`此记录已有 ${existing.totalCount} 条关联事项，仍要新建任务吗？`,confirmLabel:"新建另一项"});checkCurrent();if(!accepted)return;}
      setEditor({user:current,initial:{...newPersonal(),title:Array.from(title).slice(0,180).join(""),body:Array.from(body).slice(0,12000).join(""),origin,originContext:current.contextId??""}});
    });}catch(e){if(!isAbortError(e))setError(readApiError(e));}
  }
  return {allowed,busy:command.isSaving,open,error,editor,close:()=>setEditor(null)};
}

export function PersonalLinkButton({client,origin,title,body="",user}:{client:ExportDocManagerApiClient;origin:string;title:string;body?:string;user?:ApiUserDto}) {
  const model=usePersonalLink(client,origin,title,body,user);
  if(!model.allowed)return null;
  return <><button type="button" className="command-button secondary" disabled={model.busy} onClick={()=>void model.open()}>加入个人任务</button>
    {model.error&&<span role="alert">{model.error}</span>}
    {model.editor&&<PersonalEditor client={client} user={model.editor.user} initial={model.editor.initial} onClose={model.close} onSaved={model.close}/>}</>;
}
