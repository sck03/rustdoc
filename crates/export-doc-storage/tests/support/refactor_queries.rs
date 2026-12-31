use export_doc_storage::{Connection, RecordWrite};
use serde_json::json;

pub fn exercise(c: &Connection) {
    c.begin().unwrap();
    super::organization_fixture::unit(c, "REFACTOR-Q", &["A"]);
    let mut ids = vec![];
    for (name, active, role) in [
        ("alpha", true, "User"),
        ("beta", true, "User"),
        ("gamma", false, "User"),
        ("admin", true, "Admin"),
    ] {
        let mut body = json!({"companyScope":"REFACTOR-Q","departmentId":"A","username":name,"fullName":name,"isActive":active,"role":role,"versionNumber":1,"ownerUserId":0});
        let id = c
            .insert(&RecordWrite {
                kind: "users",
                identity: Some(name),
                body: &body,
            })
            .unwrap();
        body["id"] = json!(id);
        c.set_body(id, &body).unwrap();
        ids.push(id);
    }
    let (count, page) = c
        .personnel_account_options("REFACTOR-Q", 999, false, "", 0, 1)
        .unwrap();
    assert_eq!(count, 2);
    assert_eq!(page.len(), 1);
    assert_eq!(page[0]["id"], ids[1]);
    assert!(page[0].get("passwordHash").is_none());
    assert_eq!(
        c.personnel_account_options("REFACTOR-Q", 999, true, "", 0, 10)
            .unwrap()
            .0,
        3
    );
    assert_eq!(
        c.personnel_account_options("REFACTOR-Q", 999, false, "ALPHA", 0, 10)
            .unwrap()
            .0,
        1
    );
    assert_eq!(
        c.personnel_account_options("OTHER", 999, false, "", 0, 10)
            .unwrap()
            .0,
        0
    );
    assert_eq!(
        c.unit_account_options("REFACTOR-Q", "2026-11-29", false, "", None, 0, 1)
            .unwrap()
            .0,
        2
    );
    assert_eq!(
        c.unit_account_options("REFACTOR-Q", "2026-11-29", false, "", Some(ids[2]), 0, 1)
            .unwrap()
            .0,
        0
    );
    let options = c
        .workflow_account_options("REFACTOR-Q", "2026-11-29", "", None, 2)
        .unwrap();
    assert_eq!(options.len(), 2);
    assert_eq!(
        options[0]["id"], ids[3],
        "eligible administrators remain candidates"
    );
    assert_eq!(options[1]["id"], ids[1]);
    let rest = c
        .workflow_account_options("REFACTOR-Q", "2026-11-29", "", Some(ids[1]), 2)
        .unwrap();
    assert_eq!(rest.len(), 1);
    assert_eq!(rest[0]["id"], ids[0]);
    assert_eq!(
        c.workflow_account_options("REFACTOR-Q", "2026-11-29", "ALPHA", None, 2)
            .unwrap()[0]["id"],
        ids[0]
    );
    assert!(
        c.workflow_account_options("OTHER", "2026-11-29", "", None, 2)
            .unwrap()
            .is_empty()
    );
    for index in 0..205 {
        let body = json!({"oldCode":"6109","newCode":format!("{index:08}"),"isManuallyVerified":true,"versionNumber":1,"ownerUserId":0,"companyScope":"REFACTOR-Q","departmentId":"A"});
        c.insert(&RecordWrite::unkeyed("hs-replacements", &body))
            .unwrap();
    }
    let keys = vec!["6109".into(), "6109".into()];
    let matches = c
        .records_by_field_values(
            "hs-replacements",
            "oldCode",
            &keys,
            &[("newCode", "newCode")],
        )
        .unwrap();
    assert_eq!(
        matches.len(),
        205,
        "one-to-many lookup must not truncate at 200"
    );
    for (field, key) in [("versionNumber", "1"), ("isManuallyVerified", "true")] {
        let rows = c
            .records_by_field_values("hs-replacements", field, &[key.into()], &[])
            .unwrap();
        assert_eq!(rows.len(), 205, "scalar field {field}");
    }
    let projected = c
        .records_by_identities(
            "users",
            &[
                "alpha".into(),
                "gamma".into(),
                "missing".into(),
                "alpha".into(),
            ],
            &[("id", "id"), ("username", "username")],
        )
        .unwrap();
    assert_eq!(
        projected,
        vec![
            json!({"id":ids[2],"username":"gamma"}),
            json!({"id":ids[0],"username":"alpha"})
        ]
    );
    let mut keys = Vec::new();
    let mut keyed_ids = Vec::new();
    for index in 0..205 {
        let key = format!("key-{index:03}");
        keyed_ids.push(
            c.insert(&RecordWrite {
                kind: "key-selection",
                identity: Some(&key),
                body: &json!({"versionNumber":1,"ownerUserId":0,"companyScope":"REFACTOR-Q","departmentId":"A","key":key}),
            })
            .unwrap(),
        );
        keys.push(key);
    }
    keys.reverse();
    keys.extend(["missing".into(), keys[0].clone()]);
    let rows = c
        .records_by_identities("key-selection", &keys, &[("key", "key")])
        .unwrap();
    let expected: Vec<_> = (0..200)
        .rev()
        .chain((200..205).rev())
        .map(|index| json!({"key":format!("key-{index:03}")}))
        .collect();
    assert_eq!(
        rows, expected,
        "identity batches retain their established ordering"
    );
    keyed_ids.extend([i64::MAX, keyed_ids[0]]);
    let rows = c
        .records_by_ids("key-selection", &keyed_ids, &[("key", "key")])
        .unwrap();
    let expected: Vec<_> = (0..205)
        .rev()
        .map(|index| json!({"key":format!("key-{index:03}")}))
        .collect();
    assert_eq!(
        rows, expected,
        "numeric keys stay numeric, deduplicated and descending"
    );
    assert!(
        c.records_by_identities("key-selection", &[], &[])
            .unwrap()
            .is_empty()
    );
    c.rollback().unwrap();
}
