import { Link } from "react-router";
import type { ApiUserDto, ExportDocManagerApiClient, InformationArticle } from "../../api/index.ts";
import { ExternalAnchor } from "../../ui/ExternalAnchor.tsx";
import { usePersonalItems } from "../personal/usePersonalItems.ts";

export function InformationReader({article,client,user,timestamp,canEdit,canPlan,busy,onState,onPlan}:{article:InformationArticle;client:ExportDocManagerApiClient;user:ApiUserDto;timestamp:(value:string)=>string;canEdit:boolean;canPlan:boolean;busy:boolean;onState:(read:boolean,favorite:boolean)=>void;onPlan:()=>void}) {
  const linked=usePersonalItems(client,user,{view:"all",origin:`article:${article.id}`,pageSize:5},canPlan);
  return <article className="information-article"><header><div className="information-meta">{article.source} · {timestamp(article.publishedAt||article.fetchedAt)}{article.official&&" · 官方文件"}</div><h2>{article.title}</h2>{article.corrected&&<p>原文已更正，请以来源网站最新内容为准。</p>}</header>
    <div className="information-reader-actions"><ExternalAnchor href={article.link} className="command-button">阅读原文 ↗</ExternalAnchor>{canEdit&&<><button type="button" className="command-button secondary" disabled={busy} onClick={()=>onState(!article.read,article.favorite)}>{article.read?"标为未读":"标为已读"}</button><button type="button" className="command-button secondary" disabled={busy} onClick={()=>onState(article.read,!article.favorite)}>{article.favorite?"取消收藏":"收藏"}</button></>}{canPlan&&<button type="button" className="command-button secondary" disabled={busy} onClick={onPlan}>加入安排</button>}</div>
    <div className="information-article-body">{article.summary?<p>{article.summary}</p>:<p className="information-no-summary">来源未提供摘要。点击“阅读原文”查看完整内容。</p>}</div>
    {linked.data?.items.length? <div className="information-linked"><h3>关联安排</h3>{linked.data.items.map(item=><Link key={item.id} to={`/workbench?view=today&id=${item.id}`}>{item.title}{item.completed?"（已完成）":""}</Link>)}</div>:null}
  </article>;
}
