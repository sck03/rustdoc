use export_doc_contracts::timestamp::{self, format_utc};
use export_doc_storage::{
    Connection, DataScope, ErrorKind, GenericQuery, JobQuery, JobRetention, RecordWrite,
};
use jiff::SignedDuration;
use serde_json::{Value, json};
fn insert(c: &Connection, kind: &str, mut row: Value) -> i64 {
    let identity = row["jobId"].as_str();
    let id = c
        .insert(&RecordWrite {
            kind,
            identity,
            body: &row,
        })
        .unwrap();
    row["id"] = json!(id);
    c.set_body(id, &row).unwrap();
    id
}
pub fn exercise(c: &Connection) {
    c.begin().unwrap();
    let amount: Value = serde_json::from_str("12345678901234.123456789").unwrap();
    for (owner, company, department) in
        [(1, "A", "OLD"), (2, "A", "D"), (2, "A", "X"), (1, "B", "D")]
    {
        insert(
            c,
            "query-contract",
            json!({"versionNumber":1,"ownerUserId":owner,"companyScope":company,"departmentId":department,"status":"Draft","label":"E\u{301}cole 中文","nested":{"enabled":true},"nullable":null,"amount":amount,"largeBody":"unused body".repeat(4096)}),
        );
    }
    let fields = [
        ("missing", "absent"),
        ("nullable", "nullable"),
        ("id", "id"),
        ("enabled", "nested.enabled"),
        ("amount", "amount"),
    ];
    let mut q = GenericQuery {
        kind: "query-contract",
        scope: DataScope {
            company: "A",
            department: "D",
            user_id: 1,
            own: true,
            department_wide: true,
            ..Default::default()
        },
        fields: &fields,
        limit: 1,
        ..Default::default()
    };
    let (total, rows) = c.query_generic(&q).unwrap();
    assert_eq!(total, 2);
    assert_eq!(rows.len(), 1);
    assert_eq!(rows[0]["enabled"], true);
    assert!(rows[0].get("missing").is_none());
    assert_eq!(rows[0].get("nullable"), Some(&Value::Null));
    assert_eq!(rows[0]["amount"], amount);
    assert!(!rows[0].to_string().contains("unused body"));
    q.offset = 999;
    let (total, empty) = c.query_generic(&q).unwrap();
    assert_eq!(total, 2);
    assert!(empty.is_empty());
    q.offset = 0;
    q.keyword = "éCOLE";
    assert_eq!(c.query_generic(&q).unwrap().0, 2);
    q.keyword = "\"status\":\"draft\"";
    assert_eq!(c.query_generic(&q).unwrap().0, 2);
    q.keyword = "' OR 1=1 --";
    assert_eq!(c.query_generic(&q).unwrap().0, 0);
    q.keyword = "";
    let filters = [("departmentId", "D' OR 1=1 --".into())];
    q.filters = &filters;
    assert_eq!(c.query_generic(&q).unwrap().0, 0);
    q.filters = &[];
    let enabled = [("nested.enabled", "true".into())];
    q.filters = &enabled;
    assert_eq!(
        c.query_generic(&q).unwrap().0,
        2,
        "boolean filters share SQLite/PostgreSQL semantics"
    );
    let disabled = [("nested.enabled", "false".into())];
    q.filters = &disabled;
    assert_eq!(c.query_generic(&q).unwrap().0, 0);
    q.filters = &[];
    let names: Vec<_> = (0..70).map(|n| format!("field{n}")).collect();
    let wide: Vec<_> = names.iter().map(|name| (name.as_str(), "id")).collect();
    q.fields = &wide;
    assert_eq!(
        c.query_generic(&q).unwrap().1[0].as_object().unwrap().len(),
        70
    );
    let invalid = [("invalid'", "id")];
    q.fields = &invalid;
    assert!(c.query_generic(&q).is_err());
    c.rollback().unwrap();
    keyset(c);
    jobs(c);
}
fn keyset(c: &Connection) {
    c.begin().unwrap();
    let mut expected = Vec::new();
    for n in 0..463 {
        let id = insert(
            c,
            "cursor-contract",
            json!({
            "versionNumber":1,"companyScope":"A","departmentId":"D","ownerUserId":n % 2 + 1,"label":format!("row-{n}"),
                "amount":serde_json::from_str::<Value>("12345678901234.123456789").unwrap()
            }),
        );
        if n % 2 == 0 {
            expected.push(format!("row-{n}"));
        }
        // Cursor pagination must not depend on the projected/stored DTO id.
        let mut record = c.get("cursor-contract", id).unwrap().unwrap();
        record["id"] = json!(999999);
        c.set_body(id, &record).unwrap();
    }
    expected.reverse();
    let query = GenericQuery {
        kind: "cursor-contract",
        scope: DataScope {
            company: "A",
            user_id: 1,
            own: true,
            ..Default::default()
        },
        fields: &[("label", "label"), ("amount", "amount")],
        limit: 73,
        ..Default::default()
    };
    let mut before = None;
    let mut labels = Vec::new();
    loop {
        let (cursor, rows) = c.scan_generic(&query, before).unwrap();
        if rows.is_empty() {
            break;
        }
        assert!(cursor.is_some());
        assert!(before.is_none_or(|previous| cursor.unwrap() < previous));
        for row in rows {
            assert_eq!(row.as_object().unwrap().len(), 2);
            assert_eq!(
                row["amount"],
                serde_json::from_str::<Value>("12345678901234.123456789").unwrap()
            );
            labels.push(row["label"].as_str().unwrap().to_owned());
        }
        before = cursor;
    }
    assert_eq!(labels, expected);
    c.rollback().unwrap();
}
fn jobs(c: &Connection) {
    c.begin().unwrap();
    let base = timestamp::parse("2026-09-30T00:00:00Z").unwrap();
    for n in 0..230 {
        let owner = 1 + n % 3;
        let time = format_utc(base + SignedDuration::from_secs(n));
        insert(
            c,
            "background-jobs",
            json!({"jobId":format!("job-{n}"),"outputPath":format!("result-{n}.pdf"),"versionNumber":1,"ownerUserId":owner,"requestedByUserId":owner,"companyScope":"A","departmentId":"D","status":"Succeeded","createdAt":time,"completedAt":time,"title":"中文文件任务","_retry":{"operation":"Export","body":"large input".repeat(2048)}}),
        );
    }
    for (owner, cancel) in [(1, false), (2, true)] {
        insert(
            c,
            "background-jobs",
            json!({"jobId":format!("running-{owner}"),"versionNumber":1,"ownerUserId":owner,"requestedByUserId":owner,"companyScope":"A","departmentId":"D","status":"Running","createdAt":format_utc(base),"cancelRequested":cancel}),
        );
    }
    let fields = [
        ("id", "id"),
        ("versionNumber", "versionNumber"),
        ("status", "status"),
        ("cancelRequested", "cancelRequested"),
        ("_retryOperation", "_retry.operation"),
    ];
    let mut q = JobQuery {
        context: None,
        owner: Some(2),
        active: None,
        status: "Canceling",
        keyword: "",
        retention: None,
        fields: &fields,
        offset: 0,
        limit: 200,
    };
    let (total, rows) = c.query_jobs(&q).unwrap();
    assert_eq!(total, 1);
    assert_eq!(rows[0]["cancelRequested"], true);
    q.owner = None;
    q.status = "Succeeded";
    q.keyword = "中文";
    let (total, rows) = c.query_jobs(&q).unwrap();
    assert_eq!(total, 230);
    assert_eq!(rows.len(), 200);
    assert!(!rows[0].to_string().contains("large input"));
    for keyword in ["JOB-229", "RESULT-229.PDF"] {
        q.keyword = keyword;
        assert_eq!(c.query_jobs(&q).unwrap().0, 1);
        q.owner = Some(3);
        assert_eq!(
            c.query_jobs(&q).unwrap().0,
            0,
            "search must preserve ownership"
        );
        q.owner = None;
    }
    q.status = "";
    q.keyword = "";
    q.active = Some(false);
    let cutoff = format_utc(base + SignedDuration::from_secs(100));
    q.retention = Some(JobRetention {
        cutoff: &cutoff,
        per_user: 2,
        global: 5,
    });
    let mut removed = 0;
    loop {
        let (_, rows) = c.query_jobs(&q).unwrap();
        if rows.is_empty() {
            break;
        }
        for row in rows {
            assert!(
                c.delete("background-jobs", row["id"].as_i64().unwrap(), 1)
                    .unwrap()
            );
            removed += 1;
        }
    }
    assert_eq!(removed, 225);
    let counts = c.job_counts().unwrap();
    assert_eq!(counts["Succeeded"], 5);
    assert_eq!(counts["Running"], 2);
    insert(
        c,
        "background-jobs",
        json!({"jobId":"corrupted-time","versionNumber":1,"ownerUserId":1,"requestedByUserId":1,"companyScope":"A","departmentId":"D","status":"Failed","createdAt":"invalid","completedAt":"invalid"}),
    );
    assert_eq!(c.query_jobs(&q).unwrap_err().kind, ErrorKind::Unavailable);
    c.rollback().unwrap();
}
