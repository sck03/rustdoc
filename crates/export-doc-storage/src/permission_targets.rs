//! Indexed, paged publication targets; never materialize the full identity directory.
use crate::{
    Adapter, Result,
    sql::{Statement, contains, field, object},
};
use serde_json::Value;

pub(crate) fn page(
    db: &(impl Adapter + ?Sized),
    scheme: i64,
    kind: &str,
    unit: Option<i64>,
    keyword: &str,
    offset: i64,
    limit: i64,
) -> Result<Value> {
    let mut s = Statement::new(db);
    let scheme = s.number(scheme);
    let principal = s.text(kind);
    let (table, identity_table, mode, label) = if kind == "Account" {
        (
            "users",
            "accounts",
            "i.role_code<>'Admin'",
            "i.full_name||' · '||i.username".to_owned(),
        )
    } else {
        (
            "unit-access",
            "unit_access_roles",
            "i.mode<>'Administration'",
            field("name", s.pg),
        )
    };
    let mut filter = format!("b.scheme_id={scheme} AND b.principal_kind={principal} AND {mode}");
    if let Some(unit) = unit {
        filter.push_str(&format!(
            " AND EXISTS(SELECT 1 FROM unit_access_roles u WHERE u.id=r.id AND u.unit_id={})",
            s.number(unit)
        ));
    }
    if !keyword.trim().is_empty() {
        let term = s.text(keyword.trim());
        filter.push_str(&format!(" AND {}", contains(&label, &term, s.pg)));
    }
    let source = format!(
        "permission_bindings b JOIN records r ON r.id=b.principal_id AND r.kind='{table}' JOIN {identity_table} i ON i.id=r.id WHERE {filter}"
    );
    let obj = object(s.pg);
    let limit = limit.clamp(1, 100);
    let offset = offset.max(0);
    let select = format!(
        "SELECT {obj}('kind',b.principal_kind,'id',CAST(r.id AS TEXT),'expectedVersion',r.version,'label',{label}) AS body FROM {source} ORDER BY r.id LIMIT {limit} OFFSET {offset}"
    );
    let array = if s.pg {
        format!("(SELECT COALESCE(jsonb_agg(body),'[]'::jsonb) FROM ({select}) page)")
    } else {
        format!("json((SELECT json_group_array(json(body)) FROM ({select}) page))")
    };
    let query = format!(
        "SELECT {obj}('items',{array},'totalCount',(SELECT COUNT(*) FROM {source}),'pageNumber',{},'pageSize',{limit}){}",
        offset / limit + 1,
        if s.pg { "::text" } else { "" }
    );
    s.query(db, query)
}
