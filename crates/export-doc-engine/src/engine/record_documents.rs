use super::{
    NativeService, communication,
    error::{Result, conflict, error, invalid, unavailable},
    oa,
    records::{self, required, text},
    store::{self, Actor},
};
use crate::engine::store::Connection;
use crate::generated_api::Operation;
use serde_json::{Value, json};

fn metadata(op: Operation) -> Option<&'static Value> {
    communication::metadata(op).or_else(|| oa::metadata(op))
}
fn announcement(meta: &Value) -> bool {
    meta["kind"] == "announcement"
}
fn attachment_kind(meta: &Value) -> &'static str {
    if announcement(meta) {
        "announcement-attachment"
    } else {
        "oa-attachment"
    }
}
fn current(tx: &Connection, actor: &Actor, meta: &Value, id: i64) -> Result<(Actor, Value)> {
    if announcement(meta) {
        communication::current(tx, actor, meta, id)
    } else {
        oa::current(tx, actor, meta, id)
    }
}
fn mutable(meta: &Value, row: &Value) -> Result<()> {
    if announcement(meta) {
        communication::mutable(row)
    } else {
        oa::mutable(row)
    }
}
fn project(tx: &Connection, actor: &Actor, meta: &Value, row: Value) -> Result<Value> {
    if announcement(meta) {
        communication::project(tx, actor, row, true)
    } else {
        oa::project(tx, actor, row, true)
    }
}
fn save(
    tx: &Connection,
    actor: &Actor,
    meta: &Value,
    row: Value,
    action: &str,
    note: &str,
) -> Result<Value> {
    if announcement(meta) {
        communication::save(tx, actor, row, action, note)
    } else {
        oa::save(tx, actor, meta, row, action, note)
    }
}

pub(in crate::engine) fn upload(
    service: &NativeService,
    actor: &Actor,
    operation: Operation,
    parameters: &[(&str, String)],
    body: &Value,
    file_name: &str,
    input: &mut (impl std::io::BufRead + std::io::Seek),
    size: u64,
) -> Result<Value> {
    let meta = metadata(operation).ok_or_else(|| invalid("未知文档附件操作。"))?;
    if meta["action"] != "upload" {
        return Err(invalid("该操作不能上传附件。"));
    }
    export_doc_contracts::validation::provided_fields(
        &crate::contracts::contract()["operations"][operation.id]["requestBody"]["content"]
            ["multipart/form-data"]["schema"],
        body,
    )
    .map_err(invalid)?;
    let purpose = match text(body, "purpose").as_str() {
        "" | "Voucher" => "Voucher",
        "ReimbursementForm" => "ReimbursementForm",
        "Supporting" => "Supporting",
        _ => return Err(invalid("附件用途无效。")),
    };
    service.store.read(|tx| {
        current(tx, actor, meta, records::id(parameters)?).and_then(|(_, row)| mutable(meta, &row))
    })?;
    let (name, media_type, prepared) =
        super::document_upload::prepare(&service.store, file_name, input, size, true)?;
    let digest = prepared.object.digest.as_str();
    service.store.transaction(|tx| {
        let (actor,row)=current(tx,actor,meta,records::id(parameters)?)?;
        mutable(meta,&row)?;
        if !announcement(meta){oa::materials::authorize_attachments(tx,&actor,&row)?;}
        let kind=attachment_kind(meta);
        let (count,existing)=store::children(tx,&row,kind, 0, crate::engine::file_store::policy::MAX_REQUEST_FILES)?;
        if let Some(existing) = existing.iter().find(|item| item["digest"]==digest) {
            if existing["fileName"] == name {
                if existing["purpose"] != purpose { return Err(conflict("该附件已用于其他用途，请先移除后重新上传。")); }
                return project(tx,&actor,meta,row);
            }
            return Err(conflict("该凭证已上传，请勿重复添加。"));
        }
        store::check_version(&row,store::expected(body))?;
        let existing_size: u64=existing.iter().map(|v| v["sizeBytes"].as_u64().unwrap_or(0)).sum();
        let policy = service.store.files.configuration()?.policy;
        policy.check_upload(size)?;
        policy.check_request(count as usize + 1, existing_size + size)?;
        let identity = format!("{}:{digest}",row["id"]);
        if !announcement(meta) && let Some(mut retained) = tx.find_identity(kind,&identity)? {
            if retained["requestId"] != 0 || retained["sourceRequestId"] != row["id"] || retained["fileName"] != name { return Err(conflict("同一原始文件已有历史引用，请保留原文件名。")); }
            retained["requestId"] = row["id"].clone();
            retained["purpose"] = json!(purpose);
            let id = records::positive(&retained,"id","附件")?;
            store::save_in_scope(tx,kind,id,retained,Some(identity),&actor,"reattach",Some(&row))?;
            return save(tx,&actor,meta,row,"upload",&name);
        }
        let record=store::save_in_scope(tx,kind,0,json!({"requestId":row["id"],"sourceRequestId":row["id"],"fileName":name,"mediaType":media_type,"sizeBytes":size,"digest":digest,"purpose":purpose}),Some(identity),&actor,"upload",Some(&row))?;
        tx.publish_file(&prepared,kind,records::positive(&record,"id","附件")?,&name,media_type)?;
        save(tx,&actor,meta,row,"upload",&name)
    })
}

fn attachment(
    tx: &Connection,
    meta: &Value,
    row: &Value,
    parameters: &[(&str, String)],
) -> Result<Value> {
    let id = attachment_id(parameters)?;
    let value = store::get(tx, attachment_kind(meta), id)?;
    if (value["requestId"] != row["id"] && value["sourceRequestId"] != row["id"])
        || value["companyScope"] != row["companyScope"]
    {
        return Err(error(404, "文档附件不存在。"));
    }
    Ok(value)
}

pub(super) fn attachment_id(parameters: &[(&str, String)]) -> Result<i64> {
    super::request_values::find(parameters, "attachmentId")
        .and_then(|v| v.parse::<i64>().ok())
        .filter(|id| *id > 0)
        .ok_or_else(|| invalid("附件编号无效。"))
}

pub(super) fn remove(
    tx: &Connection,
    actor: &Actor,
    meta: &Value,
    row: Value,
    parameters: &[(&str, String)],
    body: &Value,
) -> Result<Value> {
    mutable(meta, &row)?;
    let value = attachment(tx, meta, &row, parameters)?;
    required(body, "note", "删除原因", 500)?;
    let id = records::positive(&value, "id", "附件")?;
    if value["requestId"] != row["id"] {
        return Err(conflict("附件已从当前草稿移除。"));
    }
    if !announcement(meta) && value["retained"] == true {
        let mut retained = value.clone();
        retained["requestId"] = json!(0);
        store::save_in_scope(
            tx,
            attachment_kind(meta),
            id,
            retained,
            Some(format!("{}:{}", row["id"], text(&value, "digest"))),
            actor,
            "detach-retained",
            Some(&row),
        )?;
    } else {
        tx.delete_blobs(id)?;
        if !tx.delete(attachment_kind(meta), id, store::expected(&value))? {
            return Err(conflict("附件已被其他人修改。"));
        }
    }
    save(
        tx,
        actor,
        meta,
        row,
        "delete-attachment",
        &format!("{}：{}", text(&value, "fileName"), text(body, "note")),
    )
}

pub(in crate::engine) fn download_info(
    service: &NativeService,
    actor: &Actor,
    operation: Operation,
    parameters: &[(&str, String)],
) -> Result<export_doc_storage::FileInfo> {
    let meta = metadata(operation).ok_or_else(|| invalid("未知附件下载。"))?;
    let info = service.store.read(|tx| {
        let (current_actor, row) = current(tx, actor, meta, records::id(parameters)?)?;
        let attachment = attachment(tx, meta, &row, parameters)?;
        if !announcement(meta) {
            oa::materials::authorize_attachments(tx, &current_actor, &row)?;
        }
        let blob = tx
            .file_info(
                records::positive(&attachment, "id", "附件")?,
                attachment_kind(meta),
            )?
            .ok_or_else(|| unavailable("附件内容缺失。"))?;
        if attachment["digest"] != blob.object.digest {
            return Err(unavailable("附件摘要校验失败。"));
        }
        Ok(blob)
    })?;
    Ok(info)
}
