use export_doc_storage::{Connection, RecordWrite};
use serde_json::json;

pub fn exercise(c: &Connection) {
    c.begin().unwrap();
    let mut first_id = 0;
    for (company, key, version) in (1..=105)
        .map(|v| ("VERSION-Q", "approval", v))
        .chain([("OTHER", "approval", 999), ("VERSION-Q", "other", 999)])
    {
        let identity = format!("{company}:{key}:{version}").to_ascii_lowercase();
        let mut body = json!({"companyScope":company,"ownerUserId":0,"versionNumber":1,"version":version,"publishedAt":"2026-11-29T00:00:00Z","publishedBy":42,"definition":{"key":key,"name":"完整流程","stages":[{"name":"核验","content":"x".repeat(8192)}]}});
        let id = c
            .insert(&RecordWrite {
                kind: "oa-definition-version",
                identity: Some(&identity),
                body: &body,
            })
            .unwrap();
        body["id"] = json!(id);
        c.set_body(id, &body).unwrap();
        if company == "VERSION-Q" && key == "approval" && version == 1 {
            first_id = id;
        }
    }
    let first = c.workflow_versions("VERSION-Q", "approval", 0, 20).unwrap();
    assert_eq!(first.as_array().unwrap().len(), 20);
    assert_eq!(first[0]["version"], 105);
    assert_eq!(first[0]["publishedBy"], 42);
    assert_eq!(first[0].as_object().unwrap().len(), 4);
    assert!(first[0].get("definition").is_none());
    assert!(serde_json::to_vec(&first).unwrap().len() < 4096);
    let last = c
        .workflow_versions("VERSION-Q", "approval", 100, 100)
        .unwrap();
    assert_eq!(last.as_array().unwrap().len(), 5);
    assert_eq!(last[4]["id"], first_id);
    assert_eq!(last[4]["version"], 1);
    assert_eq!(
        c.workflow_version_next("VERSION-Q", "approval").unwrap(),
        106
    );
    let detail = c
        .find_identity("oa-definition-version", "version-q:approval:1")
        .unwrap()
        .unwrap();
    assert_eq!(detail["definition"]["name"], "完整流程");
    assert!(
        c.workflow_versions("MISSING", "approval", 0, 20)
            .unwrap()
            .as_array()
            .unwrap()
            .is_empty()
    );
    c.rollback().unwrap();
}
