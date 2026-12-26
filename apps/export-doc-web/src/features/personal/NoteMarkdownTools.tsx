import { useRef, useState } from "react";
import { Bold, Heading2, Italic, List, ListChecks, Quote, ImagePlus, Link2, Table2, Code, ListOrdered, Search } from "lucide-react";
import { IconButton } from "../../ui/Button.tsx";
import { isComposingKey } from "../../ui/keyboardEvent.ts";
import { Field } from "../../ui/primitives/Field.tsx";
import { NoteSearch } from "./NoteSearch.tsx";

const tools = [
  { label: "二级标题", icon: Heading2, marker: "## " },
  { label: "加粗", icon: Bold, marker: "**", shortcut: "b" },
  { label: "斜体", icon: Italic, marker: "_", shortcut: "i" },
  { label: "无序列表", icon: List, marker: "- " },
  { label: "清单", icon: ListChecks, marker: "- [ ] " },
  { label: "引用", icon: Quote, marker: "> " },
  { label: "编号列表", icon: ListOrdered, marker: "1. " },
  { label: "行内代码", icon: Code, marker: "`" },
];

function formatSelection(input: HTMLTextAreaElement, marker: string) {
  const { value, selectionStart: start, selectionEnd: end } = input;
  const selection = value.slice(start, end);
  if (!marker.endsWith(" ")) {
    const left = start - marker.length, right = end + marker.length;
    const wrapped = left >= 0 && value.startsWith(marker, left) && value.startsWith(marker, end);
    return wrapped
      ? { from: left, to: right, text: selection, cursor: left, length: selection.length }
      : { from: start, to: end, text: marker + selection + marker, cursor: start + marker.length, length: selection.length };
  }

  // Include complete lines, except the next one when a selection ends at its start.
  const from = value.slice(0, start).lastIndexOf("\n") + 1;
  const newline = value.indexOf("\n", selection.endsWith("\n") ? end - 1 : end);
  const to = newline < 0 ? value.length : newline;
  const lines = value.slice(from, to).split("\n");
  const prefix = /^(?:- \[[ xX]\] |[-*+] |\d+\. |#{1,6} |> )/;
  const matches = (line: string) => marker === "- [ ] " ? /^- \[[ xX]\] /.test(line) : line.match(prefix)?.[0] === marker;
  const remove = lines.every(matches);
  const text = lines.map(line => {
    if (!remove && matches(line)) return line;
    return (remove ? "" : marker) + line.replace(prefix, "");
  }).join("\n");
  if (start !== end) return { from, to, text, cursor: from, length: text.length };
  const cursor = Math.max(from + (remove ? 0 : marker.length), start + text.length - (to - from));
  return { from, to, text, cursor, length: 0 };
}

export function NoteMarkdownTools({ body, isNew, busy, onImage, onChange }: {
  body: string; isNew: boolean; onChange: (value: string) => void;
  busy: boolean; onImage: (file: File, insert: (text: string, body: string) => string) => Promise<void>;
}) {
  const editor = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const composing = useRef(false);
  const [error, setError] = useState("");
  const [searchOpen,setSearchOpen]=useState(false);
  function insert(text: string) {
    const input = editor.current; if (!input || composing.current) return;
    if (body.length - (input.selectionEnd-input.selectionStart) + text.length > input.maxLength) { setError("添加内容后超过正文容量，请缩短内容。"); return; }
    input.setRangeText(text,input.selectionStart,input.selectionEnd,"end");input.focus();onChange(input.value);
  }
  function image(file?: File) {
    const input = editor.current; if (!file || !input || busy || composing.current) return;
    const start=input.selectionStart,end=input.selectionEnd;
    void onImage(file,(text,current)=>{
      const result=current.slice(0,start)+text+current.slice(end);
      if(result.length>input.maxLength)throw new Error("插入图片后超过正文容量，请缩短内容。");
      return result;
    });
  }
  function apply(marker: string) {
    const input = editor.current;
    if (!input || composing.current) return;
    const { from, to, text, cursor, length } = formatSelection(input, marker);
    input.focus();
    if (input.value.length - (to - from) + text.length > input.maxLength) {
      setError(`添加格式后将超过正文 ${input.maxLength} 字符的限制，请缩短内容。`);
      return;
    }
    input.setRangeText(text, from, to);
    input.setSelectionRange(cursor, cursor + length);
    setError("");
    onChange(input.value);
  }
  return <>
    <div className="note-format" role="group" aria-label="Markdown 格式">
      {tools.map(({ label, marker, icon: Icon, shortcut }) =>
        <IconButton key={marker} label={label} disabled={busy} aria-keyshortcuts={shortcut && `Control+${shortcut} Meta+${shortcut}`}
          onMouseDown={event => event.preventDefault()} onClick={() => apply(marker)}>
          <Icon size={17} aria-hidden="true" />
        </IconButton>)}
      <IconButton label="插入链接" disabled={busy} onMouseDown={event=>event.preventDefault()} onClick={()=>{const input=editor.current;insert(`[${input?.value.slice(input.selectionStart,input.selectionEnd)||"链接文字"}](https://)`);}}><Link2 size={17} aria-hidden="true"/></IconButton>
      <IconButton label="插入表格" disabled={busy} onMouseDown={event=>event.preventDefault()} onClick={()=>insert("\n| 项目 | 内容 |\n| --- | --- |\n|  |  |\n")}><Table2 size={17} aria-hidden="true"/></IconButton>
      <IconButton label="插入代码块" disabled={busy} onMouseDown={event=>event.preventDefault()} onClick={()=>insert("\n```\n\n```\n")}><Code size={17} aria-hidden="true"/></IconButton>
      <IconButton label="添加图片" disabled={busy} onMouseDown={event=>event.preventDefault()} onClick={()=>picker.current?.click()}><ImagePlus size={17} aria-hidden="true"/></IconButton>
      <IconButton label="查找与替换" disabled={busy} aria-keyshortcuts="Control+f Meta+f" onClick={()=>setSearchOpen(true)}><Search size={17} aria-hidden="true"/></IconButton>
      <input ref={picker} type="file" hidden accept="image/png,image/jpeg" onChange={event=>{image(event.target.files?.[0]);event.target.value="";}}/>
    </div>
    <Field label="Markdown 正文" error={error}>
      <textarea ref={editor} className="markdown-input" autoFocus={isNew} rows={14} maxLength={12000} value={body}
        onPaste={event=>{const file=event.clipboardData.files[0];if(file?.type.startsWith("image/")&&!composing.current){event.preventDefault();image(file);}}}
        onDragOver={event=>{if(event.dataTransfer.types.includes("Files"))event.preventDefault();}}
        onDrop={event=>{const file=event.dataTransfer.files[0];if(file){event.preventDefault();image(file);}}}
        onCompositionStart={() => { composing.current = true; }}
        onCompositionEnd={() => { composing.current = false; }}
        onChange={event => { setError(""); onChange(event.target.value); }}
        onKeyDown={event => {
          if (isComposingKey(event.nativeEvent) || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
          if(event.key.toLowerCase()==="f"){event.preventDefault();setSearchOpen(true);return;}
          const tool = tools.find(item => item.shortcut === event.key.toLowerCase());
          if (tool) { event.preventDefault(); apply(tool.marker); }
        }} />
    </Field>
    {searchOpen&&<NoteSearch editor={editor} body={body} change={onChange} close={()=>setSearchOpen(false)}/>}
  </>;
}
