//! Bounded unit candidate reads; permission and identity resolution is request-local.
use super::*;

pub(super) fn options(
    store: &store::Store,
    actor: &Actor,
    query: &[(&str, String)],
) -> Result<Value> {
    store.read(|tx| {
        let actor = auth::refresh_actor_in(tx, actor)?;
        let read = |key: &str| crate::engine::request_values::find(query, key).unwrap_or("");
        let company_code = if read("companyCode").is_empty() { &actor.company } else { read("companyCode") };
        demand(&actor, company_code, "organization.workflows")?;
        company(tx, company_code)?;
        let (resource, actions, handover) = requirements(tx, &actor, company_code, &read)?;
        let before = if read("beforeId").is_empty() { None } else { Some(positive_id(read("beforeId"))?) };
        let size = if read("pageSize").is_empty() { 20 } else { read("pageSize").parse::<usize>().ok().filter(|n| (1..=100).contains(n)).ok_or_else(|| invalid("候选人员每页数量须为 1–100。"))? };
        let selected_ids = if read("selectedIds").is_empty() { vec![] } else {
            read("selectedIds").split(',').map(positive_id).collect::<Result<std::collections::BTreeSet<_>>>()?.into_iter().collect::<Vec<_>>()
        };
        if selected_ids.len() > 200 { return Err(invalid("最多回显 200 位已选人员，请减少选择。")); }
        let candidates = tx.workflow_account_options(company_code, &today(tx)?.to_string(), read("keyword"), before, 200)?;
        let mut directory = context::BusinessDirectory::for_page(tx, &candidates, &selected_ids)?;
        let selected_accounts = selected_ids.into_iter().rev().filter_map(|id| directory.option(id)).collect::<Vec<_>>();
        let mut names = super::super::organization::DepartmentNames::default();
        let mut resolve = |user: Value| -> Result<Option<Value>> {
            let id = user["id"].as_i64().ok_or_else(|| unavailable("账号编号损坏。"))?;
            let candidates = match directory.candidates(tx, id, actor.edition, company_code) {
                Ok(candidates) => candidates,
                Err(e) if matches!(e.status, Some(400 | 403 | 404)) => return Ok(None),
                Err(e) => return Err(e),
            };
            let mut eligible = vec![];
            for candidate in candidates {
                if !candidate.selectable || !permissions::catalog().resources.iter().any(|r|
                    r.workflow_resource && resource.is_none_or(|resource| resource == r.key)
                    && auth::authorize(&candidate.actor, &r.key, "view").is_ok()
                    && actions.iter().any(|action| auth::authorize(&candidate.actor, &r.key, action).is_ok())
                ) { continue; }
                if let Some((row, plan, index)) = &handover {
                    match super::super::oa::validate_handover_recipient(tx, row, plan, *index, &candidate.actor) {
                        Ok(_) => {},
                        Err(e) if matches!(e.status, Some(400 | 403 | 404)) => continue,
                        Err(e) => return Err(e),
                    }
                }
                eligible.push(candidate);
            }
            let candidates = eligible;
            let Some(first) = candidates.first() else { return Ok(None) };
            let contexts = candidates.iter().map(|candidate| Ok(json!({"id":candidate.actor.context,"name":candidate.name,"departmentId":candidate.actor.department,"departmentName":names.get(tx,company_code,&candidate.actor.department)?}))).collect::<Result<Vec<_>>>()?;
            Ok(Some(json!({"id":id,"fullName":user["fullName"],"username":user["username"],"departmentId":first.actor.department,"departmentName":names.get(tx,company_code,&first.actor.department)?,"contexts":contexts})))
        };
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
        for user in selected_accounts {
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

type Handover = (Value, export_doc_domain::approval::ApprovalPlan, usize);

fn requirements<'a>(
    tx: &Connection,
    actor: &Actor,
    company: &str,
    read: &impl Fn(&str) -> &'a str,
) -> Result<(Option<&'static str>, Vec<&'static str>, Option<Handover>)> {
    use export_doc_domain::approval_graph::{HandlingAction, NodeKind, Phase, node_action};
    let kind = read("kind");
    let resource = if kind.is_empty() {
        None
    } else {
        Some(
            super::super::oa::approval::resource(kind)
                .ok_or_else(|| invalid("候选人员的流程类型无效。"))?,
        )
    };
    if !read("requestId").is_empty() || !read("taskKey").is_empty() {
        let storage_kind = match kind {
            "room" => "bookings".into(),
            "supply" => "supply-requests".into(),
            k if k.starts_with("oa-") || matches!(k, "bookings" | "supply-requests") => {
                k.to_owned()
            }
            k => format!("oa-{k}"),
        };
        let row = store::get(tx, &storage_kind, positive_id(read("requestId"))?)?;
        if row["companyScope"] != company {
            return Err(error(403, "任务不属于当前管理单位。"));
        }
        demand(actor, company, "organization.workflows")?;
        let plan =
            super::super::oa::approval::plan(&row)?.ok_or_else(|| invalid("事项缺少审批流程。"))?;
        let index = plan
            .steps
            .iter()
            .position(|s| s.task_key == read("taskKey") && s.status == "Waiting")
            .ok_or_else(|| invalid("任务已变化或已经签署，请刷新任务列表。"))?;
        let node = &plan.nodes[plan.steps[index].stage];
        return Ok((
            resource,
            vec![node_action(node.phase, node.kind, node.handling_action)],
            Some((row, plan, index)),
        ));
    }
    let parse = |key: &str, default: &str| {
        let v = read(key);
        json!(if v.is_empty() { default } else { v })
    };
    let purpose = read("purpose");
    if !matches!(purpose, "" | "Approval" | "Handling" | "Copy" | "Workflow") {
        return Err(invalid("候选人员用途无效。"));
    }
    let actions = if !read("nodeKind").is_empty()
        || !read("phase").is_empty()
        || !read("handlingAction").is_empty()
    {
        let phase: Phase = serde_json::from_value(parse("phase", "Decision"))
            .map_err(|_| invalid("流程阶段无效。"))?;
        let kind: NodeKind = serde_json::from_value(parse("nodeKind", "Approval"))
            .map_err(|_| invalid("节点类型无效。"))?;
        let handling: HandlingAction = serde_json::from_value(parse("handlingAction", "Complete"))
            .map_err(|_| invalid("办理动作无效。"))?;
        vec![node_action(phase, kind, handling)]
    } else {
        match purpose {
            "Handling" => vec!["complete", "issue", "return"],
            "Copy" | "Workflow" => vec!["view"],
            _ => vec!["approve"],
        }
    };
    Ok((resource, actions, None))
}
