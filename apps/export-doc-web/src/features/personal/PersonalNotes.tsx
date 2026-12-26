import { useId, useState } from "react";
import { Pin, SquarePen } from "lucide-react";
import type { ApiUserDto, ExportDocManagerApiClient, PersonalItem } from "../../api/index.ts";
import { usePermission } from "../../app/PermissionAccessContext.tsx";
import { useRouteQuery } from "../../ui/useRouteQuery.ts";
import { useDebouncedValue } from "../../ui/useDebouncedValue.ts";
import { useConfirmUnsavedChanges, useHasUnsavedChanges } from "../../ui/unsavedChangesGuard.tsx";
import { Button } from "../../ui/Button.tsx";
import { Field, FilterBar } from "../../ui/primitives/Field.tsx";
import { Pagination } from "../../ui/primitives/Pagination.tsx";
import { PageState } from "../../ui/PageState.tsx";
import { readApiError } from "../../ui/formUtils.ts";
import { formatBusinessDateTime } from "../../ui/businessTime.ts";
import { usePersonalItems } from "./usePersonalItems.ts";
import { newPersonal, personalDraft, positiveId } from "./personalModel.ts";
import { MarkdownNote } from "./MarkdownNote.tsx";
import { NotebookNavigation } from "./NotebookNavigation.tsx";
import { usePersonalNotebooks } from "./usePersonalNotebooks.ts";
import "../../styles/routes/notes.css";

const scopes = [["note", "未归档"], ["history", "已归档"], ["all", "全部"]] as const;
const pageSize = 20;

function NoteSummary({ note, timeZone }: { note: PersonalItem; timeZone: string }) {
  const body = note.body.trimStart();
  const firstLine = body.split("\n", 1)[0];
  const excerpt = firstLine.trim() === note.title ? body.slice(firstLine.length).trimStart() : body;
  return <>
    <strong>{note.pinned && <Pin size={14} aria-label="置顶" />}{note.title.replace(/^#{1,6}\s+/, "") || "无标题笔记"}</strong>
    {excerpt && <span>{excerpt.slice(0, 120)}</span>}
    <small>{[note.completed && "已归档", note.listName, note.tags].filter(Boolean).join(" · ")}</small>
    <time dateTime={note.updatedAt}>{formatBusinessDateTime(note.updatedAt, timeZone)}</time>
  </>;
}

export function PersonalNotes({ client, user }: { client: ExportDocManagerApiClient; user: ApiUserDto }) {
  const { params, update } = useRouteQuery();
  const canEdit = usePermission("common.personal", "operate").allowed;
  const confirmDiscard = useConfirmUnsavedChanges(), dirty = useHasUnsavedChanges();
  const [focused, setFocused] = useState(false);
  const [keyword, setKeyword] = useState("");
  const notebook = params.get("notebook") ?? "", unfiled = params.get("unfiled") === "true";
  const catalog = usePersonalNotebooks(client, user);
  const notebooksId = useId();
  const pageNumber = positiveId(params.get("pageNumber")) ?? 1;
  const isNew = canEdit && params.get("new") === "true";
  const id = isNew ? null : positiveId(params.get("id"));
  const scope = scopes.find(([key]) => key === params.get("filter"))?.[0] ?? "note";
  const query = usePersonalItems(client, user, {
    view: scope, itemType: "note", keyword: useDebouncedValue(keyword),
    listName: notebook, unfiled, pageNumber, pageSize, summary: true,
  });
  const selected = usePersonalItems(client, user,
    { view: "all", itemType: "note", id: id ?? undefined, pageSize: 1 }, Boolean(id) && !dirty);
  const existing = selected.data?.items[0];
  const editing = isNew || Boolean(existing);
  const focus = focused && editing;
  const notebooks = new Set([...(catalog.query.data?.items.map(item => item.name) ?? []), notebook].filter(Boolean));

  async function selectNotebook(name: string, onlyUnfiled = false, create = false) {
    if (!await confirmDiscard(create ? "新建笔记本" : "切换笔记本")) return false;
    setFocused(false);
    update({ notebook: name || null, unfiled: onlyUnfiled ? "true" : null, pageNumber: null, id: null, new: create ? "true" : null }, false);
    return true;
  }

  async function open(next: number | null) {
    if (next && next === id) return;
    if (!await confirmDiscard(next ? "切换笔记" : "新建笔记")) return;
    update({ id: next, new: next ? null : "true" }, false);
  }
  function close() {
    setFocused(false);
    update({ id: null, new: null }, false);
  }
  function resetPage() {
    if (pageNumber !== 1) update({ pageNumber: null });
  }

  return <div className="notes-workspace" data-focus={focus || undefined} data-open={editing || undefined}>
    <datalist id={notebooksId}>{[...notebooks].map(name => <option key={name} value={name} />)}</datalist>
    <NotebookNavigation catalog={catalog} notebook={notebook} unfiled={unfiled} canEdit={canEdit} select={selectNotebook} />
    <aside className="notes-index" aria-label="笔记列表">
      <div className="toolbar">
        <h2>{notebook || (unfiled ? "未分类" : "笔记")}</h2>
        {canEdit && <Button variant="primary" icon={<SquarePen size={16} aria-hidden="true" />} disabled={isNew} onClick={() => void open(null)}>新建笔记</Button>}
      </div>
      <FilterBar label="笔记筛选" className="note-filter">
        <div className="note-switch" role="group" aria-label="范围">
          {scopes.map(([key, label]) => <Button key={key} variant="text" aria-pressed={scope === key}
            onClick={() => update({ filter: key, pageNumber: null })}>{label}</Button>)}
        </div>
        <Field label="搜索"><input type="search" maxLength={120} value={keyword} onChange={event => { setKeyword(event.target.value); resetPage(); }} /></Field>
      </FilterBar>
      {query.isPending ? <PageState tone="loading" title="正在读取笔记" /> :
        query.isError ? <PageState tone="error" title="笔记读取失败" description={readApiError(query.error)} /> : <>
          <ul className="personal-list">
            {query.data.items.map(note => <li key={note.id}>
              <button className="notes-item" type="button" aria-current={id === note.id || undefined} onClick={() => void open(note.id)}>
                <NoteSummary note={note} timeZone={user.businessTimeZone} />
              </button>
            </li>)}
          </ul>
          {!query.data.totalCount && <PageState title={keyword || notebook ? "没有匹配的笔记" : scope === "history" ? "没有已归档的笔记" : "暂无笔记"} />}
          {(query.data.totalCount > pageSize || pageNumber > 1) &&
            <Pagination pageNumber={pageNumber} pageSize={pageSize} totalCount={query.data.totalCount} isBusy={query.isFetching} onPageChange={page => update({ pageNumber: page })} />}
        </>}
    </aside>
    <section className="notes-content" aria-label="笔记内容">
      {editing ? <MarkdownNote key={isNew ? "new" : id} client={client} user={user} notebooksId={notebooksId}
        initial={existing ? personalDraft(existing) : { ...newPersonal("note"), listName: notebook }}
        focused={focus} toggleFocus={() => setFocused(!focus)} onClose={close}
        onSaved={item => { if (isNew) update({ id: item.id, new: null }); }} /> :
        params.has("id") && !id ? <PageState tone="error" title="笔记编号无效" /> :
        !id ? <PageState title={canEdit ? "选择一篇笔记，或开始记录" : "选择一篇笔记"} /> :
        selected.isPending ? <PageState tone="loading" title="正在打开笔记" /> :
        selected.isError ? <PageState tone="error" title="笔记读取失败" description={readApiError(selected.error)} /> :
        <PageState title="笔记不存在或已删除" />}
    </section>
  </div>;
}
