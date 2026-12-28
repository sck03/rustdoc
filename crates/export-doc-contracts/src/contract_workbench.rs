//! Reviewed extensions only. The rest of the served document stays frozen.
use serde_json::{Value, json};
pub(super) fn apply(old: &mut Value, current: &Value) {
    crate::native_contract::workbench::permissions(&mut old["x-exportdoc-permissions"]);
    let crm = &mut old["components"]["schemas"]["ApiCrmDashboardDto"];
    crm["properties"]["dueTodayCount"] = json!({"type":"integer"});
    crm["required"]
        .as_array_mut()
        .unwrap()
        .insert(5, json!("dueTodayCount"));
    crm["properties"]["upcomingOpportunityClosings"]["items"] =
        json!({"$ref":"#/components/schemas/OpportunityClosing"});
    for name in [
        "PersonalStep",
        "PersonalItem",
        "PersonalSave",
        "PersonalRemoval",
        "PersonalCommandReceipt",
        "PersonalImageResult",
        "PersonalSummary",
        "PersonalOverview",
        "PersonalPage",
        "PersonalNotebook",
        "PersonalNotebookPage",
        "InformationSource",
        "SourceSettings",
        "InformationArticle",
        "InformationPage",
        "InformationPreferences",
        "SaveInformationPreferences",
        "InformationCatalog",
        "ArticleState",
        "SourcePreview",
        "InformationSample",
        "SourceRefresh",
        "ManualInformation",
        "WorkspaceResult",
        "OpportunityClosing",
    ] {
        let schema = &current["components"]["schemas"][name];
        assert!(old["components"]["schemas"].get(name).is_none());
        assert_eq!(schema["type"], "object", "{name}");
        if !name.ends_with("Page") {
            assert_eq!(schema["additionalProperties"], false, "{name}");
        }
        old["components"]["schemas"][name] = schema.clone();
    }
    let fields = current["components"]["schemas"]["OpportunityClosing"]["properties"]
        .as_object()
        .unwrap();
    assert_eq!(fields.len(), 8);
    assert!(fields.keys().all(|key| !key.contains("product")));
    for (path, id, action) in [
        ("information/manual", "SaveManualInformation", "manage"),
        ("personal", "ListPersonalItems", "view"),
        ("personal/notebooks", "ListPersonalNotebooks", "view"),
        ("personal/overview", "GetPersonalOverview", "view"),
        (
            "personal/commands/{commandKey}",
            "GetPersonalCommandReceipt",
            "view",
        ),
        ("personal/save", "SavePersonalItem", "operate"),
        ("personal/remove", "RemovePersonalItem", "operate"),
        ("information", "ListInformation", "view"),
        ("information/catalog", "GetInformationCatalog", "view"),
        (
            "information/preferences",
            "SaveInformationPreferences",
            "operate",
        ),
        ("information/state", "SetArticleState", "operate"),
        ("information/source", "SaveInformationSource", "manage"),
        ("information/preview", "PreviewInformationSource", "manage"),
        ("information/refresh", "RefreshInformationSource", "manage"),
    ] {
        let key = if path.starts_with("personal") {
            "common.personal"
        } else {
            "common.information"
        };
        let url = format!("/api/{path}");
        assert!(old["paths"].get(&url).is_none());
        let new = &current["paths"][&url];
        assert_eq!(new.as_object().unwrap().len(), 1);
        let op = &new[if action == "view" { "get" } else { "post" }];
        assert_eq!(op["operationId"], id);
        if id == "ListPersonalNotebooks" {
            let parameters = op["parameters"]
                .as_array()
                .unwrap()
                .iter()
                .map(|parameter| parameter["name"].clone())
                .collect::<Vec<_>>();
            assert_eq!(
                parameters,
                vec![json!("keyword"), json!("pageNumber"), json!("pageSize")]
            );
        }
        let resources = if action == "view" {
            json!([{"resourceKey":key,"actions":["view"],"administratorOnly":false}])
        } else {
            json!([{"resourceKey":key,"actions":["view"],"administratorOnly":false},{"resourceKey":key,"actions":[action],"administratorOnly":false}])
        };
        assert_eq!(
            op["x-exportdoc-policy"],
            json!({"requiresAuthentication":true,"requiresDesktopAccess":true,"requiresLicense":true,
        "access":{"match":"All","resources":resources}})
        );
        assert_eq!(
            op["security"],
            json!([{"BearerAuth":[],"DesktopAccess":[]}])
        );
        for status in ["200", "400", "401", "403", "409", "429", "503", "504"] {
            assert!(op["responses"][status].is_object(), "{id} {status}");
        }
        if action != "view" {
            assert_eq!(op["requestBody"]["x-exportdoc-max-bytes"], 131072);
        }
        old["paths"][url] = new.clone();
    }
    for (path, method, related) in [
        ("/api/personal/images", "post", "/api/personal/save"),
        ("/api/personal/{id}/images/{digest}", "get", "/api/personal"),
        ("/api/information/feed", "get", "/api/information"),
    ] {
        assert!(old["paths"].get(path).is_none());
        assert_eq!(
            current["paths"][path][method]["x-exportdoc-policy"],
            current["paths"][related][method]["x-exportdoc-policy"],
            "{path}"
        );
        old["paths"][path] = current["paths"][path].clone();
    }
}
