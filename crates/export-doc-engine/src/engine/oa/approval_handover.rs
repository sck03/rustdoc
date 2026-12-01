//! Explicit administrator handover changes one unsigned task and preserves prior event snapshots.
use super::super::error::unavailable;
use super::*;
use export_doc_domain::approval::ApprovalPlan;

pub(in crate::engine) fn validate_recipient(
    tx: &Connection,
    row: &Value,
    plan: &ApprovalPlan,
    index: usize,
    reviewer: &Actor,
) -> Result<i64> {
    let node = plan.steps[index].stage;
    let action = super::actor_binding::node_action(
        plan.nodes[node].phase,
        plan.nodes[node].kind,
        plan.nodes[node].handling_action,
    );
    let to = reviewer.id;
    let person = approval::qualified_person_for(tx, reviewer, row, action, true)?;
    if (plan.steps[index].approver_user_id == to
        && plan.steps[index].approver_context == reviewer.context)
        || row["ownerUserId"] == to
        || row["applicantAccountId"] == to
        || plan.signer_conflict(node, to, Some(person))
        || plan.steps.iter().enumerate().any(|(i, s)| {
            i != index
                && (s.approver_user_id == to
                    || s.approver_person_id == Some(person)
                    || s.acted_by_person_id == Some(person))
                && (s.stage == node
                    || plan.nodes[node].independent_review
                    || plan.nodes[s.stage].independent_review)
        })
    {
        return Err(invalid(
            "接任人不能是申请人、同节点审批人或违反独立复核规则的人员。",
        ));
    }
    Ok(person)
}
pub(in crate::engine) fn managed_tasks(
    store: &store::Store,
    actor: &Actor,
    query: &[(&str, String)],
) -> Result<Value> {
    store.read(|tx| {
        let actor = auth::refresh_actor_in(tx, actor)?;
        super::super::units::demand(&actor, &actor.company, "organization.workflows")?;
        let (number, size) = paging(query)?;
        let assignee = query
            .iter()
            .find(|(k, _)| *k == "assigneeId")
            .map(|(_, v)| v.parse::<i64>().map_err(|_| invalid("审批人编号无效。")))
            .transpose()?;
        let (count, mut items) =
            tx.query_workflow_tasks(&export_doc_storage::WorkflowTaskQuery {
                company: &actor.company,
                assignee,
                offset: (number - 1) * size,
                limit: size,
            })?;
        for task in &mut items {
            let fields = task
                .as_object_mut()
                .ok_or_else(|| unavailable("任务投影损坏。"))?;
            let phase = serde_json::from_value(fields.remove("_phase").unwrap_or(Value::Null))
                .map_err(|_| unavailable("任务阶段损坏。"))?;
            let kind = serde_json::from_value(fields.remove("_nodeKind").unwrap_or(Value::Null))
                .map_err(|_| unavailable("任务节点类型损坏。"))?;
            let handling = fields.remove("_handlingAction").unwrap_or(Value::Null);
            let handling = if handling.is_null() {
                Default::default()
            } else {
                serde_json::from_value(handling).map_err(|_| unavailable("任务办理动作损坏。"))?
            };
            let action = super::actor_binding::node_action(phase, kind, handling);
            let scope = task
                .as_object_mut()
                .and_then(|fields| fields.remove("_scope"))
                .ok_or_else(|| unavailable("审批任务范围投影缺失。"))?;
            let person = task
                .as_object_mut()
                .and_then(|fields| fields.remove("_assigneePersonId"))
                .and_then(|id| id.as_i64())
                .ok_or_else(|| unavailable("审批任务人员投影缺失。"))?;
            let context = text(task, "contextId");
            let eligibility = super::super::units::resolve(
                tx,
                task["assigneeId"]
                    .as_i64()
                    .ok_or_else(|| unavailable("任务人员编号损坏。"))?,
                actor.edition,
                &context,
            )
            .and_then(|candidate| {
                if approval::qualified_person_for(tx, &candidate, &scope, action, true)? != person {
                    return Err(error(403, "原分派人员身份已变化。"));
                }
                Ok(())
            });
            task["identityAvailable"] = json!(match eligibility {
                Ok(()) => true,
                Err(e) if matches!(e.status, Some(400 | 401 | 403 | 404)) => false,
                Err(e) => return Err(e),
            });
            task["authorizationEndsAt"] = if let Some(id) = context
                .strip_prefix("unit:")
                .and_then(|s| s.split_once(':'))
                .and_then(|(id, _)| id.parse::<i64>().ok())
            {
                json!(
                    tx.get(super::super::units::KIND, id)?
                        .map(|r| text(&r, "endsAt"))
                        .unwrap_or_default()
                )
            } else {
                json!("")
            };
        }
        Ok(json!({"items":items,"totalCount":count,"pageNumber":number,"pageSize":size}))
    })
}

pub(in crate::engine) fn managed_reassign(
    store: &store::Store,
    actor: &Actor,
    body: Value,
) -> Result<Value> {
    store.transaction_as(actor,|tx,actor| {
        super::super::units::demand(actor,&actor.company,"organization.workflows")?;
        let kind = text(&body,"requestKind");
        if !super::approval_references::WORKFLOWS.contains(&kind.as_str()) { return Err(invalid("审批事项类型无效。")); }
        let id = records::positive(&body,"requestId","审批事项")?;
        let mut row = store::get(tx,&kind,id)?;
        if row["companyScope"] != actor.company { return Err(error(403,"事项不属于当前管理单位。")); }
        store::check_version(&row,store::expected(&body))?;
        reassign(tx,actor,&mut row,&body)?;
        let saved = if kind.starts_with("oa-") {
            let meta = json!({"kind":text(&row,"kind"),"resource":approval::resource(&kind).ok_or_else(|| invalid("申请类型无效。"))?});
            save(tx,actor,&meta,row,"approval-reassign",&text(&body,"note"))?
        } else {
            let saved = store::save(tx,&kind,id,row,None,actor,"approval-reassign")?;
            super::super::office_events::append(tx,actor,&kind,&saved,"ApprovalReassign",0,&text(&body,"note"))?;
            saved
        };
        Ok(json!({"requestId":id,"versionNumber":saved["versionNumber"]}))
    })
}
fn reassign(tx: &Connection, actor: &Actor, row: &mut Value, body: &Value) -> Result<()> {
    super::super::units::demand(actor, &text(row, "companyScope"), "organization.workflows")?;
    required(body, "note", "审批移交原因", 500)?;
    required(body, "taskKey", "审批任务", 180)?;
    if !matches!(
        row["status"].as_str(),
        Some("Pending" | "Suspended" | "Approved")
    ) {
        return Err(conflict("只有在途申请可以移交未签署任务。"));
    }
    let from = records::positive(body, "fromUserId", "原审批人")?;
    let to = records::positive(body, "toUserId", "接任人")?;
    let mut plan = approval::plan(row)?.ok_or_else(|| conflict("缺少审批流程。"))?;
    let index = plan
        .steps
        .iter()
        .position(|s| {
            s.task_key == text(body, "taskKey")
                && s.approver_user_id == from
                && s.status == "Waiting"
        })
        .ok_or_else(|| conflict("任务已变化或已经签署。"))?;
    let node = plan.steps[index].stage;
    let action = super::actor_binding::node_action(
        plan.nodes[node].phase,
        plan.nodes[node].kind,
        plan.nodes[node].handling_action,
    );
    let resource =
        approval::resource(&text(row, "kind")).ok_or_else(|| invalid("未知审批类型。"))?;
    let reviewer = match body.get("toContextId").and_then(Value::as_str) {
        Some(context) => super::super::units::actors_for_operation(
            tx,
            to,
            actor.edition,
            &actor.company,
            resource,
            action,
        )?
        .into_iter()
        .find(|a| a.context == context)
        .ok_or_else(|| {
            error(
                403,
                format!(
                    "接任身份已失效或缺少{}。",
                    approval::permission_requirement(resource, action)
                ),
            )
        })?,
        None => approval::reviewer_for(tx, actor, to, row, action, true)?,
    };
    let person = validate_recipient(tx, row, &plan, index, &reviewer)?;
    plan.steps[index].approver_user_id = to;
    plan.steps[index].approver_person_id = Some(person);
    plan.steps[index].approver_name = reviewer.name;
    plan.steps[index].approver_context = reviewer.context;
    plan.steps[index].origin = Default::default();
    plan.validate(row["ownerUserId"].as_i64().unwrap_or(0))
        .map_err(invalid)?;
    row["approvalPlan"] = serde_json::to_value(plan)?;
    Ok(())
}
