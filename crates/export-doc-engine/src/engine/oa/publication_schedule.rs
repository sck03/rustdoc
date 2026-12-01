//! Activation is a cancellable CAS transition; immutable versions survive failure.
use super::*;
use export_doc_contracts::timestamp::format_utc;
pub(super) fn tick(service: &NativeService, now: jiff::Timestamp) -> Result<()> {
    let entries = service
        .store
        .read(|tx| Ok(tx.workflow_activation_due(&format_utc(now))?))?;
    for entry in entries {
        crate::operation::check()?;
        let id = text(&entry, "id")
            .parse::<i64>()
            .map_err(|_| super::super::error::unavailable("发布调度编号损坏。"))?;
        let expected = entry["versionNumber"]
            .as_i64()
            .ok_or_else(|| super::super::error::unavailable("发布调度版本损坏。"))?;
        let result = service.store.transaction(|tx| {
            let current = tx.workflow_activation_get(&text(&entry, "companyCode"), id)?;
            if current
                .as_ref()
                .is_none_or(|e| e["versionNumber"] != expected || e["state"] != "Pending")
            {
                return Ok(());
            }
            let actor = super::super::units::resolve(
                tx,
                records::positive(&entry, "actorId", "发布身份")?,
                service.store.edition,
                &text(&entry, "contextId"),
            )?;
            super::definitions::activate_scheduled(tx, &actor, &entry)?;
            if !tx.workflow_activation_state(id, expected, "Applied", &Value::Null)? {
                return Err(conflict("发布调度已被其他操作处理。"));
            }
            Ok(())
        });
        if let Err(cause) = result {
            if matches!(cause.status, Some(400 | 401 | 403 | 404 | 409)) {
                service.store.transaction(|tx| {
                    tx.workflow_activation_state(
                        id,
                        expected,
                        "Blocked",
                        &cause.public_body(&format!("activation:{id}")),
                    )?;
                    Ok(())
                })?;
            } else {
                return Err(cause);
            }
        }
    }
    Ok(())
}
