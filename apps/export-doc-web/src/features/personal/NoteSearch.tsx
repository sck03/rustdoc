import { useState, type RefObject } from "react";
import { Dialog } from "../../ui/primitives/Dialog.tsx";
import { Field, FormGrid } from "../../ui/primitives/Field.tsx";

export function NoteSearch({ editor, body, change, close }: {
  editor: RefObject<HTMLTextAreaElement | null>; body: string; change: (body: string) => void; close: () => void;
}) {
  const [query,setQuery]=useState(""),[replacement,setReplacement]=useState(""),[error,setError]=useState("");
  function find() {
    const input=editor.current;if(!input||!query)return;
    const index=body.indexOf(query,input.selectionEnd),next=index>=0?index:body.indexOf(query);
    if(next<0){setError("没有找到匹配内容。");return;}
    setError("");input.setSelectionRange(next,next+query.length);
  }
  function replace(all:boolean) {
    const input=editor.current;if(!input||!query)return;
    const start=input.selectionStart,end=input.selectionEnd;
    if(!all&&body.slice(start,end)!==query){find();return;}
    const result=all?body.split(query).join(replacement):body.slice(0,start)+replacement+body.slice(end);
    if(result.length>12000){setError("替换后超过正文 12000 字符的容量限制。");return;}
    setError("");change(result);
  }
  return <Dialog title="查找与替换" onClose={close} error={error} footer={<>
    <button type="button" className="command-button secondary" disabled={!query} onClick={find}>查找下一项</button>
    <button type="button" className="command-button secondary" disabled={!query} onClick={()=>replace(false)}>替换本项</button>
    <button type="button" className="command-button" disabled={!query} onClick={()=>replace(true)}>全部替换</button>
  </>}><FormGrid><Field label="查找"><input autoFocus value={query} maxLength={12000} onChange={event=>setQuery(event.target.value)}/></Field>
    <Field label="替换为"><input value={replacement} maxLength={12000} onChange={event=>setReplacement(event.target.value)}/></Field></FormGrid></Dialog>;
}
