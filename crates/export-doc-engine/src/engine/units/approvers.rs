//! Bounded unit candidate reads; permission and identity resolution is request-local.
use super::*;

pub(super) fn options(
    store: &store::Store,
    actor: &Actor,
    query: &[(&str, String)],
) -> Result<Value> {
    store.read(|tx| {
        let actor = auth::refresh_actor_in(tx, actor)?;
        let read = |key| crate::engine::request_values::find(query, key).unwrap_or("");
        let company_code = if read("companyCode").is_empty() { &actor.company } else { read("companyCode") };
        demand(&actor, company_code, "organization.workflows")?;
        company(tx, company_code)?;
        let handling = match read("purpose") {
            "" | "Approval" => false,
            "Handling" => true,
            _ => return Err(invalid("请选择审批或办理人员用途。")),
        };
        let before = if read("beforeId").is_empty() { None } else { Some(positive_id(read("beforeId"))?) };
        let size = if read("pageSize").is_empty() { 20 } else { read("pageSize").parse::<usize>().ok().filter(|n| (1..=100).contains(n)).ok_or_else(|| invalid("候选人员每页数量须为 1–100。"))? };
        let selected_ids = if read("selectedIds").is_empty() { vec![] } else {
            read("selectedIds").split(',').map(positive_id).collect::<Result<std::collections::BTreeSet<_>>>()?.into_iter().collect::<Vec<_>>()
        };
        if selected_ids.len() > 200 { return Err(invalid("最多回显 200 位已选人员，请减少选择。")); }
        let mut directory = context::BusinessDirectory::default();
        let mut names = super::super::organization::DepartmentNames::default();
        let mut resolve = |user: Value| -> Result<Option<Value>> {
            let id = user["id"].as_i64().ok_or_else(|| unavailable("账号编号损坏。"))?;
            let candidates = match directory.candidates(tx, id, actor.edition, company_code) {
                Ok(candidates) => candidates,
                Err(e) if matches!(e.status, Some(400 | 403 | 404)) => return Ok(None),
                Err(e) => return Err(e),
            };
            let candidates = candidates.into_iter().filter(|candidate| candidate.selectable && if handling {
                [("office.general", "complete"), ("office.supplies", "issue"), ("office.rooms", "issue")].iter().any(|(resource, action)| auth::authorize(&candidate.actor, resource, "view").is_ok() && auth::authorize(&candidate.actor, resource, action).is_ok())
            } else { can_approve(&candidate.actor) }).collect::<Vec<_>>();
            let Some(first) = candidates.first() else { return Ok(None) };
            let contexts = candidates.iter().map(|candidate| Ok(json!({"id":candidate.actor.context,"name":candidate.name,"departmentId":candidate.actor.department,"departmentName":names.get(tx,company_code,&candidate.actor.department)?}))).collect::<Result<Vec<_>>>()?;
            Ok(Some(json!({"id":id,"fullName":user["fullName"],"username":user["username"],"departmentId":first.actor.department,"departmentName":names.get(tx,company_code,&first.actor.department)?,"contexts":contexts})))
        };
        let candidates = tx.workflow_account_options(company_code, &today(tx)?.to_string(), read("keyword"), before, 200)?;
        let scanned = candidates.len();
        let mut items = vec![];
        let mut next_cursor = None;
        for (index, user) in candidates.into_iter().enumerate() {
            crate::operation::check()?;
            next_cursor = user["id"].as_i64();
            if let Some(option) = resolve(user)? { items.push(option); }
            if index + 1 == scanned && scanned < 200 { next_cursor = None; }
            if items.len() == size { break; }
        }
        let mut selected = vec![];
        for user in tx.records_by_ids("users", &selected_ids, &[("id","id"),("fullName","fullName"),("username","username")])? {
            crate::operation::check()?;
            if let Some(option) = resolve(user)? { selected.push(option); }
        }
        Ok(json!({"items":items,"selected":selected,"nextCursor":next_cursor}))
    })
}

fn positive_id(value: &str) -> Result<i64> {
    value
        .parse::<i64>()
        .ok()
        .filter(|id| *id > 0)
        .ok_or_else(|| invalid("候选人员编号或分页游标必须为正整数。"))
}
