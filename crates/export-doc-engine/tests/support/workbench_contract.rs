use export_doc_engine::{api::ApiError, contracts, engine::NativeService, generated_api::*};
use serde_json::{Value, json};

fn call(
    service: &NativeService,
    token: &str,
    op: Operation,
    q: &[(&str, String)],
    body: Option<Value>,
) -> Result<Value, ApiError> {
    service
        .dispatch(op, &[], q, body, token)
        .map(|v| serde_json::from_slice(&v).unwrap())
}
fn save(service: &NativeService, token: &str, changes: Value) -> Value {
    let body = contracts::overlay(contracts::object(SAVE_PERSONAL_ITEM.id, true), &changes);
    call(service, token, SAVE_PERSONAL_ITEM, &[], Some(body)).unwrap()
}
pub fn exercise(service: &NativeService, token: &str) {
    let note = save(
        service,
        token,
        json!({"commandKey":"note-one","itemType":"note","body":"私有正文与第一行标题"}),
    );
    let page = call(
        service,
        token,
        LIST_PERSONAL_ITEMS,
        &[("keyword", "私有正文".into())],
        None,
    )
    .unwrap();
    assert_eq!(page["totalCount"], 1);
    assert_eq!(page["items"][0]["title"], "私有正文与第一行标题");
    let note_id = note["id"].as_i64().unwrap();
    let task = json!({"commandKey":"task-once","itemType":"task","title":"每月核对","dueOn":"2026-01-31","repeat":"monthly","remindAt":"2020-01-01T00:00:00Z","origin":format!("note:{note_id}")});
    let first = save(service, token, task.clone());
    assert_eq!(save(service, token, task.clone()), first);
    let id = first["id"].as_i64().unwrap();
    assert_eq!(
        call(
            service,
            token,
            LIST_PERSONAL_ITEMS,
            &[("view", "reminders".into())],
            None
        )
        .unwrap()["totalCount"],
        1
    );
    let done = save(
        service,
        token,
        contracts::overlay(
            task.clone(),
            &json!({"id":id,"expectedVersion":1,"commandKey":"complete-once","completed":true}),
        ),
    );
    assert_eq!(done["versionNumber"], 2);
    let all = call(
        service,
        token,
        LIST_PERSONAL_ITEMS,
        &[("view", "all".into())],
        None,
    )
    .unwrap();
    assert_eq!(all["totalCount"], 3);
    assert!(
        all["items"]
            .as_array()
            .unwrap()
            .iter()
            .any(|v| v["dueOn"] == "2026-02-28" && v["completed"] == false)
    );
    let stale = contracts::overlay(
        contracts::object(SAVE_PERSONAL_ITEM.id, true),
        &contracts::overlay(
            task,
            &json!({"id":id,"expectedVersion":1,"commandKey":"stale-write"}),
        ),
    );
    assert_eq!(
        call(service, token, SAVE_PERSONAL_ITEM, &[], Some(stale))
            .unwrap_err()
            .status,
        Some(409)
    );
    let user=call(service,token,CREATE_USER_ACCOUNT,&[],Some(contracts::overlay(contracts::object(CREATE_USER_ACCOUNT.id,true),&json!({"username":"personal-private","fullName":"另一个账号","role":"OfficeEmployee","companyScope":"DEFAULT","departmentId":"GENERAL","isActive":true,"resetPassword":"Private-Test-2026"})))).unwrap();
    assert!(user["user"]["id"].as_i64().unwrap() > 0);
    let login = call(
        service,
        "",
        LOGIN,
        &[],
        Some(json!({"username":"personal-private","password":"Private-Test-2026"})),
    )
    .unwrap();
    let other = login["accessToken"].as_str().unwrap();
    call(service,token,CREATE_USER_ACCOUNT,&[],Some(contracts::overlay(contracts::object(CREATE_USER_ACCOUNT.id,true),&json!({"username":"personal-readonly","fullName":"只读账号","role":"OfficeEmployee","companyScope":"DEFAULT","departmentId":"GENERAL","isActive":true,"resetPassword":"Readonly-Test-2026","permissionGrants":[{"resourceKey":"common.personal","action":"view","dataScope":"own"},{"resourceKey":"common.information","action":"view","dataScope":"own"}]})))).unwrap();
    let read_login = call(
        service,
        "",
        LOGIN,
        &[],
        Some(json!({"username":"personal-readonly","password":"Readonly-Test-2026"})),
    )
    .unwrap();
    let readonly = read_login["accessToken"].as_str().unwrap();
    let attempt = contracts::overlay(
        contracts::object(SAVE_PERSONAL_ITEM.id, true),
        &json!({"itemType":"task","title":"拒绝只读写入","commandKey":"readonly-save"}),
    );
    assert_eq!(
        call(service, readonly, SAVE_PERSONAL_ITEM, &[], Some(attempt))
            .unwrap_err()
            .status,
        Some(403)
    );
    assert_eq!(
        call(
            service,
            other,
            LIST_PERSONAL_ITEMS,
            &[("view", "all".into())],
            None
        )
        .unwrap()["totalCount"],
        0
    );
    let private = save(
        service,
        other,
        json!({"itemType":"task","title":"另一账号事项","commandKey":"other-private"}),
    );
    let hidden = private["id"].as_i64().unwrap();
    assert_eq!(
        call(
            service,
            token,
            LIST_PERSONAL_ITEMS,
            &[("id", hidden.to_string())],
            None
        )
        .unwrap()["totalCount"],
        0
    );
    assert_eq!(
        call(
            service,
            token,
            REMOVE_PERSONAL_ITEM,
            &[],
            Some(json!({"id":hidden,"expectedVersion":1,"commandKey":"try-other"}))
        )
        .unwrap_err()
        .status,
        Some(404)
    );
    let catalog = call(service, other, GET_INFORMATION_CATALOG, &[], None).unwrap();
    let manual = json!({"sourceKey":"tax-policies","title":"人工核验的政策","link":"https://www.singlewindow.cn/#/detail?breadNum=bc14&articleId=test-only","summary":"隔离测试摘要","publishedOn":"2026-12-24"});
    let article = call(
        service,
        token,
        SAVE_MANUAL_INFORMATION,
        &[],
        Some(manual.clone()),
    )
    .unwrap();
    assert_eq!(
        call(service, token, SAVE_MANUAL_INFORMATION, &[], Some(manual)).unwrap(),
        article
    );
    let article_id = article["id"].as_i64().unwrap();
    let all = call(
        service,
        other,
        LIST_INFORMATION,
        &[("view", "all".into())],
        None,
    )
    .unwrap();
    assert_eq!(
        all["items"][0]["link"],
        "https://www.singlewindow.cn/#/detail?breadNum=bc14&articleId=test-only"
    );
    assert_eq!(
        call(
            service,
            token,
            LIST_INFORMATION,
            &[("view", "subscribed".into())],
            None
        )
        .unwrap()["totalCount"],
        0
    );
    call(
        service,
        other,
        SET_ARTICLE_STATE,
        &[],
        Some(json!({"id":article_id,"read":true,"favorite":true,"expectedVersion":0})),
    )
    .unwrap();
    assert_eq!(
        call(
            service,
            other,
            LIST_INFORMATION,
            &[("view", "favorite".into())],
            None
        )
        .unwrap()["totalCount"],
        1
    );
    assert_eq!(
        call(
            service,
            token,
            LIST_INFORMATION,
            &[("view", "favorite".into())],
            None
        )
        .unwrap()["totalCount"],
        0
    );
    assert!(
        catalog["sources"]
            .as_array()
            .unwrap()
            .iter()
            .all(|s| s["url"] == "")
    );
    assert_eq!(call(service,other,SAVE_INFORMATION_SOURCE,&[],Some(json!({"key":"unauthorized","name":"test","url":"https://example.com/feed","category":"","enabled":false,"expectedVersion":0}))).unwrap_err().status,Some(403));
    assert_eq!(call(service,token,SAVE_INFORMATION_SOURCE,&[],Some(json!({"key":"private","name":"test","url":"https://127.0.0.1/feed","category":"","enabled":false,"expectedVersion":0}))).unwrap_err().status,Some(400));
    let prefs = json!({"sources":["mofcom-trade"],"keywords":"出口，配额","exclude":"广告","market":"","digest":true,"expectedVersion":0});
    call(
        service,
        other,
        SAVE_INFORMATION_PREFERENCES,
        &[],
        Some(prefs.clone()),
    )
    .unwrap();
    assert_eq!(
        call(service, token, GET_INFORMATION_CATALOG, &[], None).unwrap()["preferences"]["sources"],
        json!([])
    );
    assert_eq!(
        call(
            service,
            other,
            SAVE_INFORMATION_PREFERENCES,
            &[],
            Some(prefs)
        )
        .unwrap_err()
        .status,
        Some(409)
    );
    let removal = json!({"id":note_id,"expectedVersion":1,"commandKey":"remove-once"});
    let removed = call(
        service,
        token,
        REMOVE_PERSONAL_ITEM,
        &[],
        Some(removal.clone()),
    )
    .unwrap();
    assert_eq!(
        call(service, token, REMOVE_PERSONAL_ITEM, &[], Some(removal)).unwrap(),
        removed
    );
}
