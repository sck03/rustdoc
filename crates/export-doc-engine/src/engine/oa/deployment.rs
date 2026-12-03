//! Unit-scoped deployment batches share the ordinary publication resolver and transaction.
use super::*;
use std::collections::HashSet;

fn entries<'a>(body: &'a Value) -> Result<&'a Vec<Value>> {
    let items = body["items"]
        .as_array()
        .filter(|items| !items.is_empty() && items.len() <= 50)
        .ok_or_else(|| invalid("请选择 1–50 个流程。"))?;
    let mut seen = HashSet::new();
    if items.iter().any(|item| {
        text(item, "definitionKey").is_empty() || !seen.insert(text(item, "definitionKey"))
    }) {
        return Err(invalid("流程编号缺失或重复。"));
    }
    Ok(items)
}

pub(super) fn preview(tx: &Connection, actor: &Actor, body: &Value) -> Result<Value> {
    super::super::units::demand(actor, &actor.company, "organization.workflows")?;
    let settings = settings_store::load(tx, &actor.company)?;
    let catalog_revision = publication_coverage::revision(tx, &actor.company)?;
    let disabling = text(body, "action") == "Disable";
    let mut results = vec![];
    for item in entries(body)? {
        crate::operation::check()?;
        let key = text(item, "definitionKey");
        let rule = settings["rules"]
            .as_array()
            .and_then(|rows| rows.iter().find(|row| row["key"] == key))
            .ok_or_else(|| invalid("所选流程不存在，请刷新目录。"))?;
        let revision = settings_patch::revision(&settings, &format!("rule:{key}"));
        let evaluated = if disabling {
            if settings["publications"].as_array().is_some_and(|rows| {
                rows.iter()
                    .any(|row| row["key"] == key && row["enabled"] == true)
            }) {
                Ok(())
            } else {
                Err(conflict("该流程尚未启用，无需停用。"))
            }
        } else {
            definitions::preview(
                tx,
                actor,
                &settings,
                &key,
                item["samples"]
                    .as_array()
                    .map(Vec::as_slice)
                    .unwrap_or_default(),
                catalog_revision,
            )
            .map(|_| ())
        };
        let mut result = json!({"definitionKey":key,"name":rule["name"],"expectedRevision":revision,"ready":evaluated.is_ok()});
        match evaluated {
            Ok(()) => (),
            Err(cause) if matches!(cause.status, Some(400 | 403 | 404 | 409)) => {
                result["failure"] = cause
                    .public_body(&crate::paths::nonce().map_err(super::super::error::unavailable)?)
            }
            Err(cause) => return Err(cause),
        }
        results.push(result);
    }
    Ok(
        json!({"expectedVersion":settings["versionNumber"],"catalogRevision":catalog_revision,"action":body["action"],"items":results}),
    )
}

pub(super) fn apply(tx: &Connection, actor: &Actor, body: &Value) -> Result<Value> {
    super::super::units::demand(actor, &actor.company, "organization.workflows")?;
    let registry = settings_store::registry(tx, &actor.company)?;
    let original_version = registry["versionNumber"].clone();
    let registry = settings_store::ensure_registry(tx, actor, registry)?;
    let mut settings = settings_store::with_sections(tx, &actor.company, registry)?;
    // The caller owns one database transaction. A failed item rolls back the batch.
    if super::super::command_receipts::prepare(
        tx,
        actor,
        &mut settings,
        "DeployOaDefinitions",
        body,
    )? {
        return settings::response(settings);
    }
    if original_version != body["expectedVersion"] {
        return Err(conflict("流程发布状态已变化，请重新预检后执行。"));
    }
    if body["catalogRevision"].as_i64() != Some(publication_coverage::revision(tx, &actor.company)?)
    {
        return Err(conflict("办理分工已变化，请重新预检后执行。"));
    }
    let disabling = text(body, "action") == "Disable";
    let action = if disabling {
        "settings-disable"
    } else {
        "settings-publish"
    };
    for item in entries(body)? {
        let key = text(item, "definitionKey");
        if item["expectedRevision"].as_i64()
            != Some(settings_patch::revision(&settings, &format!("rule:{key}")))
        {
            return Err(conflict(format!("流程“{key}”的草稿已修改，请重新预检。")));
        }
        definitions::change(
            tx,
            actor,
            &mut settings,
            action,
            item,
            item["samples"]
                .as_array()
                .map(Vec::as_slice)
                .unwrap_or_default(),
        )?;
        if !disabling {
            settings_store::write_section(
                tx,
                actor,
                &json!({"section":"rules","definitionKey":key,"expectedRevision":item["expectedRevision"]}),
                &settings,
            )?;
        }
    }
    let saved = settings_store::save_registry(tx, actor, settings, "deploy-oa-definitions")?;
    settings::response(settings_store::with_sections(tx, &actor.company, saved)?)
}
