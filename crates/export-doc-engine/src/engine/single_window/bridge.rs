use super::*;
use crate::paths::{ensure_safe_absolute, nonce};
use export_doc_contracts::timestamp::format_utc;
use std::{collections::BTreeMap, fs, io::Write, path::Path};

pub const OPERATIONS: &[Operation] = &[
    DISPATCH_SINGLE_WINDOW_BATCH_TO_CLIENT,
    COLLECT_SINGLE_WINDOW_CLIENT_RECEIPTS,
];

fn binding(
    service: &NativeService,
    tx: &Connection,
    actor: &Actor,
    row: &Value,
) -> Result<(Value, Business)> {
    let profile = profiles::active(tx, actor, service)?;
    for (mk, pk) in [
        ("stationKey", "stationKey"),
        ("clientProfileKey", "profileKey"),
        ("cardIdentifier", "cardIdentifier"),
        ("companyScope", "companyScope"),
    ] {
        if row["_manifest"][mk] != profile[pk] {
            return Err(error(409, "请先切换到批次绑定的公司及操作卡档案。"));
        }
    }
    let business = Business::parse(rules::text(row, "businessType")).map_err(invalid)?;
    if profile[if business == Business::Coo {
        "canSubmitCustomsCoo"
    } else {
        "canSubmitAgentConsignment"
    }] != true
    {
        return Err(error(403, "当前档案未启用此申报业务。"));
    }
    Ok((profile, business))
}

fn directory(profile: &Value, business: Business, box_name: &str) -> Result<std::path::PathBuf> {
    profiles::directory(rules::text(
        &profile[if business == Business::Coo {
            "customsCooDirectories"
        } else {
            "agentConsignmentDirectories"
        }],
        box_name,
    ))
}

/// Publish a complete file without ever replacing an existing official payload.
fn publish(path: &Path, bytes: &[u8]) -> Result<()> {
    ensure_safe_absolute(path).map_err(invalid)?;
    let temporary = path.with_extension(format!("{}.tmp", nonce().map_err(unavailable)?));
    let result = (|| {
        let mut file = fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&temporary)?;
        file.write_all(bytes)?;
        file.sync_all()?;
        drop(file);
        crate::operation::check()?;
        ensure_safe_absolute(path).map_err(invalid)?;
        fs::hard_link(&temporary, path).map_err(|e| {
            if e.kind() == std::io::ErrorKind::AlreadyExists {
                error(409, "客户端目录已有同名报文，未覆盖原文件。")
            } else {
                unavailable(format!("发布客户端报文失败：{e}"))
            }
        })?;
        Ok(())
    })();
    if temporary.try_exists().unwrap_or(false) {
        fs::remove_file(&temporary)?;
    }
    result
}

pub fn handle(
    service: &NativeService,
    actor: &Actor,
    operation: Operation,
    body: &Value,
) -> Result<Value> {
    profiles::local(service)?;
    let id = body["batchId"]
        .as_i64()
        .filter(|id| *id > 0)
        .ok_or_else(|| invalid("请选择有效批次。"))?;
    if operation == COLLECT_SINGLE_WINDOW_CLIENT_RECEIPTS {
        return collect(service, actor, id);
    }
    let (snapshot, profile, outbox, archive) =
        service.store.read_for(actor, operation, &[], |tx, actor| {
            let row = tracking::get(tx, actor, id, "operate")?;
            let (profile, business) = binding(service, tx, actor, &row)?;
            let outbox = directory(&profile, business, "outBox")?;
            let archive = if row["status"] == "QueuedToClient" {
                None
            } else {
                Some(tracking::archived_blob(tx, &row)?)
            };
            Ok((row, profile, outbox, archive))
        })?;
    let package = archive
        .as_ref()
        .map(|info| tracking::decode_archive(service, info))
        .transpose()?;
    drop(archive);
    if let Some(package) = &package {
        tracking::verify(service, &snapshot, &package.manifest, false)?;
    }
    let row = service
        .store
        .transaction_for(actor, operation, &[], |tx, actor| {
            let mut row = tracking::get(tx, actor, id, "operate")?;
            let (current_profile, business) = binding(service, tx, actor, &row)?;
            if current_profile != profile
                || directory(&current_profile, business, "outBox")? != outbox
            {
                return Err(error(409, "持卡机档案已变化，请重新派发。"));
            }
            if row["status"] == "QueuedToClient" {
                return Ok(row);
            }
            store::check_version(&row, store::expected(&snapshot))?;
            let package = package
                .as_ref()
                .ok_or_else(|| error(409, "批次状态已变化，请重新读取。"))?;
            tracking::verify(service, &row, &package.manifest, false)?;
            if row["clientDispatchAttemptCount"].as_i64().unwrap_or(0) > 0 {
                return Err(error(
                    409,
                    "此批次已经尝试派发；请核对客户端收件状态后新建提交版本，避免重复申报。",
                ));
            }
            if row["status"] != "SubmitPackageImported" {
                return Err(error(
                    409,
                    "请先导入提交包并确认当前持卡机，再送入官方客户端。",
                ));
            }
            row["status"] = json!("ClientDispatching");
            row["clientDispatchOperationId"] = json!(nonce().map_err(unavailable)?);
            row["clientDispatchAttemptCount"] = json!(1);
            row["clientDispatchLeaseUntil"] = json!(format_utc(
                (jiff::Timestamp::now() + jiff::SignedDuration::from_secs(60))
            ));
            let row = tracking::save(tx, actor, row, None)?;
            Ok(row)
        })?;
    if row["status"] != "QueuedToClient" {
        let package = package
            .as_ref()
            .ok_or_else(|| unavailable("派发包缺失。"))?;
        let result = (|| -> Result<()> {
            ensure_safe_absolute(&outbox).map_err(invalid)?;
            for descriptor in package.manifest["payloadFiles"]
                .as_array()
                .into_iter()
                .flatten()
            {
                crate::operation::check()?;
                let name = rules::text(descriptor, "relativePath");
                let file = Path::new(name)
                    .file_name()
                    .ok_or_else(|| invalid("报文文件名无效。"))?;
                let content = package
                    .files
                    .get(name)
                    .ok_or_else(|| unavailable("报文内容缺失。"))?;
                publish(&outbox.join(file), content)?;
            }
            Ok(())
        })();
        // The attempt marker survives cancellation or an uncertain partial handoff.
        // A subsequent request cannot automatically replay an official submission.
        let finalize =
            crate::operation::OperationScope::detached(std::time::Duration::from_secs(10));
        finalize.run(|| {
            service.store.transaction(|tx| {
                let mut current = tracking::get(tx, actor, id, "operate")?;
                complete_dispatch(
                    &mut current,
                    rules::text(&row, "clientDispatchOperationId"),
                    result.is_ok(),
                )?;
                tracking::save(tx, actor, current, None).map(|_| ())
            })
        })?;
        result?;
    }
    Ok(
        json!({"batchId":id,"batchReference":row["batchReference"],"targetDirectory":outbox,"profileName":profile["profileName"],"payloadFileCount":row["payloadFileCount"],"attachmentFileCount":row["attachmentFileCount"]}),
    )
}

pub(super) fn complete_dispatch(
    row: &mut Value,
    operation_id: &str,
    succeeded: bool,
) -> Result<()> {
    if operation_id.is_empty() || rules::text(row, "clientDispatchOperationId") != operation_id {
        return Err(error(409, "派发操作已变化，不能登记旧操作结果。"));
    }
    row["clientDispatchLeaseUntil"] = Value::Null;
    // A receipt may arrive during filesystem publication. Only advance the
    // dispatching state; never replace a newer business receipt with transport state.
    if row["status"] == "ClientDispatching" {
        row["status"] = json!(if succeeded {
            "QueuedToClient"
        } else {
            "ClientDispatchFailed"
        });
    }
    if succeeded {
        row["lastClientDispatchAt"] = json!(store::timestamp());
        row.as_object_mut()
            .ok_or_else(|| unavailable("申报批次损坏。"))?
            .remove("_dispatchError");
    } else {
        row["_dispatchError"] = json!("派发未完整确认；请核对官方客户端后重新生成提交版本。");
    }
    Ok(())
}

fn collect(service: &NativeService, actor: &Actor, id: i64) -> Result<Value> {
    let (row, roots, business) = service.store.read_for(
        actor,
        COLLECT_SINGLE_WINDOW_CLIENT_RECEIPTS,
        &[],
        |tx, actor| {
            let row = tracking::get(tx, actor, id, "operate")?;
            let (profile, business) = binding(service, tx, actor, &row)?;
            let roots = vec![
                directory(&profile, business, "inBox")?,
                directory(&profile, business, "failBox")?,
            ];
            Ok((row, roots, business))
        },
    )?;
    let mut selected = BTreeMap::new();
    let mut inspected = 0;
    let mut folders = roots.clone();
    while let Some(folder) = folders.pop() {
        crate::operation::check()?;
        ensure_safe_absolute(&folder).map_err(invalid)?;
        for item in fs::read_dir(&folder)? {
            crate::operation::check()?;
            inspected += 1;
            if inspected > 10_000 {
                return Err(invalid("客户端回执目录超过 10000 项，请先归档已处理文件。"));
            }
            let item = item?;
            let path = item.path();
            ensure_safe_absolute(&path).map_err(invalid)?;
            let kind = item.file_type()?;
            if kind.is_dir() {
                folders.push(path);
                continue;
            }
            if !kind.is_file()
                || !path
                    .extension()
                    .is_some_and(|s| s.eq_ignore_ascii_case("xml"))
            {
                continue;
            }
            let name = path
                .file_name()
                .and_then(|s| s.to_str())
                .ok_or_else(|| invalid("回执文件名编码无效。"))?;
            let reference = rules::text(&row, "referenceNo");
            let correlated = name
                .to_ascii_uppercase()
                .contains(&rules::text(&row, "batchReference").to_ascii_uppercase());
            let bytes = super::super::media::read_local(&path, 10 * 1024 * 1024)?;
            let parsed = match receipts::parse(service, business, &bytes, name) {
                Ok(value) => value,
                Err(cause) if correlated => return Err(cause),
                Err(_) => continue,
            };
            if correlated
                || !reference.is_empty()
                    && rules::text(&parsed, "referenceNo").eq_ignore_ascii_case(reference)
            {
                selected.insert(path, bytes.len());
            }
        }
    }
    Ok(
        json!({"batchId":id,"batchReference":row["batchReference"],"receiptDirectories":roots,"receiptBatches":receipt_batches(selected)}),
    )
}

fn receipt_batches<T>(files: impl IntoIterator<Item = (T, usize)>) -> Vec<Vec<T>> {
    let mut batches = Vec::new();
    let mut batch = Vec::new();
    let mut bytes = 0;
    for (file, size) in files {
        if batch.len() == receipts::MAX_PACKAGE_FILES || bytes + size > receipts::MAX_PACKAGE_BYTES
        {
            batches.push(std::mem::take(&mut batch));
            bytes = 0;
        }
        batch.push(file);
        bytes += size;
    }
    if !batch.is_empty() {
        batches.push(batch);
    }
    batches
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn receipt_batches_preserve_every_file_and_both_limits() {
        for (count, size, expected) in [
            (201, 1, vec![200, 1]),
            (11, 10 * 1024 * 1024, vec![5, 5, 1]),
            (0, 0, vec![]),
        ] {
            let batches = receipt_batches((0..count).map(|id| (id, size)));
            assert_eq!(batches.iter().map(Vec::len).collect::<Vec<_>>(), expected);
            assert!(batches.into_iter().flatten().eq(0..count));
        }
    }
}
