import type { ApiUserDto, ExportDocManagerApiClient, PersonalSave } from "../../api/index.ts";
import { Dialog } from "../../ui/primitives/Dialog.tsx";
import { Field, FormGrid } from "../../ui/primitives/Field.tsx";
import { CollapsibleSection } from "../../ui/primitives/Card.tsx";
import { Check } from "../../ui/primitives/Check.tsx";
import { InlineNotice } from "../../ui/PageState.tsx";
import { businessDateTimeLocalInputToIso, toBusinessDateTimeLocalInput } from "../../ui/businessTime.ts";
import { usePersonalDraft } from "./usePersonalDraft.ts";
import { movePersonalDate } from "./personalTime.ts";

export function PersonalEditor({client,user,initial,onClose,onSaved}:{client:ExportDocManagerApiClient;user:ApiUserDto;initial:PersonalSave;onClose:()=>void;onSaved:()=>void}) {
  const {draft,change,error,setError,savedNotice,canOperate,save,close,submit,needsReceipt}=usePersonalDraft(client,user,initial,onSaved,onClose);
  function timeField(key:"startAt"|"endAt"|"remindAt",label:string) {
    return <Field label={label}><input type="datetime-local" value={toBusinessDateTimeLocalInput(draft[key],user.businessTimeZone)} onChange={event=>{
      try{change(key,businessDateTimeLocalInputToIso(event.target.value,user.businessTimeZone,draft[key])??"");setError("");}catch(e){setError(String(e instanceof Error?e.message:e));}
    }}/></Field>;
  }
  return <Dialog title={initial.id?"编辑安排":"新建安排"} onClose={close} busy={save.isSaving} error={error}
    footer={<><button type="button" className="command-button secondary" disabled={save.isSaving} onClick={close}>取消</button><button type="submit" form="personal-editor" className="command-button" disabled={save.isSaving||!canOperate}>{save.isSaving?"保存中":needsReceipt?"核对上次操作":"保存"}</button></>}>
    <form id="personal-editor" onSubmit={event=>{event.preventDefault();void submit();}} onKeyDown={event=>{if(event.key==="Enter"&&event.nativeEvent.isComposing)event.preventDefault();}}>
      {savedNotice&&<InlineNotice tone="success" title={savedNotice}>{null}</InlineNotice>}
      {!canOperate&&<InlineNotice tone="warning" title="当前身份没有操作权限">草稿仍保留，请核对权限后再保存。</InlineNotice>}
      <FormGrid>
        <Field label="安排类型"><select value={draft.itemType} onChange={event=>{change("itemType",event.target.value);if(event.target.value==="task")change("endAt","");}}><option value="task">提醒事项</option><option value="event">日程</option></select></Field>
        <Field label="标题"><input autoFocus required maxLength={180} value={draft.title} onChange={event=>change("title",event.target.value)}/></Field>
        <Field label="日期"><input type="date" value={draft.dueOn} onChange={event=>{try{const next=movePersonalDate(draft,event.target.value,user.businessTimeZone);for(const key of ["dueOn","startAt","endAt","remindAt"] as const)change(key,next[key]);setError("");}catch(cause){setError(cause instanceof Error?cause.message:String(cause));}}}/></Field>
        {timeField("remindAt","提醒时刻")}
        {draft.itemType==="event"&&<>{timeField("startAt","开始时刻")}{timeField("endAt","结束时刻")}</>}
        <Field label="备注" wide><textarea rows={3} maxLength={12000} value={draft.body} onChange={event=>change("body",event.target.value)}/></Field>
        <Field label="重复"><select value={draft.repeat} onChange={event=>change("repeat",event.target.value)}><option value="">不重复</option><option value="daily">每天</option><option value="weekly">每周</option><option value="monthly">每月</option></select></Field>
        <Check checked={draft.pinned} onChange={event=>change("pinned",event.target.checked)}>置顶</Check>
      </FormGrid>
      <CollapsibleSection title="更多选项" error={Boolean(error)}><FormGrid>
        {draft.itemType==="task"&&timeField("startAt","指定时刻")}
        <Field label="分类"><input maxLength={60} value={draft.listName} onChange={event=>change("listName",event.target.value)}/></Field>
        <Field label="标签"><input maxLength={256} value={draft.tags} onChange={event=>change("tags",event.target.value)}/></Field>
        <Field label="优先级"><select value={draft.priority} onChange={event=>change("priority",Number(event.target.value))}>{["普通","低","中","高"].map((name,index)=><option key={name} value={index}>{name}</option>)}</select></Field>
        <Field label="跳过日期"><input value={draft.skipDates.join(",")} onChange={event=>change("skipDates",event.target.value.split(/[,，]/).map(v=>v.trim()).filter(Boolean))}/></Field>
        <Field label="重复基准"><select value={String(draft.afterCompletion)} onChange={event=>change("afterCompletion",event.target.value==="true")}><option value="false">原定日期</option><option value="true">完成日期</option></select></Field>
      </FormGrid>
      <section className="personal-steps" aria-label="子任务"><div className="toolbar"><h3>子任务</h3><button type="button" className="text-button" disabled={!canOperate||draft.steps.length>=60} onClick={()=>change("steps",[...draft.steps,{text:"",done:false}])}>添加子任务</button></div>{draft.steps.map((step,index)=><div className="personal-step" key={index}><Check checked={step.done} onChange={event=>change("steps",draft.steps.map((s,i)=>i===index?{...s,done:event.target.checked}:s))}>完成</Check><input aria-label={`子任务 ${index+1}`} maxLength={240} value={step.text} onChange={event=>change("steps",draft.steps.map((s,i)=>i===index?{...s,text:event.target.value}:s))}/><button type="button" className="text-button" onClick={()=>change("steps",draft.steps.filter((_,i)=>i!==index))}>删除</button></div>)}</section>
      </CollapsibleSection>
    </form>
  </Dialog>;
}
