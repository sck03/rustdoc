//! Reviewed streaming attachment identifiers and plain-text document mail.
use serde_json::{Value, json};

pub fn apply(baseline: &mut Value) {
    let schemas = &mut baseline["components"]["schemas"];
    let attachment = &mut schemas["OfficeDownloadTicketRequest"]["properties"]["attachmentId"];
    assert_eq!(
        *attachment,
        json!({"type":"integer","format":"int64","minimum":1})
    );
    *attachment = json!({"oneOf":[{"type":"integer","format":"int64","minimum":1},{"type":"string","pattern":"^[a-fA-F0-9]{64}$","minLength":64,"maxLength":64}]});
    schemas["ApiInvoiceDocumentEmailRequest"]["properties"]["body"]["description"] = json!(
        "纯文本正文，保留换行；HTML 标记与实体按原文显示。空白时使用设置中的单据邮件正文模板。"
    );
    schemas["EmailConfig"]["properties"]["documentEmailBodyTemplate"]["description"] = json!(
        "从发票页发送单据附件时的默认纯文本正文，保留换行，支持占位符：{InvoiceNo} {Customer} {Date}"
    );
}
