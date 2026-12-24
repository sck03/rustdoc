import { useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { ApiUserDto, ExportDocManagerApiClient, PersonalSave } from "../../api/index.ts";
import { Dialog } from "../../ui/primitives/Dialog.tsx";
import { Field, FormGrid } from "../../ui/primitives/Field.tsx";
import { CollapsibleSection } from "../../ui/primitives/Card.tsx";
import { useScopedSave } from "../../ui/useScopedSave.ts";
import { isAbortError } from "../../ui/useAbortableOperation.ts";
import { readApiError } from "../../ui/formUtils.ts";
import { InlineNotice } from "../../ui/PageState.tsx";
import { useUnsavedChangesGuard } from "../../ui/unsavedChangesGuard.tsx";
import { usePermission } from "../../app/PermissionAccessContext.tsx";
import { businessDateTimeLocalInputToIso, toBusinessDateTimeLocalInput } from "../../ui/businessTime.ts";

export function PersonalEditor({client,user,initial,onClose,onSaved}:{client:ExportDocManagerApiClient;user:ApiUserDto;initial:PersonalSave;onClose:()=>void;onSaved:()=>void}) {
  const [draft,setDraft]=useState(initial);
  const [baseline,setBaseline]=useState(initial);
  const [savedNotice,setSavedNotice]=useState("");
  const latest=useRef(draft);latest.current=draft;
  const [error,setError]=useState("");
  const queryClient=useQueryClient();
  const canOperate=usePermission("common.personal","operate").allowed;
  const owner=useMemo(()=>({client,id:user.id,context:user.contextId,version:user.permissionSchemeVersion,canOperate}),[client,user.id,user.contextId,user.permissionSchemeVersion,canOperate]);
  const save=useScopedSave(`personal:${initial.id}`,owner);
  const receipt=useRef({body:"",key:""});
  const dirty=JSON.stringify(draft)!==JSON.stringify(baseline);
  const {confirmDiscardChanges}=useUnsavedChangesGuard({isDirty:dirty});
  const close=()=>{if(!save.isSaving)void confirmDiscardChanges("关闭记录").then(accepted=>{if(accepted)onClose();});};
  const change=<K extends keyof PersonalSave>(key:K,value:PersonalSave[K])=>setDraft(current=>({...current,[key]:value}));
  async function submit() {
    if(!canOperate)return;
    try {await save.run(async({signal,checkCurrent})=>{
      setError(""); const submitted={...draft};
      const payload=JSON.stringify(submitted);
      if(receipt.current.body!==payload)receipt.current={body:payload,key:crypto.randomUUID()};
      const saved=await client.savePersonalItem({body:{...submitted,commandKey:receipt.current.key}},{signal});
      checkCurrent(); void queryClient.invalidateQueries({queryKey:["personal"]});
      const continued=JSON.stringify(latest.current)!==JSON.stringify(submitted);
      const accepted={...submitted,id:saved.id,expectedVersion:saved.versionNumber};
      setBaseline(accepted);setDraft(current=>({...current,id:saved.id,expectedVersion:saved.versionNumber}));
      if(continued)setSavedNotice("已保存，后续修改保留在当前草稿中。");else onSaved();
    });}catch(cause){if(!isAbortError(cause))setError(readApiError(cause));}
  }
  return <Dialog title={initial.id?"编辑个人事项":"快速记录"} onClose={close} busy={save.isSaving} error={error}
    footer={<><button type="button" className="command-button secondary" disabled={save.isSaving} onClick={close}>取消</button><button type="submit" form="personal-editor" className="command-button" disabled={save.isSaving||!canOperate}>{save.isSaving?"保存中":"保存"}</button></>}>
    <form id="personal-editor" onSubmit={event=>{event.preventDefault();void submit();}} onKeyDown={event=>{if(event.key==="Enter"&&event.nativeEvent.isComposing)event.preventDefault();}}>
      {savedNotice&&<InlineNotice tone="success" title="事项已保存">{savedNotice}</InlineNotice>}
      {!canOperate&&<InlineNotice tone="warning" title="当前身份没有操作权限">草稿仍保留，请核对权限后再保存。</InlineNotice>}
      <FormGrid>
        <Field label="类型"><select value={draft.itemType} onChange={event=>change("itemType",event.target.value)}><option value="task">任务</option><option value="event">日程</option><option value="note">随手记</option></select></Field>
        <Field label={draft.itemType==="note"?"标题（选填）":"标题"}><input autoFocus required={draft.itemType!=="note"} maxLength={180} value={draft.title} onChange={event=>change("title",event.target.value)} /></Field>
        <Field label="正文" wide><textarea rows={5} maxLength={12000} value={draft.body} onChange={event=>change("body",event.target.value)} /></Field>
        {draft.itemType!=="note"&&<><Field label={draft.itemType==="event"?"全天日期":"截止日期"}><input type="date" value={draft.dueOn} onChange={event=>change("dueOn",event.target.value)} /></Field>
          <Field label="提醒时刻"><input type="datetime-local" value={toBusinessDateTimeLocalInput(draft.remindAt,user.businessTimeZone)} onChange={event=>{try{change("remindAt",businessDateTimeLocalInputToIso(event.target.value,user.businessTimeZone,draft.remindAt)??"");setError("");}catch(e){setError(readApiError(e));}}} /></Field></>}
      </FormGrid>
      <CollapsibleSection title="时间与更多选项" error={Boolean(error)}>
        <FormGrid>
          {draft.itemType!=="note"&&["startAt","endAt"].filter(k=>draft.itemType==="event"||k==="startAt").map(k=>{const key=k as "startAt"|"endAt";return <Field key={key} label={key==="endAt"?"结束时刻":draft.itemType==="event"?"开始时刻":"截止时刻"}><input type="datetime-local" value={toBusinessDateTimeLocalInput(draft[key],user.businessTimeZone)} onChange={event=>{try{change(key,businessDateTimeLocalInputToIso(event.target.value,user.businessTimeZone,draft[key])??"");setError("");}catch(e){setError(readApiError(e));}}} /></Field>;})}
          <Field label="清单"><input maxLength={60} value={draft.listName} onChange={event=>change("listName",event.target.value)} /></Field>
          <Field label="标签"><input maxLength={256} value={draft.tags} onChange={event=>change("tags",event.target.value)} /></Field>
          <Field label="优先级"><select value={draft.priority} onChange={event=>change("priority",Number(event.target.value))}>{["普通","低","中","高"].map((name,index)=><option key={name} value={index}>{name}</option>)}</select></Field>
          <Field label="重复"><select value={draft.repeat} onChange={event=>change("repeat",event.target.value)}><option value="">不重复</option><option value="daily">每天</option><option value="weekly">每周</option><option value="monthly">每月</option></select></Field>
          <Field label="跳过日期"><input value={draft.skipDates.join(",")} onChange={event=>change("skipDates",event.target.value.split(/[,，]/).map(v=>v.trim()).filter(Boolean))} /></Field>
          <Field label="重复基准"><select value={String(draft.afterCompletion)} onChange={event=>change("afterCompletion",event.target.value==="true")}><option value="false">原定日期</option><option value="true">完成日期</option></select></Field>
          <label><input type="checkbox" checked={draft.pinned} onChange={event=>change("pinned",event.target.checked)} />置顶</label>
        </FormGrid>
        <Field label="子任务（每行一项）"><textarea rows={3} value={draft.steps.map(s=>s.text).join("\n")} onChange={event=>change("steps",event.target.value.split("\n").slice(0,60).map((text,index)=>({text,done:draft.steps[index]?.text===text&&draft.steps[index].done})))} /></Field>
        {draft.steps.map((step,index)=><label key={index}><input type="checkbox" checked={step.done} onChange={event=>change("steps",draft.steps.map((s,i)=>i===index?{...s,done:event.target.checked}:s))} />{step.text}</label>)}
      </CollapsibleSection>
    </form>
  </Dialog>;
}
