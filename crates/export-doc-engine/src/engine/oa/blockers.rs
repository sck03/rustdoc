//! Attach safe diagnostics after material projection, using the native contract catalog.
use export_doc_contracts::native_contract::workflow_blockers;
use serde_json::Value;

pub(super) fn identity_code(cause: &crate::api::ApiError, fallback: &'static str) -> &'static str {
    use crate::api::ErrorCode;
    match cause.code {
        Some(ErrorCode::AccountInactive) => "IdentityAccountInactive",
        Some(ErrorCode::PersonUnavailable) => "IdentityPersonUnavailable",
        Some(ErrorCode::UnitIdentityUnavailable) => "IdentityUnitUnavailable",
        Some(ErrorCode::AppointmentUnavailable) => "IdentityAppointmentUnavailable",
        _ => fallback,
    }
}
pub(super) fn project(row: &mut Value) {
    if let Some(nodes) = row
        .get_mut("approvalPlan")
        .and_then(|plan| plan.get_mut("nodes"))
        .and_then(Value::as_array_mut)
    {
        for node in nodes {
            attach(node, "key");
        }
    }
    if let Some(flows) = row
        .get_mut("approvalPlan")
        .and_then(|plan| plan.get_mut("subflowProgress"))
        .and_then(Value::as_object_mut)
    {
        for (key, flow) in flows {
            let code = flow["errorCode"].as_str().unwrap_or("");
            if !code.is_empty() {
                flow["blocker"] = workflow_blockers::project(code, key, "");
            }
        }
    }
    if let Some(tasks) = row.get_mut("workflowTasks").and_then(Value::as_array_mut) {
        for task in tasks {
            attach(task, "nodeKey");
        }
    }
}
fn attach(node: &mut Value, key: &str) {
    let code = node["errorCode"].as_str().unwrap_or("");
    if !code.is_empty() {
        node["blocker"] = workflow_blockers::project(
            code,
            node[key].as_str().unwrap_or(""),
            node["action"]
                .as_str()
                .unwrap_or_else(|| match node["kind"].as_str() {
                    Some("Approval") => "approve",
                    Some("Handling") => match node["handlingAction"].as_str() {
                        Some("Issue") => "issue",
                        Some("Return") => "return",
                        _ => "complete",
                    },
                    _ => "",
                }),
        );
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    #[test]
    fn projection_preserves_drafts_and_explains_specific_blockers() {
        let mut draft = json!({"approvalPlan":null,"status":"Draft"});
        let expected = draft.clone();
        project(&mut draft);
        assert_eq!(draft, expected);
        let mut row = json!({"approvalPlan":{"nodes":[{"key":"review-2","kind":"Approval","errorCode":"AssignmentActionDenied"}]},"workflowTasks":[{"nodeKey":"reserve","errorCode":"StockInsufficient","action":"issue"}]});
        project(&mut row);
        assert_eq!(
            row["approvalPlan"]["nodes"][0]["blocker"]["requiredAction"],
            "approve"
        );
        assert!(
            row["approvalPlan"]["nodes"][0]["blocker"]["message"]
                .as_str()
                .unwrap()
                .contains("动作权限")
        );
        assert_eq!(row["workflowTasks"][0]["blocker"]["nodeKey"], "reserve");
    }
}
