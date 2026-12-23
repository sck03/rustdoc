//! Annual tariff imports use expiring, single-use previews in the business DB.
use super::{
    NativeService,
    error::{Result, conflict, invalid, unavailable},
    hs, import_previews, media,
    records::text,
    store::{self, Actor, Connection},
};
use crate::{contracts, generated_api::*, operation, paths};
use export_doc_contracts::timestamp::format_utc;

use export_doc_domain::{hs as rules, hs_import};
use serde_json::{Value, json};
use std::{
    collections::{BTreeMap, BTreeSet},
    path::Path,
};
mod preview;

pub const UPLOADS: &[Operation] = &[PREVIEW_HS_CODES_IMPORT_UPLOAD];
pub const OPERATIONS: &[Operation] = &[
    PREVIEW_HS_CODES_IMPORT_UPLOAD,
    PREVIEW_HS_CODES_IMPORT_FROM_PATH,
    COMMIT_HS_CODES_IMPORT,
    LIST_HS_CODE_IMPORT_PREVIEW_ITEMS,
];
pub const LOCAL: &[Operation] = &[PREVIEW_HS_CODES_IMPORT_FROM_PATH];
pub fn upload(
    service: &NativeService,
    actor: &Actor,
    operation: Operation,
    metadata: &Value,
    name: &str,
    bytes: &[u8],
) -> Result<Value> {
    if !paths::valid_file_name(name) {
        return Err(invalid("请选择合法的税则文件名。"));
    }
    let table = export_doc_excel::read_table_data(bytes, name, 50_000, &|| {
        crate::operation::check().map_err(|e| e.to_string())
    })
    .map_err(invalid)?;
    let (header, mapping) = hs_import::headers(&table.rows).map_err(invalid)?;
    let mode = match text(metadata, "mode").as_str() {
        "" | "Incremental" => "Incremental",
        "CompleteSnapshot" => "CompleteSnapshot",
        _ => return Err(invalid("税则导入模式无效。")),
    };
    let now = service.clock.now().map_err(unavailable)?;
    let year = metadata["effectiveYear"]
        .as_i64()
        .unwrap_or(i64::from(now.today.year()));
    if !(2000..=i64::from(now.today.year())).contains(&year) {
        return Err(invalid(
            "税则年度须为 2000 至本年度；未来年度请在生效后导入。",
        ));
    }
    let source =
        export_doc_domain::crm::text(&text(metadata, "sourceName"), "税则来源", 200, false)
            .map_err(invalid)?;
    let source = if source.is_empty() {
        Path::new(name)
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("税则导入")
            .to_owned()
    } else {
        source
    };
    let imported = if mode == "Incremental" {
        Some(preview::imported_codes(&table, header, &mapping)?)
    } else {
        None
    };
    let existing = service.store.read_for(actor, operation, &[], |tx, _| {
        hs::codes(tx, imported.as_deref())
    })?;
    drop(imported);
    let items = preview::items(
        &preview::Input {
            table: &table,
            header,
            mapping: &mapping,
            source: &source,
            year,
            verified_at: &format_utc(now.utc_now),
            complete: mode == "CompleteSnapshot",
        },
        &existing,
    )?;
    drop(existing);
    let counts = |kind: &str| items.iter().filter(|row| row["changeType"] == kind).count();
    let mut response = json!({
        "fileName": name, "mode": mode, "sourceName": source, "effectiveYear": year,
        "worksheetName": table.sheet_name, "headerRowNumber": header + table.first_row, "confidence": 100,
        "columns": mapping.iter().map(|(field,column)| json!({
            "field": field, "header": table.rows[header][*column], "columnNumber": column + 1, "confidence": 100,
        })).collect::<Vec<_>>(),
        "addCount": counts("Add"), "updateCount": counts("Update"), "unchangedCount": counts("Unchanged"),
        "suspectedObsoleteCount": counts("SuspectedObsolete"), "conflictCount": counts("Conflict"), "invalidCount": counts("Invalid"),
        "warnings": if mode == "CompleteSnapshot" { vec!["完整年度库会标记缺失编码为疑似作废，请核对全部预检结果。"] } else { vec![] },
        "storagePolicy": "预检尚未写入税则；30 分钟内确认有效，只能提交一次。",
    });
    drop(table);
    let prepared = import_previews::prepare("hs-tariffs", &items)?;
    drop(items);
    let token = service
        .store
        .transaction_for(actor, operation, &[], |tx, actor| {
            import_previews::save_prepared(tx, actor, &service.clock, &prepared)
        })?;
    response["token"] = json!(token);
    Ok(response)
}
pub fn handle(
    service: &NativeService,
    actor: &Actor,
    operation: Operation,
    parameters: &[(&str, String)],
    query: &[(&str, String)],
    body: &Value,
) -> Result<Value> {
    if operation == LIST_HS_CODE_IMPORT_PREVIEW_ITEMS {
        let change = hs::read(query, "changeType");
        if ![
            "",
            "Add",
            "Update",
            "Unchanged",
            "SuspectedObsolete",
            "Conflict",
            "Invalid",
        ]
        .contains(&change)
        {
            return Err(invalid("预检变更类别无效。"));
        }
        return service
            .store
            .read_for(actor, operation, query, |tx, actor| {
                import_previews::page(
                    tx,
                    actor,
                    &service.clock,
                    "hs-tariffs",
                    hs::read(parameters, "token"),
                    change,
                    query,
                )
            });
    }
    if operation == COMMIT_HS_CODES_IMPORT {
        return commit(service, actor, operation, body);
    }
    if !LOCAL.contains(&operation) {
        return Err(invalid("此操作需要上传税则文件。"));
    }
    let path = std::path::PathBuf::from(text(body, "filePath"));
    let bytes = media::read_local(&path, export_doc_excel::MAX_INPUT)?;
    let name = path
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or_else(|| invalid("税则文件名无效。"))?;
    upload(
        service,
        actor,
        PREVIEW_HS_CODES_IMPORT_UPLOAD,
        body,
        name,
        &bytes,
    )
}
fn commit(
    service: &NativeService,
    actor: &Actor,
    operation: Operation,
    body: &Value,
) -> Result<Value> {
    service
        .store
        .transaction_for(actor, operation, &[], |tx, actor| {
            let items = import_previews::consume(
                tx,
                actor,
                &service.clock,
                "hs-tariffs",
                &text(body, "token"),
            )?;
            apply_rows(tx, actor, items)
        })
}

fn apply_rows(tx: &Connection, actor: &Actor, mut items: Vec<Value>) -> Result<Value> {
    let total = items.len();
    items.retain(|row| !matches!(row["changeType"].as_str(), Some("Invalid" | "Conflict")));
    let skipped = total - items.len();
    let (mut added, mut updated, mut unchanged, mut obsolete) = (0, 0, 0, 0);
    let mut written = BTreeSet::new();
    // Limit the live snapshot, not the transaction. A conflict in any batch
    // must also roll back preview consumption and every per-record audit.
    for batch in items.chunks_mut(200) {
        operation::check()?;
        let codes: Vec<_> = batch.iter().map(|row| text(&row["item"], "code")).collect();
        let mut existing: BTreeMap<_, _> = tx
            .records_by_identities(hs::CODES, &codes, &[])?
            .into_iter()
            .map(|row| (text(&row, "code"), row))
            .collect();
        for row in batch {
            operation::check()?;
            let mut row = row.take();
            let mut item = row["item"].take();
            let change = row["changeType"].as_str();
            let code = item["code"]
                .as_str()
                .ok_or_else(|| unavailable("预检缺少 HS 编码。"))?;
            if !written.insert(code.to_owned()) {
                unchanged += 1;
                continue;
            }
            let current = existing.remove(code);
            // A deleted and re-created code can have the same version.
            let revision = |row: &Value| (row["id"].as_i64().unwrap_or(0), store::expected(row));
            if current.as_ref().map(revision).unwrap_or_default() != revision(&item) {
                return Err(conflict(format!(
                    "HS 编码 {code} 在预检后已变化，请重新预检后提交。"
                )));
            }
            match change {
                Some("Unchanged") => {
                    unchanged += 1;
                    continue;
                }
                Some("SuspectedObsolete") => {
                    item["status"] = json!("SuspectedObsolete");
                    item["replacedByCodes"] = json!(
                        row["replacementCandidates"]
                            .as_array()
                            .into_iter()
                            .flatten()
                            .filter_map(Value::as_str)
                            .collect::<Vec<_>>()
                            .join(",")
                    );
                    obsolete += 1;
                }
                Some("Add") => added += 1,
                Some("Update") => updated += 1,
                _ => return Err(unavailable("税则预检变更类别无效。")),
            }
            hs::save_code(tx, actor, item, hs::SaveMode::Import(current))?;
        }
    }
    Ok(json!({
        "success": true, "addedCount": added, "updatedCount": updated, "unchangedCount": unchanged,
        "suspectedObsoleteCount": obsolete, "skippedCount": skipped,
        "message": format!("税则导入完成：新增 {added}，更新 {updated}，未变 {unchanged}，疑似作废 {obsolete}，跳过 {skipped}。"),
    }))
}
