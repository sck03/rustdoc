//! A private read snapshot supplies the landing page without loading business directories.
use super::*;
pub(in crate::engine) fn overview(store: &Store, actor: &Actor) -> Result<Value> {
    store.read_for(actor, GET_PERSONAL_OVERVIEW, &[], |tx, actor| {
        let now = tx.clock.now().map_err(unavailable)?;
        let today = now.today.to_string();
        let until = now
            .today
            .tomorrow()
            .map_err(|_| invalid("日期超出范围。"))?
            .to_string();
        let mut result =
            tx.personal_overview(actor.id, &today, &until, &format!("{:.9}", now.utc_now))?;
        let (_, rows) = tx.desk_summary_page(&export_doc_storage::DeskQuery {
            owner: actor.id,
            id: None,
            keyword: "",
            offset: 0,
            limit: 3,
            view: DeskView::Personal {
                kind: "note",
                completed: Some(false),
                from: "",
                until: "",
                list: "",
                unfiled: false,
                origin: "",
                alarm: "",
                undated: false,
                overdue: None,
            },
        })?;
        result["businessDate"] = json!(today);
        result["recentNotes"] = json!(
            rows.into_iter()
                .map(|row| project("PersonalSummary", row))
                .collect::<Vec<_>>()
        );
        Ok(result)
    })
}
