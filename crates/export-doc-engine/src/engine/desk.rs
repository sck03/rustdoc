//! Private records bypass the generic audit body. Only command summaries leave the private store.
use super::{error::concurrency, store::Connection, *};
use export_doc_storage::{DeskQuery, DeskView, RecordWrite};
pub(super) fn project(name: &str, v: Value) -> Value {
    contracts::project(contracts::schema(name), v)
}
pub(super) fn result(id: i64, version: i64) -> Value {
    json!({"id":id,"versionNumber":version})
}
pub(super) fn number(v: &Value, k: &str) -> Result<i64> {
    v[k].as_i64()
        .filter(|n| *n >= 0)
        .ok_or_else(|| invalid(format!("{k} 须为非负整数。")))
}
pub(super) fn save(
    tx: &Connection,
    kind: &str,
    key: Option<&str>,
    owner: i64,
    id: i64,
    version: i64,
    mut row: Value,
) -> Result<Value> {
    let next = version
        .checked_add(1)
        .ok_or_else(|| invalid("版本号超出范围。"))?;
    row["ownerUserId"] = json!(owner);
    row["versionNumber"] = json!(next);
    row["id"] = json!(id);
    let write = RecordWrite {
        kind,
        identity: key,
        body: &row,
    };
    let id = if id == 0 && version == 0 {
        let id = tx.insert(&write)?;
        row["id"] = json!(id);
        tx.set_body(id, &row)?;
        id
    } else if id > 0 && version > 0 && tx.update(id, version, &write)? {
        id
    } else {
        return Err(concurrency("该条记录已变更，请刷新后重新核对。"));
    };
    Ok(result(id, next))
}
pub(super) fn upsert(
    tx: &Connection,
    kind: &str,
    key: &str,
    owner: i64,
    version: i64,
    row: Value,
) -> Result<Value> {
    let current = tx.find_identity(kind, key)?;
    let id = if let Some(ref previous) = current {
        store::check_version(previous, version)?;
        number(previous, "id")?
    } else {
        0
    };
    save(tx, kind, Some(key), owner, id, version, row)
}
pub(super) fn page(
    tx: &Connection,
    actor: &Actor,
    q: &[(&str, String)],
    view: DeskView<'_>,
    schema: &str,
) -> Result<Value> {
    let (number, size) = request_values::paging(q)?;
    let id = request_values::find(q, "id")
        .map(|s| {
            s.parse::<i64>()
                .ok()
                .filter(|id| *id > 0)
                .ok_or_else(|| invalid("查询编号须为正整数。"))
        })
        .transpose()?;
    let request = DeskQuery {
        owner: actor.id,
        id,
        keyword: request_values::find(q, "keyword").unwrap_or("").trim(),
        offset: (number - 1) * size,
        limit: size,
        view,
    };
    let (total, rows) = if schema == "PersonalItem"
        && id.is_none()
        && request_values::find(q, "summary") == Some("true")
    {
        tx.desk_summary_page(&request)?
    } else {
        tx.desk_page(&request)?
    };
    let items = rows
        .into_iter()
        .map(|mut row| {
            if schema == "InformationArticle" && row["article"].is_null() {
                row["versionNumber"] = json!(0);
            }
            project(schema, row)
        })
        .collect::<Vec<_>>();
    Ok(json!({"items":items,"pageNumber":number,"pageSize":size,"totalCount":total}))
}
