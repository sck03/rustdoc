//! Shared HS catalog and knowledge operations. Scope and trust are distinct:
//! the catalog is shared; access to private historical invoices is still scoped.
use super::{
    NativeService,
    error::{Result, conflict, error, invalid},
    hs_learning, hs_search,
    records::{id, text},
    store::{self, Actor},
};
use crate::engine::store::Connection;
use crate::{contracts, generated_api::*, operation};
use export_doc_contracts::timestamp;
use export_doc_domain::hs;
use export_doc_storage::AuditWrite;
use serde_json::{Value, json};
use std::collections::{BTreeMap, BTreeSet};
mod lifecycle;
mod mutations;

pub const CODES: &str = "hs-codes";
pub const EXAMPLES: &str = "hs-examples";
pub const FEEDBACK: &str = "hs-feedback";
pub const REPLACEMENTS: &str = "hs-replacements";
pub const CANDIDATES: &str = "hs-candidates";
// Carry the snapshot read by the caller in this transaction through the
// versioned write and audit, without looking up the same record again.
pub(super) enum SaveMode {
    Create,
    Edit(Value),
    #[cfg(feature = "excel")]
    Import(Option<Value>),
}
pub(super) use export_doc_contracts::hs_maintenance::MAX_BATCH;
pub const OPERATIONS: &[Operation] = &[
    LIST_HS_CODES,
    GET_HS_CODE,
    GET_INVOICE_HS_CODE,
    CREATE_HS_CODE,
    UPDATE_HS_CODE,
    DELETE_HS_CODE,
    DELETE_HS_CODES_BATCH,
    CLEAR_ALL_HS_CODES,
    PREVIEW_HS_CODE_CLEANUP,
    COMMIT_HS_CODE_CLEANUP,
    CONFIRM_HS_CODES_OBSOLETE,
    PREVIEW_HS_CODES_OBSOLETE,
    SEARCH_HS_CODE_KNOWLEDGE,
    SEARCH_INVOICE_HS_CODE_KNOWLEDGE,
    LIST_HS_CODE_KNOWLEDGE_EXAMPLES,
    SAVE_HS_CODE_KNOWLEDGE_EXAMPLE,
    DELETE_HS_CODE_KNOWLEDGE_EXAMPLE,
    DELETE_HS_CODE_KNOWLEDGE_EXAMPLES_BATCH,
    RECORD_HS_CODE_KNOWLEDGE_FEEDBACK,
    DISCOVER_HS_CODE_HISTORY_CANDIDATES,
    LIST_HS_CODE_REMOTE_CANDIDATES,
    REVIEW_HS_CODE_REMOTE_CANDIDATES_BATCH,
    RESET_HS_CODE_REMOTE_CANDIDATES,
];
pub fn read<'a>(query: &'a [(&str, String)], key: &str) -> &'a str {
    crate::engine::request_values::find(query, key).unwrap_or("")
}
#[cfg(feature = "excel")]
pub(super) fn codes(
    tx: &Connection,
    imported: Option<&[String]>,
) -> Result<BTreeMap<String, ApiHsCodeDto>> {
    let rows = match imported {
        Some(codes) => tx.records_by_identities(CODES, codes, &[])?,
        None => store::all(tx, CODES)?,
    };
    rows.into_iter()
        .map(|row| {
            let dto: ApiHsCodeDto =
                serde_json::from_value(contracts::project(contracts::schema("ApiHsCodeDto"), row))?;
            Ok((hs::code(&dto.code).map_err(invalid)?, dto))
        })
        .collect()
}
pub(super) fn codes_for_prefix(
    tx: &Connection,
    year: i32,
    prefix: &str,
) -> Result<BTreeMap<String, hs::Standard>> {
    let fields = [
        "code",
        "name",
        "status",
        "sourceName",
        "effectiveYear",
        "lastVerifiedAt",
        "elements",
        "description",
    ]
    .map(|key| (key, key));
    let mut query = super::hs_queries::query(CODES, &fields);
    query.current_year = Some(year);
    query.prefix = prefix;
    let mut values = BTreeMap::new();
    super::hs_queries::visit(tx, &mut query, |row| {
        let mut dto: hs::Standard = serde_json::from_value(row)?;
        dto.code =
            hs::code(&dto.code).map_err(|_| super::error::unavailable("HS 标准编码损坏。"))?;
        if dto.current(year) {
            values.insert(dto.code.clone(), dto);
        }
        Ok(())
    })?;
    Ok(values)
}
pub fn is_current(tx: &Connection, code: &str, year: i32) -> Result<bool> {
    tx.find_identity(CODES, code)?
        .map(|row| {
            let dto =
                serde_json::from_value(contracts::project(contracts::schema("ApiHsCodeDto"), row))?;
            Ok(hs::current(&dto, year))
        })
        .unwrap_or(Ok(false))
}
pub fn handle(
    service: &NativeService,
    actor: &Actor,
    operation: Operation,
    parameters: &[(&str, String)],
    query: &[(&str, String)],
    body: &Value,
) -> Result<Value> {
    if operation == PREVIEW_HS_CODE_CLEANUP {
        return Ok(contracts::project(
            contracts::response(operation.id),
            lifecycle::preview(service, actor)?,
        ));
    }
    let today = service
        .clock
        .now()
        .map_err(super::error::unavailable)?
        .today;
    let year = today.year().into();
    let execute = |tx: &Connection, actor: &Actor| match operation {
        COMMIT_HS_CODE_CLEANUP => lifecycle::commit(service, tx, actor, body),
        CONFIRM_HS_CODES_OBSOLETE => mutations::confirm_obsolete(service, tx, actor, body),
        PREVIEW_HS_CODES_OBSOLETE => mutations::preview_obsolete(tx),
        LIST_HS_CODES => {
            let filter = hs::text(read(query, "keyword"));
            if filter.chars().count() > 500 {
                return Err(invalid("检索条件不能超过 500 字。"));
            }
            super::hs_queries::page(tx, CODES, query, year)
        }
        GET_HS_CODE | GET_INVOICE_HS_CODE => {
            let code = hs::code(read(parameters, "code")).map_err(invalid)?;
            tx.find_identity(CODES, &code)?
                .ok_or_else(|| error(404, "HS 编码不存在。"))
        }
        CREATE_HS_CODE | UPDATE_HS_CODE => {
            export_doc_contracts::validation::provided_fields(
                contracts::request(operation.id),
                body,
            )
            .map_err(invalid)?;
            let mut body = contracts::dto(contracts::request(operation.id), body.clone());
            let mode = if operation == UPDATE_HS_CODE {
                let code = hs::code(read(parameters, "code")).map_err(invalid)?;
                if hs::code(&text(&body, "code")).map_err(invalid)? != code {
                    return Err(invalid("不能通过编辑更改 HS 编码。"));
                }
                let previous = tx
                    .find_identity(CODES, &code)?
                    .ok_or_else(|| error(404, "HS 编码不存在。"))?;
                if super::request_values::record_id(body.get("id"))?
                    .is_some_and(|id| id != 0 && Some(id) != previous["id"].as_i64())
                {
                    return Err(invalid("记录编号与编码不一致。"));
                }
                body["id"] = previous["id"].clone();
                SaveMode::Edit(previous)
            } else {
                SaveMode::Create
            };
            save_code(tx, actor, body, mode)
        }
        DELETE_HS_CODE | DELETE_HS_CODES_BATCH => {
            mutations::delete_codes(tx, actor, operation, parameters, query, body)
        }
        CLEAR_ALL_HS_CODES => mutations::clear_codes(tx, actor, body),
        SEARCH_HS_CODE_KNOWLEDGE | SEARCH_INVOICE_HS_CODE_KNOWLEDGE => {
            hs_search::search(tx, query, year)
        }
        LIST_HS_CODE_KNOWLEDGE_EXAMPLES => super::hs_queries::page(tx, EXAMPLES, query, year),
        SAVE_HS_CODE_KNOWLEDGE_EXAMPLE => {
            let current = text(body, "resolvedCurrentHsCode");
            if !current.is_empty() && !is_current(tx, &hs::code(&current).map_err(invalid)?, year)?
            {
                return Err(invalid("请选择本年度已验证的有效编码。"));
            }
            hs_learning::save_example(tx, actor, body)
        }
        DELETE_HS_CODE_KNOWLEDGE_EXAMPLE | DELETE_HS_CODE_KNOWLEDGE_EXAMPLES_BATCH => {
            let expected = if operation == DELETE_HS_CODE_KNOWLEDGE_EXAMPLE {
                mutations::versions(
                    &json!([{"id":id(parameters)?,"expectedVersion":read(query,"expectedVersion").parse::<i64>().unwrap_or(0)}]),
                )?
            } else {
                mutations::versions(&body["items"])?
            };
            for (id, version) in &expected {
                operation::check()?;
                store::check_version(&store::get(tx, EXAMPLES, *id)?, *version)?;
            }
            let count = delete(tx, actor, EXAMPLES, &expected.keys().copied().collect())?;
            Ok(
                json!({"success":true,"message":format!("已删除 {count} 条案例。"),"deletedCount":count}),
            )
        }
        RECORD_HS_CODE_KNOWLEDGE_FEEDBACK => {
            hs_learning::feedback(tx, actor, body, year)?;
            Ok(json!({"success":true,"message":"反馈已记录。"}))
        }
        DISCOVER_HS_CODE_HISTORY_CANDIDATES => super::hs_history::discover(tx, actor, query, year),
        _ => hs_learning::remote_review(tx, actor, operation, query, body, year),
    };
    let value = if [
        LIST_HS_CODES,
        GET_HS_CODE,
        GET_INVOICE_HS_CODE,
        SEARCH_HS_CODE_KNOWLEDGE,
        SEARCH_INVOICE_HS_CODE_KNOWLEDGE,
        LIST_HS_CODE_KNOWLEDGE_EXAMPLES,
        LIST_HS_CODE_REMOTE_CANDIDATES,
        DISCOVER_HS_CODE_HISTORY_CANDIDATES,
        PREVIEW_HS_CODES_OBSOLETE,
    ]
    .contains(&operation)
    {
        service.store.read_for(actor, operation, query, execute)?
    } else {
        service
            .store
            .transaction_for(actor, operation, query, execute)?
    };
    let mut value = value;
    if [
        GET_HS_CODE,
        GET_INVOICE_HS_CODE,
        CREATE_HS_CODE,
        UPDATE_HS_CODE,
    ]
    .contains(&operation)
    {
        annotate_year(&mut value, year);
    }
    Ok(contracts::project(contracts::response(operation.id), value))
}
pub(super) fn parse_year(value: &Value) -> Option<i64> {
    match value {
        Value::String(s) if s.len() == 4 => s.parse().ok(),
        value => value.as_i64(),
    }
    .filter(|year| hs::YEARS.contains(year))
}

pub(super) fn annotate_year(row: &mut Value, year: i32) {
    row["requiresAnnualReview"] =
        json!(row["status"] == "Active" && row["effectiveYear"].as_i64() != Some(i64::from(year)));
}
pub(super) fn save_code(
    tx: &Connection,
    actor: &Actor,
    body: Value,
    mode: SaveMode,
) -> Result<Value> {
    let expected = store::expected(&body);
    let mut dto: ApiHsCodeDto =
        serde_json::from_value(contracts::project(contracts::schema("ApiHsCodeDto"), body))
            .map_err(|e| invalid(e.to_string()))?;
    hs::normalize(&mut dto).map_err(invalid)?;
    for date in [&dto.last_verified_at, &dto.update_time, &dto.observed_at]
        .into_iter()
        .flatten()
    {
        timestamp::parse(date).map_err(|_| invalid("HS 验证时间须为包含时区的有效时间。"))?;
    }
    let (previous, managed) = match mode {
        SaveMode::Create if dto.id != 0 => {
            return Err(invalid("新建 HS 编码不能指定已有记录编号。"));
        }
        SaveMode::Create if tx.find_identity(CODES, &dto.code)?.is_some() => {
            return Err(conflict("此 HS 编码已存在，请读取最新记录后编辑。"));
        }
        SaveMode::Create => (None, false),
        SaveMode::Edit(previous) => (Some(previous), false),
        #[cfg(feature = "excel")]
        SaveMode::Import(previous) => (previous, true),
    };
    if previous.as_ref().is_some_and(|row| row["code"] != dto.code) {
        return Err(invalid("记录编号与编码不一致。"));
    }
    if !managed {
        dto.annual_reference = previous
            .as_ref()
            .and_then(|row| row["annualReference"].as_str())
            .map(str::to_owned);
        dto.annual_reference_year = previous
            .as_ref()
            .and_then(|row| row["annualReferenceYear"].as_i64());
    }
    let record_id = previous
        .as_ref()
        .and_then(|r| r["id"].as_i64())
        .unwrap_or(0);
    if !managed
        && dto.status == "Active"
        && previous.as_ref().is_some_and(|row| {
            row["effectiveYear"].as_i64() != dto.effective_year
                || text(row, "sourceName") != dto.source_name
                || row["lastVerifiedAt"].as_str() != dto.last_verified_at.as_deref()
        })
    {
        return Err(invalid(
            "有效税则的来源、年度和验证时间只能通过年度导入更新。",
        ));
    }
    if !managed
        && dto.status == "Active"
        && previous
            .as_ref()
            .is_none_or(|row| row["status"] != "Active")
    {
        return Err(invalid(
            "手工录入不能建立当前有效编码，请使用经过验证的年度税则导入。",
        ));
    }
    if !managed
        && previous
            .as_ref()
            .is_some_and(|row| row["status"] != dto.status)
    {
        return Err(invalid("编码状态须通过确认作废或年度税则导入变更。"));
    }
    if !managed && previous.is_none() && dto.status != "ReferenceOnly" {
        return Err(invalid("手工新建编码只能作为参考资料。"));
    }
    dto.update_time = Some(store::timestamp());
    let mut value = serde_json::to_value(&dto)?;
    for field in ["obsoleteReason", "obsoletedAt"] {
        if managed {
            if dto.status == "Active" {
                value.as_object_mut().unwrap().remove(field);
            }
        } else if let Some(saved) = previous.as_ref().and_then(|row| row.get(field)) {
            value[field] = saved.clone();
        } else {
            value.as_object_mut().unwrap().remove(field);
        }
    }
    value["expectedVersion"] = json!(expected);
    store::save_revision(
        tx,
        CODES,
        record_id,
        value,
        Some(dto.code),
        actor,
        if record_id == 0 { "create" } else { "edit" },
        None,
        previous.as_ref(),
    )
}
pub fn ids(body: &Value) -> Result<BTreeSet<i64>> {
    let ids: Vec<i64> = serde_json::from_value(body["ids"].clone())
        .map_err(|_| invalid("请选择有效的记录编号。"))?;
    if ids.is_empty() || ids.len() > MAX_BATCH || ids.iter().any(|id| *id <= 0) {
        return Err(invalid("一次最多选择 5000 条有效记录。"));
    }
    Ok(ids.into_iter().collect())
}
pub fn delete(tx: &Connection, actor: &Actor, kind: &str, ids: &BTreeSet<i64>) -> Result<usize> {
    let mut count = 0;
    for id in ids {
        operation::check()?;
        let Some(row) = tx.get(kind, *id)? else {
            continue;
        };
        let version = row["versionNumber"].as_i64().unwrap_or(0);
        if !tx.delete(kind, *id, version)? {
            return Err(crate::engine::error::concurrency(
                "记录已修改，请重新读取。",
            ));
        }
        tx.append_audit_details(
            &AuditWrite {
                kind,
                record_id: *id,
                version,
                action: "delete",
                actor_id: actor.id,
                occurred_at: &store::timestamp(),
                note: "",
            },
            &super::audit_values::changes(Some(&row), None),
        )?;
        count += 1;
    }
    Ok(count)
}
