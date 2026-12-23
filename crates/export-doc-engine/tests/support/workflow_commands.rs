//! Shared command and signature fixtures for general approval requests.
use super::workflow as fixture;
use export_doc_engine::{contracts, engine::NativeService, generated_api::*, paths::nonce};
use serde_json::{Value, json};

pub fn operation(kind: &str, action: &str) -> Operation {
    *ALL_OPERATIONS
        .iter()
        .find(|op| {
            let metadata = &contracts::contract()["operations"][op.id]["office"];
            metadata["kind"] == kind && metadata["action"] == action
        })
        .unwrap()
}
pub(super) fn op(action: &str) -> Operation {
    operation("general", action)
}
pub(super) fn execute(
    service: &NativeService,
    token: &str,
    row: &Value,
    command: &str,
    target: &str,
    users: &[i64],
) -> Result<Value, export_doc_engine::api::ApiError> {
    fixture::call(
        service,
        token,
        op("workflow-command"),
        row["id"].as_i64().unwrap(),
        Some(json!({
            "commandKey":nonce().unwrap(),"expectedVersion":row["versionNumber"],"command":command,
            "targetNodeKey":target,"userIds":users,"note":"受控流程调整验收"
        })),
    )
}
pub(super) fn sign(service: &NativeService, token: &str, row: &Value, verification: bool) -> Value {
    let id = row["id"].as_i64().unwrap();
    fixture::call(
        service,
        token,
        APPROVE_GENERAL_REQUEST,
        id,
        fixture::decision_body(
            service,
            token,
            APPROVE_GENERAL_REQUEST,
            id,
            Some(json!({
                "expectedVersion":row["versionNumber"],"note":"核验后同意",
                "verificationValues":if verification {json!({"checked":true})}else{json!({})},
                "confirmedReviewPoints":if verification{json!([0])}else{json!([])}
            })),
        ),
    )
    .unwrap()
}
