use export_doc_storage::{BlobWrite, Connection, HsQuery, JobOutputRetention, RecordWrite};
use serde_json::{Value, json};

fn insert(c: &Connection, kind: &str, mut body: Value, owner: i64) -> i64 {
    body["versionNumber"] = json!(1);
    body["ownerUserId"] = json!(owner);
    body["companyScope"] = json!("CAPACITY");
    body["departmentId"] = json!("D");
    let id = c.insert(&RecordWrite::unkeyed(kind, &body)).unwrap();
    body["id"] = json!(id);
    c.set_body(id, &body).unwrap();
    id
}

pub fn exercise(c: &Connection) {
    c.begin().unwrap();
    for n in 0..250 {
        insert(
            c,
            "hs-codes",
            json!({"code":format!("6109{n:06}"),"status":"Active","effectiveYear":if n%2==0 {2026}else{2025},"name":"棉针织","privateMarker":"not projected"}),
            1,
        );
    }
    let fields = [("code", "code"), ("effectiveYear", "effectiveYear")];
    let query = HsQuery {
        kind: "hs-codes",
        feedback_query: None,
        current_year: Some(2026),
        keyword: "",
        prefix: "6109",
        since: "",
        ranked_examples: false,
        fields: &fields,
        offset: 3,
        limit: 10,
    };
    let rows = c.query_hs(&query).unwrap();
    assert_eq!(
        c.page_hs(&HsQuery {
            keyword: "棉针织",
            ..query
        })
        .unwrap()
        .0,
        125
    );
    assert_eq!(
        c.page_hs(&HsQuery {
            keyword: "6棉",
            ..query
        })
        .unwrap()
        .0,
        0
    );
    assert_eq!(rows.len(), 10);
    assert_eq!(rows[0]["code"], "6109000006");
    assert!(
        rows.iter()
            .all(|row| row["effectiveYear"] == 2026 && row.get("privateMarker").is_none())
    );
    assert!(
        c.query_hs(&HsQuery {
            limit: 2001,
            ..query
        })
        .is_err()
    );
    for n in 0..205 {
        insert(
            c,
            "hs-examples",
            json!({"rawReportedHsCode":"6109100000","resolvedCurrentHsCode":"6109100000","isManuallyVerified":n%3==0,"useCount":n,"updatedAt":"2026-10-24T00:00:00Z"}),
            1,
        );
    }
    let examples = c
        .query_hs(&HsQuery {
            kind: "hs-examples",
            feedback_query: None,
            current_year: None,
            keyword: "",
            prefix: "6109",
            since: "",
            ranked_examples: true,
            fields: &[],
            offset: 0,
            limit: 2000,
        })
        .unwrap();
    assert_eq!(
        examples.len(),
        205,
        "bounded scan must not inherit the list-page cap of 200"
    );
    assert_eq!(examples[0]["useCount"], 204);
    assert_eq!(examples[0]["isManuallyVerified"], true);
    // Repeated keys cross page boundaries; insertion order differs from code order.
    for n in 0..80 {
        insert(
            c,
            "hs-codes",
            json!({"code":format!("6109{:06}",(n * 7) % 4),"status":"Active","effectiveYear":2026}),
            1,
        );
        insert(
            c,
            "hs-candidates",
            json!({"lastSeenAt":format!("2026-12-{:02}T00:00:00Z",1+(n * 7) % 4)}),
            1,
        );
    }
    for (kind, ranked) in [
        ("hs-codes", false),
        ("hs-examples", false),
        ("hs-examples", true),
        ("hs-candidates", false),
    ] {
        let mut q = HsQuery {
            kind,
            feedback_query: None,
            current_year: None,
            keyword: "",
            prefix: "",
            since: "",
            ranked_examples: ranked,
            fields: &[("id", "id")],
            offset: 0,
            limit: 2000,
        };
        let expected = c.query_hs(&q).unwrap();
        assert_eq!(c.page_hs(&q).unwrap().0, expected.len() as i64);
        q.limit = 17;
        let mut actual = Vec::new();
        let mut cursor = None;
        loop {
            let (next, rows) = c.scan_hs(&q, cursor.as_ref()).unwrap();
            if rows.is_empty() {
                break;
            }
            assert!(next != cursor, "scan must progress");
            assert!(rows.iter().all(|row| row.as_object().unwrap().len() == 1));
            actual.extend(rows);
            cursor = next;
        }
        assert_eq!(actual, expected, "keyset scan preserves {kind} ordering");
    }

    let feedback_id = insert(
        c,
        "hs-feedback",
        json!({"queryText":" Cotton Shirt ","candidateCode":"6109100000","acceptedCount":2,"rejectedCount":1}),
        1,
    );
    insert(
        c,
        "hs-feedback",
        json!({"queryText":"Unrelated","candidateCode":"6109100000","acceptedCount":100}),
        1,
    );
    let normalized = export_doc_domain::hs::text("cotton shirt");
    let feedback = HsQuery {
        kind: "hs-feedback",
        feedback_query: Some(&normalized),
        current_year: None,
        keyword: "",
        prefix: "",
        since: "",
        ranked_examples: false,
        fields: &[("candidateCode", "candidateCode")],
        offset: 0,
        limit: 10,
    };
    let (count, rows) = c.page_hs(&feedback).unwrap();
    assert_eq!(count, 1);
    assert_eq!(rows[0]["candidateCode"], "6109100000");
    let mut body = c.get("hs-feedback", feedback_id).unwrap().unwrap();
    body["queryText"] = json!("Revised query");
    c.set_body(feedback_id, &body).unwrap();
    assert_eq!(
        c.page_hs(&feedback).unwrap().0,
        0,
        "feedback normalization follows the write transaction"
    );

    let mut ids = vec![];
    for date in [
        Some("2026-11-10T08:00:00.000000001+08:00"),
        Some("2026-11-10T00:00:00Z"),
        None,
    ] {
        insert(c, "hs-replacements", json!({"updatedAt":date}), 1);
    }
    let incremental = HsQuery {
        kind: "hs-replacements",
        since: "2026-11-10T00:00:00.000000001Z",
        keyword: "",
        prefix: "",
        feedback_query: None,
        current_year: None,
        ranked_examples: false,
        fields: &[("id", "id")],
        offset: 0,
        limit: 10,
    };
    assert_eq!(
        c.page_hs(&incremental).unwrap().0,
        2,
        "incremental comparison respects offsets, nanoseconds and missing dates"
    );
    for (n, owner) in [1, 1, 1, 2, 2].into_iter().enumerate() {
        let time = format!("2026-10-24T00:00:{n:02}Z");
        let id = insert(
            c,
            "background-jobs",
            json!({"jobId":format!("capacity-{n}"),"requestedByUserId":owner,"status":"Succeeded","createdAt":time,"completedAt":time}),
            owner,
        );
        c.insert_blob(&BlobWrite {
            kind: "job-output",
            record_id: id,
            file_name: "result.bin",
            media_type: "application/octet-stream",
            digest: "test",
            content: b"123456",
            created_at: &time,
        })
        .unwrap();
        let info = c.blob_info(id, "job-output").unwrap().unwrap();
        assert_eq!(info.size, 6);
        assert_eq!(info.file_name, "result.bin");
        ids.push(id);
    }
    let policy = JobOutputRetention {
        global_bytes: 18,
        per_user_bytes: 12,
    };
    let expired = c.expired_job_outputs(&policy).unwrap();
    assert_eq!(
        expired
            .iter()
            .map(|row| row["id"].as_i64().unwrap())
            .collect::<Vec<_>>(),
        ids[..2]
    );
    assert_eq!(c.job_output_bytes().unwrap(), 30);
    let mut ownership = c.ownership_counts(&["background-jobs"]).unwrap();
    ownership.sort();
    assert_eq!(ownership, vec![(Some(1), 3), (Some(2), 2)]);
    for row in expired {
        c.delete_blob(row["id"].as_i64().unwrap(), "job-output")
            .unwrap();
    }
    assert_eq!(c.job_output_bytes().unwrap(), 18);
    assert!(c.expired_job_outputs(&policy).unwrap().is_empty());
    assert!(
        ids.iter()
            .all(|id| c.get("background-jobs", *id).unwrap().is_some())
    );
    let mut inputs = vec![];
    for (n, owner) in [1, 1, 1, 2, 2].into_iter().enumerate() {
        let time = format!("2026-10-25T00:00:{n:02}Z");
        let id = insert(
            c,
            "background-jobs",
            json!({"requestedByUserId":owner,"status":if n%2==0 {"Failed"} else {"Canceled"},"createdAt":time,"completedAt":time}),
            owner,
        );
        c.insert_blob(&BlobWrite {
            kind: "job-input",
            record_id: id,
            file_name: "input.xlsx",
            media_type: "application/octet-stream",
            digest: "test",
            content: b"123456",
            created_at: &time,
        })
        .unwrap();
        inputs.push(id);
    }
    for status in ["Succeeded", "Running"] {
        let id = insert(
            c,
            "background-jobs",
            json!({"requestedByUserId":1,"status":status,"createdAt":"2026-10-25T00:01:00Z","completedAt":"2026-10-25T00:01:00Z"}),
            1,
        );
        c.insert_blob(&BlobWrite {
            kind: "job-input",
            record_id: id,
            file_name: "input.xlsx",
            media_type: "application/octet-stream",
            digest: "test",
            content: b"123456",
            created_at: "2026-10-25T00:01:00Z",
        })
        .unwrap();
        inputs.push(id);
    }
    assert_eq!(c.job_input_bytes().unwrap(), 42);
    let expired = c.expired_job_inputs(&policy).unwrap();
    assert_eq!(
        expired
            .iter()
            .map(|row| row["id"].as_i64().unwrap())
            .collect::<Vec<_>>(),
        vec![inputs[0], inputs[1], inputs[5]]
    );
    for row in expired {
        c.delete_blob(row["id"].as_i64().unwrap(), "job-input")
            .unwrap();
    }
    assert_eq!(c.job_input_bytes().unwrap(), 24);
    assert!(c.expired_job_inputs(&policy).unwrap().is_empty());
    c.rollback().unwrap();
}
