import { Link } from "react-router";
import type { ApiUserDto, ExportDocManagerApiClient } from "../../api/index.ts";
import { usePersonalItems } from "./usePersonalItems.ts";
import { InlineNotice } from "../../ui/PageState.tsx";
import { readApiError } from "../../ui/formUtils.ts";
export function PersonalReminder({client,user}:{client:ExportDocManagerApiClient;user:ApiUserDto}) {
  const query=usePersonalItems(client,user,{view:"reminders",pageSize:1});
  if(query.isError)return <InlineNotice tone="error" title="个人提醒读取失败">{readApiError(query.error)}</InlineNotice>;
  return query.data?.totalCount ? <div className="toolbar" role="status"><Link className="command-button secondary" to="/workbench?view=today&filter=reminders">到期提醒 · {query.data.totalCount}</Link></div> : null;
}
