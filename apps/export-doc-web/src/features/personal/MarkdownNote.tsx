import { createElement, useState } from "react";
import { Maximize2, Minimize2, Trash2, X } from "lucide-react";
import ReactMarkdown, { defaultUrlTransform, type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import type { ApiUserDto, ExportDocManagerApiClient, PersonalSave } from "../../api/index.ts";
import { Button, IconButton } from "../../ui/Button.tsx";
import { Field } from "../../ui/primitives/Field.tsx";
import { Check } from "../../ui/primitives/Check.tsx";
import { InlineNotice } from "../../ui/PageState.tsx";
import { ExternalAnchor } from "../../ui/ExternalAnchor.tsx";
import { isComposingKey } from "../../ui/keyboardEvent.ts";
import { usePersonalDraft } from "./usePersonalDraft.ts";
import { NoteMarkdownTools } from "./NoteMarkdownTools.tsx";
import { NoteImage } from "./NoteImage.tsx";
import { NoteOutline } from "./NoteOutline.tsx";

function NotePreview({ draft, client, user }: { draft: PersonalSave; client: ExportDocManagerApiClient; user: ApiUserDto }) {
  const headings=Object.fromEntries(["h1","h2","h3","h4","h5","h6"].map(tag=>[tag,({node,children}:{node?:{position?:{start:{line:number}}};children?:React.ReactNode})=>createElement(tag,{id:node?.position?`note-heading-${node.position.start.line}`:undefined},children)])) as Components;
  return <article className="markdown-preview" aria-label="笔记预览">
    {draft.title && draft.title !== draft.body.trimStart().split("\n", 1)[0].trim() && <h2>{draft.title}</h2>}
    <ReactMarkdown remarkPlugins={[remarkGfm]} skipHtml urlTransform={(url,key)=>key==="src"&&/^personal-image:[a-f0-9]{64}$/.test(url)?url:defaultUrlTransform(url)} components={{
      ...headings,
      a: ({ href, children }) => <ExternalAnchor href={href ?? ""}>{children}</ExternalAnchor>,
      img: ({ alt, src }) => <NoteImage client={client} user={user} noteId={draft.id} source={src} alt={alt} />,
      input: ({ checked }) => <input type="checkbox" checked={Boolean(checked)} disabled aria-label={checked ? "已完成" : "未完成"} />,
    }}>{draft.body || "尚未写下内容"}</ReactMarkdown>
  </article>;
}

export function MarkdownNote({ client, user, initial, onSaved, onClose, focused, toggleFocus, notebooksId }: {
  client: ExportDocManagerApiClient; user: ApiUserDto; initial: PersonalSave;
  onSaved: (item: PersonalSave) => void; onClose: () => void;
  focused: boolean; toggleFocus: () => void; notebooksId: string;
}) {
  const { draft, change, error, savedNotice, canOperate, save, close, submit, remove, uploadImage, needsReceipt } =
    usePersonalDraft(client, user, initial, onSaved, onClose);
  const [preview, setPreview] = useState(false);
  const reading = !canOperate || preview;
  const FocusIcon = focused ? Minimize2 : Maximize2;
  return <form className="markdown-note" aria-label="Markdown 笔记"
    onSubmit={event => { event.preventDefault(); if (canOperate) void submit(); }}
    onKeyDown={event => {
      if (isComposingKey(event.nativeEvent)) return;
      if (canOperate && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        if (!save.isSaving) void submit();
      }
    }}>
    <div className="toolbar">
      <div className="toolbar-actions">
        {canOperate && <div className="note-switch" role="group" aria-label="笔记模式">
          <Button variant="text" aria-pressed={!reading} onClick={() => setPreview(false)}>编辑</Button>
          <Button variant="text" aria-pressed={reading} onClick={() => setPreview(true)}>预览</Button>
        </div>}
        <IconButton label={focused ? "退出专注" : "专注写作"} onClick={toggleFocus}>
          <FocusIcon size={16} aria-hidden="true" />
        </IconButton>
      </div>
      <div className="toolbar-actions">
        {canOperate && <Button type="submit" variant="primary" busy={save.isSaving} aria-keyshortcuts="Control+s Meta+s">{needsReceipt?"核对上次保存":"保存笔记"}</Button>}
        <IconButton label="关闭笔记" disabled={save.isSaving} onClick={close}><X size={17} aria-hidden="true" /></IconButton>
      </div>
    </div>
    {error && <InlineNotice tone="error" title="笔记操作未完成">{error}</InlineNotice>}
    {savedNotice && <span className="note-saved" role="status">{savedNotice}</span>}
    {canOperate && <div hidden={reading}>
      <Field label="标题（选填）" inline className="note-title">
        <input value={draft.title} maxLength={180} onChange={event => change("title", event.target.value)} />
      </Field>
      <NoteMarkdownTools body={draft.body} isNew={!initial.id} busy={save.isSaving||needsReceipt} onImage={uploadImage} onChange={value => change("body", value)} />
    </div>}
    {reading && <><NoteOutline body={draft.body}/><NotePreview draft={draft} client={client} user={user} /></>}
    {canOperate ? <div className="note-properties">
      <Field label="笔记本" inline><input list={notebooksId} value={draft.listName} maxLength={60} onChange={event => change("listName", event.target.value)} /></Field>
      <Field label="标签" inline><input value={draft.tags} maxLength={256} onChange={event => change("tags", event.target.value)} /></Field>
      <div className="toolbar-actions">
        <Check checked={draft.pinned} onChange={event => change("pinned", event.target.checked)}>置顶</Check>
        <Check checked={draft.completed} onChange={event => change("completed", event.target.checked)}>归档</Check>
        {draft.id > 0 && <IconButton label="删除笔记" disabled={save.isSaving||needsReceipt} onClick={() => void remove()}><Trash2 size={16} aria-hidden="true" /></IconButton>}
      </div>
    </div> : <div className="personal-meta">{[draft.listName, draft.tags, draft.pinned && "置顶", draft.completed && "已归档"].filter(Boolean).join(" · ")}</div>}
  </form>;
}
