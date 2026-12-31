//! Deterministic package merges. Local versions and export times are never evidence.
use super::*;
use crate::engine::error::conflict;
use crate::engine::store::Connection;

pub(super) enum Outcome {
    Added,
    Updated,
    Unchanged,
    Skipped(&'static str),
}

pub(super) fn identity(kind: &str, row: &Value) -> Result<String> {
    Ok(match kind {
        hs::CODES => rules::code(&text(row, "code")).map_err(invalid)?,
        hs::EXAMPLES => rules::fingerprint(&[
            &rules::code(&text(row, "rawReportedHsCode")).map_err(invalid)?,
            &text(row, "productName"),
            &text(row, "specification"),
        ]),
        hs::REPLACEMENTS => rules::fingerprint(&[
            &rules::code(&text(row, "oldCode")).map_err(invalid)?,
            &rules::code(&text(row, "newCode")).map_err(invalid)?,
            &row["effectiveYear"].to_string(),
        ]),
        _ => rules::fingerprint(&[
            &rules::text(&text(row, "queryText")),
            &rules::code(&text(row, "candidateCode")).map_err(invalid)?,
            &text(row, "productName"),
            &text(row, "specification"),
        ]),
    })
}

fn dates(row: &mut Value) -> Result<()> {
    for key in [
        "lastVerifiedAt",
        "observedAt",
        "obsoletedAt",
        "lastUsedAt",
        "lastConfirmedAt",
        "createdAt",
        "updatedAt",
        "updateTime",
    ] {
        if let Some(value) = row.get_mut(key).filter(|v| !v.is_null()) {
            let instant = value
                .as_str()
                .and_then(|s| timestamp::parse(s).ok())
                .ok_or_else(|| {
                    invalid(format!(
                        "知识包字段 {key} 须为包含时区的有效时间，请重新导出原始资料。"
                    ))
                })?;
            *value = json!(format_utc(instant));
        }
    }
    Ok(())
}

fn content(kind: &str, row: Value) -> Value {
    let mut value = projected(kind, row);
    if let Some(object) = value.as_object_mut() {
        for key in [
            "id",
            // Ownership is local to the receiving database, not package content.
            "ownerUserId",
            "companyScope",
            "departmentId",
            "rowVersion",
            "versionNumber",
            "expectedVersion",
            "createdAt",
            "updatedAt",
            "updateTime",
            "requiresAnnualReview",
            "declarationExampleCount",
            "instanceCount",
        ] {
            object.remove(key);
        }
    }
    value
}

fn normalized_code(row: Value) -> Result<Value> {
    let mut dto: crate::generated_api::ApiHsCodeDto =
        serde_json::from_value(contracts::project(contracts::schema("ApiHsCodeDto"), row))
            .map_err(|_| invalid("知识包税则字段格式无效，请重新导出原始资料。"))?;
    rules::normalize(&mut dto).map_err(invalid)?;
    if let Some(reason) = &mut dto.obsolete_reason {
        *reason = export_doc_domain::crm::text(reason, "作废原因", 1000, false).map_err(invalid)?;
    }
    let mut row = serde_json::to_value(dto)?;
    dates(&mut row)?;
    Ok(row)
}

pub(super) fn save(
    tx: &Connection,
    actor: &Actor,
    kind: &str,
    mut row: Value,
    identity: String,
    year: i64,
) -> Result<Outcome> {
    if !row.is_object() {
        return Err(invalid("知识包记录须为对象。"));
    }
    dates(&mut row)?;
    let mut previous = tx.find_identity(kind, &identity.to_lowercase())?;
    if let Some(old) = &mut previous {
        dates(old)?;
    }
    if kind == hs::CODES {
        return save_code(tx, actor, row, previous, year);
    }
    let value = if kind == hs::EXAMPLES {
        example(tx, &row, previous.as_ref())?
    } else if kind == hs::FEEDBACK {
        feedback(&row, previous.as_ref())?
    } else {
        replacement(row, previous.as_ref())?
    };
    if let Some(old) = &previous {
        if content(kind, value.clone()) == content(kind, old.clone()) {
            return Ok(Outcome::Unchanged);
        }
    }
    let id = previous
        .as_ref()
        .and_then(|v| v["id"].as_i64())
        .unwrap_or(0);
    let mut value = value;
    value["expectedVersion"] = previous
        .as_ref()
        .map(|v| v["versionNumber"].clone())
        .unwrap_or(json!(0));
    store::save(
        tx,
        kind,
        id,
        value,
        Some(identity),
        actor,
        if id == 0 { "create" } else { "edit" },
    )?;
    Ok(if id == 0 {
        Outcome::Added
    } else {
        Outcome::Updated
    })
}

fn save_code(
    tx: &Connection,
    actor: &Actor,
    row: Value,
    previous: Option<Value>,
    year: i64,
) -> Result<Outcome> {
    let mut row = normalized_code(row)?;
    if row["effectiveYear"]
        .as_i64()
        .is_some_and(|value| value > year)
    {
        if previous.is_some() {
            return Ok(Outcome::Skipped("未来年度资料未覆盖本机税则"));
        }
        row["status"] = json!("ReferenceOnly");
        row.as_object_mut().unwrap().remove("lastVerifiedAt");
    }
    if let Some(old) = &previous {
        let old_value = normalized_code(old.clone())?;
        if content(hs::CODES, row.clone()) == content(hs::CODES, old_value.clone()) {
            return Ok(Outcome::Unchanged);
        }
        if old["status"] == "Active" && row["status"] != "Active" {
            return Ok(Outcome::Skipped("较低可信状态未覆盖本机有效税则"));
        }
        let incoming_year = row["effectiveYear"].as_i64();
        let old_year = old["effectiveYear"].as_i64();
        if incoming_year < old_year {
            return Ok(Outcome::Skipped("旧年度资料未覆盖本机税则"));
        }
        if incoming_year == old_year {
            let code = text(&row, "code");
            if row["sourceName"] != old_value["sourceName"] {
                return Err(conflict(format!(
                    "HS {code} 的同年度来源不同（本机：{}；知识包：{}）。请核实来源并在年度税则中处理后重新导入。",
                    text(old, "sourceName"),
                    text(&row, "sourceName")
                )));
            }
            let incoming = row["lastVerifiedAt"]
                .as_str()
                .map(timestamp::parse)
                .transpose()
                .map_err(|_| invalid("知识包验证时间无效。"))?;
            let local = old_value["lastVerifiedAt"]
                .as_str()
                .map(timestamp::parse)
                .transpose()
                .map_err(|_| invalid("本机验证时间无效。"))?;
            if incoming < local {
                return Ok(Outcome::Skipped("较旧验证资料未覆盖本机税则"));
            }
            if incoming == local {
                let changes = content(hs::CODES, row.clone());
                let local = content(hs::CODES, old_value);
                let fields = changes
                    .as_object()
                    .unwrap()
                    .iter()
                    .filter(|(key, value)| local.get(*key) != Some(*value))
                    .map(|(key, _)| key.as_str())
                    .take(8)
                    .collect::<Vec<_>>()
                    .join("、");
                return Err(conflict(format!(
                    "HS {code} 的来源、年度和验证时间相同，但字段 {fields} 内容不同。请核实税则并更新验证资料后重新导入。"
                )));
            }
        }
        row["expectedVersion"] = old["versionNumber"].clone();
    }
    let updated = previous.is_some();
    hs::save_code(tx, actor, row, hs::SaveMode::Import(previous))?;
    Ok(if updated {
        Outcome::Updated
    } else {
        Outcome::Added
    })
}

fn count(row: &Value, key: &str) -> Result<i64> {
    row[key]
        .as_i64()
        .filter(|n| (0..=i64::from(i32::MAX)).contains(n))
        .ok_or_else(|| invalid(format!("知识包字段 {key} 须为 0 至 {} 的整数。", i32::MAX)))
}

fn latest(row: &Value, old: Option<&Value>, key: &str) -> Value {
    let incoming = row[key].as_str();
    let previous = old.and_then(|value| value[key].as_str());
    // dates() already validated and normalized both offsets and precision.
    let instant = |value: &str| timestamp::parse(value).expect("validated package timestamp");
    match (incoming, previous) {
        (Some(incoming), Some(previous)) if instant(previous) > instant(incoming) => {
            json!(previous)
        }
        (Some(incoming), _) => json!(incoming),
        (_, Some(previous)) => json!(previous),
        _ => Value::Null,
    }
}

fn example(tx: &Connection, row: &Value, old: Option<&Value>) -> Result<Value> {
    let mut input = row.clone();
    if let Some(old) = old {
        let local = text(old, "resolvedCurrentHsCode");
        let incoming = text(row, "resolvedCurrentHsCode");
        if !local.is_empty() && !incoming.is_empty() && local != incoming {
            return Err(conflict(format!(
                "商品实例“{}”的确认编码冲突（本机 {local}；知识包 {incoming}）。请在申报实例库核实后重新导入。",
                text(row, "productName")
            )));
        }
        if old["isManuallyVerified"] == true {
            for key in [
                "resolvedCurrentHsCode",
                "resolutionStatus",
                "isManuallyVerified",
                "source",
                "sourceYear",
            ] {
                input[key] = old[key].clone();
            }
        }
    }
    let mut value = hs_learning::example_value(tx, &input, old)?;
    for key in ["useCount", "rejectedCount"] {
        value[key] = json!(count(row, key)?.max(old.and_then(|v| v[key].as_i64()).unwrap_or(0)));
    }
    value["lastUsedAt"] = latest(row, old, "lastUsedAt");
    Ok(value)
}

fn feedback(row: &Value, old: Option<&Value>) -> Result<Value> {
    let mut value = old.cloned().unwrap_or_else(|| json!({}));
    for (key, max) in [
        ("queryText", 500),
        ("productName", 300),
        ("specification", 1500),
    ] {
        let normalized =
            export_doc_domain::crm::text(&text(row, key), key, max, false).map_err(invalid)?;
        if old.is_none() {
            value[key] = json!(normalized);
        }
    }
    value["candidateCode"] = json!(rules::code(&text(row, "candidateCode")).map_err(invalid)?);
    for key in ["acceptedCount", "rejectedCount"] {
        value[key] = json!(count(row, key)?.max(old.and_then(|v| v[key].as_i64()).unwrap_or(0)));
    }
    value["lastConfirmedAt"] = latest(row, old, "lastConfirmedAt");
    value["fingerprint"] = json!(identity(hs::FEEDBACK, row)?);
    Ok(value)
}

fn replacement(mut row: Value, old: Option<&Value>) -> Result<Value> {
    for key in ["oldCode", "newCode"] {
        row[key] = json!(rules::code(&text(&row, key)).map_err(invalid)?);
    }
    if row["oldCode"] == row["newCode"] {
        return Err(invalid("替代关系的新旧 HS 编码不能相同。"));
    }
    if !row["effectiveYear"].is_null()
        && row["effectiveYear"]
            .as_i64()
            .is_none_or(|n| !rules::YEARS.contains(&n))
    {
        return Err(invalid("替代关系年度须为 2000 至 2200 年的整数。"));
    }
    if !row["confidence"].is_null()
        && row["confidence"]
            .as_i64()
            .is_none_or(|n| !(0..=100).contains(&n))
    {
        return Err(invalid("替代关系置信度须为 0 至 100 的整数。"));
    }
    if let Some(source) = row.get_mut("source") {
        *source = json!(
            export_doc_domain::crm::text(
                source
                    .as_str()
                    .ok_or_else(|| invalid("替代关系来源须为文本。"))?,
                "替代关系来源",
                200,
                false
            )
            .map_err(invalid)?
        );
    }
    row["fingerprint"] = json!(identity(hs::REPLACEMENTS, &row)?);
    if let Some(old) = old {
        if content(hs::REPLACEMENTS, row.clone()) != content(hs::REPLACEMENTS, old.clone()) {
            return Err(conflict(format!(
                "HS 替代关系 {} → {} 的同年度资料不同，请先核对来源与确认状态后重新导入。",
                text(&row, "oldCode"),
                text(&row, "newCode")
            )));
        }
    }
    Ok(row)
}
