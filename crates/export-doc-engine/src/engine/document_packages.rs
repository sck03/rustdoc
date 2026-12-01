//! A set of invoice reports shares rendering, permissions and durable file jobs.
use super::{
    NativeService, auth,
    error::{Result, error, invalid, unavailable},
    records::{id, text},
    reports,
    store::{Actor, Store},
    tasks::{DirectoryOutput, FileOutput, TaskOutput, retry::Replay},
};
use crate::{generated_api::*, paths};
use export_doc_contracts::{document_output, report_batches};
use serde_json::{Value, json};
use std::{path::PathBuf, sync::atomic::AtomicBool};
pub const OPERATIONS: &[Operation] = &[
    PREVIEW_INVOICE_DOCUMENT_PACKAGE_HTML,
    START_INVOICE_DOCUMENT_PACKAGE_DOWNLOAD_JOB,
    START_INVOICE_DOCUMENT_PACKAGE_SAVE_TO_PATH_JOB,
];
const POLICY: &str = "单据组合复用原生报表排版，文件任务保存在业务库，最终输出写入用户选择的位置。";
pub(crate) fn items(body: &Value) -> Result<Vec<Value>> {
    let items = body["items"]
        .as_array()
        .filter(|v| !v.is_empty() && v.len() <= report_batches::MAX_TEMPLATES)
        .ok_or_else(|| invalid("请选择 1–20 个单据模板。"))?;
    for item in items {
        if item["reportType"] != "ExportDocument"
            || text(item, "templatePath").is_empty()
            || text(item, "name").chars().count() > 160
        {
            return Err(invalid("组合单据须选择出口单据模板，名称不超过 160 字。"));
        }
    }
    Ok(items.clone())
}
pub(super) struct PackageOutput {
    pub files: Vec<(String, Vec<u8>)>,
    pub context: reports::output::OutputContext,
}

pub(super) fn validate_email_count(count: usize, merged: bool) -> Result<()> {
    let attachments = count + usize::from(merged);
    if attachments > document_output::MAX_EMAIL_ATTACHMENTS {
        return Err(invalid(format!(
            "邮件最多 {} 个附件，当前将生成 {attachments} 个（含合并 PDF）；请减少模板或取消合并 PDF。",
            document_output::MAX_EMAIL_ATTACHMENTS
        )));
    }
    Ok(())
}

#[allow(clippy::too_many_arguments)]
pub(super) fn files(
    store: &Store,
    paths: &crate::paths::RuntimePaths,
    fonts: &export_doc_report::Fonts,
    actor: &Actor,
    invoice: i64,
    items: &[Value],
    merged: bool,
    action: &str,
    expected_version: Option<&str>,
    cancelled: &AtomicBool,
) -> Result<PackageOutput> {
    let email = action == "send-email";
    if email {
        validate_email_count(items.len(), merged)?;
    }
    let _rendering = reports::resources::acquire_for_job()?;
    let (prepared, context) = reports::prepare_output_batch(
        store,
        paths,
        actor,
        invoice,
        items,
        action,
        expected_version,
    )?;
    let mut files = vec![];
    let mut combined = export_doc_report::Document { pages: vec![] };
    let mut budget = export_doc_report::DocumentBudget::default();
    let mut total = 0usize;
    let total_limit = if email {
        document_output::MAX_EMAIL_TOTAL_BYTES
    } else {
        report_batches::MAX_ARCHIVE_BYTES
    };
    for (index, prepared) in prepared.into_iter().enumerate() {
        crate::operation::check()?;
        let item = &items[index];
        let document = prepared.render(fonts, cancelled)?;
        let fallback = prepared.file_name(invoice);
        let name = text(item, "name");
        let label = if name.is_empty() { fallback } else { name };
        let name = context.file_name(label.trim_end_matches(".pdf"), index);
        if merged {
            budget.include(&document)?;
        }
        let bytes = export_doc_report::pdf_document(&document, fonts, cancelled)?;
        check_file_budget(&mut total, bytes.len(), total_limit, email)?;
        if merged {
            combined.pages.extend(document.pages);
        }
        files.push((name, bytes));
    }
    if merged {
        let bytes = export_doc_report::pdf_document(&combined, fonts, cancelled)?;
        check_file_budget(&mut total, bytes.len(), total_limit, email)?;
        files.push(("合并单据.pdf".into(), bytes));
    }
    Ok(PackageOutput { files, context })
}

fn check_file_budget(total: &mut usize, size: usize, limit: usize, email: bool) -> Result<()> {
    if email && size > document_output::MAX_EMAIL_ATTACHMENT_BYTES {
        return Err(invalid(
            "邮件单个附件超过 10 MiB，请减少单据内容或改用单据包下载。",
        ));
    }
    *total = total
        .checked_add(size)
        .filter(|n| *n <= limit)
        .ok_or_else(|| {
            invalid(format!(
                "单据输出总计超过 {} MiB（含合并 PDF），请减少模板。",
                limit / 1024 / 1024
            ))
        })?;
    Ok(())
}

pub fn handle(
    service: &NativeService,
    actor: &Actor,
    operation: Operation,
    parameters: &[(&str, String)],
    body: &Value,
) -> Result<Value> {
    let invoice = id(parameters)?;
    let items = items(body)?;
    let source = service.store.get("invoices", invoice)?;
    let action = if operation == PREVIEW_INVOICE_DOCUMENT_PACKAGE_HTML {
        "view"
    } else {
        "export-zip"
    };
    let permission = if action == "view" {
        "document.invoices"
    } else {
        "document.invoice-output"
    };
    if !auth::visible(actor, permission, action, &source) {
        return Err(error(403, "单据不在当前账号的输出范围内。"));
    }
    if operation == PREVIEW_INVOICE_DOCUMENT_PACKAGE_HTML {
        let _rendering = reports::resources::acquire()?;
        let mut output = vec![];
        let mut total = 0usize;
        let prepared = reports::prepare_batch(
            &service.store,
            &service.paths,
            actor,
            invoice,
            &items,
            false,
            "preview-html",
        )?;
        for (item, prepared) in items.into_iter().zip(prepared) {
            let document = prepared.render(
                &service.report_fonts,
                &crate::operation::cancellation_flag(),
            )?;
            let html = document.html_with_limit(
                &service.report_fonts,
                &crate::operation::cancellation_flag(),
                reports::resources::PREVIEW_BYTES - total,
            )?;
            total = total
                .checked_add(html.len())
                .filter(|n| *n <= reports::resources::PREVIEW_BYTES)
                .ok_or_else(|| invalid("组合预览超过 32 MiB。"))?;
            let mut item = item;
            item["html"] = json!(html);
            output.push(item);
        }
        return Ok(json!({"invoiceId":invoice,"items":output,"storagePolicy":POLICY}));
    }
    let local = operation == START_INVOICE_DOCUMENT_PACKAGE_SAVE_TO_PATH_JOB;
    if local && service.provider()? != "SQLite" {
        return Err(error(403, "网页或容器不能写客户端本机目录。"));
    }
    let zip = !local || body["createZip"] != false;
    let destination = if local {
        let selected = PathBuf::from(text(body, "destinationPath"));
        paths::ensure_safe_absolute(&selected).map_err(invalid)?;
        if zip {
            if !selected
                .file_name()
                .and_then(|n| n.to_str())
                .is_some_and(paths::valid_file_name)
                || !selected
                    .extension()
                    .is_some_and(|n| n.eq_ignore_ascii_case("zip"))
            {
                return Err(invalid("请选择有效的 ZIP 输出文件。"));
            }
            Some(selected)
        } else {
            if !selected.is_dir() {
                return Err(invalid("请选择存在的输出文件夹。"));
            }
            Some(selected)
        }
    } else {
        None
    };
    let store = service.store.clone();
    let paths = service.paths.clone();
    let fonts = service.report_fonts.clone();
    let task_actor = actor.clone();
    let merged = body["includeMergedPdf"] == true;
    service.jobs.start_replayable(
        actor,
        operation,
        "ReportDocumentPackage",
        if zip {
            "发票单据包 ZIP 导出"
        } else {
            "发票单据文件夹导出"
        },
        Some(Replay::new(operation, parameters, body)),
        move |cancelled| {
            let actor = auth::refresh_actor(&store, &task_actor)?;
            auth::authorize_operation(&actor, operation, &[])?;
            let package = files(
                &store,
                &paths,
                &fonts,
                &actor,
                invoice,
                &items,
                merged,
                "export-zip",
                None,
                cancelled,
            )?;
            let name = package.context.folder_name();
            let files = package.files;
            let actor = auth::refresh_actor(&store, &task_actor)?;
            auth::authorize_operation(&actor, operation, &[])?;
            if !auth::visible(
                &actor,
                "document.invoice-output",
                "export-zip",
                &store.get("invoices", invoice)?,
            ) {
                return Err(error(403, "生成期间单据输出权限发生变化。"));
            }
            if zip {
                let mut output = TaskOutput::file(
                    format!("{name}.zip"),
                    "application/zip",
                    export_doc_report::zip_documents(files)?,
                );
                output.destination = destination;
                Ok(output.check_on_publish(reports::publication_check(
                    &paths,
                    vec![invoice],
                    items.clone(),
                    false,
                    "export-zip",
                )?))
            } else {
                let parent = destination.ok_or_else(|| invalid("缺少输出文件夹。"))?;
                // A unique batch suffix avoids overwriting an earlier export.
                let path = parent.join(format!(
                    "{name}-{}",
                    &paths::nonce().map_err(unavailable)?[..8]
                ));
                Ok(TaskOutput {
                    committed: false,
                    managed_file: None,
                    file: None,
                    destination: None,
                    detail: format!("已导出 {} 份单据至 {}", files.len(), path.display()),
                    directory: Some(DirectoryOutput {
                        path,
                        files: files
                            .into_iter()
                            .map(|(file_name, content)| FileOutput {
                                file_name,
                                content,
                                media_type: "application/pdf".into(),
                            })
                            .collect(),
                    }),
                    publication: None,
                    archive: None,
                }
                .check_on_publish(reports::publication_check(
                    &paths,
                    vec![invoice],
                    items.clone(),
                    false,
                    "export-zip",
                )?))
            }
        },
    )
}
