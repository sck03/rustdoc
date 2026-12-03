//! Publication checks enabled services in bounded pages through the production resolver.
use super::*;
use export_doc_domain::{approval_policy::ApprovalRule, general_request::HandlingRequirement};
use std::collections::HashSet;

pub(super) fn revision(tx: &Connection, company: &str) -> Result<i64> {
    settings_store::service_revision(tx, company)
}
pub(super) fn verify(
    tx: &Connection,
    actor: &Actor,
    rule: &ApprovalRule,
    samples: &[Value],
    revision: i64,
) -> Result<()> {
    if !(1..=20).contains(&samples.len()) {
        return Err(invalid("发布前须提供 1–20 个通过核验的任职样例。"));
    }
    let mut reached = HashSet::new();
    for sample in samples {
        if rule.kind == "general"
            && sample["catalogRevision"]
                .as_i64()
                .is_some_and(|v| v != revision)
        {
            return Err(conflict("办理事项目录已变更，请重新模拟并核对发布样例。"));
        }
        observe(&simulation::route(tx, actor, rule, sample)?, &mut reached);
    }
    validate(tx, actor, rule, samples, &mut reached)?;
    branches(rule, &reached)
}

fn observe(result: &Value, reached: &mut HashSet<String>) {
    for node in result["approvalPlan"]["nodes"]
        .as_array()
        .into_iter()
        .flatten()
    {
        if node["skipped"] == false {
            reached.insert(text(node, "key"));
        }
    }
}
fn validate(
    tx: &Connection,
    actor: &Actor,
    rule: &ApprovalRule,
    samples: &[Value],
    reached: &mut HashSet<String>,
) -> Result<()> {
    if rule.kind != "general" {
        return Ok(());
    }
    for (category, name) in export_doc_contracts::native_contract::general_categories::CATEGORIES {
        let required = rule.general_handling.get(*category) == Some(&HandlingRequirement::Required);
        let mut after = String::new();
        loop {
            crate::operation::check()?;
            let page = tx.search_handling_services(
                &actor.company,
                category,
                "",
                "",
                "active",
                &after,
                100,
            )?;
            if page.is_empty() && after.is_empty() && required {
                if samples.iter().any(|s| s["category"] == *category) {
                    return Err(invalid(format!(
                        "发布核验：{name}类别没有启用的办理事项，请先配置事项及办理人员。"
                    ))
                    .coded(crate::api::ErrorCode::HandlingUnconfigured));
                }
                break;
            }
            let sample = samples
                .iter()
                .find(|s| s["category"] == *category)
                .ok_or_else(|| invalid(format!("发布核验缺少“{name}”类别的人员任职样例。")))?;
            for service in &page {
                if sample["serviceId"] == service["key"]
                    && sample["serviceRevision"] == service["revision"]
                {
                    continue; // Already resolved this exact example above.
                }
                let mut input = sample.clone();
                input["serviceId"] = service["key"].clone();
                input["serviceRevision"] = service["revision"].clone();
                let result = simulation::route(tx, actor, rule, &input).map_err(|mut cause| {
                    if matches!(cause.status, Some(400 | 403 | 409)) {
                        cause.message = format!(
                            "发布核验：{name}／{}：{}",
                            text(service, "name"),
                            cause.message
                        );
                    }
                    cause
                })?;
                observe(&result, reached);
            }
            if after.is_empty() && !required && !text(sample, "serviceId").is_empty() {
                let mut input = sample.clone();
                input["serviceId"] = json!("");
                observe(&simulation::route(tx, actor, rule, &input)?, reached);
            }
            if page.len() < 100 {
                break;
            }
            after = text(page.last().unwrap(), "key");
        }
    }
    Ok(())
}

fn branches(rule: &ApprovalRule, reached: &HashSet<String>) -> Result<()> {
    for stage in &rule.stages {
        let conditional = !stage.conditions.is_empty() || !stage.condition_groups.is_empty();
        if conditional && !reached.contains(&stage.key) {
            return Err(
                invalid(format!("节点“{}”的条件路线尚未被样例覆盖。", stage.name)).at(
                    "samples",
                    "请在“按样例发布”中补充能命中该节点的员工、类别、事项或金额。",
                ),
            );
        }
        for branch in &stage.branches {
            if !reached.contains(&branch.target) {
                return Err(invalid(format!(
                    "节点“{}”通向“{}”的分支尚未被样例覆盖，请补充该路线的仿真样例。",
                    stage.name, branch.target
                ))
                .at(
                    "samples",
                    "请在“按样例发布”中补充默认分支和各条件分支的样例。",
                ));
            }
        }
    }
    Ok(())
}
