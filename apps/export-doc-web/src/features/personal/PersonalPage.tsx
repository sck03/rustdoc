import { Link } from "react-router";
import type { ApiUserDto, ExportDocManagerApiClient, PersonalItem } from "../../api/index.ts";
import { ListWorkspace } from "../../ui/layout/Workspaces.tsx";
import { Field, FilterBar } from "../../ui/primitives/Field.tsx";
import { Pagination } from "../../ui/primitives/Pagination.tsx";
import { PageState, InlineNotice } from "../../ui/PageState.tsx";
import { readApiError } from "../../ui/formUtils.ts";
import { formatBusinessDateTime } from "../../ui/businessTime.ts";
import { newPersonal, personalDraft, personalOrigin } from "./personalModel.ts";
import { PersonalEditor } from "./PersonalEditor.tsx";
import { usePersonalWorkspace } from "./usePersonalWorkspace.ts";
import { WorkbenchToday } from "../workbench/WorkbenchToday.tsx";
import "../../styles/routes/personal.css";

export function PersonalPage({client,user}:{client:ExportDocManagerApiClient;user:ApiUserDto}) {
  const {params,update,view,keyword,setKeyword,listName,setListName,editor,setEditor,error,canEdit,command,pageNumber,filter,range,query,selected,invalidId,act}=usePersonalWorkspace(client,user);
  function itemCard(item:PersonalItem){const origin=personalOrigin(item,user.contextId);return <li key={item.id} className="personal-record">
    <div><button type="button" className="personal-title" onClick={()=>update({id:item.id},false)}>{item.title}</button>
      <span>{item.itemType==="event"?"日程":item.itemType==="note"?"随手记":"任务"}{item.completed?" · 已完成":""} · {item.startAt?formatBusinessDateTime(item.startAt,user.businessTimeZone):item.dueOn||"无日期"}</span>
      {item.tags&&<span>{item.tags}</span>}{item.body&&<p className="personal-body">{item.body}</p>}</div>
    <div className="toolbar-actions">{origin&&<Link to={origin} className="command-button secondary">关联来源</Link>}
      {canEdit&&<><button type="button" className="command-button secondary" disabled={command.isSaving} onClick={()=>setEditor(personalDraft(item))}>编辑</button>
        <button type="button" className="command-button secondary" disabled={command.isSaving} onClick={()=>void act(item,"complete")}>{item.completed?"恢复":item.itemType==="note"?"归档":"完成"}</button>
        {filter==="reminders"&&<><button type="button" className="command-button secondary" onClick={()=>void act(item,"snooze")}>延后一小时</button><button type="button" className="command-button secondary" onClick={()=>void act(item,"acknowledge")}>已处理提醒</button></>}
        <button type="button" className="command-button secondary" disabled={command.isSaving} onClick={()=>void act(item,"delete")}>删除</button></>}</div></li>;}
  return <ListWorkspace className="personal-page" aria-label="我的工作台">
    <div className="toolbar"><div className="toolbar-summary"/><div className="toolbar-actions">{canEdit&&<button type="button" className="command-button" onClick={()=>setEditor(newPersonal(view==="notes"?"note":view==="calendar"?"event":"task"))}>快速记录</button>}</div></div>
    {error&&<InlineNotice tone="error" title="操作未完成">{error}</InlineNotice>}
    {view==="today"?<WorkbenchToday client={client} user={user}/>:<>
      <FilterBar label="个人事项筛选"><Field label="搜索"><input value={keyword} maxLength={120} onChange={event=>{setKeyword(event.target.value);update({pageNumber:null});}}/></Field>
        <Field label="清单"><input value={listName} onChange={event=>{setListName(event.target.value);update({pageNumber:null});}}/></Field>
        {view==="calendar"?<><Field label="视图"><select value={params.get("period")??"week"} onChange={event=>update({period:event.target.value,pageNumber:null})}><option value="day">日</option><option value="week">周</option><option value="month">月</option></select></Field><Field label="日期"><input type="date" value={range.from} onChange={event=>{if(event.target.value)update({from:event.target.value,pageNumber:null});}}/></Field></>:<Field label="状态"><select value={filter} onChange={event=>update({filter:event.target.value||null,pageNumber:null})}>
          <option value="">未完成</option>{view==="tasks"&&<><option value="inbox">无日期</option><option value="overdue">逾期</option><option value="today">今天</option><option value="week">未来七天</option><option value="reminders">到期提醒</option></>}<option value="history">{view==="notes"?"已归档":"已完成"}</option><option value="all">全部</option>
        </select></Field>}
      </FilterBar>
      {query.isPending?<PageState tone="loading" title="正在读取个人事项"/>:query.isError?<PageState tone="error" title="个人事项读取失败" description={readApiError(query.error)}/>:<>
        <ul className="personal-list">{query.data.items.map(itemCard)}</ul>{query.data.totalCount===0&&<PageState title="没有符合条件的事项"/>}
        <Pagination pageNumber={pageNumber} pageSize={20} totalCount={query.data.totalCount} isBusy={query.isFetching} onPageChange={page=>update({pageNumber:page})}/>
      </>}
    </>}
    {params.get("id")&&<section className="form-section" aria-label="选中的个人事项"><button type="button" className="command-button secondary" onClick={()=>update({id:null},false)}>关闭详情</button>
      {invalidId?<PageState tone="error" title="事项编号无效"/>:selected.isPending?<PageState tone="loading" title="正在读取详情"/>:selected.isError?<PageState tone="error" title="详情读取失败" description={readApiError(selected.error)}/>:selected.data.totalCount?<ul className="personal-list">{selected.data.items.map(itemCard)}</ul>:<PageState title="事项不存在或已删除"/>}
      {canEdit&&selected.data?.items[0]?.itemType==="note"&&<button type="button" className="command-button secondary" onClick={()=>setEditor({...newPersonal(),title:selected.data!.items[0].title,body:selected.data!.items[0].body,origin:`note:${selected.data!.items[0].id}`})}>转为任务</button>}
    </section>}
    {editor&&<PersonalEditor key={editor.id} client={client} user={user} initial={editor} onClose={()=>setEditor(null)} onSaved={()=>setEditor(null)}/>}
  </ListWorkspace>;
}
