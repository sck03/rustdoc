import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ApiUserDto, ExportDocManagerApiClient, InformationArticle, PersonalSave, SourceSettings } from "../../api/index.ts";
import { usePermission } from "../../app/PermissionAccessContext.tsx";
import { queryPollingInterval } from "../../api/queryPollingPolicy.ts";
import { useRouteQuery } from "../../ui/useRouteQuery.ts";
import { useDebouncedValue } from "../../ui/useDebouncedValue.ts";
import { useScopedSave } from "../../ui/useScopedSave.ts";
import { useConfirmation } from "../../ui/confirmationContext.ts";
import { isAbortError } from "../../ui/useAbortableOperation.ts";
import { readApiError } from "../../ui/formUtils.ts";
import { newPersonal, positiveId } from "../personal/personalModel.ts";

export function useInformationWorkspace(client:ExportDocManagerApiClient,user:ApiUserDto) {
  const {params,update}=useRouteQuery(),view=params.get("view")??"subscribed";
  const [keyword,setKeyword]=useState(""),[market,setMarket]=useState("");
  const debouncedKeyword=useDebouncedValue(keyword),debouncedMarket=useDebouncedValue(market);
  const [error,setError]=useState(""),[subscription,setSubscription]=useState(false),[manual,setManual]=useState(false);
  const [sourceDraft,setSourceDraft]=useState<SourceSettings|null>(null),[task,setTask]=useState<PersonalSave|null>(null);
  const canEdit=usePermission("common.information","operate").allowed;
  const canManage=usePermission("common.information","manage").allowed;
  const canViewPersonal=usePermission("common.personal","view").allowed;
  const canWritePersonal=usePermission("common.personal","operate").allowed;
  const canTask=canViewPersonal&&canWritePersonal;
  const queries=useQueryClient(),requestConfirmation=useConfirmation();
  const owner=useMemo(()=>({client,canEdit,canManage,canTask,context:user.contextId,version:user.permissionSchemeVersion}),[client,canEdit,canManage,canTask,user.contextId,user.permissionSchemeVersion]);
  const command=useScopedSave(`information:${view}`,owner),pageNumber=positiveId(params.get("pageNumber"))??1;
  const root=["information",user.id,user.contextId,user.permissionSchemeVersion];
  const catalog=useQuery({queryKey:[...root,"catalog"],queryFn:({signal})=>client.getInformationCatalog({signal}),refetchInterval:query=>queryPollingInterval(query,60_000),refetchIntervalInBackground:false});
  const request={view:view==="sources"?"all":view,keyword:debouncedKeyword,market:debouncedMarket,source:params.get("source")??undefined,category:params.get("category")??undefined,unread:params.get("unread")==="true",pageNumber,pageSize:20};
  const articles=useQuery({queryKey:[...root,request],queryFn:({signal})=>client.listInformation(request,{signal}),enabled:view!=="sources",gcTime:0,refetchInterval:query=>queryPollingInterval(query,60_000),refetchIntervalInBackground:false});
  const id=positiveId(params.get("articleId"))??0,invalidId=params.has("articleId")&&!id;
  const detail=useQuery({queryKey:[...root,"article",id],queryFn:({signal})=>client.listInformation({view:"all",id,pageSize:1},{signal}),enabled:id>0,gcTime:0});

  async function run(work:(signal:AbortSignal,check:()=>void)=>Promise<void>) {
    try {await command.run(async({signal,checkCurrent})=>{
      setError("");await work(signal,checkCurrent);checkCurrent();void queries.invalidateQueries({queryKey:["information"]});
    });}catch(e){if(!isAbortError(e))setError(readApiError(e));}
  }
  function state(article:InformationArticle,read:boolean,favorite:boolean) {
    if(canEdit)void run(async(signal,check)=>{await client.setArticleState({body:{id:article.id,read,favorite,expectedVersion:article.versionNumber}},{signal});check();});
  }
  function convert(article:InformationArticle) {
    if(!canTask)return;
    void run(async(signal,check)=>{
      const existing=await client.listPersonalItems({view:"all",origin:`article:${article.id}`,pageSize:1},{signal});check();
      if(existing.totalCount){const accepted=await requestConfirmation({title:"已有个人事项",description:`此资讯已有 ${existing.totalCount} 条关联事项，仍要新建任务吗？`,confirmLabel:"新建另一项"});check();if(!accepted)return;}
      setTask({...newPersonal(),title:article.title,origin:`article:${article.id}`});
    });
  }
  function taskSaved(){setTask(null);void queries.invalidateQueries({queryKey:["personal"]});}
  return {params,update,view,keyword,setKeyword,market,setMarket,error,subscription,setSubscription,sourceDraft,setSourceDraft,task,setTask,manual,setManual,canEdit,canManage,canViewPersonal,canTask,command,pageNumber,catalog,articles,id,invalidId,detail,run,state,convert,taskSaved};
}
