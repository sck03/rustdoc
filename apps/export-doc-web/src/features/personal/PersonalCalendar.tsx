import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import FullCalendar, {type CalendarRef, type EventInput} from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/react/daygrid";
import timeGridPlugin from "@fullcalendar/react/timegrid";
import interactionPlugin from "@fullcalendar/react/interaction";
import zhCn from "@fullcalendar/react/locales/zh-cn";
import * as InstantFns from "temporal-polyfill/fns/Instant";
import * as ZonedFns from "temporal-polyfill/fns/ZonedDateTime";
import * as DateFns from "temporal-polyfill/fns/PlainDate";
import type { ApiUserDto, ExportDocManagerApiClient, PersonalSave, PersonalItem } from "../../api/index.ts";
import { usePermission } from "../../app/PermissionAccessContext.tsx";
import { PageState } from "../../ui/PageState.tsx";
import { readApiError } from "../../ui/formUtils.ts";
import { queryPollingInterval } from "../../api/queryPollingPolicy.ts";
import { useMemo } from "react";
import { newPersonal, personalDraft, shiftDay } from "./personalModel.ts";
import "@fullcalendar/react/skeleton.css";
import "../../styles/routes/calendar.css";

// FullCalendar callback Dates are real instants; derive natural days in the account's zone.
function dayInZone(date:Date,zone:string) {
  return DateFns.toString(ZonedFns.toPlainDate(InstantFns.toZonedDateTimeISO(InstantFns.fromEpochMilliseconds(date.getTime()),zone)));
}
export function PersonalCalendar({client,user,onEdit,onSelect}:{client:ExportDocManagerApiClient;user:ApiUserDto;onEdit:(item:PersonalSave)=>void;onSelect:(id:number)=>void}) {
  const ref=useRef<CalendarRef>(null),canEdit=usePermission("common.personal","operate").allowed;
  const [range,setRange]=useState<{from:string;until:string}|null>(null),[title,setTitle]=useState("");
  const query=useQuery<PersonalItem[]>({queryKey:["personal",user.id,user.contextId,user.permissionSchemeVersion,"calendar",range],enabled:Boolean(range),gcTime:0,
    refetchInterval:query=>queryPollingInterval(query,60_000),refetchIntervalInBackground:false,
    queryFn:async({signal})=>{
      const items:PersonalItem[]=[];
      for(let pageNumber=1;pageNumber<=20;pageNumber++) {
        const page=await client.listPersonalItems({view:"plans",...range!,pageNumber,pageSize:100},{signal});
        if(page.totalCount>2000)throw new Error("当前日期范围超过 2000 条安排，请切换到周或日视图。");
        items.push(...page.items);if(items.length>=page.totalCount)return items;
      }
      throw new Error("安排在读取期间发生变化，请刷新日历。");
    }});
  const events:EventInput[]=useMemo(()=>(query.data??[]).map(item=>({id:String(item.id),title:`${item.repeat?"↻ ":""}${item.title}`,start:item.startAt||item.dueOn,end:item.endAt||(!item.startAt&&item.dueOn?shiftDay(item.dueOn,1):undefined),allDay:!item.startAt,extendedProps:{item}})),[query.data]);
  return <section className="personal-calendar" aria-label="日历规划"><div className="toolbar"><h2>{title||"日历"}</h2><div className="toolbar-actions"><button type="button" className="command-button secondary" onClick={()=>ref.current?.getApi().prev()}>上一周期</button><button type="button" className="command-button secondary" onClick={()=>ref.current?.getApi().today()}>今天</button><button type="button" className="command-button secondary" onClick={()=>ref.current?.getApi().next()}>下一周期</button><label className="calendar-period">视图<select aria-label="视图" defaultValue="dayGridMonth" onChange={event=>ref.current?.getApi().changeView(event.target.value)}><option value="dayGridMonth">月</option><option value="timeGridWeek">周</option><option value="timeGridDay">日</option></select></label>{canEdit&&<button className="command-button" type="button" onClick={()=>onEdit({...newPersonal("event"),dueOn:user.businessDate})}>新建日程</button>}</div></div>
    {query.isError&&<PageState tone="error" title="日历读取失败" description={readApiError(query.error)}/>}{query.isFetching&&<span role="status">正在读取安排</span>}
    <FullCalendar ref={ref} plugins={[dayGridPlugin,timeGridPlugin,interactionPlugin]} locales={[zhCn]} locale="zh-cn" timeZone={user.businessTimeZone} initialDate={user.businessDate} initialView="dayGridMonth" height={640} firstDay={1}
      headerToolbar={false}
      scopeClass="calendar-scope" tableBodyClass="calendar-grid" dayRowClass="calendar-week-row" dayCellClass={({isToday,isOther})=>`calendar-day ${isToday?"calendar-today":""} ${isOther?"calendar-other":""}`} dayHeaderClass="calendar-heading" dayHeaderInnerClass="calendar-heading-inner" dayCellTopClass="calendar-day-top" dayCellTopInnerClass="calendar-day-number"
      slotLaneClass="calendar-slot" allDayHeaderClass="calendar-heading" allDayDividerClass="calendar-divider" nowIndicatorLineClass="calendar-now" nowIndicatorDotClass="calendar-now-arrow"
      blockEventClass="calendar-event" blockEventInnerClass="calendar-event-inner" rowEventClass="calendar-row-event" columnEventClass="calendar-column-event" listItemEventClass="calendar-event" eventClass="calendar-interactive" eventTitleClass="calendar-event-title" eventTimeClass="calendar-event-time"
      moreLinkClass="calendar-more calendar-interactive" popoverClass="calendar-popover" popoverCloseClass="calendar-interactive" popoverCloseContent={()=>"×"} dayMaxEvents={3} slotMinHeight={32} slotDuration="00:30:00" scrollTime="08:00:00" eventDisplay="block" events={events}
      datesSet={info=>{setTitle(info.view.title);const next={from:dayInZone(info.start,user.businessTimeZone),until:dayInZone(info.end,user.businessTimeZone)};setRange(current=>current?.from===next.from&&current.until===next.until?current:next);}}
      dateClick={info=>{if(canEdit)onEdit({...newPersonal("event"),dueOn:dayInZone(info.date,user.businessTimeZone),startAt:info.allDay?"":info.date.toISOString(),endAt:info.allDay?"":new Date(info.date.getTime()+3600000).toISOString()});}}
      eventClick={info=>{if(canEdit)onEdit(personalDraft(info.event.extendedProps.item));else onSelect(Number(info.event.id));}}
      eventInteractive editable={false} navLinks={false}/>
  </section>;
}
