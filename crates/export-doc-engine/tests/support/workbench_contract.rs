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

fn source_rules(service: &NativeService, admin: &str, reader: &str) {
    let source = json!({
        "key":"public-list","name":"行业动态","url":"https://example.com/news/",
        "category":"制造","enabled":false,"expectedVersion":0
    });
    let read = |token: &str| {
        let catalog = call(service, token, GET_INFORMATION_CATALOG, &[], None).unwrap();
        catalog["sources"]
            .as_array()
            .unwrap()
            .iter()
            .find(|s| s["key"] == source["key"])
            .unwrap()
            .clone()
    };
    call(
        service,
        admin,
        SAVE_INFORMATION_SOURCE,
        &[],
        Some(source.clone()),
    )
    .unwrap();
    let automatic = read(admin);
    assert_eq!(automatic["parser"], "auto");
    assert_eq!(automatic["entrySelector"], "");
    assert_eq!(automatic["encoding"], "auto");
    assert_eq!(automatic["titlePointer"], "/title");
    assert_eq!(automatic["maxPages"], 1);
    let html = contracts::overlay(
        source.clone(),
        &json!({
            "expectedVersion":1,"parser":"html","entrySelector":"article",
            "titleSelector":"h2","linkSelector":"a","summarySelector":"p","dateSelector":"time",
            "encoding":"gbk","maxPages":2
        }),
    );
    for (key, value) in [
        ("entrySelector", ""),
        ("titleSelector", "["),
        ("linkSelector", ""),
    ] {
        let mut invalid = html.clone();
        invalid[key] = json!(value);
        assert_eq!(
            call(service, admin, SAVE_INFORMATION_SOURCE, &[], Some(invalid))
                .unwrap_err()
                .status,
            Some(400)
        );
    }
    call(
        service,
        admin,
        SAVE_INFORMATION_SOURCE,
        &[],
        Some(html.clone()),
    )
    .unwrap();
    let saved = read(admin);
    let public = read(reader);
    assert_eq!(saved["expectedVersion"], 2);
    assert_eq!(saved["format"], "HTML");
    assert_eq!(saved["parser"], "html");
    assert_eq!(saved["encoding"], "gbk");
    assert_eq!(saved["maxPages"], 2);
    assert_eq!(public["encoding"], "auto");
    assert_eq!(public["maxPages"], 1);
    for key in [
        "url",
        "entrySelector",
        "titleSelector",
        "linkSelector",
        "summarySelector",
        "dateSelector",
    ] {
        assert_eq!(saved[key], html[key]);
        assert_eq!(public[key], "");
    }
    assert_eq!(
        call(service, admin, SAVE_INFORMATION_SOURCE, &[], Some(html))
            .unwrap_err()
            .status,
        Some(409)
    );
}

pub fn exercise(service: &NativeService, token: &str) {
    let note = save(
        service,
        token,
        json!({"commandKey":"note-one","itemType":"note","body":format!("私有正文与第一行标题\n{}","正文".repeat(200))}),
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
    let receipt: Value = serde_json::from_slice(
        &service
            .dispatch(
                GET_PERSONAL_COMMAND_RECEIPT,
                &[("commandKey", "note-one".into())],
                &[],
                None,
                token,
            )
            .unwrap(),
    )
    .unwrap();
    assert_eq!(receipt["found"], true);
    assert_eq!(receipt["id"], note_id);
    let summary = call(
        service,
        token,
        LIST_PERSONAL_ITEMS,
        &[("summary", "true".into()), ("keyword", "私有正文".into())],
        None,
    )
    .unwrap();
    assert_eq!(
        summary["items"][0]["body"]
            .as_str()
            .unwrap()
            .chars()
            .count(),
        120
    );
    let detail = call(
        service,
        token,
        LIST_PERSONAL_ITEMS,
        &[
            ("summary", "true".into()),
            ("id", note_id.to_string()),
            ("view", "all".into()),
        ],
        None,
    )
    .unwrap();
    assert!(detail["items"][0]["body"].as_str().unwrap().chars().count() > 120);
    let mut bytes = std::io::Cursor::new(Vec::new());
    image::DynamicImage::new_rgba8(2, 2)
        .write_to(&mut bytes, image::ImageFormat::Png)
        .unwrap();
    let upload = contracts::overlay(
        contracts::object(SAVE_PERSONAL_ITEM.id, true),
        &json!({"commandKey":"note-image-upload","itemType":"note","title":"私有图片笔记","body":"![测试](personal-image:pending:note-image-upload)"}),
    );
    let image = service
        .upload(
            UPLOAD_PERSONAL_IMAGE,
            &[],
            json!({"draft":upload.to_string()}),
            "test.png",
            bytes.get_ref(),
            token,
        )
        .unwrap();
    assert_eq!(
        service
            .upload(
                UPLOAD_PERSONAL_IMAGE,
                &[],
                json!({"draft":upload.to_string()}),
                "test.png",
                bytes.get_ref(),
                token
            )
            .unwrap(),
        image
    );
    let image_id = image["id"].as_i64().unwrap();
    let parameters = [
        ("id", image_id.to_string()),
        ("digest", image["digest"].as_str().unwrap().to_owned()),
    ];
    service
        .authorize_file_download(DOWNLOAD_PERSONAL_IMAGE, &parameters, token)
        .unwrap();
    save(
        service,
        token,
        json!({"id":image_id,"expectedVersion":1,"commandKey":"remove-note-image","itemType":"note","title":"私有图片笔记","body":"已移除图片"}),
    );
    assert_eq!(
        service
            .authorize_file_download(DOWNLOAD_PERSONAL_IMAGE, &parameters, token)
            .unwrap_err()
            .status,
        Some(404)
    );
    let retention = call(service, token, QUERY_FILE_RETENTION, &[], None).unwrap();
    assert!(
        !retention["items"]
            .as_array()
            .unwrap()
            .iter()
            .any(|row| row["archiveClass"] == "personal")
    );
    let overview = call(service, token, GET_PERSONAL_OVERVIEW, &[], None).unwrap();
    assert!(overview["recentNotes"].as_array().unwrap().len() >= 2);
    call(
        service,
        token,
        REMOVE_PERSONAL_ITEM,
        &[],
        Some(json!({"id":image_id,"expectedVersion":2,"commandKey":"delete-image-note"})),
    )
    .unwrap();
    let task = json!({"commandKey":"task-once","itemType":"task","title":"每月核对","dueOn":"2026-01-31","repeat":"monthly","remindAt":"2020-01-01T00:00:00Z","origin":format!("note:{note_id}")});
    let first = save(service, token, task.clone());
    assert_eq!(save(service, token, task.clone()), first);
    let plans = call(
        service,
        token,
        LIST_PERSONAL_ITEMS,
        &[("view", "plans".into())],
        None,
    )
    .unwrap();
    assert_eq!(plans["totalCount"], 1);
    assert_eq!(plans["items"][0]["itemType"], "task");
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
    for (key, completed) in [("today-open", false), ("today-done", true)] {
        save(
            service,
            token,
            json!({"commandKey":key,"itemType":"task","title":key,"dueOn":overview["businessDate"],"completed":completed}),
        );
    }
    let summary = call(service, token, GET_PERSONAL_OVERVIEW, &[], None).unwrap();
    for (view, metric) in [
        ("todayAll", "plannedCount"),
        ("todayCompleted", "completedCount"),
    ] {
        let page = call(
            service,
            token,
            LIST_PERSONAL_ITEMS,
            &[("view", view.into())],
            None,
        )
        .unwrap();
        assert_eq!(page["totalCount"], summary[metric]);
        assert!(page["items"].as_array().unwrap().iter().all(|item| {
            item["dueOn"] == summary["businessDate"]
                && (view != "todayCompleted" || item["completed"] == true)
        }));
    }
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
    information_publication(service, token, other);
    assert!(
        catalog["sources"]
            .as_array()
            .unwrap()
            .iter()
            .all(|s| s["url"] == "")
    );
    assert_eq!(call(service,other,SAVE_INFORMATION_SOURCE,&[],Some(json!({"key":"unauthorized","name":"test","url":"https://example.com/feed","category":"","enabled":false,"expectedVersion":0}))).unwrap_err().status,Some(403));
    let prefs = json!({"sources":["mofcom-trade"],"keywords":"出口，配额","exclude":"广告","market":"","expectedVersion":0});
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
    notebook_groups(service, token, other, readonly);
}

fn information_publication(service: &NativeService, token: &str, other: &str) {
    let manual = json!({"sourceKey":"tax-policies","title":"人工核验的政策","link":"https://www.singlewindow.cn/#/detail?breadNum=bc14&articleId=test-only","summary":"隔离测试摘要","publishedOn":"2026-12-24"});
    if !cfg!(feature = "information") {
        let error = call(service, token, SAVE_MANUAL_INFORMATION, &[], Some(manual)).unwrap_err();
        assert_eq!(error.status, Some(501));
        return;
    }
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
    assert_eq!(call(service,token,SAVE_INFORMATION_SOURCE,&[],Some(json!({"key":"private","name":"test","url":"https://127.0.0.1/feed","category":"","enabled":false,"expectedVersion":0}))).unwrap_err().status,Some(400));
    source_rules(service, token, other);
}

fn notebook_groups(service: &NativeService, owner: &str, other: &str, readonly: &str) {
    for (key, name, completed) in [
        ("notebook-one", "工作记录", false),
        ("notebook-two", "工作记录", true),
        ("notebook-three", "生活随记", false),
        ("unfiled-note", "", false),
    ] {
        save(
            service,
            owner,
            json!({"commandKey":key,"itemType":"note","title":key,"listName":name,"completed":completed}),
        );
    }
    save(
        service,
        other,
        json!({"commandKey":"other-notebook","itemType":"note","title":"私人笔记","listName":"他人私人分类"}),
    );
    save(
        service,
        owner,
        json!({"commandKey":"task-category","itemType":"task","title":"分类任务","listName":"任务专用分类"}),
    );
    let list = |token: &str, query: &[(&str, String)]| {
        call(service, token, LIST_PERSONAL_NOTEBOOKS, query, None).unwrap()
    };
    let first = list(owner, &[("pageSize", "1".into())]);
    let next = list(
        owner,
        &[("pageSize", "1".into()), ("pageNumber", "2".into())],
    );
    assert_eq!(first["totalCount"], 2);
    assert_eq!(first["unfiledCount"], 1);
    assert_eq!(first["items"].as_array().unwrap().len(), 1);
    assert_ne!(first["items"][0]["name"], next["items"][0]["name"]);
    let filtered = list(owner, &[("keyword", "工作".into())]);
    assert_eq!(filtered["items"], json!([{"name":"工作记录","count":2}]));
    assert_eq!(filtered["unfiledCount"], 1);
    assert_eq!(
        list(other, &[])["items"],
        json!([{"name":"他人私人分类","count":1}])
    );
    assert_eq!(list(readonly, &[])["totalCount"], 0);
    let unfiled = call(
        service,
        owner,
        LIST_PERSONAL_ITEMS,
        &[
            ("itemType", "note".into()),
            ("view", "all".into()),
            ("unfiled", "true".into()),
        ],
        None,
    )
    .unwrap();
    assert_eq!(unfiled["totalCount"], 1);
    assert_eq!(unfiled["items"][0]["title"], "unfiled-note");
    assert_eq!(
        call(
            service,
            owner,
            LIST_PERSONAL_ITEMS,
            &[("unfiled", "true".into()), ("listName", "工作记录".into())],
            None
        )
        .unwrap_err()
        .status,
        Some(400)
    );
}
