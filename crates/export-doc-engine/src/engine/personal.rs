//! Account-private planning. Due reminders remain observable until acknowledged,
// snoozed or completed. There is no destructive "read" or client delivery race.
use super::{desk::*, records::text, *};
use export_doc_contracts::{
    timestamp::{format_utc, parse},
    validation,
};
use export_doc_domain::business_date;
use export_doc_storage::DeskView;
use jiff::{Span, Timestamp, civil::Date};
const KIND: &str = "personal";
pub(super) mod images;
mod overview;
pub(super) use overview::overview;

pub(super) fn receipt(
    store: &Store,
    actor: &Actor,
    parameters: &[(&str, String)],
) -> Result<Value> {
    let key = request_values::find(parameters, "commandKey").unwrap_or("");
    command_receipts::validate_key(key)?;
    store.read_for(actor, GET_PERSONAL_COMMAND_RECEIPT, &[], |tx, actor| {
        let saved = tx.command_receipt(actor.id, &actor.context, key)?
            .filter(|r| matches!(r["command"].as_str(), Some("SavePersonalItem" | "RemovePersonalItem" | "UploadPersonalImage")));
        Ok(json!({"found":saved.is_some(),"operation":saved.as_ref().map(|r|text(r,"command")).unwrap_or_default(),
            "id":saved.as_ref().and_then(|r|r["result"]["id"].as_i64()).unwrap_or(0),
            "versionNumber":saved.as_ref().and_then(|r|r["result"]["versionNumber"].as_i64()).unwrap_or(0),
            "digest":saved.as_ref().map(|r|text(&r["result"],"digest")).unwrap_or_default()}))
    })
}

pub(super) fn list(store: &Store, actor: &Actor, q: &[(&str, String)]) -> Result<Value> {
    let get = |k: &str| request_values::find(q, k).unwrap_or("");
    let time = store.clock.now().map_err(unavailable)?;
    let today = time.today.to_string();
    let next = time
        .today
        .tomorrow()
        .map_err(|_| invalid("日期超出范围。"))?
        .to_string();
    let end = time
        .today
        .checked_add(Span::new().days(8))
        .map_err(|_| invalid("日期超出范围。"))?
        .to_string();
    let alarm = format!("{:.9}", time.utc_now);
    let view = get("view");
    let (kind, from, until) = match view {
        "task" | "event" | "note" => (view, get("from"), get("until")),
        "" | "all" => ("", get("from"), get("until")),
        "plans" | "history" | "reminders" => ("plans", get("from"), get("until")),
        "today" | "todayAll" | "todayCompleted" => ("plans", today.as_str(), next.as_str()),
        "overdue" => ("task", "", ""),
        "week" => ("plans", next.as_str(), end.as_str()),
        "inbox" => ("task", "", ""),
        _ => return Err(invalid("请选择有效的个人事项视图。")),
    };
    for d in [from, until] {
        if !d.is_empty() {
            business_date::parse(d).map_err(invalid)?;
        }
    }
    if !until.is_empty() && from >= until {
        return Err(invalid("结束日期须晚于起始日期。"));
    }
    let kind = if get("itemType").is_empty() {
        kind
    } else {
        if !matches!(get("itemType"), "task" | "event" | "note") {
            return Err(invalid("事项类型无效。"));
        }
        get("itemType")
    };
    let select = DeskView::Personal {
        kind,
        completed: match view {
            "all" | "todayAll" => None,
            "history" | "todayCompleted" => Some(true),
            _ => Some(false),
        },
        from,
        until,
        list: get("listName"),
        unfiled: get("unfiled") == "true",
        origin: get("origin"),
        alarm: if view == "reminders" { &alarm } else { "" },
        undated: view == "inbox",
        overdue: if view == "overdue" {
            Some((&today, &alarm))
        } else {
            None
        },
    };
    if get("unfiled") == "true" && !get("listName").is_empty() {
        return Err(invalid(
            "未分类与指定分类不能同时筛选，请选择一个笔记本或未分类。",
        ));
    }
    store.read_for(actor, LIST_PERSONAL_ITEMS, q, |tx, actor| {
        page(tx, actor, q, select, "PersonalItem")
    })
}
pub(super) fn notebooks(store: &Store, actor: &Actor, q: &[(&str, String)]) -> Result<Value> {
    let (number, size) = request_values::paging(q)?;
    store.read_for(actor, LIST_PERSONAL_NOTEBOOKS, q, |tx, actor| {
        let mut page = tx.personal_notebooks(
            actor.id,
            request_values::find(q, "keyword").unwrap_or("").trim(),
            (number - 1) * size,
            size,
        )?;
        page["pageNumber"] = json!(number);
        page["pageSize"] = json!(size);
        Ok(project("PersonalNotebookPage", page))
    })
}
pub(super) fn write(store: &Store, actor: &Actor, op: Operation, body: &Value) -> Result<Value> {
    write_with_image(store, actor, op, body, None)
}
fn write_with_image(
    store: &Store,
    actor: &Actor,
    op: Operation,
    body: &Value,
    image: Option<&images::PreparedImage>,
) -> Result<Value> {
    let schema = if op == UPLOAD_PERSONAL_IMAGE {
        contracts::schema("PersonalSave")
    } else {
        contracts::request(op.id)
    };
    validation::structure(schema, body).map_err(invalid)?;
    let id = number(body, "id")?;
    let version = number(body, "expectedVersion")?;
    store.transaction_for(actor, op, &[], |tx, actor| {
        // Creation has no record ID yet; bind its request to the private account namespace.
        let mut receipt = json!({"id":if id==0{actor.id}else{id}});
        let mut receipt_body = body.clone();
        if let Some(image) = image { receipt_body["imageDigest"] = json!(image.object.object.digest); }
        if command_receipts::prepare(tx, actor, &mut receipt, op.id, &receipt_body)? {
            let saved = tx
                .command_receipt(actor.id, &actor.context, &text(body, "commandKey"))?
                .ok_or_else(|| unavailable("未能读取个人事项的操作回执。"))?;
            return Ok(project(if image.is_some(){"PersonalImageResult"}else{"WorkspaceResult"},saved["result"].clone()));
        }
        let previous = if id != 0 {
            let old = tx
                .get(KIND, id)?
                .filter(|v| v["ownerUserId"] == actor.id)
                .ok_or_else(|| error(404, "找不到本人的这条事项。"))?;
            store::check_version(&old, version)?;
            old
        } else {
            Value::Null
        };
        let reply = if op == REMOVE_PERSONAL_ITEM {
            tx.delete_blobs(id)?;
            if id == 0 || !tx.delete(KIND, id, version)? {
                return Err(error::concurrency("事项已变更，请刷新后核对。"));
            }
            result(id, version)
        } else {
            let mut row = project("PersonalItem", body.clone());
            if let Some(image) = image {
                let marker = format!("personal-image:pending:{}", text(body, "commandKey"));
                let content = text(&row, "body");
                if row["itemType"] != "note" || !content.contains(&marker) {
                    return Err(invalid("图片上传须包含笔记中的插入位置，请重新添加图片。"));
                }
                row["body"] = json!(content.replace(&marker, &format!("personal-image:{}", image.object.object.digest)));
            }
            let origin = text(body, "origin");
            if !origin.is_empty() {
                verify_origin(tx, actor, body, &previous)?;
            } else {
                row["originContext"] = json!("");
            }
            let dates = normalize(&mut row, &previous, &store.clock)?;
            images::validate_references(tx, id, &row, image)?;
            if row["completed"] == true
                && previous["completed"] != true
                && !text(&row, "repeat").is_empty()
            {
                let mut future = row.clone();
                advance(&mut future, &dates, &store.clock)?;
                normalize(&mut future, &row, &store.clock)?;
                save(tx, KIND, None, actor.id, 0, 0, future)?;
                // Reopening history must not fork another recurrence chain.
                row["repeat"] = json!("");
            }
            let reply = save(tx, KIND, None, actor.id, id, version, row.clone())?;
            let saved_id = number(&reply, "id")?;
            if let Some(image) = image { image.publish(tx, saved_id)?; }
            images::prune(tx, saved_id, &row)?;
            if let Some(image) = image {
                json!({"id":saved_id,"versionNumber":reply["versionNumber"],"digest":image.object.object.digest})
            } else { reply }
        };
        tx.put_command_receipt(&receipt[command_receipts::FIELD], &reply)?;
        Ok(reply)
    })
}
fn verify_origin(tx: &store::Connection, actor: &Actor, body: &Value, old: &Value) -> Result<()> {
    if old["origin"] == body["origin"] && old["originContext"] == body["originContext"] {
        return Ok(());
    }
    let origin = text(body, "origin");
    let (ty, id) = origin
        .split_once(':')
        .ok_or_else(|| invalid("关联来源格式应为类型与编号。"))?;
    let id = id
        .parse::<i64>()
        .ok()
        .filter(|id| *id > 0)
        .ok_or_else(|| invalid("关联记录编号无效。"))?;
    if ty == "note" {
        let note = tx
            .get(KIND, id)?
            .filter(|v| v["ownerUserId"] == actor.id && v["itemType"] == "note")
            .ok_or_else(|| error(404, "关联的本人笔记已不存在。"))?;
        let _ = note;
    } else if ty == "article" {
        auth::authorize(actor, "common.information", "view")?;
        if tx.get("article", id)?.is_none() {
            return Err(error(404, "该资讯已不存在。"));
        }
    } else {
        if body["originContext"] != actor.context {
            return Err(invalid("请在关联业务所属的单位创建事项。"));
        }
        let oa = match ty {
            "leave" => Some(GET_LEAVE_REQUEST),
            "travel" => Some(GET_TRAVEL_REQUEST),
            "expense" => Some(GET_EXPENSE_REQUEST),
            "general" => Some(GET_GENERAL_REQUEST),
            "overtime" => Some(GET_OVERTIME_REQUEST),
            "purchase" => Some(GET_PURCHASE_REQUEST),
            "personnel-change" => Some(GET_PERSONNEL_CHANGE_REQUEST),
            _ => None,
        };
        if let Some(op) = oa {
            return super::oa::authorize_personal_link(tx, actor, op, id);
        }
        let resource = match ty {
            "invoice" => "document.invoices",
            "customer" => "sales.customers",
            "opportunity" => "sales.opportunities",
            _ => return Err(invalid("不支持此关联来源。")),
        };
        auth::authorize(actor, resource, "view")?;
        let kind = match ty {
            "invoice" => "invoices",
            "customer" => "crm-customers",
            _ => "opportunities",
        };
        let record = store::get(tx, kind, id)?;
        if !auth::visible(actor, resource, "view", &record) {
            return Err(error(403, "当前身份不能关联此业务记录。"));
        }
        if ty == "opportunity" {
            auth::authorize(actor, "common.product-reference", "view")?;
            let customer = store::get(tx, "crm-customers", number(&record, "crmCustomerId")?)?;
            if !auth::visible(actor, "sales.customers", "view", &customer) {
                return Err(error(403, "当前身份不能查看商机关联客户。"));
            }
        }
    }
    Ok(())
}
fn normalize(
    row: &mut Value,
    old: &Value,
    clock: &crate::clock::BusinessClock,
) -> Result<Vec<Date>> {
    let title = text(row, "title");
    if title.trim().is_empty() {
        if row["itemType"] == "note" && !text(row, "body").trim().is_empty() {
            row["title"] = json!(
                text(row, "body")
                    .lines()
                    .find(|line| !line.trim().is_empty())
                    .unwrap_or("")
                    .trim()
                    .chars()
                    .take(180)
                    .collect::<String>()
            );
        } else {
            return Err(invalid("请填写事项标题。"));
        }
    }
    let kind = text(row, "itemType");
    if !matches!(kind.as_str(), "task" | "note" | "event") {
        return Err(invalid("请选择任务、日程或随手记。"));
    }
    if row["steps"]
        .as_array()
        .is_some_and(|a| a.iter().any(|s| text(s, "text").trim().is_empty()))
    {
        return Err(invalid("子任务标题不能为空。"));
    }
    let mut due = text(row, "dueOn");
    let mut last = due.clone();
    let instant = |k: &str| -> Result<Option<Timestamp>> {
        let raw = text(row, k);
        if raw.is_empty() {
            return Ok(None);
        }
        parse(&raw)
            .map(Some)
            .map_err(|e| invalid(format!("{k} 时间无效。{e}")))
    };
    let (start, end, alarm) = (instant("startAt")?, instant("endAt")?, instant("remindAt")?);
    if let Some(at) = start {
        let actual = clock.at(at).map_err(invalid)?.today.to_string();
        if !due.is_empty() && due != actual {
            return Err(invalid(
                "日期与开始时刻不一致，请调整日期对应的开始、结束时刻后保存。",
            ));
        }
        due = actual;
        last = due.clone();
        row["startAt"] = json!(format!("{at:.9}"));
    }
    if let Some(to) = end {
        if kind != "event" || start.is_none_or(|t| to <= t) {
            return Err(invalid("日程结束时刻须晚于开始时刻。"));
        }
        row["endAt"] = json!(format_utc(to));
        last = clock
            .at(to - jiff::SignedDuration::from_nanos(1))
            .map_err(invalid)?
            .today
            .to_string();
    }
    if kind == "event" && (due.is_empty() || start.is_some() != end.is_some()) {
        return Err(invalid("请选择全天日期或完整的开始与结束时刻。"));
    }
    let rule = text(row, "repeat");
    if !rule.is_empty()
        && (!matches!(rule.as_str(), "daily" | "weekly" | "monthly")
            || due.is_empty()
            || kind == "note")
    {
        return Err(invalid("重复任务或日程须设置日期并选择有效的重复规则。"));
    }
    if !due.is_empty() {
        let day = business_date::parse(&due).map_err(invalid)?;
        let anchor =
            if old["repeat"] == rule && (old["dueOn"] == due || row["anchorDay"].is_number()) {
                old["anchorDay"].as_i64()
            } else {
                None
            };
        row["anchorDay"] = json!(anchor.unwrap_or(i64::from(day.day())));
    }
    let excluded = row["skipDates"]
        .as_array()
        .into_iter()
        .flatten()
        .map(|d| business_date::parse(d.as_str().unwrap_or("")).map_err(invalid))
        .collect::<Result<Vec<_>>>()?;
    row["dueOn"] = json!(due);
    row["lastDay"] = json!(last);
    row["updatedAt"] = json!(store::timestamp());
    let done = row["completed"] == true;
    row["state"] = json!(if done { "closed" } else { "open" });
    row["alarm"] = json!(
        alarm
            .filter(|_| !done)
            .map(|t| format!("{t:.9}"))
            .unwrap_or_default()
    );
    row["search"] = json!(
        ["title", "body", "tags", "listName"]
            .map(|k| text(row, k))
            .join(" ")
    );
    Ok(excluded)
}

fn advance(row: &mut Value, skip: &[Date], clock: &crate::clock::BusinessClock) -> Result<()> {
    let due = business_date::parse(&text(row, "dueOn")).map_err(invalid)?;
    let base = if row["afterCompletion"] == true {
        clock.now().map_err(unavailable)?.today
    } else {
        due
    };
    let anchor = if row["afterCompletion"] == true {
        base.day()
    } else {
        number(row, "anchorDay")? as i8
    };
    let next = export_doc_domain::personal::next(base, &text(row, "repeat"), skip, anchor)
        .map_err(invalid)?;
    let days = due
        .until((jiff::Unit::Day, next))
        .map_err(|_| invalid("重复日期超出范围。"))?;
    for key in ["startAt", "endAt", "remindAt"] {
        let raw = text(row, key);
        if !raw.is_empty() {
            let local = clock.time_zone().to_datetime(parse(&raw).map_err(invalid)?);
            let moved = local
                .checked_add(days)
                .map_err(|_| invalid("重复时刻超出范围。"))?;
            row[key] = json!(format_utc(clock.resolve_local(moved).map_err(invalid)?));
        }
    }
    row["dueOn"] = json!(next.to_string());
    row["completed"] = json!(false);
    for s in row["steps"].as_array_mut().into_iter().flatten() {
        s["done"] = json!(false);
    }
    Ok(())
}
