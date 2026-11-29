//! Handover counts and a bounded detail sample, shared by both adapters.
use crate::{Error, QuerySql, Result, adapter::Adapter, query_source::Source, sql};
use serde_json::Value;

pub struct PersonnelResourceClearance<'a> {
    pub kind: &'a str,
    pub company: &'a str,
    pub employee: Option<i64>,
    pub account: Option<i64>,
    pub open_states: &'a [&'a str],
}

pub(crate) fn query(
    db: &(impl Adapter + ?Sized),
    q: &PersonnelResourceClearance<'_>,
) -> Result<(i64, Vec<Value>)> {
    if !matches!(q.kind, "bookings" | "supply-requests") {
        return Err(Error::unavailable("未知人员交接资源类型。"));
    }
    let pg = db.provider() == "PostgreSQL";
    let mut values = vec![];
    let kind = sql::bind(&mut values, q.kind, pg);
    let company = sql::bind(&mut values, q.company, pg);
    let mut principals = vec![];
    for (field, id) in [("employeeId", q.employee), ("ownerUserId", q.account)] {
        if let Some(id) = id {
            let id = sql::bind(&mut values, id, pg);
            principals.push(format!(
                "CAST({} AS BIGINT)=CAST({id} AS BIGINT)",
                sql::field(field, pg)
            ));
        }
    }
    if principals.is_empty() {
        return Ok((0, vec![]));
    }
    let status = sql::field("status", pg);
    let states = q
        .open_states
        .iter()
        .map(|state| sql::bind(&mut values, state, pg))
        .collect::<Vec<_>>();
    let mut open = if states.is_empty() {
        "FALSE".into()
    } else {
        format!("{status} IN ({})", states.join(","))
    };
    if q.kind == "supply-requests" {
        let returnable = sql::field("isReturnable", pg);
        let returnable = if pg {
            format!("COALESCE(({returnable})::boolean,false)")
        } else {
            format!("COALESCE({returnable},0)=1")
        };
        open += &format!(
            " OR ({status}='Issued' AND {returnable} AND COALESCE(CAST({} AS BIGINT),0)>COALESCE(CAST({} AS BIGINT),0))",
            sql::field("quantity", pg),
            sql::field("returnedQuantity", pg)
        );
    }
    let statement = QuerySql {
        source: Source::for_kind(q.kind),
        filter: format!(
            "r.kind={kind} AND r.company={company} AND ({}) AND ({open})",
            principals.join(" OR ")
        ),
        order: "r.id ASC".into(),
        values,
    };
    let fields = [
        "id",
        "roomName",
        "supplyName",
        "status",
        "quantity",
        "returnedQuantity",
        "isReturnable",
    ]
    .map(|field| (field, field));
    db.query_page(&statement, &sql::projection(&fields, pg)?, 0, 20)
}
