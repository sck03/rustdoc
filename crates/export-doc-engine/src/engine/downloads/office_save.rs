//! Desktop file saving uses the same authorized download and atomic publication.
use super::*;
use serde_json::{Value, json};
use std::{io::Cursor, path::PathBuf};

#[derive(PartialEq)]
enum Access {
    Attachment(export_doc_storage::FileInfo),
    Document(Value),
}

impl NativeService {
    pub fn save_office_file(&self, body: &Value, token: &str) -> Result<Value> {
        let _maintenance = super::super::maintenance::acquire_read(&self.maintenance)?;
        use crate::generated_api::SAVE_OFFICE_FILE_TO_PATH;
        let actor = self.sessions.actor(&self.store, token)?;
        self.authorize_operation(&actor, SAVE_OFFICE_FILE_TO_PATH, &[])?;
        if self.provider()? != "SQLite" {
            return Err(unsupported("办公材料保存仅支持本机桌面。"));
        }
        let source = &body["source"];
        let parameters = ["id", "submissionId", "attachmentId"]
            .into_iter()
            .filter_map(|key| source[key].as_i64().map(|value| (key, value.to_string())))
            .collect::<Vec<_>>();
        let operation_id = source["operationId"].as_str().unwrap_or("");
        let operation = self.authorize_office_download(operation_id, &parameters, token)?;
        let capture = || {
            if super::super::oa::metadata(operation)
                .is_some_and(|meta| meta["action"] == "download")
            {
                self.capture_file_download(operation, &parameters, token)
                    .map(Access::Attachment)
            } else {
                self.with_download_access(operation, token, |actor| {
                    super::super::oa::authorize_document_download(
                        self,
                        actor,
                        operation,
                        &parameters,
                    )
                })
                .map(Access::Document)
            }
        };
        let access = capture()?;
        let mut download = self.prepare_file_download(operation, &parameters, token)?;
        let name = match &download {
            backup_io::Download::File { file_name, .. } => file_name,
            backup_io::Download::Memory { output, .. } => &output.file_name,
        };
        let destination = PathBuf::from(body["destinationPath"].as_str().unwrap_or(""));
        crate::paths::ensure_safe_absolute(&destination).map_err(super::super::error::invalid)?;
        let extension = |path: &std::path::Path| {
            path.extension()
                .map(|s| s.to_string_lossy().to_ascii_lowercase())
        };
        if extension(&destination) != extension(std::path::Path::new(name)) {
            return Err(super::super::error::invalid("请保留原文件扩展名。"));
        }
        let mut copied = Ok(());
        let mut checked = Ok(());
        let published = crate::paths::atomic_write_checked(
            &destination,
            |output| {
                copied = (|| -> Result<()> {
                    match &mut download {
                        backup_io::Download::File { file, size, .. } => {
                            let copied = backup_io::copy_chunks(file, output, *size, |_| {})?;
                            if copied != *size {
                                return Err(super::super::error::unavailable(
                                    "办公材料读取不完整，保存已取消。请重新下载。",
                                ));
                            }
                        }
                        backup_io::Download::Memory { output: memory, .. } => {
                            backup_io::copy_chunks(
                                &mut Cursor::new(&memory.content),
                                output,
                                memory.content.len() as u64,
                                |_| {},
                            )?;
                        }
                    }
                    Ok(())
                })();
                copied
                    .as_ref()
                    .map_err(|error| error.message.clone())
                    .copied()
            },
            || {
                checked = capture().and_then(|current| {
                    if current != access {
                        return Err(super::super::error::concurrency(
                            "材料权限或内容已变化，保存已取消。",
                        ));
                    }
                    crate::operation::check()
                });
                checked
                    .as_ref()
                    .map_err(|error| error.message.clone())
                    .copied()
            },
        );
        copied?;
        checked?;
        published.map_err(super::super::error::unavailable)?;
        Ok(json!({"success":true,"message":"文件已保存。"}))
    }
}
