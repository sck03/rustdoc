import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { ExportDocManagerApiClient, InformationCatalog, ManualInformation } from "../../api/index.ts";
import { Dialog } from "../../ui/primitives/Dialog.tsx";
import { Field, FormGrid } from "../../ui/primitives/Field.tsx";
import { Check } from "../../ui/primitives/Check.tsx";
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
    <fieldset className="information-subscriptions" disabled={save.isSaving}><legend>关注来源</legend>{catalog.sources.map(source=><Check className="information-source-option" key={source.key} checked={draft.sources.includes(source.key)} onChange={event=>setDraft(current=>({...current,sources:event.target.checked?[...current.sources,source.key]:current.sources.filter(key=>key!==source.key)}))}>{source.name}{!source.enabled?"（未启用）":""}</Check>)}</fieldset>
    <fieldset disabled={save.isSaving} className="information-source-fields"><FormGrid>{(["keywords","exclude","market"] as const).map((key,index)=><Field key={key} label={["关注关键词","排除关键词","市场或商品关键词"][index]} description={index===0?"多个词用逗号分隔，命中其中一个即可。":undefined}><input value={draft[key]} maxLength={key==="market"?100:300} onChange={event=>setDraft(current=>({...current,[key]:event.target.value}))}/></Field>)}</FormGrid></fieldset>
  </Dialog>;
}

export function ManualArticleEditor({client,catalog,onClose}:{client:ExportDocManagerApiClient;catalog:InformationCatalog;onClose:()=>void}){
  const initial:ManualInformation={sourceKey:"tax-policies",title:"",link:"",summary:"",publishedOn:""};
  const [draft,setDraft]=useState(initial);const [error,setError]=useState("");const queries=useQueryClient();const command=useScopedSave("manual-information",client);
  const {confirmDiscardChanges}=useUnsavedChangesGuard({isDirty:JSON.stringify(draft)!==JSON.stringify(initial)});
  const close=()=>{if(!command.isSaving)void confirmDiscardChanges().then(ok=>{if(ok)onClose();});};
  async function submit(){try{await command.run(async({signal,checkCurrent})=>{setError("");await client.saveManualInformation({body:draft},{signal});checkCurrent();void queries.invalidateQueries({queryKey:["information"]});onClose();});}catch(e){if(!isAbortError(e))setError(readApiError(e));}}
  return <Dialog title="登记原文" onClose={close} busy={command.isSaving} error={error} footer={<button type="submit" form="manual-information" className="command-button" disabled={command.isSaving}>保存资讯</button>}>
    <form id="manual-information" onSubmit={event=>{event.preventDefault();void submit();}}><fieldset disabled={command.isSaving} className="information-source-fields"><FormGrid>
      <Field label="来源"><select value={draft.sourceKey} onChange={event=>setDraft(current=>({...current,sourceKey:event.target.value}))}>{catalog.sources.map(source=><option key={source.key} value={source.key}>{source.name}</option>)}</select></Field>
      <Field label="发布日期（选填）"><input type="date" value={draft.publishedOn} onChange={event=>setDraft(current=>({...current,publishedOn:event.target.value}))}/></Field>
      <Field label="标题" wide><input required maxLength={240} value={draft.title} onChange={event=>setDraft(current=>({...current,title:event.target.value}))}/></Field>
      <Field label="HTTPS 原文链接" wide><input required type="url" maxLength={1024} value={draft.link} onChange={event=>setDraft(current=>({...current,link:event.target.value}))}/></Field>
      <Field label="允许展示的摘要（选填）" wide><textarea rows={4} maxLength={600} value={draft.summary} onChange={event=>setDraft(current=>({...current,summary:event.target.value}))}/></Field>
    </FormGrid></fieldset></form>
  </Dialog>;
}
