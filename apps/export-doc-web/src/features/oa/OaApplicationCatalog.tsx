import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ClipboardList } from "lucide-react";
import type { ApiUserDto, ExportDocManagerApiClient } from "../../api/index.ts";
import { officeAccess } from "../office/officeModel.ts";
import { useOaApplications } from "./useOaApplications.ts";
import { readApiError } from "../../ui/formUtils.ts";
import { PageHeader } from "../../ui/primitives/PageHeader.tsx";
import { Field, FilterBar } from "../../ui/primitives/Field.tsx";
import { PageState } from "../../ui/PageState.tsx";
import { Button } from "../../ui/Button.tsx";
import { oaAccess, oaKinds, oaModules, type OaKind } from "./oaModel.ts";

const groups: Record<OaKind, string> = {
  personnel: "人事与考勤", leave: "人事与考勤", overtime: "人事与考勤",
  expense: "费用与出行", travel: "费用与出行", purchase: "行政与资源", general: "行政与资源",
};

export function OaApplicationCatalog({ client, user, view }: {
  client: ExportDocManagerApiClient; user: ApiUserDto; view: "start" | "requests";
}) {
  const [search, setSearch] = useState("");
  const [group, setGroup] = useState("");
  const applications=useOaApplications(client,user);
  const history = view === "requests";
  const mine = history ? "&mineOnly=true" : "";
  const entries = [
    ...(applications.data?.items??[]).map(item=>({key:item.key,title:item.name,description:"",group:item.form.category,create:!history&&oaAccess(user,"general","create")?`/office/requests/general?new=true&definition=${encodeURIComponent(item.key)}`:null,href:`/office/requests/general?view=requests&definition=${encodeURIComponent(item.key)}${mine}`,resource:false})),
    ...oaKinds.filter(kind => oaAccess(user, kind, "view")).map(kind => ({
      key: kind, title: oaModules[kind].name, description: oaModules[kind].description, group: groups[kind],
      create: !history && oaAccess(user, kind, "create") ? `/office/requests/${kind}?new=true` : null,
      href: `/office/requests/${kind}?view=requests${mine}`, resource: false,
    })),
    ...(["rooms", "supplies"] as const).filter(kind => officeAccess(user, kind).allows("view")).map(kind => ({
      key: kind, title: kind === "rooms" ? "会议室预约" : "物品领用", description: "", group: "行政与资源", create: null,
      href: `/office/${kind === "rooms" ? "meeting-rooms" : "supplies"}${history ? "?view=requests&mineOnly=true&status=" : ""}`, resource: true })),
  ];
  const availableGroups = [...new Set(entries.map(item => item.group))];
  const keyword = search.trim().toLocaleLowerCase();
  const visible = entries.filter(item => (!group || item.group === group)
    && (!keyword || `${item.title} ${item.description}`.toLocaleLowerCase().includes(keyword)));
  return <div className="oa-application-catalog">
    {applications.isError&&<PageState tone="error" title="自定义事项读取失败" description={readApiError(applications.error)} action={<Button type="button" onClick={()=>void applications.refetch()}>重试</Button>}/>}
    <PageHeader title={history ? "我的申请记录" : "选择申请事项"} count={visible.length} unit="项">
      <FilterBar className="list-workspace-filters" label="查找申请事项">
        <Field label="申请类型"><input type="search" aria-label="查找申请类型" placeholder="查找请假、付款报销、用印、会议室…" maxLength={100} value={search} onChange={event => setSearch(event.target.value)} /></Field>
        <Field label="申请分类"><select value={group} onChange={event => setGroup(event.target.value)}><option value="">全部分类</option>{availableGroups.map(name => <option key={name}>{name}</option>)}</select></Field>
      </FilterBar>
    </PageHeader>
    {availableGroups.map(name => {
      const items = visible.filter(item => item.group === name);
      return items.length > 0 && <section className="oa-application-group" aria-label={name} key={name}>
        <h3>{name}</h3><div className="oa-hub-start-grid">{items.map(item => <article className="oa-hub-start-card" key={item.key}>
          <ClipboardList size={22} aria-hidden="true" /><h4>{item.title}</h4>{!history && item.description && <p className="office-muted">{item.description}</p>}
          <div className="office-card-actions">{item.create && <Link className="command-button" to={item.create}>发起申请</Link>}
            <Link className={item.resource ? "command-button secondary" : undefined} to={item.href}>{item.resource && !history ? "选择资源" : "申请记录"}<ArrowRight size={15} aria-hidden="true" /></Link></div>
        </article>)}</div>
      </section>;
    })}
    {!visible.length && <PageState tone="empty" title="没有匹配的申请事项" description="调整关键词或申请分类后重试。" />}
  </div>;
}
