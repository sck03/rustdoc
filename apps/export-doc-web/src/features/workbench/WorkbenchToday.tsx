import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import type { ApiUserDto, ExportDocManagerApiClient } from "../../api/index.ts";
import { usePermission } from "../../app/PermissionAccessContext.tsx";
import { Card } from "../../ui/primitives/Card.tsx";
import { PageState } from "../../ui/PageState.tsx";
import { readApiError } from "../../ui/formUtils.ts";
import { usePersonalItems } from "../personal/usePersonalItems.ts";
import { queryPollingInterval } from "../../api/queryPollingPolicy.ts";
import { hasWorkspaceItemAccess } from "../../app/workspaceAccess.ts";
import { findWorkspaceNavItem } from "../../app/workspaceNavigation.ts";

export function WorkbenchToday({client,user}:{client:ExportDocManagerApiClient;user:ApiUserDto}) {
  const personal=usePersonalItems(client,user,{view:"today",pageSize:5});
  const overdue=usePersonalItems(client,user,{view:"overdue",pageSize:5});
  const canInformation=usePermission("common.information","view").allowed && user.capabilities.availableFeatures?.includes("information");
  const worklistItem=findWorkspaceNavItem("/worklist");
  const canBusiness=Boolean(worklistItem&&hasWorkspaceItemAccess(worklistItem,user.capabilities));
  const business=useQuery({queryKey:["worklist","home",user.id,user.contextId,user.permissionSchemeVersion],enabled:canBusiness,
    queryFn:({signal})=>client.getWorklist({pageSize:1,includeSummary:true},{signal}),refetchInterval:query=>queryPollingInterval(query,60_000),refetchIntervalInBackground:false});
  const catalog=useQuery({queryKey:["information",user.id,user.contextId,user.permissionSchemeVersion,"catalog"],enabled:canInformation,
    queryFn:({signal})=>client.getInformationCatalog({signal}),refetchInterval:query=>queryPollingInterval(query,300_000),refetchIntervalInBackground:false});
  const informationView=catalog.data?.preferences.digest?"digest":"subscribed";
  const information=useQuery({queryKey:["information","home",user.id,user.contextId,user.permissionSchemeVersion,informationView],enabled:canInformation,
    queryFn:({signal})=>client.listInformation({view:informationView,pageSize:3},{signal}),refetchInterval:query=>queryPollingInterval(query,300_000),refetchIntervalInBackground:false});
  const links=[{to:"/invoices/new",label:"新建发票"},{to:"/crm/follow-ups",label:"客户跟进"},{to:"/crm/opportunities",label:"商机与报价"},{to:"/office/approvals",label:"申请与审批"}]
    .filter(link=>{const item=findWorkspaceNavItem(link.to);return item&&hasWorkspaceItemAccess(item,user.capabilities,link.to.endsWith("/new")?"operate":"view");});
  return <><div className="toolbar"><span>{user.businessDate}</span><div className="toolbar-actions">{links.map(link=><Link key={link.to} to={link.to} className="command-button secondary">{link.label}</Link>)}</div></div>
    <div className="personal-home-grid"><div>
      <Card className="form-section" title="今天的安排" actions={<Link to="/workbench?view=tasks">查看全部</Link>}>
        {[overdue,personal].map((query,index)=><div key={index}>{query.isError?<PageState tone="error" title={index?"今天安排读取失败":"逾期事项读取失败"} description={readApiError(query.error)} />:query.isPending?<PageState tone="loading" title="正在读取安排"/>:<ul className="personal-list">{query.data.items.filter(item=>index===0||!overdue.data?.items.some(v=>v.id===item.id)).map(item=><li key={item.id}><Link to={`/workbench?view=tasks&id=${item.id}`}>{item.title}</Link><span>{index===0?"已逾期":item.itemType==="event"?"日程":"任务"}</span></li>)}</ul>}</div>)}
        {personal.data?.totalCount===0&&overdue.data?.totalCount===0&&<p>今天没有安排</p>}
      </Card>
      {canBusiness&&<Card className="form-section" title="业务待办" actions={<Link to="/worklist">查看全部</Link>}>
        {business.isError?<PageState tone="error" title="业务待办读取失败" description={readApiError(business.error)} />:business.isPending?<PageState tone="loading" title="正在读取业务待办"/>:<ul className="personal-list">{business.data.sources.filter(source=>(source.count??0)>0).map(source=><li key={source.key}><Link to={`/worklist?source=${encodeURIComponent(source.key)}`}>{source.name}</Link><span>{source.count}</span></li>)}</ul>}
      </Card>}
    </div>{canInformation&&<Card className="form-section" title="关注动态" actions={<Link to="/information">全部资讯</Link>}>
      {information.isError?<PageState tone="error" title="资讯读取失败" description={readApiError(information.error)}/>:information.isPending?<PageState tone="loading" title="正在读取资讯"/>:<ul className="personal-list">{information.data.items.map(item=><li key={item.id}><Link to={`/information?articleId=${item.id}`}>{item.title}</Link><span>{item.source}</span></li>)}</ul>}
      {catalog.isError&&<PageState tone="error" title="订阅状态读取失败" description={readApiError(catalog.error)}/>}
      {information.data?.totalCount===0&&<Link to="/information">选择关注主题</Link>}
    </Card>}</div></>;
}
