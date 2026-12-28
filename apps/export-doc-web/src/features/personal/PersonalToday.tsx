import { Link } from "react-router";
import type { ApiUserDto, ExportDocManagerApiClient } from "../../api/index.ts";
import { PageState } from "../../ui/PageState.tsx";
import { readApiError } from "../../ui/formUtils.ts";
import { worklistTarget } from "../worklist/worklistModel.ts";
import { usePersonalToday } from "./usePersonalToday.ts";

export function PersonalToday({ client, user, select }: {
  client: ExportDocManagerApiClient; user: ApiUserDto; select: (filter: string) => void;
}) {
  const {overview,information,articles,business,worklist}=usePersonalToday(client,user);
  if(overview.isPending)return <PageState tone="loading" title="正在读取今日概况"/>;
  if(overview.isError)return <PageState tone="error" title="今日概况读取失败" description={readApiError(overview.error)}/>;
  const data=overview.data;
  const metrics=[
    {label:"今日安排",value:data.plannedCount,filter:"todayAll"},
    {label:"今日已完成",value:data.completedCount,filter:"todayCompleted"},
    {label:"逾期事项",value:data.overdueCount,filter:"overdue"},
    {label:"到期提醒",value:data.reminderCount,filter:"reminders"},
  ];
  return <section className="personal-today" aria-label="今日概况">
    <div className="personal-metrics">{metrics.map(metric=><button type="button" key={metric.filter} onClick={()=>select(metric.filter)}><span>{metric.label}</span><strong>{metric.value}</strong></button>)}</div>
    <progress className="personal-progress" aria-label="今日安排完成进度" value={data.completedCount} max={Math.max(1,data.plannedCount)}/>
    <div className="personal-today-grid">
      <section><div className="toolbar"><h3>最近笔记</h3><Link to="/workbench?view=notes">笔记</Link></div>
        {data.recentNotes.length?<ul>{data.recentNotes.map(item=><li key={item.id}><Link to={`/workbench?view=notes&id=${item.id}`}>{item.title.replace(/^#{1,6}\s+/,"")}</Link></li>)}</ul>:<p>还没有笔记</p>}
      </section>
      {information&&<section><div className="toolbar"><h3>今日关注</h3><Link to="/information?view=digest">资讯</Link></div>
        {articles.isError?<p role="status">{readApiError(articles.error)}</p>:articles.data?.items.length?<ul>{articles.data.items.map(item=><li key={item.id}><Link to={`/information?articleId=${item.id}`}>{item.title}</Link></li>)}</ul>:<p>{articles.isPending?"正在读取资讯":"今天暂无关注资讯"}</p>}
      </section>}
      {business&&<section><div className="toolbar"><h3>业务待办</h3><Link to="/worklist">查看待办</Link></div>
        {worklist.isError?<p role="status">{readApiError(worklist.error)}</p>:worklist.data?<><p>待处理 {worklist.data.page.totalCount} 项</p><ul>{worklist.data.page.items.map(item=><li key={`${item.source}:${item.recordId}`}><Link to={worklistTarget(item) ?? "/worklist"}>{item.title}</Link></li>)}</ul></>:<p>正在读取业务待办</p>}
      </section>}
    </div>
  </section>;
}
