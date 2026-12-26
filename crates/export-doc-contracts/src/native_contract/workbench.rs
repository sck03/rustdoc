//! Account-private planning and shared publication are separate permission domains.
use super::{model::*, policies, responses, schema_shapes};
use serde_json::{Value, json};

const PERSONAL: &str = "common.personal";
const NEWS: &str = "common.information";

pub(crate) fn permissions(result: &mut Value) {
    for (key, name, order) in [(PERSONAL, "我的工作台", 310), (NEWS, "行业资讯", 320)] {
        let module = json!({"key":key,"name":name,"group":"工作台","workspace":"common","sortOrder":order,"isTechnical":false});
        result["modules"]
            .as_array_mut()
            .unwrap()
            .push(module.clone());
        let mut res = module;
        res["moduleKey"] = json!(key);
        res["unitAssignable"] = json!(true);
        res["workflowResource"] = json!(false);
        res["supportsDataScope"] = json!(false);
        res["scopeDescription"] = json!(if key == PERSONAL {
            "仅限本人事项和提醒"
        } else {
            "公开资讯，阅读状态仅限本人"
        });
        let mut actions = vec![
            super::metadata_values::Definitions::v10(),
            super::metadata_values::Definitions::v19(),
        ];
        if key == NEWS {
            actions[1]["description"] = json!("管理本人订阅、已读和收藏");
            let mut manage = super::metadata_values::Definitions::v20();
            manage["name"] = json!("来源管理");
            manage["description"] = json!("维护公共来源、采集和登记原文");
            actions.push(manage);
        } else {
            actions[1]["description"] = json!("编辑和删除本人安排、日程与笔记，完成提醒事项");
        }
        res["actions"] = Value::Array(actions);
        result["resources"].as_array_mut().unwrap().push(res);
        for edition in result["editions"].as_object_mut().unwrap().values_mut() {
            edition.as_array_mut().unwrap().push(json!(key));
        }
        for role in result["roles"].as_array_mut().unwrap() {
            let admin = role["code"] == "Admin";
            let grants = role["grants"].as_array_mut().unwrap();
            for action in ["view", "operate", "manage"] {
                if action != "manage" || (key == NEWS && admin) {
                    grants.push(json!({"resourceKey":key,"action":action,"dataScope":"all"}));
                }
            }
        }
    }
}

fn sealed(fields: Vec<(&'static str, Schema)>) -> Schema {
    let required = fields.iter().map(|(k, _)| *k).collect();
    o(fields)
        .required(required)
        .additional(Additional::Allowed(false))
}
fn len(n: u64) -> Schema {
    s().max_length(n)
}
fn personal() -> Vec<(&'static str, Schema)> {
    vec![
        ("itemType", len(10)),
        ("title", len(180)),
        ("body", len(12000)),
        ("listName", len(60)),
        ("tags", len(256)),
        ("steps", a(r("PersonalStep")).max_items(60)),
        ("priority", i().minimum(num("0")).maximum(num("3"))),
        ("pinned", b()),
        ("completed", b()),
        ("dueOn", len(10)),
        ("startAt", len(40)),
        ("endAt", len(40)),
        ("remindAt", len(40)),
        ("repeat", len(12)),
        ("afterCompletion", b()),
        ("skipDates", a(len(10)).max_items(120)),
        ("origin", len(200)),
        ("originContext", len(180)),
    ]
}
fn revision() -> Vec<(&'static str, Schema)> {
    vec![
        ("id", i()),
        ("expectedVersion", i()),
        ("commandKey", len(128)),
    ]
}
fn source(response: bool) -> Schema {
    let mut fields = vec![
        ("key", len(64)),
        ("name", len(80)),
        ("url", len(1024)),
        ("category", len(60)),
        ("enabled", b()),
        ("expectedVersion", i()),
    ];
    let required = fields.iter().map(|(key, _)| *key).collect();
    fields.push((
        "parser",
        s().default_value(json!("auto"))
            .enumeration(Enumeration::Values(vec![
                json!("auto"),
                json!("html"),
                json!("json"),
            ]))
            .description("auto 读取订阅或内置栏目，html 使用静态网页选择器"),
    ));
    for (key, description) in [
        ("entrySelector", "网页模式必填，匹配每条资讯的容器"),
        ("titleSelector", "网页模式必填，匹配容器内标题"),
        ("linkSelector", "网页模式必填，匹配容器内带 href 的原文链接"),
        ("summarySelector", "可选，匹配容器内摘要"),
        (
            "dateSelector",
            "可选，匹配容器内的 YYYY-MM-DD 或带时区的 RFC 3339 时间",
        ),
    ] {
        fields.push((
            key,
            len(256).default_value(json!("")).description(description),
        ));
    }
    for (key, default, maximum) in [
        ("encoding", "auto", 20),
        ("timeZone", "", 100),
        ("nextSelector", "", 256),
        ("entryPointer", "", 256),
        ("titlePointer", "/title", 256),
        ("linkPointer", "/url", 256),
        ("summaryPointer", "/summary", 256),
        ("datePointer", "/date", 256),
    ] {
        fields.push((key, len(maximum).default_value(json!(default))));
    }
    fields.push((
        "maxPages",
        i().minimum(num("1"))
            .maximum(num("3"))
            .default_value(json!(1)),
    ));
    if !response {
        return o(fields)
            .required(required)
            .additional(Additional::Allowed(false));
    }
    fields.extend([
        ("format", s()),
        ("checkedAt", s()),
        ("successAt", s()),
        ("error", s()),
        ("nextCheck", s()),
        ("count", i()),
    ]);
    sealed(fields)
}
fn preferences() -> Vec<(&'static str, Schema)> {
    vec![
        ("sources", a(len(64)).max_items(64)),
        ("keywords", len(300)),
        ("exclude", len(300)),
        ("market", len(100)),
    ]
}
pub(super) fn schemas() -> Vec<(&'static str, Schema)> {
    let mut item = personal();
    item.extend([("id", i()), ("versionNumber", i()), ("updatedAt", s())]);
    let mut edit = personal();
    edit.extend(revision());
    let mut prefs = preferences();
    prefs.push(("versionNumber", i()));
    let mut save = preferences();
    save.push(("expectedVersion", i()));
    vec![
        (
            "PersonalStep",
            sealed(vec![("text", len(240)), ("done", b())]),
        ),
        ("PersonalItem", sealed(item)),
        ("PersonalSave", sealed(edit)),
        ("PersonalRemoval", sealed(revision())),
        (
            "PersonalCommandReceipt",
            sealed(vec![
                ("found", b()),
                ("operation", s()),
                ("id", i()),
                ("versionNumber", i()),
                ("digest", s()),
            ]),
        ),
        (
            "PersonalImageResult",
            sealed(vec![("id", i()), ("versionNumber", i()), ("digest", s())]),
        ),
        (
            "PersonalSummary",
            sealed(vec![("id", i()), ("title", s()), ("updatedAt", s())]),
        ),
        (
            "PersonalOverview",
            sealed(vec![
                ("businessDate", s()),
                ("plannedCount", i()),
                ("completedCount", i()),
                ("overdueCount", i()),
                ("reminderCount", i()),
                ("recentNotes", a(r("PersonalSummary"))),
            ]),
        ),
        ("PersonalPage", schema_shapes::office_page("PersonalItem")),
        (
            "PersonalNotebook",
            sealed(vec![("name", len(60)), ("count", i().format("int64"))]),
        ),
        (
            "PersonalNotebookPage",
            o(vec![
                ("items", a(r("PersonalNotebook"))),
                ("totalCount", i().format("int64")),
                ("pageNumber", i().format("int64")),
                ("pageSize", i().format("int64")),
                ("unfiledCount", i().format("int64")),
            ])
            .required(vec![
                "items",
                "totalCount",
                "pageNumber",
                "pageSize",
                "unfiledCount",
            ]),
        ),
        ("InformationSource", source(true)),
        ("SourceSettings", source(false)),
        (
            "InformationArticle",
            sealed(vec![
                ("id", i()),
                ("title", s()),
                ("link", s()),
                ("summary", s()),
                ("source", s()),
                ("category", s()),
                ("sourceKeys", a(s())),
                ("categories", a(s())),
                ("publishedAt", s()),
                ("fetchedAt", s()),
                ("official", b()),
                ("corrected", b()),
                ("read", b()),
                ("favorite", b()),
                ("versionNumber", i()),
            ]),
        ),
        (
            "InformationPage",
            schema_shapes::office_page("InformationArticle"),
        ),
        ("InformationPreferences", sealed(prefs)),
        ("SaveInformationPreferences", sealed(save)),
        (
            "InformationCatalog",
            sealed(vec![
                ("sources", a(r("InformationSource"))),
                ("preferences", r("InformationPreferences")),
            ]),
        ),
        (
            "ArticleState",
            sealed(vec![
                ("id", i()),
                ("read", b()),
                ("favorite", b()),
                ("expectedVersion", i()),
            ]),
        ),
        (
            "SourcePreview",
            sealed(vec![
                ("items", a(r("InformationSample"))),
                ("count", i()),
                ("rejectedCount", i()),
                ("warnings", a(s())),
            ]),
        ),
        (
            "InformationSample",
            sealed(vec![
                ("title", s()),
                ("link", s()),
                ("summary", s()),
                ("publishedAt", s()),
            ]),
        ),
        ("SourceRefresh", sealed(vec![("key", len(64))])),
        (
            "ManualInformation",
            sealed(vec![
                ("sourceKey", len(64)),
                ("title", len(240)),
                ("link", len(1024)),
                ("summary", len(600)),
                ("publishedOn", len(10)),
            ]),
        ),
        (
            "WorkspaceResult",
            sealed(vec![("id", i()), ("versionNumber", i())]),
        ),
        (
            "OpportunityClosing",
            sealed(vec![
                ("id", i()),
                ("customerName", s()),
                ("title", s()),
                ("currency", s()),
                ("estimatedAmount", s()),
                ("probabilityPercent", i()),
                ("stage", s()),
                ("expectedCloseDate", s().format("date")),
            ]),
        ),
    ]
}
fn page() -> Vec<Parameter> {
    vec![
        p("view", "query", None, len(20)),
        p("keyword", "query", None, len(120)),
        p("pageNumber", "query", None, i()),
        p("pageSize", "query", None, i()),
        p("id", "query", None, i()),
    ]
}
pub(super) fn endpoints() -> Vec<Endpoint> {
    let mut items = page();
    for key in ["from", "until", "listName", "origin", "itemType"] {
        items.push(p(key, "query", None, len(200)));
    }
    items.push(p(
        "unfiled",
        "query",
        None,
        b().description("仅查询没有分类的个人记录，不能同时指定 listName"),
    ));
    items.push(p(
        "summary",
        "query",
        None,
        b().description("列表正文仅返回前 120 字符；指定 id 的详情始终返回完整正文"),
    ));
    let mut articles = page();
    for key in ["source", "category", "market"] {
        articles.push(p(key, "query", None, len(80)));
    }
    articles.push(p("unread", "query", None, b()));
    let mut endpoints = vec![
        route(
            "get",
            "/api/information/feed",
            "DownloadInformationFeed",
            responses::reply(
                "200",
                "application/rss+xml",
                Some(s().format("binary")),
                &["400", "401", "403", "429", "503", "504"],
                &[],
            ),
            policies::action(NEWS, "view"),
            None,
            None,
        ),
        route(
            "get",
            "/api/personal/overview",
            "GetPersonalOverview",
            responses::secured_json(r("PersonalOverview")),
            policies::action(PERSONAL, "view"),
            None,
            None,
        ),
        route(
            "get",
            "/api/personal/commands/{commandKey}",
            "GetPersonalCommandReceipt",
            responses::secured_json(r("PersonalCommandReceipt")),
            policies::action(PERSONAL, "view"),
            Some(vec![p(
                "commandKey",
                "path",
                Some(true),
                len(128).min_length(8),
            )]),
            None,
        ),
        route(
            "post",
            "/api/personal/images",
            "UploadPersonalImage",
            responses::secured_json(r("PersonalImageResult")),
            policies::rule(
                (true, true, true),
                policies::access("All", &[(PERSONAL, &["view", "operate"], false)]),
            ),
            None,
            None,
        )
        .body(
            true,
            std::collections::BTreeMap::from([(
                "multipart/form-data",
                Media {
                    schema: o(vec![("file", s().format("binary")), ("draft", len(131072))])
                        .required(vec!["file", "draft"]),
                },
            )]),
        )
        .body_limit(6 * 1024 * 1024),
        route(
            "get",
            "/api/personal/{id}/images/{digest}",
            "DownloadPersonalImage",
            responses::reply(
                "200",
                "application/octet-stream",
                Some(s().format("binary")),
                &["400", "401", "403", "404", "409", "429", "503", "504"],
                &[],
            ),
            policies::action(PERSONAL, "view"),
            Some(vec![
                p("id", "path", Some(true), i().minimum(num("1"))),
                p("digest", "path", Some(true), len(64).min_length(64)),
            ]),
            None,
        ),
        route(
            "get",
            "/api/personal/notebooks",
            "ListPersonalNotebooks",
            responses::secured_json(r("PersonalNotebookPage")),
            policies::action(PERSONAL, "view"),
            Some(vec![
                p("keyword", "query", None, len(120)),
                p("pageNumber", "query", None, i()),
                p("pageSize", "query", None, i()),
            ]),
            None,
        ),
        route(
            "get",
            "/api/personal",
            "ListPersonalItems",
            responses::secured_json(r("PersonalPage")),
            policies::action(PERSONAL, "view"),
            Some(items),
            None,
        ),
        route(
            "get",
            "/api/information",
            "ListInformation",
            responses::secured_json(r("InformationPage")),
            policies::action(NEWS, "view"),
            Some(articles),
            None,
        ),
        route(
            "get",
            "/api/information/catalog",
            "GetInformationCatalog",
            responses::secured_json(r("InformationCatalog")),
            policies::action(NEWS, "view"),
            None,
            None,
        ),
    ];
    for (path, id, resource, action, body, reply) in [
        (
            "/api/information/manual",
            "SaveManualInformation",
            NEWS,
            "manage",
            "ManualInformation",
            "WorkspaceResult",
        ),
        (
            "/api/personal/save",
            "SavePersonalItem",
            PERSONAL,
            "operate",
            "PersonalSave",
            "WorkspaceResult",
        ),
        (
            "/api/personal/remove",
            "RemovePersonalItem",
            PERSONAL,
            "operate",
            "PersonalRemoval",
            "WorkspaceResult",
        ),
        (
            "/api/information/preferences",
            "SaveInformationPreferences",
            NEWS,
            "operate",
            "SaveInformationPreferences",
            "WorkspaceResult",
        ),
        (
            "/api/information/state",
            "SetArticleState",
            NEWS,
            "operate",
            "ArticleState",
            "WorkspaceResult",
        ),
        (
            "/api/information/source",
            "SaveInformationSource",
            NEWS,
            "manage",
            "SourceSettings",
            "WorkspaceResult",
        ),
        (
            "/api/information/preview",
            "PreviewInformationSource",
            NEWS,
            "manage",
            "SourceSettings",
            "SourcePreview",
        ),
        (
            "/api/information/refresh",
            "RefreshInformationSource",
            NEWS,
            "manage",
            "SourceRefresh",
            "SourcePreview",
        ),
    ] {
        let policy = policies::rule(
            (true, true, true),
            policies::access(
                "All",
                &[(resource, &["view"], false), (resource, &[action], false)],
            ),
        );
        endpoints.push(
            route(
                "post",
                path,
                id,
                responses::secured_json(r(reply)),
                policy,
                None,
                Some(r(body)),
            )
            .body_limit(131072),
        );
    }
    endpoints
}
