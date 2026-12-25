import { useState } from "react";
import { ChevronLeft, ChevronRight, Folder, Inbox, NotebookText, Plus } from "lucide-react";
import { Button, IconButton } from "../../ui/Button.tsx";
import { Dialog } from "../../ui/primitives/Dialog.tsx";
import { Field } from "../../ui/primitives/Field.tsx";
import { PageState } from "../../ui/PageState.tsx";
import { readApiError } from "../../ui/formUtils.ts";
import type { usePersonalNotebooks } from "./usePersonalNotebooks.ts";

export function NotebookNavigation({ catalog, notebook, unfiled, canEdit, select }: {
  catalog: ReturnType<typeof usePersonalNotebooks>; notebook: string; unfiled: boolean; canEdit: boolean;
  select: (name: string, unfiled?: boolean, create?: boolean) => Promise<boolean>;
}) {
  const [creating, setCreating] = useState(false), [name, setName] = useState("");
  const { query, keyword, search, pageNumber, setPageNumber } = catalog;
  const items = query.data?.items ?? [];
  function entry(label: string, selected: boolean, choose: () => void, Icon: typeof Folder, count?: number) {
    return <button type="button" className="notebook-entry" aria-label={label} aria-current={selected ? "page" : undefined} onClick={choose}>
      <Icon size={16} aria-hidden="true" /><span>{label}</span>{count !== undefined && <small aria-hidden="true">{count}</small>}
    </button>;
  }
  return <aside className="notebook-navigation" aria-label="笔记本">
    <div className="toolbar"><h2>笔记本</h2>{canEdit && <IconButton label="新建笔记本" onClick={() => { setName(""); setCreating(true); }}><Plus size={17} aria-hidden="true" /></IconButton>}</div>
    <nav aria-label="笔记分类">
      {entry("全部笔记", !notebook && !unfiled, () => void select(""), NotebookText)}
      {entry("未分类", unfiled, () => void select("", true), Inbox, query.data?.unfiledCount)}
    </nav>
    <Field label="查找笔记本"><input type="search" maxLength={60} value={keyword} onChange={event => search(event.target.value)} /></Field>
    <nav aria-label="已保存的笔记本">
      {items.map(item => <div key={item.name}>{entry(item.name, notebook === item.name, () => void select(item.name), Folder, item.count)}</div>)}
      {notebook && !items.some(item => item.name === notebook) && entry(notebook, true, () => void select(notebook), Folder)}
    </nav>
    {query.isPending && <PageState tone="loading" title="正在读取分类" />}
    {query.isError && <PageState tone="error" title="分类读取失败" description={readApiError(query.error)} />}
    {query.data && !items.length && <PageState title={keyword ? "没有匹配的笔记本" : "尚无已保存的笔记本"} />}
    {query.data && (query.data.totalCount > 50 || pageNumber > 1) && <div className="notebook-pages" aria-label="笔记本分页">
      <IconButton label="上一页笔记本" disabled={pageNumber <= 1 || query.isFetching} onClick={() => setPageNumber(pageNumber - 1)}><ChevronLeft size={16} aria-hidden="true" /></IconButton>
      <span>{pageNumber} / {Math.max(1, Math.ceil(query.data.totalCount / 50))}</span>
      <IconButton label="下一页笔记本" disabled={pageNumber * 50 >= query.data.totalCount || query.isFetching} onClick={() => setPageNumber(pageNumber + 1)}><ChevronRight size={16} aria-hidden="true" /></IconButton>
    </div>}
    {creating && <Dialog title="新建笔记本" size="small" description="创建后开始第一篇笔记，保存笔记后保留这个分类。" onClose={() => setCreating(false)}>
      <form onSubmit={event => { event.preventDefault(); if (name.trim()) void select(name.trim(), false, true).then(ok => { if (ok) setCreating(false); }); }}>
        <Field label="笔记本名称"><input autoFocus required maxLength={60} value={name} onChange={event => setName(event.target.value)} /></Field>
        <div className="toolbar-actions"><Button type="submit" variant="primary" disabled={!name.trim()}>开始记录</Button></div>
      </form>
    </Dialog>}
  </aside>;
}
