//! Invoice mail uses the same business snapshot as its attachments.
use super::*;

pub(super) fn send(
    service: &NativeService,
    actor: &Actor,
    parameters: &[(&str, String)],
    body: &Value,
) -> Result<Value> {
    let invoice_id = super::super::records::id(parameters)?;
    let items = super::super::document_packages::items(body)?;
    let invoice = service.store.get("invoices", invoice_id)?;
    if !auth::visible(actor, "document.invoice-output", "send-email", &invoice) {
        return Err(error(403, "单据不在当前账号的邮件输出范围内。"));
    }
    let expected_version = text(body, "rowVersion");
    super::super::reports::output::check_version(&text(&invoice, "rowVersion"), &expected_version)?;
    super::super::document_packages::validate_email_count(
        items.len(),
        body["includeMergedPdf"] == true,
    )?;
    let to = text(body, "toAddress").trim().to_owned();
    if !to.is_empty() {
        recipient::mailbox(&to).map_err(invalid)?;
    }
    let subject = text(body, "subject").trim().to_owned();
    let body_text = text(body, "body");
    let merged = body["includeMergedPdf"] == true;
    let task_actor = actor.clone();
    let idempotency = delivery_key(parameters)?;
    let mut retry_parameters: Vec<_> = parameters
        .iter()
        .filter(|(key, _)| !key.eq_ignore_ascii_case("Idempotency-Key"))
        .cloned()
        .collect();
    retry_parameters.push(("Idempotency-Key", idempotency.clone()));
    let store = service.store.clone();
    let paths = service.paths.clone();
    let fonts = service.report_fonts.clone();
    let protector = service.protector.clone();
    let (email_check, _) = config(&service.store, &service.protector)?;
    if text(&email_check, "smtpHost").trim().is_empty()
        || text(&email_check, "fromAddress").trim().is_empty()
            && text(&email_check, "userName").trim().is_empty()
    {
        return Err(invalid(
            "邮件服务尚未配置，请先在设置中填写 SMTP 服务器和发件人。",
        ));
    }
    service.jobs.start_replayable(
        actor,
        START_INVOICE_DOCUMENT_EMAIL_JOB,
        "ReportDocumentEmail",
        "发票单据邮件发送",
        Some(
            Replay::new(START_INVOICE_DOCUMENT_EMAIL_JOB, &retry_parameters, body)
                .with_sensitive_fields(&["body"])?,
        ),
        move |cancelled| {
            let actor = auth::refresh_actor(&store, &task_actor)?;
            auth::authorize_operation(&actor, START_INVOICE_DOCUMENT_EMAIL_JOB, &[])?;
            let invoice = store.get("invoices", invoice_id)?;
            if !auth::visible(&actor, "document.invoice-output", "send-email", &invoice) {
                return Err(error(403, "生成期间单据邮件权限发生变化。"));
            }
            let package = super::super::document_packages::files(
                &store,
                &paths,
                &fonts,
                &actor,
                invoice_id,
                &items,
                merged,
                "send-email",
                Some(&expected_version),
                cancelled,
            )?;
            let context = package.context;
            let invoice_no = &context.invoice_no;
            let customer_name = &context.customer_name;
            let date_text = &context.date;
            let attachments: Vec<attachment::Attachment> = package
                .files
                .into_iter()
                .map(|(name, bytes)| attachment::Attachment {
                    name,
                    mime: "application/pdf",
                    bytes,
                })
                .collect();
            let (email, config) = config(&store, &protector)?;
            let subject = if subject.is_empty() {
                let template = text(&email, "documentEmailSubjectTemplate");
                apply_template(
                    if template.trim().is_empty() {
                        DEFAULT_DOCUMENT_EMAIL_SUBJECT
                    } else {
                        template.as_str()
                    },
                    invoice_no,
                    customer_name,
                    date_text,
                )
            } else {
                subject.clone()
            };
            let body_text = if body_text.trim().is_empty() {
                let template = text(&email, "documentEmailBodyTemplate");
                apply_template(
                    if template.trim().is_empty() {
                        DEFAULT_DOCUMENT_EMAIL_BODY
                    } else {
                        template.as_str()
                    },
                    invoice_no,
                    customer_name,
                    date_text,
                )
            } else {
                body_text.clone()
            };
            let body_html = export_doc_mail::content::from_plain_text(&body_text);
            let recipient = if to.is_empty() {
                if context.recipient.trim().is_empty() {
                    return Err(invalid("收件人地址不能为空，且当前发票客户档案没有邮箱。"));
                }
                context.recipient.clone()
            } else {
                to.clone()
            };
            let mailbox = recipient::mailbox(&recipient).map_err(invalid)?;
            if !recipient::allowed(
                &mailbox,
                &text(&email, "recipientAllowList"),
                &text(&email, "recipientBlockList"),
            )
            .map_err(invalid)?
            {
                return Err(error(403, "收件人被邮件外发规则禁止。"));
            }
            let recipient = mailbox.email.to_string();
            let delivered = deliver(
                &store,
                &actor,
                &recipient,
                &subject,
                &body_html,
                attachments,
                "ReportDocumentEmail",
                &config,
                &[("Idempotency-Key", idempotency)],
                Some((invoice_id, &expected_version)),
            )?;
            let count = delivered["attachmentCount"].as_u64().unwrap_or_default();
            Ok(TaskOutput {
                committed: true,
                file: None,
                destination: None,
                detail: format!(
                    "单据邮件已发送至 {}，共 {} 个附件。",
                    delivered["toAddress"].as_str().unwrap_or(&recipient),
                    count
                ),
                directory: None,
                managed_file: None,
                publication: None,
                archive: None,
            })
        },
    )
}
