import type { PersonalItem, PersonalSave } from "../../api/index.ts";

export const personalViews = ["today", "tasks", "calendar", "notes"] as const;
export type PersonalView = typeof personalViews[number];
export function positiveId(value:string|null) {
  if(!value || !/^[1-9]\d*$/.test(value))return null;
  const id=Number(value);return Number.isSafeInteger(id)?id:null;
}
export function readPersonalView(value: string | null): PersonalView {
  return personalViews.find(view => view === value) ?? "today";
}
export function newPersonal(itemType = "task"): PersonalSave {
  return {id:0,expectedVersion:0,commandKey:"",itemType,title:"",body:"",listName:"",tags:"",steps:[],priority:0,pinned:false,completed:false,
    dueOn:"",startAt:"",endAt:"",remindAt:"",repeat:"",afterCompletion:false,skipDates:[],origin:"",originContext:""};
}
export function personalDraft(item: PersonalItem): PersonalSave {
  const {updatedAt: _updated,versionNumber,...fields} = item;
  return {...fields,expectedVersion:versionNumber,commandKey:""};
}
export function shiftDay(day: string, amount: number) {
  const [year,month,date]=day.split("-").map(Number);
  const value=new Date(Date.UTC(year,month-1,date+amount));
  return `${value.getUTCFullYear().toString().padStart(4,"0")}-${(value.getUTCMonth()+1).toString().padStart(2,"0")}-${value.getUTCDate().toString().padStart(2,"0")}`;
}
export function calendarRange(day: string, period: string) {
  if(period==="month") {
    const from=`${day.slice(0,7)}-01`;
    let until=shiftDay(from,32); until=`${until.slice(0,7)}-01`;
    return {from,until};
  }
  return {from:day,until:shiftDay(day,period==="day"?1:7)};
}
export function personalOrigin(item: Pick<PersonalItem,"origin"|"originContext">, context: string | undefined) {
  const [kind,id]=item.origin.split(":");
  if(!/^\d+$/.test(id??"")) return null;
  if(kind==="article") return `/information?articleId=${id}`;
  if(kind==="note") return `/workbench?view=notes&id=${id}`;
  if(item.originContext!==context) return null;
  if(kind==="invoice")return `/invoices/${id}`;
  if(kind==="customer")return `/crm/follow-ups?view=profile&customerId=${id}`;
  if(kind==="opportunity")return `/crm/opportunities?view=editor&opportunityId=${id}`;
  const oa:Record<string,string>={leave:"leave",travel:"travel",expense:"expense",general:"general",overtime:"overtime",purchase:"purchase","personnel-change":"personnel"};
  return oa[kind] ? `/office/requests/${oa[kind]}?requestId=${id}` : null;
}
