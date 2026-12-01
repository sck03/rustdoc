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
    activations(c);
}

fn activations(c: &Connection) {
    c.begin().unwrap();
    super::organization_fixture::unit(c, "ACTIVATION-Q", &[]);
    let definition = c
        .insert(&RecordWrite::unkeyed(
            "oa-definition-version",
            &json!({"versionNumber":1,"version":1,"companyScope":"ACTIVATION-Q","ownerUserId":0}),
        ))
        .unwrap();
    let actor = c
        .insert(&RecordWrite::unkeyed(
            "users",
            &json!({"versionNumber":1,"companyScope":"ACTIVATION-Q","ownerUserId":0}),
        ))
        .unwrap();
    let mut last = json!(null);
    for index in 0..101 {
        last = c.workflow_activation_save(&json!({"company":"ACTIVATION-Q","definitionKey":"general","definitionRecordId":definition,"definitionVersion":1,"expectedActiveVersion":0,"expectedActiveEnabled":false,"actorId":actor,"contextId":"","commandKey":format!("activation-{index}"),"requestDigest":"a".repeat(64),"activateAt":"2026-12-02T00:00:00.000000000Z"})).unwrap();
    }
    let page = c.workflow_activation_page("ACTIVATION-Q", 100, 20).unwrap();
    assert_eq!(page["totalCount"], 101);
    assert_eq!(page["items"].as_array().unwrap().len(), 1);
    assert_eq!(page["items"][0]["id"], last["id"]);
    assert!(page["items"][0]["failure"].is_null());
    let id = last["id"].as_str().unwrap().parse().unwrap();
    assert!(c.workflow_activation_get("OTHER", id).unwrap().is_none());
    assert_eq!(
        c.workflow_activation_get("ACTIVATION-Q", id)
            .unwrap()
            .unwrap(),
        last
    );
    let failure = json!({"code":"PUBLICATION_STALE","message":"办理分工已变化，请重新仿真发布。"});
    assert!(
        c.workflow_activation_state(id, 1, "Blocked", &failure)
            .unwrap()
    );
    assert_eq!(
        c.workflow_activation_get("ACTIVATION-Q", id)
            .unwrap()
            .unwrap()["failure"],
        failure
    );
    assert!(
        !c.workflow_activation_state(id, 1, "Cancelled", &json!(null))
            .unwrap()
    );
    assert!(
        c.workflow_activation_state(id, 2, "Cancelled", &json!(null))
            .unwrap()
    );
    assert_eq!(
        c.workflow_activation_page("ACTIVATION-Q", 0, 20).unwrap()["totalCount"],
        100
    );
    assert!(
        c.workflow_activation_due("2026-12-01T00:00:00Z")
            .unwrap()
            .is_empty()
    );
    assert_eq!(
        c.workflow_activation_due("2026-12-03T00:00:00Z")
            .unwrap()
            .len(),
        100
    );
    c.rollback().unwrap();
}
