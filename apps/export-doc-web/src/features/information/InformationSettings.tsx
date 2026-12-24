import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { ExportDocManagerApiClient, InformationCatalog, SourceSettings, ManualInformation } from "../../api/index.ts";
import { Dialog } from "../../ui/primitives/Dialog.tsx";
import { Field, FormGrid } from "../../ui/primitives/Field.tsx";
import { useScopedSave } from "../../ui/useScopedSave.ts";
import { useUnsavedChangesGuard } from "../../ui/unsavedChangesGuard.tsx";
import { isAbortError } from "../../ui/useAbortableOperation.ts";
import { readApiError } from "../../ui/formUtils.ts";

export function SubscriptionEditor({client,catalog,onClose}:{client:ExportDocManagerApiClient;catalog:InformationCatalog;onClose:()=>void}) {
  const [draft,setDraft]=useState(catalog.preferences); const [error,setError]=useState("");
  const save=useScopedSave("information-subscription",client);const queries=useQueryClient();
  const {confirmDiscardChanges}=useUnsavedChangesGuard({isDirty:JSON.stringify(draft)!==JSON.stringify(catalog.preferences)});
  const close=()=>{if(!save.isSaving)void confirmDiscardChanges().then(ok=>{if(ok)onClose();});};
  async function submit(){try{await save.run(async({signal,checkCurrent})=>{
    const {versionNumber,...settings}=draft;
    await client.saveInformationPreferences({body:{...settings,expectedVersion:versionNumber}},{signal});checkCurrent();
    void queries.invalidateQueries({queryKey:["information"]});onClose();
  });}catch(e){if(!isAbortError(e))setError(readApiError(e));}}
  return <Dialog title="管理订阅" onClose={close} busy={save.isSaving} error={error} footer={<button className="command-button" type="button" disabled={save.isSaving} onClick={()=>void submit()}>保存订阅</button>}>
    <fieldset><legend>关注来源</legend>{catalog.sources.map(source=><label className="information-source-option" key={source.key}><input type="checkbox" checked={draft.sources.includes(source.key)} onChange={event=>setDraft(current=>({...current,sources:event.target.checked?[...current.sources,source.key]:current.sources.filter(key=>key!==source.key)}))}/>{source.name}{!source.enabled?"（未启用）":""}</label>)}</fieldset>
    <FormGrid>{(["keywords","exclude","market"] as const).map((key,index)=><Field key={key} label={["关注关键词","排除关键词","市场或商品关键词"][index]} description={index===0?"多个词用逗号分隔，命中其中一个即可。":undefined}><input value={draft[key]} maxLength={key==="market"?100:300} onChange={event=>setDraft(current=>({...current,[key]:event.target.value}))}/></Field>)}</FormGrid>
    <label><input type="checkbox" checked={draft.digest} onChange={event=>setDraft(current=>({...current,digest:event.target.checked}))}/>每日摘要</label>
  </Dialog>;
}

export function SourceEditor({client,initial,onClose}:{client:ExportDocManagerApiClient;initial:SourceSettings;onClose:()=>void}) {
  const [draft,setDraft]=useState(initial);const [error,setError]=useState("");const [sample,setSample]=useState<string[]>([]);
  const [accepted,setAccepted]=useState(false);const queries=useQueryClient();
  const owner=useMemo(()=>({client,key:initial.key}),[client,initial.key]);const command=useScopedSave("information-source",owner);
  const {confirmDiscardChanges}=useUnsavedChangesGuard({isDirty:JSON.stringify(initial)!==JSON.stringify(draft)});
  const close=()=>{if(!command.isSaving)void confirmDiscardChanges().then(ok=>{if(ok)onClose();});};
  const thirdParty=draft.url.includes("chwang.com");
  async function run(preview:boolean){try{await command.run(async({signal,checkCurrent})=>{
    setError("");if(draft.enabled&&thirdParty&&!accepted)throw new Error("启用出海网前，请确认组织内部免费使用或已取得商业交付书面授权。");
    if(preview){const result=await client.previewInformationSource({body:draft},{signal});checkCurrent();setSample(result.titles);}
    else{await client.saveInformationSource({body:draft},{signal});checkCurrent();void queries.invalidateQueries({queryKey:["information"]});onClose();}
  });}catch(e){if(!isAbortError(e))setError(readApiError(e));}}
  return <Dialog title="资讯来源" onClose={close} busy={command.isSaving} error={error} footer={<><button type="button" className="command-button secondary" disabled={command.isSaving} onClick={()=>void run(true)}>验证样本</button><button type="submit" form="source-settings" className="command-button" disabled={command.isSaving}>保存来源</button></>}>
    <form id="source-settings" onSubmit={event=>{event.preventDefault();void run(false);}}><FormGrid>
      <Field label="标识"><input required maxLength={64} pattern="[a-z0-9-]+" disabled={initial.expectedVersion>0} value={draft.key} onChange={event=>setDraft(current=>({...current,key:event.target.value}))}/></Field>
      <Field label="名称"><input required maxLength={80} value={draft.name} onChange={event=>setDraft(current=>({...current,name:event.target.value}))}/></Field>
      <Field label="公开 HTTPS 地址" wide><input type="url" required maxLength={1024} value={draft.url} onChange={event=>{setSample([]);setAccepted(false);setDraft(current=>({...current,url:event.target.value}));}}/></Field>
      <Field label="主题"><input maxLength={60} value={draft.category} onChange={event=>setDraft(current=>({...current,category:event.target.value}))}/></Field>
      <label><input type="checkbox" checked={draft.enabled} onChange={event=>setDraft(current=>({...current,enabled:event.target.checked}))}/>启用定时采集</label>
    </FormGrid>{thirdParty&&<label><input type="checkbox" checked={accepted} onChange={event=>setAccepted(event.target.checked)}/>用于组织内部免费使用，或已取得商业交付书面授权</label>}</form>
    {sample.length>0&&<ul>{sample.map((title,index)=><li key={index}>{title}</li>)}</ul>}
  </Dialog>;
}

export function ManualArticleEditor({client,catalog,onClose}:{client:ExportDocManagerApiClient;catalog:InformationCatalog;onClose:()=>void}){
  const initial:ManualInformation={sourceKey:"tax-policies",title:"",link:"",summary:"",publishedOn:""};
  const [draft,setDraft]=useState(initial);const [error,setError]=useState("");const queries=useQueryClient();const command=useScopedSave("manual-information",client);
  const {confirmDiscardChanges}=useUnsavedChangesGuard({isDirty:JSON.stringify(draft)!==JSON.stringify(initial)});
  const close=()=>{if(!command.isSaving)void confirmDiscardChanges().then(ok=>{if(ok)onClose();});};
  async function submit(){try{await command.run(async({signal,checkCurrent})=>{setError("");await client.saveManualInformation({body:draft},{signal});checkCurrent();void queries.invalidateQueries({queryKey:["information"]});onClose();});}catch(e){if(!isAbortError(e))setError(readApiError(e));}}
  return <Dialog title="登记原文" onClose={close} busy={command.isSaving} error={error} footer={<button type="submit" form="manual-information" className="command-button" disabled={command.isSaving}>保存资讯</button>}>
    <form id="manual-information" onSubmit={event=>{event.preventDefault();void submit();}}><FormGrid>
      <Field label="来源"><select value={draft.sourceKey} onChange={event=>setDraft(current=>({...current,sourceKey:event.target.value}))}>{catalog.sources.map(source=><option key={source.key} value={source.key}>{source.name}</option>)}</select></Field>
      <Field label="发布日期（选填）"><input type="date" value={draft.publishedOn} onChange={event=>setDraft(current=>({...current,publishedOn:event.target.value}))}/></Field>
      <Field label="标题" wide><input required maxLength={240} value={draft.title} onChange={event=>setDraft(current=>({...current,title:event.target.value}))}/></Field>
      <Field label="HTTPS 原文链接" wide><input required type="url" maxLength={1024} value={draft.link} onChange={event=>setDraft(current=>({...current,link:event.target.value}))}/></Field>
      <Field label="允许展示的摘要（选填）" wide><textarea rows={4} maxLength={600} value={draft.summary} onChange={event=>setDraft(current=>({...current,summary:event.target.value}))}/></Field>
    </FormGrid></form>
  </Dialog>;
}
