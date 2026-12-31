//! Select from authoritative data, and evaluate projections only for the page.
use crate::{GenericQuery, QuerySql};

#[derive(Clone, Copy)]
pub(crate) enum Source {
    Records,
    Projected,
    Workflow,
    Communications,
    UniqueKeys { projected: bool },
}
impl Source {
    pub(crate) fn for_kind(kind: &str) -> Self {
        if crate::identity_runtime::supports(kind) || crate::workflow_runtime::projects_body(kind) {
            Self::Projected
        } else {
            Self::Records
        }
    }
    pub(crate) fn for_unique_keys(kind: &str) -> Self {
        Self::UniqueKeys {
            projected: matches!(Self::for_kind(kind), Self::Projected),
        }
    }
    fn table(self) -> &'static str {
        match self {
            Self::Records | Self::Communications => "records",
            Self::Projected => "record_rows",
            Self::Workflow => "workflow_record_filters",
            Self::UniqueKeys { projected: false } => "records",
            Self::UniqueKeys { projected: true } => "record_rows",
        }
    }
}
pub(crate) fn slice(sql: &QuerySql, projection: &str, offset: i64, limit: i64) -> String {
    let table = sql.source.table();
    let projected = if matches!(sql.source, Source::Workflow) {
        "workflow_list_records"
    } else {
        table
    };
    // A unique-key batch contains at most `limit` matches. Materialize it
    // before sorting so SQLite uses the key index instead of scanning by id.
    let candidate_order = if matches!(sql.source, Source::UniqueKeys { .. }) {
        String::new()
    } else {
        format!(" ORDER BY {}", sql.order)
    };
    format!(
        "WITH selected AS MATERIALIZED (SELECT r.id FROM {table} r WHERE {filter}{candidate_order} LIMIT {limit} OFFSET {offset}) SELECT {projection} FROM selected p JOIN {projected} r ON r.id=p.id ORDER BY {order}",
        filter = sql.filter,
        order = sql.order,
        limit = limit.clamp(1, 2000),
        offset = offset.max(0)
    )
}
pub(crate) fn page(sql: &QuerySql, projection: &str, offset: i64, limit: i64, pg: bool) -> String {
    let aggregate = if pg {
        "COALESCE((SELECT jsonb_agg(page.body::jsonb) FROM page),'[]'::jsonb)::text"
    } else {
        "(SELECT json_group_array(json(page.body)) FROM page)"
    };
    if matches!(sql.source, Source::Communications) {
        // Resolve the reader's visible communications once. Repeating the
        // workflow permission tree for count and page can exhaust SQL cursors.
        let visible = self::aggregate(sql, "r.id");
        return format!(
            "WITH visible AS MATERIALIZED ({visible}), page(body) AS (SELECT {projection} FROM records r JOIN visible v ON v.id=r.id ORDER BY {order} LIMIT {limit} OFFSET {offset}) SELECT (SELECT COUNT(*) FROM visible), {aggregate}",
            order = sql.order,
            limit = limit.clamp(1, 200),
            offset = offset.max(0)
        );
    }
    let selected = slice(sql, projection, offset, limit.clamp(1, 200));
    format!(
        "WITH page(body) AS ({selected}) SELECT (SELECT COUNT(*) FROM {table} r WHERE {filter}), {aggregate}",
        table = sql.source.table(),
        filter = sql.filter
    )
}
pub(crate) fn generic(query: &GenericQuery<'_>, pg: bool) -> crate::Result<(String, Vec<String>)> {
    let (sql, projection) = crate::generic_query::build(query, pg)?;
    Ok((
        page(&sql, &projection, query.offset, query.limit, pg),
        sql.values,
    ))
}
pub(crate) fn identity(pg: bool) -> String {
    let marker = if pg { "$" } else { "?" };
    let body = if pg { "body::text" } else { "body" };
    format!("SELECT {body} FROM record_rows WHERE kind={marker}1 AND identity={marker}2")
}
pub(crate) fn aggregate(sql: &QuerySql, projection: &str) -> String {
    format!(
        "SELECT {projection} FROM {} r WHERE {}",
        sql.source.table(),
        sql.filter
    )
}

pub(crate) fn count(
    db: &(impl crate::adapter::Adapter + ?Sized),
    sql: &QuerySql,
) -> crate::Result<i64> {
    db.query_json(&aggregate(sql, "CAST(COUNT(*) AS TEXT)"), &sql.values)?
        .as_i64()
        .ok_or_else(|| crate::Error::unavailable("记录计数无效。"))
}
