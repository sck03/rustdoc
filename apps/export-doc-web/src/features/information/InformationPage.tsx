import { Link } from "react-router";
import type { ApiUserDto, ExportDocManagerApiClient } from "../../api/index.ts";
import { ListWorkspace } from "../../ui/layout/Workspaces.tsx";
import { Field, FilterBar } from "../../ui/primitives/Field.tsx";
import { Pagination } from "../../ui/primitives/Pagination.tsx";
import { PageState, InlineNotice } from "../../ui/PageState.tsx";
import { ExternalAnchor } from "../../ui/ExternalAnchor.tsx";
import { readApiError } from "../../ui/formUtils.ts";
import { formatBusinessDateTime } from "../../ui/businessTime.ts";
import { usePersonalItems } from "../personal/usePersonalItems.ts";
import { useInformationWorkspace } from "./useInformationWorkspace.ts";
import { PersonalEditor } from "../personal/PersonalEditor.tsx";
import { SourceEditor, SubscriptionEditor, ManualArticleEditor } from "./InformationSettings.tsx";
import "../../styles/routes/personal.css";

export function InformationPage({client,user}:{client:ExportDocManagerApiClient;user:ApiUserDto}) {
  const {params,update,view,keyword,setKeyword,market,setMarket,error,subscription,setSubscription,sourceDraft,setSourceDraft,task,setTask,manual,setManual,canEdit,canManage,canViewPersonal,canTask,command,pageNumber,catalog,articles,id,invalidId,detail,run,state,convert,taskSaved}=useInformationWorkspace(client,user);
  function timestamp(value:string){return /^\d{4}-\d{2}-\d{2}$/.test(value)?value:formatBusinessDateTime(value,user.businessTimeZone,"日期未提供");}
  return <ListWorkspace className="personal-page" aria-label="行业资讯">
    <div className="toolbar"><div className="toolbar-actions"><Field label="阅读范围"><select value={view} onChange={event=>update({view:event.target.value,pageNumber:null,articleId:null},false)}>
      <option value="subscribed">关注</option><option value="all">全部</option><option value="official">官方文件</option><option value="favorite">收藏</option><option value="digest">今日摘要</option>{canManage&&<option value="sources">来源管理</option>}
    </select></Field></div><div className="toolbar-actions">{canEdit&&<button type="button" className="command-button secondary" disabled={!catalog.data} onClick={()=>setSubscription(true)}>管理订阅</button>}{canManage&&view==="sources"&&<button type="button" className="command-button" onClick={()=>setSourceDraft({key:"",name:"",url:"",category:"",enabled:false,expectedVersion:0})}>添加来源</button>}</div></div>
    {error&&<InlineNotice tone="error" title="操作未完成">{error}</InlineNotice>}
    {invalidId&&<PageState tone="error" title="资讯编号无效"/>}
    {canManage&&<div className="toolbar-actions"><button type="button" className="command-button secondary" disabled={!catalog.data} onClick={()=>setManual(true)}>登记原文</button></div>}
    {catalog.isError&&<PageState tone="error" title="来源状态读取失败" description={readApiError(catalog.error)}/>}
    {catalog.data?.sources.filter(s=>s.enabled&&s.error).map(source=><InlineNotice key={source.key} tone="warning" title={source.name}>{source.error} · 最近成功：{timestamp(source.successAt)}</InlineNotice>)}
    {view==="sources"?canManage?<ul className="personal-list">{catalog.data?.sources.map(source=><li className="personal-record" key={source.key}><div><strong>{source.name}</strong><span>{source.format==="MANUAL"?"手工登记":source.enabled?"已启用":"未启用"}{source.format!=="MANUAL"&&` · 最近采集 ${source.count} 条`}</span><span>最近成功：{timestamp(source.successAt)} · 下次检查：{timestamp(source.nextCheck)}</span></div><div className="toolbar-actions"><button type="button" className="command-button secondary" disabled={command.isSaving} onClick={()=>setSourceDraft({key:source.key,name:source.name,url:source.url,category:source.category,enabled:source.enabled,expectedVersion:source.expectedVersion})}>编辑</button><button type="button" className="command-button secondary" disabled={!source.enabled||command.isSaving} onClick={()=>void run(async(signal,check)=>{await client.refreshInformationSource({body:{key:source.key}},{signal});check();})}>检查更新</button></div></li>)}</ul>:<PageState tone="permission" title="当前身份没有来源管理权限"/>:<>
      <FilterBar label="资讯筛选"><Field label="关键词"><input value={keyword} maxLength={120} onChange={event=>{setKeyword(event.target.value);update({pageNumber:null});}}/></Field>
        <Field label="来源"><select value={params.get("source")??""} onChange={event=>update({source:event.target.value||null,pageNumber:null})}><option value="">全部来源</option>{catalog.data?.sources.map(source=><option key={source.key} value={source.key}>{source.name}</option>)}</select></Field>
        <Field label="主题"><select value={params.get("category")??""} onChange={event=>update({category:event.target.value||null,pageNumber:null})}><option value="">全部主题</option>{[...new Set(catalog.data?.sources.map(s=>s.category))].filter(Boolean).map(category=><option key={category} value={category}>{category}</option>)}</select></Field>
        <Field label="市场或商品"><input value={market} maxLength={80} onChange={event=>{setMarket(event.target.value);update({pageNumber:null});}}/></Field>
        <label><input type="checkbox" checked={params.get("unread")==="true"} onChange={event=>update({unread:event.target.checked?"true":null,pageNumber:null})}/>仅未读</label>
      </FilterBar>
      <div className="information-grid" data-detail={Boolean(id)}><div>
        {articles.isPending?<PageState tone="loading" title="正在读取资讯"/>:articles.isError?<PageState tone="error" title="资讯读取失败" description={readApiError(articles.error)}/>:<>
          <ul className="personal-list">{articles.data.items.map(article=><li key={article.id} className="personal-record"><div><button type="button" className="personal-title" aria-current={article.id===id?"true":undefined} onClick={()=>update({articleId:article.id},false)}>{article.title}</button><span>{article.source} · {article.publishedAt?timestamp(article.publishedAt):`采集于 ${timestamp(article.fetchedAt)}`}{article.official?" · 官方文件":""}{article.corrected?" · 已更正":""}{article.read?" · 已读":""}{article.favorite?" · 已收藏":""}</span></div></li>)}</ul>
          {articles.data.totalCount===0&&<PageState title={view==="subscribed"?"没有关注的资讯":"没有符合条件的资讯"}/>}
          <Pagination pageNumber={pageNumber} pageSize={20} totalCount={articles.data.totalCount} isBusy={articles.isFetching} onPageChange={page=>update({pageNumber:page})}/>
        </>}
      </div>{id>0&&<section className="form-section information-detail" aria-label="资讯详情"><button type="button" className="command-button secondary" onClick={()=>update({articleId:null},false)}>返回列表</button>
        {detail.isPending?<PageState tone="loading" title="正在读取原文摘要"/>:detail.isError?<PageState tone="error" title="详情读取失败" description={readApiError(detail.error)}/>:detail.data.items.length?detail.data.items.map(article=><article key={article.id}><h2>{article.title}</h2><p>{article.source} · {timestamp(article.publishedAt||article.fetchedAt)}</p><p className="personal-body">{article.summary}</p><div className="toolbar-actions"><ExternalAnchor href={article.link} className="command-button secondary">前往原文</ExternalAnchor>
          {canEdit&&<><button type="button" className="command-button secondary" disabled={command.isSaving} onClick={()=>state(article,!article.read,article.favorite)}>{article.read?"标为未读":"标为已读"}</button><button type="button" className="command-button secondary" disabled={command.isSaving} onClick={()=>state(article,article.read,!article.favorite)}>{article.favorite?"取消收藏":"收藏"}</button></>}
          {canTask&&<button type="button" className="command-button" disabled={command.isSaving} onClick={()=>convert(article)}>转为任务</button>}</div>
          <LinkedTasks client={client} user={user} id={article.id} enabled={canViewPersonal}/>
        </article>):<PageState title="资讯已不存在"/>}
      </section>}</div>
    </>}
    {subscription&&catalog.data&&<SubscriptionEditor client={client} catalog={catalog.data} onClose={()=>setSubscription(false)}/>}
    {sourceDraft&&canManage&&<SourceEditor client={client} initial={sourceDraft} onClose={()=>setSourceDraft(null)}/>}
    {manual&&canManage&&catalog.data&&<ManualArticleEditor client={client} catalog={catalog.data} onClose={()=>setManual(false)}/>}
    {task&&canTask&&<PersonalEditor client={client} user={user} initial={task} onClose={()=>setTask(null)} onSaved={taskSaved}/>}
  </ListWorkspace>;
}
function LinkedTasks({client,user,id,enabled}:{client:ExportDocManagerApiClient;user:ApiUserDto;id:number;enabled:boolean}) {
  const query=usePersonalItems(client,user,{view:"all",origin:`article:${id}`,pageSize:5},enabled);
  return <>{query.data?.items.map(item=><p key={item.id}><Link to={`/workbench?view=tasks&id=${item.id}`}>{item.title}{item.completed?"（已完成）":""}</Link></p>)}</>;
}
