use super::{
    auth,
    error::{Result, error, invalid},
    records::{self, text},
    store::{self, Actor, Store},
};
use crate::engine::store::Connection;
use export_doc_contracts::timestamp::{self, format_utc};
use jiff::{SignedDuration, Timestamp};
use serde_json::{Value, json};

pub fn list(store: &Store, actor: &Actor, kind: &str, query: &[(&str, String)]) -> Result<Value> {
    store.read(|tx| {
        let actor = auth::refresh_actor_in(tx, actor)?;
        list_in(tx, &actor, kind, query)
    })
}
pub(super) fn list_in(
    tx: &Connection,
    actor: &Actor,
    kind: &str,
    query: &[(&str, String)],
) -> Result<Value> {
    list_with(tx, actor, kind, query, None, &[])
}

pub(super) fn list_with(
    tx: &Connection,
    actor: &Actor,
    kind: &str,
    query: &[(&str, String)],
    authority: Option<&super::oa::queue_authority::QueueAuthority>,
    fields: &[(&str, &str)],
) -> Result<Value> {
    let get = |name: &str| crate::engine::request_values::find(query, name).unwrap_or("");
    let flag = |name: &str| match get(name) {
        "" | "false" => Ok(false),
        "true" => Ok(true),
        _ => Err(invalid("筛选开关须为 true 或 false。")),
    };
    let include_inactive = flag("includeInactive")?;
    let low_stock = flag("lowStockOnly")?;
    let mine = flag("mineOnly")?;
    let handling = flag("handlingOnly")?;
    let approvals = flag("approvalsOnly")?;
    if handling && !matches!(kind, "supply-requests" | "bookings") {
        return Err(invalid("只有资源申请支持待我办理筛选。"));
    }
    let keyword = store::normalize(get("keyword"));
    if keyword.chars().count() > 120 {
        return Err(invalid("搜索关键词不得超过 120 字。"));
    }
    let status = if approvals && get("status").is_empty() {
        "Pending"
    } else {
        get("status")
    };
    let allowed = &crate::contracts::schema(if kind == "bookings" {
        "MeetingBookingStatus"
    } else {
        "SupplyRequestStatus"
    })["enum"];
    if !status.is_empty()
        && !allowed
            .as_array()
            .is_some_and(|values| values.iter().any(|v| v == status))
    {
        return Err(invalid("未知的行政记录状态。"));
    }
    if approvals
        && (handling
            || mine
            || status != "Pending"
            || !matches!(kind, "bookings" | "supply-requests"))
    {
        return Err(invalid(
            "待我审批只查询待审批资源申请，不能同时筛选本人提交或待办理。",
        ));
    }
    let instant = |name: &str| {
        if get(name).is_empty() {
            Ok(None)
        } else {
            timestamp::parse(get(name))
                .map(Some)
                .map_err(|_| invalid("筛选日期必须包含时区。"))
        }
    };
    let from = instant("from")?;
    let to = instant("to")?;
    if from.zip(to).is_some_and(|(from, to)| from >= to) {
        return Err(invalid("筛选结束时间须晚于开始时间。"));
    }
    let mut identifiers = vec![];
    for (key, field) in [
        ("requestId", "id"),
        (
            "resourceId",
            if kind == "bookings" {
                "meetingRoomId"
            } else {
                "officeSupplyId"
            },
        ),
        ("employeeId", "employeeId"),
        ("applicantUserId", "ownerUserId"),
    ] {
        if !get(key).is_empty() {
            let value = get(key)
                .parse::<i64>()
                .ok()
                .filter(|id| *id > 0)
                .ok_or_else(|| invalid("筛选编号必须大于零。"))?;
            identifiers.push((field, value));
        }
    }
    let resource = if matches!(kind, "rooms" | "bookings") {
        "office.rooms"
    } else {
        "office.supplies"
    };
    {
        auth::authorize(actor, resource, "view")?;
        if approvals {
            auth::authorize(actor, resource, "approve")?;
        }
        let directory = matches!(kind, "rooms" | "supplies");
        let keys = super::handling::keys(tx, actor, resource)?;
        let mut keyword_keys = vec![];
        if directory && !keyword.is_empty() {
            let mut after = String::new();
            loop {
                crate::operation::check()?;
                let page = super::handling::directory(
                    tx,
                    actor,
                    resource,
                    &[("after", after), ("pageSize", "100".into())],
                )?;
                for service in page["items"].as_array().into_iter().flatten() {
                    if store::normalize(&text(service, "handlerNames")).contains(&keyword) {
                        keyword_keys.push(text(service, "key"));
                    }
                }
                after = text(&page, "nextCursor");
                if after.is_empty() {
                    break;
                }
            }
        }
        let (page, size, offset) = store::page_parameters(query);
        let from = (!directory)
            .then(|| from.map(|date| format_utc(date)))
            .flatten();
        let to = (!directory)
            .then(|| to.map(|date| format_utc(date)))
            .flatten();
        let principals = if directory {
            vec![]
        } else {
            match authority {
                Some(authority) => authority.approvers(resource),
                None => super::oa::approval::queue_approvers(tx, actor, resource)?,
            }
        };
        let (total, rows) = tx.query_office(&export_doc_storage::OfficeQuery {
            viewer: actor.id,
            context: &actor.context,
            assigned_only: actor.oa_assigned_only,
            principals: &principals,
            node_access: auth::node_access(actor, resource),
            workflow_date: Some(crate::engine::units::today(tx)?),
            kind,
            company: &actor.company,
            view: auth::data_scope(actor, resource, "view"),
            issue: auth::data_scope(actor, resource, "issue"),
            return_scope: auth::data_scope(actor, resource, "return"),
            handling_keys: &keys,
            keyword_handling_keys: &keyword_keys,
            keyword: if directory { &keyword } else { "" },
            status: if directory { "" } else { status },
            identifiers: if directory { &[] } else { &identifiers },
            owner: (!directory && mine).then_some(actor.id),
            include_inactive,
            low_stock,
            handling_only: handling,
            approvals_only: approvals,
            can_issue: auth::authorize(actor, resource, "issue").is_ok(),
            can_return: auth::authorize(actor, resource, "return").is_ok(),
            from: from.as_deref(),
            to: to.as_deref(),
            fields,
            offset,
            limit: size as i64,
        })?;
        let mut items = Vec::with_capacity(rows.len());
        for mut row in rows {
            if !directory && !fields.is_empty() {
                row["kind"] = json!(if kind == "bookings" { "room" } else { "supply" });
            }
            let mut row = if fields.is_empty() {
                super::handling::project_resource(tx, actor, resource, row)?
            } else {
                row
            };
            if !directory && fields.is_empty() {
                row["workflowTasks"] = super::oa::fulfillment::tasks(tx, actor, &row)?;
            }
            let row = if directory {
                row
            } else {
                super::oa::materials::project(tx, actor, &row, row.clone())?
            };
            items.push(row);
        }
        Ok(crate::contracts::page(items, total as usize, page, size))
    }
}

pub fn availability(
    store: &Store,
    actor: &Actor,
    id: i64,
    query: &[(&str, String)],
) -> Result<Value> {
    auth::authorize(actor, "office.rooms", "view")?;
    let instant = |key: &str| {
        query
            .iter()
            .find(|(name, _)| *name == key)
            .and_then(|(_, value)| timestamp::parse(value).ok())
            .ok_or_else(|| invalid("预约查询需要带时区的起止时间。"))
    };
    let from = instant("from")?;
    let to = instant("to")?;
    if to <= from || to - from > SignedDuration::from_hours(168) + SignedDuration::from_hours(1) {
        return Err(invalid("可用时段查询须在一周以内。"));
    }
    store.read(|tx|{
        let actor=auth::refresh_actor_in(tx,actor)?;
        auth::authorize(&actor,"office.rooms","view")?;
        let room=records::parent(tx,&actor,"rooms",id)?;
        if room["companyScope"]!=actor.company{return Err(error(403,"不能查看其他公司的会议室。"));}
        let now=Timestamp::now();let mut slots=vec![];
        let first=format_utc(from);let last=format_utc(to);let mut offset=0;
        loop {
        let (count,bookings)=tx.query_records(&export_doc_storage::RecordQuery{kind:"bookings",company:&actor.company,resource_id:Some(id),statuses:export_doc_domain::oa::ROOM_OCCUPYING_STATES,period:Some((&first,&last)),fields:&[("startsAt","startsAt"),("endsAt","endsAt"),("status","status")],offset,limit:100,..Default::default()})?;
        for booking in &bookings {
            let start=timestamp::parse(&text(booking,"startsAt")).map_err(|_|super::error::unavailable("预约开始时间损坏。"))?;
            let end=timestamp::parse(&text(booking,"endsAt")).map_err(|_|super::error::unavailable("预约结束时间损坏。"))?;
            if start<to&&(end>from||booking["status"]=="InUse") {
                slots.push((start,json!({"startsAt":format_utc(start),"endsAt":if booking["status"]=="InUse"&&end<now{format_utc(to)}else{format_utc(end)},"status":booking["status"]})));
            }
        }
        offset+=100;if offset>=count {break;}
        }
        slots.sort_by_key(|(start,_)|*start);
        Ok(json!(slots.into_iter().map(|(_,slot)|slot).collect::<Vec<_>>()))
    })
}
