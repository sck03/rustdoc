import { lazy, Suspense } from "react";
import type { ApiUserDto, ExportDocManagerApiClient } from "../../api/index.ts";
import { ListWorkspace } from "../../ui/layout/Workspaces.tsx";
import { Field, FilterBar } from "../../ui/primitives/Field.tsx";
import { Pagination } from "../../ui/primitives/Pagination.tsx";
import { PageState, InlineNotice } from "../../ui/PageState.tsx";
import { readApiError } from "../../ui/formUtils.ts";
import { newPersonal, personalDraft } from "./personalModel.ts";
import { PersonalEditor } from "./PersonalEditor.tsx";
import { PersonalRecord } from "./PersonalRecord.tsx";
import { usePersonalWorkspace } from "./usePersonalWorkspace.ts";
import { PersonalToday } from "./PersonalToday.tsx";
import "../../styles/routes/personal.css";

const PersonalCalendar=lazy(()=>import("./PersonalCalendar.tsx").then(m=>({default:m.PersonalCalendar})));
const PersonalNotes=lazy(()=>import("./PersonalNotes.tsx").then(m=>({default:m.PersonalNotes})));
const filters=[["today","今日待办"],["todayAll","今日安排"],["todayCompleted","今日已完成"],["reminders","到期提醒"],["overdue","已逾期"],["week","未来七天"],["inbox","随时"],["plans","全部安排"],["history","已完成"]];
export function PersonalPage({client,user}:{client:ExportDocManagerApiClient;user:ApiUserDto}) {
  const {params,update,view,keyword,setKeyword,listName,setListName,editor,setEditor,error,canEdit,command,pageNumber,filter,query,selected,invalidId,act}=usePersonalWorkspace(client,user);
  return <ListWorkspace className="personal-page" aria-label="我的工作台">
    {error&&<InlineNotice tone="error" title="操作未完成">{error}</InlineNotice>}
    <Suspense fallback={<PageState tone="loading" title="正在打开工作台"/>}>
      {view==="notes"?<PersonalNotes client={client} user={user}/>:view==="calendar"?<PersonalCalendar client={client} user={user} onEdit={setEditor} onSelect={id=>update({id},false)}/>:<>
        <div className="toolbar"><h2>我的一天 <time className="personal-meta" dateTime={user.businessDate}>{user.businessDate}</time></h2>{canEdit&&<button type="button" className="command-button" onClick={()=>setEditor({...newPersonal(),dueOn:user.businessDate})}>新建安排</button>}</div>
        <PersonalToday client={client} user={user} select={filter=>{
          setKeyword("");
          setListName("");
          update({filter,pageNumber:null,id:null},false);
        }}/>
        <div className="personal-planner"><nav className="personal-filters" aria-label="安排范围">{filters.map(([key,label])=><button type="button" key={key} aria-current={filter===key?"page":undefined} onClick={()=>update({filter:key,pageNumber:null,id:null},false)}>{label}</button>)}</nav>
          <section className="personal-agenda" aria-label="日常安排">
            <FilterBar label="安排筛选"><Field label="搜索"><input value={keyword} maxLength={120} onChange={event=>{setKeyword(event.target.value);update({pageNumber:null});}}/></Field><Field label="分类"><input value={listName} maxLength={60} onChange={event=>{setListName(event.target.value);update({pageNumber:null});}}/></Field></FilterBar>
            {query.isPending?<PageState tone="loading" title="正在读取安排"/>:query.isError?<PageState tone="error" title="安排读取失败" description={readApiError(query.error)}/>:<>
              <ul className="personal-list">{query.data.items.map(item=><PersonalRecord key={item.id} item={item} user={user} canEdit={canEdit} busy={command.isSaving} reminders={filter==="reminders"} onEdit={()=>canEdit?setEditor(personalDraft(item)):update({id:item.id},false)} onAction={action=>void act(item,action)}/>)}</ul>
              {query.data.totalCount===0&&<PageState title="这里没有安排"/>}
              <Pagination pageNumber={pageNumber} pageSize={20} totalCount={query.data.totalCount} isBusy={query.isFetching} onPageChange={page=>update({pageNumber:page})}/>
            </>}
          </section>
        </div>
      </>}
    </Suspense>
    {view!=="notes"&&params.get("id")&&<section className="personal-selected" aria-label="安排详情"><div className="toolbar"><h2>安排详情</h2><button type="button" className="command-button secondary" onClick={()=>update({id:null},false)}>关闭详情</button></div>
      {invalidId?<PageState tone="error" title="事项编号无效"/>:selected.isPending?<PageState tone="loading" title="正在读取详情"/>:selected.isError?<PageState tone="error" title="详情读取失败" description={readApiError(selected.error)}/>:selected.data.items[0]?<><h3>{selected.data.items[0].title}</h3><p className="personal-body">{selected.data.items[0].body}</p>{canEdit&&<button type="button" className="command-button" onClick={()=>setEditor(personalDraft(selected.data.items[0]))}>编辑安排</button>}</>:<PageState title="事项不存在或已删除"/>}
    </section>}
    {editor&&<PersonalEditor key={editor.id} client={client} user={user} initial={editor} onClose={()=>setEditor(null)} onSaved={()=>setEditor(null)}/>}
  </ListWorkspace>;
}
