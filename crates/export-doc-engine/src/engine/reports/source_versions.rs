//! Bind queued output to the saved records selected by the caller.
use super::*;
use crate::engine::tasks::PublicationCheck;

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct SourceVersion {
    pub id: i64,
    pub row_version: String,
}

pub(super) fn parse(body: &Value, ids: Option<i64>) -> Result<Vec<SourceVersion>> {
    let values = ids.map_or_else(
        || body["sources"].clone(),
        |id| json!([{"id":id,"rowVersion":body["rowVersion"]}]),
    );
    let sources: Vec<SourceVersion> = serde_json::from_value(values)
        .map_err(|_| invalid("缺少单据版本，请刷新已保存的单据后重新导出。"))?;
    let mut seen = std::collections::HashSet::new();
    if sources.is_empty()
        || sources.len() > export_doc_domain::report_batches::MAX_INVOICES
        || sources.iter().any(|s| {
            s.id <= 0
                || s.row_version.trim().is_empty()
                || s.row_version.len() > 128
                || !seen.insert(s.id)
        })
    {
        return Err(invalid(
            "请选择 1–200 张不同的已保存单据，并提供各自的当前版本。",
        ));
    }
    Ok(sources)
}

impl SourceVersion {
    pub(super) fn check(&self, source: &Value) -> Result<()> {
        super::output::check_source_version(
            &text(source, "rowVersion"),
            &self.row_version,
            &format!(
                "单据 {} 已修改，本次未发布输出；请刷新并核对单据后重新导出。",
                self.id
            ),
        )
    }
}

pub(super) fn publication_check(
    access: PublicationCheck,
    sources: Vec<SourceVersion>,
    payment: bool,
) -> PublicationCheck {
    PublicationCheck::new(move |tx, actor| {
        access.validate(tx, actor)?;
        for source in &sources {
            source.check(&subject_in(
                tx,
                actor,
                if payment { "payments" } else { "invoices" },
                source.id,
                "export-pdf",
            )?)?;
        }
        Ok(())
    })
}
