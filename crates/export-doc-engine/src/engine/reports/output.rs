//! Naming and delivery context captured with the report's business snapshot.
use super::super::{settings, store::Connection};
use super::*;

pub(in crate::engine) struct OutputContext {
    pub invoice_no: String,
    pub customer_name: String,
    #[cfg(feature = "mail")]
    pub recipient: String,
    pub date: String,
    file_pattern: String,
    folder_pattern: String,
}

impl OutputContext {
    pub(super) fn capture(tx: &Connection, source: &Value, party: &Value) -> Result<Self> {
        let settings = settings::current_in(tx)?;
        let customer_name = text(source, "customerNameEN");
        Ok(Self {
            invoice_no: text(source, "invoiceNo"),
            customer_name: if customer_name.is_empty() {
                text(party, "customerNameEN")
            } else {
                customer_name
            },
            #[cfg(feature = "mail")]
            recipient: text(party, "email"),
            date: tx
                .clock
                .now()
                .map_err(unavailable)?
                .today
                .strftime("%Y%m%d")
                .to_string(),
            file_pattern: text(&settings["batchExport"], "outputFileNamePattern"),
            folder_pattern: text(&settings["batchExport"], "outputFolderPattern"),
        })
    }

    fn expand(&self, pattern: &str, document: &str) -> String {
        export_doc_domain::document_output::expand(
            pattern,
            &[
                ("InvoiceNo", &self.invoice_no),
                ("Customer", &self.customer_name),
                ("DocType", document),
                ("Date", &self.date),
            ],
        )
    }

    pub(in crate::engine) fn file_name(&self, document: &str, index: usize) -> String {
        let pattern = if self.file_pattern.trim().is_empty() {
            "{InvoiceNo}_{DocType}"
        } else {
            self.file_pattern.trim()
        };
        // The prefix preserves selection order and keeps duplicate template names distinct.
        paths::suggested_pdf_name(&format!(
            "{:02}-{}",
            index + 1,
            self.expand(pattern, document)
        ))
    }

    pub(in crate::engine) fn folder_name(&self) -> String {
        let pattern = if self.folder_pattern.trim().is_empty() {
            "{InvoiceNo}_Docs_{Date}"
        } else {
            self.folder_pattern.trim()
        };
        let mut name = paths::suggested_file_name(&self.expand(pattern, "Docs"), "");
        // Reserve space for a unique directory suffix or archive extension.
        while name.len() > 240 {
            name.pop();
        }
        name.trim_end_matches(['.', ' ']).to_owned()
    }
}

pub(in crate::engine) fn check_version(current: &str, expected: &str) -> Result<()> {
    check_source_version(
        current,
        expected,
        "发票在邮件提交后已修改，本次未发送；请刷新发票并核对客户、收件人及单据后重新提交。",
    )
}

pub(super) fn check_source_version(current: &str, expected: &str, changed: &str) -> Result<()> {
    if expected.trim().is_empty() {
        return Err(invalid("缺少单据版本，请刷新已保存单据后重新提交。"));
    }
    if current != expected {
        return Err(conflict(changed));
    }
    Ok(())
}
