import { useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { ApiUserDto, ExportDocManagerApiClient, PersonalSave } from "../../api/index.ts";
import { usePermission } from "../../app/PermissionAccessContext.tsx";
import { useScopedSave } from "../../ui/useScopedSave.ts";
import { useUnsavedChangesGuard } from "../../ui/unsavedChangesGuard.tsx";
import { isAbortError } from "../../ui/useAbortableOperation.ts";
import { readApiError } from "../../ui/formUtils.ts";
import { useConfirmation } from "../../ui/confirmationContext.ts";

export function usePersonalDraft(client:ExportDocManagerApiClient,user:ApiUserDto,initial:PersonalSave,onSaved:(item:PersonalSave)=>void,onClose:()=>void) {
  const [draft,setDraft]=useState(initial),[baseline,setBaseline]=useState(initial);
  const [error,setError]=useState(""),[savedNotice,setSavedNotice]=useState("");
  const latest=useRef(draft);latest.current=draft;
  const receipt=useRef({body:"",key:""}),queries=useQueryClient();
  const requestConfirmation=useConfirmation();
  const canOperate=usePermission("common.personal","operate").allowed;
  const owner=useMemo(()=>({client,id:user.id,context:user.contextId,version:user.permissionSchemeVersion,canOperate}),[client,user.id,user.contextId,user.permissionSchemeVersion,canOperate]);
  const save=useScopedSave(`personal:${initial.id}`,owner);
  const {confirmDiscardChanges}=useUnsavedChangesGuard({isDirty:JSON.stringify(draft)!==JSON.stringify(baseline)});
  const close=()=>{if(!save.isSaving)void confirmDiscardChanges("关闭记录").then(ok=>{if(ok)onClose();});};
  const change=<K extends keyof PersonalSave>(key:K,value:PersonalSave[K])=>{
    setSavedNotice("");
    setDraft(current=>({...current,[key]:value}));
  };
  async function submit() {
    if(!canOperate)return;
    try{await save.run(async({signal,checkCurrent})=>{
      setError("");setSavedNotice("");const submitted={...draft},payload=JSON.stringify(submitted);
      if(receipt.current.body!==payload)receipt.current={body:payload,key:crypto.randomUUID()};
      const result=await client.savePersonalItem({body:{...submitted,commandKey:receipt.current.key}},{signal});
      checkCurrent();void queries.invalidateQueries({queryKey:["personal"]});
      const continued=JSON.stringify(latest.current)!==payload;
      const accepted={...submitted,id:result.id,expectedVersion:result.versionNumber};
      setBaseline(accepted);setDraft(current=>({...current,id:result.id,expectedVersion:result.versionNumber}));
      setSavedNotice(continued?"已保存，后续修改保留在草稿中。":"已保存");
      if(!continued)onSaved(accepted);
    });}catch(cause){if(!isAbortError(cause))setError(readApiError(cause));}
  }
  async function remove() {
    if(!canOperate||!draft.id)return;
    try{await save.run(async({signal,checkCurrent})=>{
      const accepted=await requestConfirmation({title:"删除笔记",description:`确认删除“${draft.title||"无标题笔记"}”？未保存的修改也会丢弃。`,confirmLabel:"删除",tone:"danger"});
      checkCurrent();if(!accepted)return;
      const body={id:draft.id,expectedVersion:draft.expectedVersion},payload=JSON.stringify(body);
      if(receipt.current.body!==payload)receipt.current={body:payload,key:crypto.randomUUID()};
      await client.removePersonalItem({body:{...body,commandKey:receipt.current.key}},{signal});checkCurrent();
      setBaseline(draft);void queries.invalidateQueries({queryKey:["personal"]});onClose();
    });}catch(cause){if(!isAbortError(cause))setError(readApiError(cause));}
  }
  return {draft,change,error,setError,savedNotice,canOperate,save,close,submit,remove};
}
