//! Authenticated task and backup downloads, including the maintenance read lock.
use super::{
    NativeService, backup_io,
    error::{Result, unsupported},
    team_backup,
};
use crate::generated_api::{
    DOWNLOAD_INFORMATION_FEED, DOWNLOAD_JOB_RESULT, DOWNLOAD_PERSONAL_IMAGE,
    DOWNLOAD_POSTGRE_SQL_PHYSICAL_BACKUP_WITH_TICKET, DOWNLOAD_REPORT_TEMPLATE_FILE,
    DOWNLOAD_REPORT_TEMPLATE_PACKAGE, DOWNLOAD_REPORT_TEMPLATE_V3_IMAGE_RESOURCE,
    DOWNLOAD_RETAINED_FILE, DOWNLOAD_SUPPORT_PACKAGE, Operation,
};
mod generated;
mod office_save;
mod office_source;

fn is_stored_file(operation: Operation) -> bool {
    use crate::generated_api::{DOWNLOAD_BUSINESS_ATTACHMENT, DOWNLOAD_PERSONNEL_ATTACHMENT};
    [
        DOWNLOAD_BUSINESS_ATTACHMENT,
        DOWNLOAD_PERSONNEL_ATTACHMENT,
        DOWNLOAD_RETAINED_FILE,
        DOWNLOAD_PERSONAL_IMAGE,
    ]
    .contains(&operation)
        || super::oa::metadata(operation).is_some_and(|m| m["action"] == "download")
        || super::communication::is_download(operation)
}

#[cfg(test)]
#[path = "downloads/tests/buffered.rs"]
mod tests;

impl NativeService {
    pub fn authorize_office_download(
        &self,
        source: &serde_json::Value,
        token: &str,
    ) -> Result<(Operation, Vec<(&'static str, String)>)> {
        let (operation, parameters) = office_source::parse(source)?;
        if is_stored_file(operation) {
            self.authorize_file_download(operation, &parameters, token)?;
        } else {
            self.with_download_access(operation, token, |actor| {
                super::oa::authorize_document_download(self, actor, operation, &parameters)
            })?;
        }
        Ok((operation, parameters))
    }
    fn with_download_access<T>(
        &self,
        operation: Operation,
        token: &str,
        work: impl FnOnce(&super::store::Actor) -> Result<T>,
    ) -> Result<T> {
        let _access = crate::engine::maintenance::acquire_read(&self.maintenance)?;
        let actor = self.sessions.actor(&self.store, token)?;
        self.authorize_operation(&actor, operation, &[])?;
        work(&actor)
    }
    fn capture_file_download(
        &self,
        operation: Operation,
        parameters: &[(&str, String)],
        token: &str,
    ) -> Result<export_doc_storage::FileInfo> {
        use crate::generated_api::{DOWNLOAD_BUSINESS_ATTACHMENT, DOWNLOAD_PERSONNEL_ATTACHMENT};
        self.with_download_access(operation, token, |actor| match operation {
            DOWNLOAD_PERSONAL_IMAGE => {
                super::personal::images::download_info(&self.store, actor, parameters)
            }
            DOWNLOAD_RETAINED_FILE => {
                super::file_store::retention::download_info(&self.store, actor, parameters)
            }
            DOWNLOAD_BUSINESS_ATTACHMENT => {
                let id = super::records::id(parameters)?;
                let revision = super::request_values::find(parameters, "revision")
                    .and_then(|v| v.parse::<i64>().ok())
                    .filter(|revision| *revision > 0)
                    .ok_or_else(|| super::error::invalid("缺少有效资料版本号。"))?;
                super::attachments::download_info(&self.store, actor, operation, id, revision)
            }
            DOWNLOAD_PERSONNEL_ATTACHMENT => {
                super::personnel_files::download_info(&self.store, actor, parameters)
            }
            _ => super::record_documents::download_info(self, actor, operation, parameters),
        })
    }
    pub fn authorize_file_download(
        &self,
        operation: Operation,
        parameters: &[(&str, String)],
        token: &str,
    ) -> Result<()> {
        self.capture_file_download(operation, parameters, token)
            .map(|_| ())
    }
    pub fn prepare_file_download(
        &self,
        operation: Operation,
        parameters: &[(&str, String)],
        token: &str,
    ) -> Result<backup_io::Download> {
        // Keep metadata capture and opening the immutable object in the same archive generation.
        let _archive_read = self
            .store
            .files
            .archive_access
            .read(std::time::Duration::from_secs(30))?;
        if is_stored_file(operation) {
            let capture = || self.capture_file_download(operation, parameters, token);
            let info = capture()?;
            let download = self.store.files.download(&info)?;
            if capture()? != info {
                return Err(super::error::conflict("文件已变化，请重新下载。"));
            }
            return Ok(download);
        }
        if super::oa::metadata(operation).is_some_and(|m| {
            matches!(
                m["action"].as_str(),
                Some("document-download" | "bundle-download")
            )
        }) {
            return self.with_download_access(operation, token, |actor| {
                super::oa::prepare_download(self, actor, operation, parameters)
            });
        }
        self.with_download_access(operation, token, |actor| {
            // Admit the peak working set before reading or compressing. Retain
            // the Vec's allocated capacity until the HTTP response is dropped.
            let working_mib = match operation {
                DOWNLOAD_INFORMATION_FEED => 2,
                #[cfg(feature = "excel")]
                crate::generated_api::EXPORT_HS_CODE_KNOWLEDGE => 128,
                DOWNLOAD_REPORT_TEMPLATE_PACKAGE => 128,
                DOWNLOAD_REPORT_TEMPLATE_FILE => 20,
                DOWNLOAD_REPORT_TEMPLATE_V3_IMAGE_RESOURCE => 64,
                DOWNLOAD_SUPPORT_PACKAGE => 32,
                _ => return Err(unsupported("此操作不是文件下载。")),
            };
            let mut reservation = self
                .jobs
                .reserve_download(working_mib * 1024 * 1024, true)?;
            let output = match operation {
                DOWNLOAD_INFORMATION_FEED => super::information::feed(self, actor)?,
                #[cfg(feature = "excel")]
                crate::generated_api::EXPORT_HS_CODE_KNOWLEDGE => super::tasks::FileOutput {
                    file_name: "HS知识库.zip".into(),
                    media_type: "application/vnd.exportdocmanager.hs-knowledge+zip".into(),
                    content: super::hs_package::export(self, actor, parameters)?,
                },
                DOWNLOAD_REPORT_TEMPLATE_FILE | DOWNLOAD_REPORT_TEMPLATE_PACKAGE => {
                    super::report_template_files::download(self, actor, operation, parameters)?
                }
                DOWNLOAD_REPORT_TEMPLATE_V3_IMAGE_RESOURCE => {
                    super::report_assets::download(self, actor, parameters)?
                }
                _ => super::diagnostics::download(self, actor)?,
            };
            if output.content.capacity() > working_mib * 1024 * 1024 {
                return Err(super::error::unavailable("下载结果超过预留容量。"));
            }
            reservation.shrink_to(output.content.capacity());
            Ok(backup_io::Download::Memory {
                output,
                reservation,
            })
        })
    }
    pub fn prepare_job_download(&self, job_id: &str, token: &str) -> Result<backup_io::Download> {
        let (pending, snapshot) =
            self.with_download_access(DOWNLOAD_JOB_RESULT, token, |actor| {
                self.jobs.capture_download(actor, job_id)
            })?;
        let download = pending.verify()?;
        self.with_download_access(DOWNLOAD_JOB_RESULT, token, |actor| {
            self.jobs
                .authorize_download(actor, job_id, Some(&snapshot))?;
            Ok(download)
        })
    }
    pub fn authorize_job_download(&self, job_id: &str, token: &str) -> Result<()> {
        let actor = self.sessions.actor(&self.store, token)?;
        self.authorize_operation(&actor, DOWNLOAD_JOB_RESULT, &[])?;
        self.jobs.authorize_download(&actor, job_id, None)
    }
    pub fn prepare_backup_download(
        &self,
        operation: Operation,
        parameters: &[(&str, String)],
        token: &str,
    ) -> Result<backup_io::Download> {
        self.with_download_access(operation, token, |_actor| match operation {
            DOWNLOAD_POSTGRE_SQL_PHYSICAL_BACKUP_WITH_TICKET => {
                team_backup::postgres::prepare_download(self, parameters)
            }
            _ => Err(unsupported("此操作不是备份下载。")),
        })
    }
}
