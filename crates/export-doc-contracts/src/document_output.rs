//! Output budgets shared by native adapters and projected into OpenAPI/React.
pub const MAX_EMAIL_ATTACHMENTS: usize = 10;
pub const MAX_EMAIL_ATTACHMENT_BYTES: usize = 10 * 1024 * 1024;
pub const MAX_EMAIL_TOTAL_BYTES: usize = 18 * 1024 * 1024;

pub fn policy() -> serde_json::Value {
    serde_json::json!({
        "maxTemplates": crate::report_batches::MAX_TEMPLATES,
        "maxEmailAttachments": MAX_EMAIL_ATTACHMENTS,
        "maxEmailAttachmentBytes": MAX_EMAIL_ATTACHMENT_BYTES,
        "maxEmailTotalBytes": MAX_EMAIL_TOTAL_BYTES,
    })
}
