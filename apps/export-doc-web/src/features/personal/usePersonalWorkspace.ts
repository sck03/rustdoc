import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { ApiUserDto, ExportDocManagerApiClient, PersonalItem, PersonalSave } from "../../api/index.ts";
import { usePermission } from "../../app/PermissionAccessContext.tsx";
import { useRouteQuery } from "../../ui/useRouteQuery.ts";
import { useDebouncedValue } from "../../ui/useDebouncedValue.ts";
import { useScopedSave } from "../../ui/useScopedSave.ts";
import { useConfirmation } from "../../ui/confirmationContext.ts";
import { isAbortError } from "../../ui/useAbortableOperation.ts";
import { readApiError } from "../../ui/formUtils.ts";
import { calendarRange, personalDraft, positiveId, readPersonalView } from "./personalModel.ts";
import { usePersonalItems } from "./usePersonalItems.ts";

export function usePersonalWorkspace(client:ExportDocManagerApiClient,user:ApiUserDto) {
  const {params,update}=useRouteQuery();
  const view=readPersonalView(params.get("view"));
  const [keyword,setKeyword]=useState("");
  const [listName,setListName]=useState("");
  const debouncedKeyword=useDebouncedValue(keyword),debouncedList=useDebouncedValue(listName);
  const [editor,setEditor]=useState<PersonalSave|null>(null);
  const [error,setError]=useState("");
  const canEdit=usePermission("common.personal","operate").allowed;
  const queryClient=useQueryClient(),requestConfirmation=useConfirmation();
  const owner=useMemo(()=>({client,canEdit,id:user.id,context:user.contextId,version:user.permissionSchemeVersion}),[client,canEdit,user.id,user.contextId,user.permissionSchemeVersion]);
  const command=useScopedSave(`personal:${view}`,owner);
  const pageNumber=positiveId(params.get("pageNumber"))??1;
  const filter=params.get("filter")??"";
  const range=calendarRange(params.get("from")??user.businessDate,params.get("period")??"week");
  const query=usePersonalItems(client,user,{view:filter||(view==="notes"?"note":view==="calendar"?"":"task"),keyword:debouncedKeyword,listName:debouncedList,pageNumber,pageSize:20,
    ...(view!=="calendar"?{itemType:view==="notes"?"note":"task"}:{from:range.from,until:range.until})},view!=="today");
  const selectedId=positiveId(params.get("id"));
  const invalidId=params.has("id")&&!selectedId;
  const selected=usePersonalItems(client,user,{view:"all",id:selectedId??undefined,pageSize:1},Boolean(selectedId));

  async function act(item:PersonalItem,action:"complete"|"delete"|"snooze"|"acknowledge") {
    if(!canEdit)return;
    try { await command.run(async({signal,checkCurrent})=>{
      setError("");
      if(action==="delete") {
        const accepted=await requestConfirmation({title:"删除个人事项",description:`确认删除“${item.title}”？`,confirmLabel:"删除",tone:"danger"});
        checkCurrent();if(!accepted)return;
      }
      const commandKey=crypto.randomUUID();
      if(action==="delete")await client.removePersonalItem({body:{id:item.id,expectedVersion:item.versionNumber,commandKey}},{signal});
      else await client.savePersonalItem({body:{...personalDraft(item),commandKey,
        ...(action==="complete"?{completed:!item.completed}:action==="acknowledge"?{remindAt:""}:{remindAt:new Date(Date.now()+3600_000).toISOString()})}},{signal});
      checkCurrent();void queryClient.invalidateQueries({queryKey:["personal"]});
    });}catch(e){if(!isAbortError(e))setError(readApiError(e));}
  }
  return {params,update,view,keyword,setKeyword,listName,setListName,editor,setEditor,error,canEdit,command,pageNumber,filter,range,query,selected,invalidId,act};
}
