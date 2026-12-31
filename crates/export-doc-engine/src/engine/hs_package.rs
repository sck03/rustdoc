//! Bounded knowledge packages with transactional, idempotent record merges.
use super::{
    NativeService,
    error::{Result, invalid, unavailable},
    hs, hs_learning, media,
    records::text,
    store::{self, Actor},
};
use crate::{contracts, operation, paths::valid_file_name};
use export_doc_contracts::timestamp::{self, format_utc};
use export_doc_domain::hs as rules;
use serde_json::{Value, json};
use sha2::Digest;
use std::{
    collections::{BTreeMap, BTreeSet},
    io::{Cursor, Write},
};
use zip::{ZipArchive, ZipWriter, write::SimpleFileOptions};
mod io;
mod merge;
const MAX_PACKAGE: u64 = 100 * 1024 * 1024;
const MAX_EXPANDED: u64 = 300 * 1024 * 1024;
const CONTENTS: &[(&str, &str)] = &[
    ("hs-codes.json", hs::CODES),
    ("declaration-examples.json", hs::EXAMPLES),
    ("replacement-relations.json", hs::REPLACEMENTS),
    ("search-feedback.json", hs::FEEDBACK),
];

fn projected(kind: &str, mut row: Value) -> Value {
    if kind == hs::CODES {
        return contracts::project(contracts::schema("ApiHsCodeDto"), row);
    }
    if kind == hs::EXAMPLES {
        return contracts::project(contracts::schema("HsCodeDeclarationExample"), row);
    }
    if let Some(object) = row.as_object_mut() {
        object.retain(|key, _| {
            !matches!(
                key.as_str(),
                "ownerUserId" | "companyScope" | "departmentId" | "versionNumber" | "rowVersion"
            )
        });
    }
    row
}
pub fn export(service: &NativeService, actor: &Actor, query: &[(&str, String)]) -> Result<Vec<u8>> {
    let since = hs::read(query, "since");
    let since = if since.is_empty() {
        None
    } else {
        Some(timestamp::parse(since).map_err(|_| invalid("增量导出起始时间无效。"))?)
    };
    let mut archive = ZipWriter::new_stream(crate::bounded_bytes::BoundedBytes {
        bytes: Vec::new(),
        limit: MAX_PACKAGE as usize,
    });
    let options = SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated);
    let mut checksums = BTreeMap::new();
    let mut total = 0_u64;
    // Capture the inclusive cursor before the snapshot so a later incremental
    // export also sees writes committed while this archive is being produced.
    let exported_at = store::timestamp();
    service.store.read_for(
        actor,
        crate::generated_api::EXPORT_HS_CODE_KNOWLEDGE,
        query,
        |tx, _| {
            for (name, kind) in CONTENTS {
                operation::check()?;
                archive
                    .start_file(*name, options)
                    .map_err(|e| invalid(e.to_string()))?;
                let budget = MAX_PACKAGE.min(MAX_EXPANDED - 256 * 1024 - total);
                let mut writer = io::EntryWriter {
                    output: &mut archive,
                    remaining: budget,
                    digest: sha2::Sha256::new(),
                };
                writer.write_all(b"[").map_err(|e| invalid(e.to_string()))?;
                let mut count = 0;
                let mut records = super::hs_queries::query(kind, &[]);
                records.since = hs::read(query, "since");
                super::hs_queries::visit(tx, &mut records, |row| {
                    if count
                        >= if *kind == hs::CODES {
                            500_000
                        } else {
                            1_000_000
                        }
                    {
                        return Err(invalid("知识包记录数量超过上限，请使用增量导出。"));
                    }
                    if count > 0 {
                        writer.write_all(b",").map_err(|e| invalid(e.to_string()))?;
                    }
                    serde_json::to_writer(&mut writer, &projected(kind, row))
                        .map_err(|e| invalid(e.to_string()))?;
                    count += 1;
                    Ok(())
                })?;
                writer.write_all(b"]").map_err(|e| invalid(e.to_string()))?;
                total += budget - writer.remaining;
                checksums.insert(
                    name,
                    writer
                        .digest
                        .finalize()
                        .iter()
                        .map(|b| format!("{b:02X}"))
                        .collect::<String>(),
                );
            }
            Ok(())
        },
    )?;
    let manifest = json!({"schemaVersion":"1.0","exportedAt":exported_at,"since":since.map(|d|format_utc(d)),"checksums":checksums});
    archive
        .start_file("manifest.json", options)
        .map_err(|e| unavailable(e.to_string()))?;
    archive.write_all(&serde_json::to_vec(&manifest)?)?;
    let bytes = archive
        .finish()
        .map_err(|e| invalid(e.to_string()))?
        .into_inner()
        .bytes;
    Ok(bytes)
}
pub fn import(service: &NativeService, actor: &Actor, name: &str, bytes: &[u8]) -> Result<Value> {
    let _memory = service.jobs.reserve_download(MAX_PACKAGE as usize, true)?;
    if !valid_file_name(name) {
        return Err(invalid("知识包文件名无效。"));
    }
    let (mut archive, manifest) = io::open(bytes)?;
    let current_year = i64::from(service.clock.now().map_err(unavailable)?.today.year());
    service.store.transaction_for(actor, crate::generated_api::IMPORT_HS_CODE_KNOWLEDGE, &[], |tx, actor| {
        let mut result = json!({"addedHsCodes":0,"updatedHsCodes":0,"addedExamples":0,"updatedExamples":0,"addedReplacements":0,"addedFeedback":0});
        let mut counts = BTreeMap::new();
        let mut notices = BTreeMap::<&str, usize>::new();
        let mut changed = 0;
        for (kind, added, updated) in [
            (hs::CODES, "addedHsCodes", "updatedHsCodes"),
            (hs::EXAMPLES, "addedExamples", "updatedExamples"),
            (hs::REPLACEMENTS, "addedReplacements", "替代关系已更新"),
            (hs::FEEDBACK, "addedFeedback", "学习记录已合并"),
        ] {
            let mut unique = BTreeSet::new();
            let count = io::visit(&mut archive, &manifest, kind, |row| {
                operation::check()?;
                let identity = merge::identity(kind, &row)?;
                if !unique.insert(identity.clone()) {
                    return Err(invalid(format!("知识包 {kind} 包含重复记录，请重新导出原始资料。")));
                }
                let key = match merge::save(tx, actor, kind, row, identity, current_year)? {
                    merge::Outcome::Added => added,
                    merge::Outcome::Updated => updated,
                    merge::Outcome::Unchanged => { *notices.entry("相同资料已跳过").or_default() += 1; return Ok(()); }
                    merge::Outcome::Skipped(reason) => { *notices.entry(reason).or_default() += 1; return Ok(()); }
                };
                changed += 1;
                if let Some(value) = result.get_mut(key) {
                    *value = json!(value.as_u64().unwrap_or(0) + 1);
                } else { *notices.entry(key).or_default() += 1; }
                Ok(())
            })?;
            counts.insert(kind, count);
        }
        result["message"] = json!(format!("HS 知识包已校验，新增或更新 {changed} 条资料。"));
        let warnings = notices.into_iter().map(|(message, count)| format!("{message}：{count} 条。")).collect::<Vec<_>>();
        Ok(json!({"fileName":name,"hsCodeCount":counts[hs::CODES],"exampleCount":counts[hs::EXAMPLES],"replacementCount":counts[hs::REPLACEMENTS],"feedbackCount":counts[hs::FEEDBACK],"warnings":warnings,"result":result}))
    })
}
