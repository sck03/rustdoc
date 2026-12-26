//! Note images share immutable managed objects, but authorization remains account-private.
use super::*;
use std::collections::BTreeSet;
use unicode_normalization::UnicodeNormalization;

const PREFIX: &str = "personal-image:";
const MAX_IMAGES: usize = 20;
const MAX_BYTES: usize = 5 * 1024 * 1024;

pub(super) struct PreparedImage {
    pub(super) object: file_store::PreparedObject,
    name: String,
    media: &'static str,
}
impl PreparedImage {
    pub(super) fn publish(&self, tx: &store::Connection, id: i64) -> Result<()> {
        tx.publish_file(
            &self.object,
            &format!("{PREFIX}{}", self.object.object.digest),
            id,
            &self.name,
            self.media,
        )
    }
}
fn digest(raw: &str) -> Result<&str> {
    if raw.len() != 64
        || !raw
            .bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
    {
        return Err(invalid("笔记图片编号无效，请重新添加图片。"));
    }
    Ok(raw)
}
fn references(row: &Value) -> Result<BTreeSet<String>> {
    let mut refs = BTreeSet::new();
    let body = text(row, "body");
    for part in body.split("](personal-image:").skip(1) {
        let end = part
            .find(')')
            .ok_or_else(|| invalid("笔记图片链接未闭合，请核对 Markdown。"))?;
        refs.insert(digest(&part[..end])?.to_owned());
    }
    if refs.len() > MAX_IMAGES {
        return Err(invalid("每篇笔记最多包含 20 张图片，请分为多篇记录。"));
    }
    Ok(refs)
}
pub(super) fn validate_references(
    tx: &store::Connection,
    id: i64,
    row: &Value,
    image: Option<&PreparedImage>,
) -> Result<()> {
    let refs = references(row)?;
    if !refs.is_empty() && row["itemType"] != "note" {
        return Err(invalid("图片只能保存在笔记中，请核对事项类型。"));
    }
    for hash in refs {
        if image.is_some_and(|i| i.object.object.digest == hash) {
            continue;
        }
        if id == 0 || tx.file_info(id, &format!("{PREFIX}{hash}"))?.is_none() {
            return Err(invalid(
                "笔记引用的图片不存在或不属于此笔记，请重新添加图片。",
            ));
        }
    }
    Ok(())
}
pub(super) fn prune(tx: &store::Connection, id: i64, row: &Value) -> Result<()> {
    let refs = references(row)?;
    let (total, files) = tx.file_page(id, PREFIX, "", MAX_IMAGES as i64 + 1)?;
    if total > MAX_IMAGES as i64 + 1 {
        return Err(unavailable("笔记图片数量异常，请核对存储完整性。"));
    }
    for file in files {
        if !refs.contains(&file.object.digest) {
            tx.delete_blob(id, &format!("{PREFIX}{}", file.object.digest))?;
        }
    }
    Ok(())
}
pub(in crate::engine) fn upload(
    service: &NativeService,
    actor: &Actor,
    metadata: &Value,
    name: &str,
    bytes: &[u8],
) -> Result<Value> {
    let body: Value = serde_json::from_str(&text(metadata, "draft"))
        .map_err(|_| invalid("笔记上传草稿无效，请重新打开笔记。"))?;
    let name = name.nfc().collect::<String>();
    if !crate::paths::valid_file_name(&name) {
        return Err(invalid("图片文件名无效，请重命名后上传。"));
    }
    if bytes.is_empty() || bytes.len() > MAX_BYTES {
        return Err(invalid("笔记图片须为非空 PNG/JPEG，每张最多 5 MiB。"));
    }
    let _memory = service.jobs.reserve_download(64 * 1024 * 1024, true)?;
    let dimensions = image::ImageReader::new(std::io::Cursor::new(bytes))
        .with_guessed_format()
        .map_err(|_| invalid("图片格式无效。"))?
        .into_dimensions()
        .map_err(|_| invalid("图片尺寸无效。"))?;
    if u64::from(dimensions.0) * u64::from(dimensions.1) > 8_000_000 {
        return Err(invalid("笔记图片超过 800 万像素，请缩小后上传。"));
    }
    let media = media::image_type(bytes, MAX_BYTES)?;
    let extension = std::path::Path::new(&name)
        .extension()
        .and_then(|v| v.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    if (media == "image/png" && extension != "png")
        || (media == "image/jpeg" && !matches!(extension.as_str(), "jpg" | "jpeg"))
    {
        return Err(invalid("图片文件扩展名与实际格式不一致，请重命名后上传。"));
    }
    let image = PreparedImage {
        object: service.store.files.prepare(bytes)?,
        name,
        media,
    };
    write_with_image(
        &service.store,
        actor,
        UPLOAD_PERSONAL_IMAGE,
        &body,
        Some(&image),
    )
}
pub(in crate::engine) fn download_info(
    store: &Store,
    actor: &Actor,
    parameters: &[(&str, String)],
) -> Result<export_doc_storage::FileInfo> {
    let id = records::id(parameters)?;
    let hash = digest(request_values::find(parameters, "digest").unwrap_or(""))?;
    store.read_for(actor, DOWNLOAD_PERSONAL_IMAGE, &[], |tx, actor| {
        let note = tx
            .get(KIND, id)?
            .filter(|r| r["ownerUserId"] == actor.id && r["itemType"] == "note")
            .ok_or_else(|| error(404, "找不到本人的这篇笔记。"))?;
        if !references(&note)
            .map_err(|_| unavailable("笔记的图片引用损坏，请核对存储完整性。"))?
            .contains(hash)
        {
            return Err(error(404, "本笔记没有这张图片，请重新打开笔记核对。"));
        }
        let file = tx
            .file_info(id, &format!("{PREFIX}{hash}"))?
            .ok_or_else(|| {
                unavailable("笔记引用的图片元数据缺失，请联系管理员核对存储或恢复完整备份。")
            })?;
        if file.object.digest != hash {
            return Err(unavailable(
                "图片校验摘要与笔记引用不一致，请核对存储完整性。",
            ));
        }
        if file.object.size == 0
            || file.object.size > MAX_BYTES as u64
            || !matches!(file.media_type.as_str(), "image/png" | "image/jpeg")
        {
            return Err(unavailable("笔记图片元数据或容量异常，请核对存储完整性。"));
        }
        Ok(file)
    })
}
