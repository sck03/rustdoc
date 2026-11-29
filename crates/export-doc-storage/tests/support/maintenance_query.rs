use export_doc_contracts::timestamp;
use export_doc_storage::{
    AuditQuery, AuditWrite, Connection, DataScope, ErrorKind, GenericQuery, RecordOrder,
    RecordWrite,
};
use serde_json::{Value, json};

fn insert(connection: &Connection, kind: &str, mut body: Value) -> i64 {
    body["versionNumber"] = json!(1);
    body["companyScope"] = json!("QUERY");
    body["ownerUserId"] = json!(7);
    let id = connection
        .insert(&RecordWrite::unkeyed(kind, &body))
        .unwrap();
    body["id"] = json!(id);
    connection.set_body(id, &body).unwrap();
    id
}
pub fn exercise(connection: &Connection) {
    for invoice in [
        json!(null),
        json!("bad"),
        json!("991"),
        json!(0),
        json!(-1),
        json!(1.5),
        json!(9223372036854775808_u64),
    ] {
        connection.begin().unwrap();
        let failure = connection
            .insert(&RecordWrite::unkeyed(
                "attachments",
                &json!({"invoiceId":invoice,"versionNumber":1,"ownerUserId":7,"companyScope":"QUERY"}),
            ))
            .unwrap_err();
        connection.rollback().unwrap();
        assert_eq!(
            failure.kind,
            ErrorKind::Conflict,
            "invoiceId={invoice}: {failure:?}"
        );
    }
    connection.begin().unwrap();
    let category = insert(
        connection,
        "attachment-categories",
        json!({"name":"资料分类"}),
    );
    for status in ["Active", "Archived"] {
        insert(
            connection,
            "attachments",
            json!({"categoryId":category,"invoiceId":991,"status":status,"large":"x".repeat(10_000)}),
        );
    }
    assert_eq!(
        connection
            .attachment_category_counts("QUERY")
            .unwrap()
            .get(&category),
        Some(&2)
    );
    assert!(
        connection
            .attachment_category_counts("OTHER")
            .unwrap()
            .is_empty()
    );
    assert!(
        connection
            .record_exists("attachments", &[("categoryId", category.to_string())])
            .unwrap()
    );
    assert!(
        !connection
            .record_exists("attachments", &[("invoiceId", "992".into())])
            .unwrap()
    );
    for (time, marker) in [
        ("2026-10-26T09:00:00.000000002+08:00", "second"),
        ("2026-10-26T01:00:00.000000001Z", "first"),
        ("2026-10-26T01:00:00.000000003Z", "third"),
    ] {
        insert(
            connection,
            "office-events",
            json!({"requestKind":"bookings","requestId":99,"createdAt":time,"updatedAt":time,"marker":marker}),
        );
    }
    insert(
        connection,
        "office-events",
        json!({"requestKind":"bookings","requestId":100,"createdAt":"2026-10-27T00:00:00Z"}),
    );
    let query = GenericQuery {
        kind: "office-events",
        scope: DataScope {
            all: true,
            ..Default::default()
        },
        filters: &[
            ("requestId", "99".into()),
            ("requestKind", "bookings".into()),
        ],
        fields: &[("id", "id"), ("marker", "marker")],
        offset: 1,
        limit: 1,
        ..Default::default()
    };
    let (total, rows) = connection
        .query_ordered_records(&query, RecordOrder::CreatedDescending)
        .unwrap();
    assert_eq!(total, 3);
    assert_eq!(rows[0]["marker"], "second");
    assert!(!rows[0].as_object().unwrap().contains_key("createdAt"));
    let (_, rows) = connection
        .query_ordered_records(&query, RecordOrder::UpdatedDescending)
        .unwrap();
    assert_eq!(rows[0]["marker"], "second");
    connection.rollback().unwrap();

    connection.begin().unwrap();
    let invoice = insert(
        connection,
        "invoices",
        json!({"invoiceNo":"Needle-业务票号"}),
    );
    for index in 0..300 {
        connection.append_audit_details(&AuditWrite { kind: "invoices", record_id: invoice, version: index + 1,
            action: if index % 2 == 0 { "create" } else { "edit" }, actor_id: 7,
            occurred_at: &format!("2026-10-26T09:00:00.{index:09}+08:00"), note: "" },
            &json!({"oldValues":null,"newValues":{"invoiceNo":"[TEXT length=11 sha256=REDACTED]","large":"x".repeat(1000)}})).unwrap();
    }
    let mut query = AuditQuery {
        invoice: "needle",
        entity: "Invoice",
        action: "Added",
        user: "7",
        keyword: "REDACTED",
        start: None,
        end: None,
        entities: &[("invoices", "Invoice", "发票")],
        offset: 1,
        limit: 3,
        count_all: true,
        before_id: None,
    };
    let (total, rows) = connection.query_audits(&query).unwrap();
    assert_eq!(total, 150);
    assert_eq!(rows.len(), 3);
    let invoice_only = AuditQuery {
        entity: "",
        action: "",
        user: "",
        keyword: "",
        ..query
    };
    assert_eq!(connection.query_audits(&invoice_only).unwrap().0, 300);
    assert_eq!(connection.query_audit_ids(&invoice_only).unwrap().len(), 3);
    assert_eq!(rows[0]["versionNumber"], 297);
    assert_eq!(rows[0]["body"]["oldValues"], Value::Null);
    assert!(serde_json::to_vec(&rows).unwrap().len() < 5000);
    assert_eq!(
        connection.query_audit_ids(&query).unwrap(),
        rows.iter()
            .map(|row| row["id"].as_i64().unwrap())
            .collect::<Vec<_>>()
    );
    query.before_id = rows.last().unwrap()["id"].as_i64();
    assert!(
        connection
            .query_audit_ids(&query)
            .unwrap()
            .iter()
            .all(|id| *id < query.before_id.unwrap())
    );
    query.before_id = None;
    query.invoice = "REDACTED";
    assert_eq!(
        connection.query_audits(&query).unwrap().0,
        0,
        "invoice filter must not search audit body text"
    );
    query.invoice = "needle";
    query.start = Some(timestamp::parse("2026-10-26T01:00:00.000000250Z").unwrap());
    query.offset = 0;
    assert_eq!(connection.query_audits(&query).unwrap().0, 25);
    query.end = query.start;
    assert_eq!(connection.query_audits(&query).unwrap().0, 1);
    let mut changed = connection.get("invoices", invoice).unwrap().unwrap();
    changed["invoiceNo"] = json!("Renamed-业务票号");
    connection.set_body(invoice, &changed).unwrap();
    assert!(connection.query_audit_ids(&query).unwrap().is_empty());
    query.invoice = "RENAMED";
    assert_eq!(connection.query_audit_ids(&query).unwrap().len(), 1);
    connection.delete("invoices", invoice, 1).unwrap();
    assert!(connection.query_audit_ids(&query).unwrap().is_empty());
    query.invoice = "";
    query.entity = "";
    query.action = "";
    query.user = "";
    query.keyword = "";
    query.start = None;
    query.end = None;
    assert_eq!(connection.query_audits(&query).unwrap().0, 300);
    query.count_all = false;
    assert_eq!(connection.query_audits(&query).unwrap().1.len(), 3);
    let ids = connection.query_audit_ids(&query).unwrap();
    assert_eq!(connection.delete_audits(&ids).unwrap(), 3);
    assert!(
        connection
            .query_audit_ids(&query)
            .unwrap()
            .iter()
            .all(|id| !ids.contains(id))
    );
    connection.rollback().unwrap();
    for invalid_time in [
        "broken time",
        "2026-11-01T00:00:00.1234567890Z",
        "2026-11-01T00:00:00Z[UTC]",
        "2026-11-01T24:00:00Z",
        "2026-11-01T23:59:60Z",
        "2026-11-01T00:00:00+24:00",
    ] {
        connection.begin().unwrap();
        connection
            .append_audit(&AuditWrite {
                kind: "invoices",
                record_id: 991,
                version: 301,
                action: "edit",
                actor_id: 7,
                occurred_at: invalid_time,
                note: "",
            })
            .unwrap();
        assert_eq!(
            connection.query_audits(&query).unwrap_err().kind,
            ErrorKind::Unavailable
        );
        assert_eq!(
            connection.query_audit_ids(&query).unwrap_err().kind,
            ErrorKind::Unavailable
        );
        connection.rollback().unwrap();
    }
    // Seconds and nanoseconds must use floor decomposition before the Unix epoch.
    connection.begin().unwrap();
    for (index, time) in [
        "1969-12-31T23:59:59.999999998Z",
        "1970-01-01T07:59:59.999999999+08:00",
        "1970-01-01T00:00:00Z",
        "1970-01-01T23:58:59.999999999+23:59",
        "1969-12-31T00:00:59.999999999-23:59",
    ]
    .into_iter()
    .enumerate()
    {
        connection
            .append_audit(&AuditWrite {
                kind: "invoices",
                record_id: 991,
                version: index as i64 + 1,
                action: "edit",
                actor_id: 7,
                occurred_at: time,
                note: "",
            })
            .unwrap();
    }
    query.count_all = true;
    query.offset = 0;
    query.start = Some(timestamp::parse("1969-12-31T23:59:59.999999999Z").unwrap());
    query.end = query.start;
    let (count, rows) = connection.query_audits(&query).unwrap();
    assert_eq!(count, 3);
    let mut versions: Vec<_> = rows
        .iter()
        .map(|row| row["versionNumber"].as_i64().unwrap())
        .collect();
    versions.sort_unstable();
    assert_eq!(versions, [2, 4, 5]);
    connection.rollback().unwrap();
}
