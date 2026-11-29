//! Local portable copies have an explicit administrator-managed lifecycle. Job
//! expiry never deletes a complete backup, and external saved files are excluded.
use super::*;
use export_doc_contracts::timestamp::format_utc;
use serde::{Deserialize, Serialize};
use sha2::Digest;
use std::{collections::BTreeMap, fs, time::UNIX_EPOCH};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Export {
    id: String,
    revision: String,
    file_name: String,
    created_at: String,
    size_bytes: u64,
    #[serde(skip)]
    path: PathBuf,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Selection {
    id: String,
    revision: String,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Cleanup {
    entries: Vec<Selection>,
}

fn point_name(name: &str, prefix: &str) -> bool {
    name.strip_prefix(prefix)
        .and_then(|s| s.strip_suffix(".edmpoint"))
        .is_some_and(|id| repository::valid_id(id).is_ok())
}
fn inspect(root: &Path, path: PathBuf) -> Result<Export> {
    ensure_safe_absolute(&path).map_err(invalid)?;
    let metadata = fs::symlink_metadata(&path)?;
    if !metadata.is_file() {
        return Err(invalid("便携副本不是普通文件，已停止清理。"));
    }
    let modified = metadata.modified()?;
    let nanos = modified
        .duration_since(UNIX_EPOCH)
        .map_err(|_| invalid("便携副本文件时间无效。"))?
        .as_nanos();
    let id = path
        .strip_prefix(root)
        .map_err(|_| invalid("便携副本超出受管目录。"))?
        .components()
        .map(|part| {
            part.as_os_str()
                .to_str()
                .ok_or_else(|| invalid("便携副本名称不是有效 Unicode。"))
        })
        .collect::<Result<Vec<_>>>()?
        .join("/");
    let size_bytes = metadata.len();
    let revision = hex(&Sha256::digest(format!("{id}\0{size_bytes}\0{nanos}")));
    Ok(Export {
        id,
        revision,
        file_name: path.file_name().unwrap().to_string_lossy().into_owned(),
        created_at: format_utc(
            jiff::Timestamp::try_from(modified)
                .map_err(|_| unavailable("文件修改时间超出有效范围。"))?,
        ),
        size_bytes,
        path,
    })
}
fn inventory(paths: &RuntimePaths) -> Result<Vec<Export>> {
    let root = paths.data_root.join("Backups/PortableRecovery");
    ensure_safe_absolute(&root).map_err(invalid)?;
    if !root.try_exists()? {
        return Ok(Vec::new());
    }
    let mut rows = Vec::new();
    let mut examined = 0;
    for entry in fs::read_dir(&root)? {
        crate::operation::check()?;
        let entry = entry?;
        examined += 1;
        if examined > 10_000 {
            return Err(invalid("便携副本目录超过一万条，请联系管理员整理。"));
        }
        let name = entry.file_name().to_string_lossy().into_owned();
        if point_name(&name, "edm-") {
            rows.push(inspect(&root, entry.path())?);
        } else if name
            .strip_prefix("export-")
            .is_some_and(|id| repository::valid_id(id).is_ok())
        {
            ensure_safe_absolute(&entry.path()).map_err(invalid)?;
            for file in fs::read_dir(entry.path())? {
                let file = file?;
                examined += 1;
                if examined > 10_000 {
                    return Err(invalid("便携副本目录超过一万条，请联系管理员整理。"));
                }
                if point_name(&file.file_name().to_string_lossy(), "") {
                    rows.push(inspect(&root, file.path())?);
                }
            }
        }
    }
    rows.sort_by(|a, b| {
        b.created_at
            .cmp(&a.created_at)
            .then_with(|| a.id.cmp(&b.id))
    });
    Ok(rows)
}
pub(super) fn list(
    service: &NativeService,
    actor: &Actor,
    query: &[(&str, String)],
) -> Result<Value> {
    administrator(actor)?;
    let _guard = package::lock(&service.paths)?;
    let rows = inventory(&service.paths)?;
    let size = header(query, "pageSize")
        .parse::<usize>()
        .unwrap_or(20)
        .clamp(1, 100);
    let page = header(query, "page")
        .parse::<usize>()
        .unwrap_or(1)
        .clamp(1, rows.len().div_ceil(size).max(1));
    Ok(
        json!({"items": rows.iter().skip((page-1)*size).take(size).collect::<Vec<_>>(), "page":page,
        "pageSize":size,"totalCount":rows.len(),"totalBytes":rows.iter().map(|row|row.size_bytes).sum::<u64>()}),
    )
}
pub(super) fn cleanup(service: &NativeService, actor: &Actor, body: &Value) -> Result<Value> {
    administrator(actor)?;
    let request: Cleanup =
        serde_json::from_value(body.clone()).map_err(|_| invalid("请选择要清理的便携副本。"))?;
    if request.entries.is_empty() || request.entries.len() > 100 {
        return Err(invalid("每次请选择 1–100 个便携副本。"));
    }
    let _guard = package::lock(&service.paths)?;
    let mut current: BTreeMap<_, _> = inventory(&service.paths)?
        .into_iter()
        .map(|row| (row.id.clone(), row))
        .collect();
    // Validate the complete selection before the first irreversible deletion.
    let selected = request
        .entries
        .into_iter()
        .map(|entry| {
            let row = current
                .remove(&entry.id)
                .ok_or_else(|| error::conflict("所选副本已不存在或重复，请刷新列表。"))?;
            if row.revision != entry.revision {
                return Err(error::conflict("所选副本已变化，请刷新并重新确认。"));
            }
            Ok(row)
        })
        .collect::<Result<Vec<_>>>()?;
    administrator(&auth::current_actor(&service.store, actor.id)?)?;
    let root = service.paths.data_root.join("Backups/PortableRecovery");
    let (mut count, mut bytes) = (0, 0u64);
    let deleted = (|| {
        for row in &selected {
            crate::operation::check()?;
            if inspect(&root, row.path.clone())?.revision != row.revision {
                return Err(error::conflict("清理期间副本发生变化，请刷新列表。"));
            }
            fs::remove_file(&row.path)?;
            count += 1;
            bytes += row.size_bytes;
            if row.path.parent() != Some(root.as_path()) {
                match fs::remove_dir(row.path.parent().unwrap()) {
                    Ok(()) => {}
                    Err(cause) if cause.kind() == std::io::ErrorKind::DirectoryNotEmpty => {}
                    Err(cause) => return Err(cause.into()),
                }
            }
        }
        Ok(())
    })();
    if let Err(cause) = deleted {
        return Err(if count > 0 {
            error::after_commit(
                cause,
                &format!("已删除 {count} 个便携副本、{bytes} 字节，请刷新列表核对剩余副本"),
            )
        } else {
            cause
        });
    }
    crate::operation::finish_committed(
        "所选便携副本已删除，请刷新列表核对；审计记录未完成时请检查数据库",
        || {
            service.store.transaction(|tx| {
            tx.append_audit_details(&AuditWrite { kind:"portable-recovery-export", record_id:0, version:1, action:"cleanup", actor_id:actor.id,
                occurred_at:&store::timestamp(), note:"管理员显式清理本机便携副本" }, &json!({"ids":selected.iter().map(|row|&row.id).collect::<Vec<_>>(),"count":count,"bytes":bytes}))?;
            Ok(())
        })
        },
    )?;
    Ok(json!({"count":count,"bytes":bytes}))
}

#[cfg(test)]
mod tests;
