//! Bind workflow writes to the request schema and the precise route target.
use super::*;

pub(super) fn replayed(
    tx: &Connection,
    actor: &Actor,
    row: &mut Value,
    operation: Operation,
    body: &Value,
    parameters: &[(&str, String)],
) -> Result<bool> {
    let definition = &contracts::contract()["operations"][operation.id];
    if !matches!(
        definition["request"]["$ref"].as_str(),
        Some("#/components/schemas/OaCommandAction" | "#/components/schemas/OaWorkflowCommandSave")
    ) {
        return Ok(false);
    }
    let mut request = body.clone();
    if definition["office"]["action"] == "delete-attachment" {
        let id = super::super::record_documents::attachment_id(parameters)?;
        request["attachmentId"] = json!(id);
    }
    super::super::command_receipts::prepare_owned(tx, actor, row, operation.id, request)
}

pub(super) fn result(
    tx: &Connection,
    actor: &Actor,
    meta: &Value,
    id: i64,
    parameters: &[(&str, String)],
) -> Result<Value> {
    let key = crate::engine::request_values::find(parameters, "commandKey")
        .ok_or_else(|| invalid("操作编号缺失。"))?;
    let missing = || error(404, "未找到当前身份的操作回执。");
    let receipt = tx
        .command_receipt(actor.id, &actor.context, key)?
        .filter(|r| r["targetId"] == id)
        .ok_or_else(missing)?;
    let command = text(&receipt, "command");
    let origin = &contracts::contract()["operations"][&command]["office"];
    if origin["kind"] != meta["kind"] {
        return Err(missing());
    }
    // A deleted draft has no current row. Check the original company instead.
    let current_version = if origin["action"] == "delete-draft" {
        if receipt["result"]["companyScope"] != actor.company {
            return Err(missing());
        }
        json!(0)
    } else {
        let (_, row) = current(tx, actor, meta, id)?;
        row["versionNumber"].clone()
    };
    Ok(json!({
        "requestId":id, "commandKey":key, "command":command,
        "committedAt":receipt["createdAt"], "committedVersion":receipt["result"]["versionNumber"],
        "currentVersion":current_version
    }))
}
