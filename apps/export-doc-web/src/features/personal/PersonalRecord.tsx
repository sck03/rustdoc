import { Link } from "react-router";
import type { ApiUserDto, PersonalItem } from "../../api/index.ts";
import { formatBusinessDateTime } from "../../ui/businessTime.ts";
import { personalOrigin } from "./personalModel.ts";

export function PersonalRecord({item,user,canEdit,busy,reminders=false,onEdit,onAction}:{item:PersonalItem;user:ApiUserDto;canEdit:boolean;busy:boolean;reminders?:boolean;onEdit:()=>void;onAction:(action:"complete"|"delete"|"snooze"|"acknowledge")=>void}) {
  const origin=personalOrigin(item,user.contextId);
  return <li className="personal-record" data-completed={item.completed}>
    <button type="button" className="personal-complete" aria-label={`${item.completed?"恢复":"完成"}：${item.title}`} aria-pressed={item.completed} disabled={!canEdit||busy} onClick={()=>onAction("complete")}>{item.completed?"✓":"○"}</button>
    <div className="personal-record-content"><button type="button" className="personal-title" onClick={onEdit}>{item.title}</button>
      <div className="personal-meta">{item.startAt?formatBusinessDateTime(item.startAt,user.businessTimeZone):item.dueOn||"随时"}{item.repeat&&" · 重复"}{item.remindAt&&" · 提醒"}{item.listName&&` · ${item.listName}`}{item.pinned&&" · 置顶"}</div>
      {item.body&&<p className="personal-excerpt">{item.body}</p>}
    </div><div className="toolbar-actions personal-record-actions">{origin&&<Link to={origin}>关联来源</Link>}{reminders&&canEdit&&<><button type="button" className="text-button" disabled={busy} onClick={()=>onAction("snooze")}>延后一小时</button><button type="button" className="text-button" disabled={busy} onClick={()=>onAction("acknowledge")}>已处理提醒</button></>}
        {canEdit&&<button type="button" className="text-button" disabled={busy} onClick={()=>onAction("delete")}>删除</button>}</div>
  </li>;
}
