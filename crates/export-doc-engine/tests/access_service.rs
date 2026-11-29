#[path = "support/account_lifecycle_contract.rs"]
mod account_lifecycle_contract;
#[path = "support/native_fixture.rs"]
mod native_fixture;
use export_doc_engine::{contracts, generated_api::*};
use serde_json::{Value, json};

#[test]
fn account_deletion_requires_handover_and_revokes_missing_identities() {
    native_fixture::Fixture::new()
        .client()
        .run_contract(account_lifecycle_contract::exercise);
}

#[test]
fn permission_catalog_preserves_builtin_rules_and_explains_effective_scopes() {
    let fixture = native_fixture::Fixture::new();
    let catalog = fixture.request(LIST_PERMISSION_TEMPLATES, None, None);
    export_doc_contracts::validation::response(LIST_PERMISSION_TEMPLATES.id, &catalog).unwrap();
    let admin = catalog["templates"]
        .as_array()
        .unwrap()
        .iter()
        .find(|row| row["code"] == "Admin")
        .unwrap();
    let result: Result<Value, _> = fixture.client().json(
        UPDATE_PERMISSION_TEMPLATE,
        &[("id", admin["id"].to_string())],
        &[],
        Some(json!({
            "id":admin["id"],"code":"Admin","name":"改名","description":"","isActive":false,
            "grants":[],"expectedVersion":admin["versionNumber"],
        })),
    );
    assert_eq!(result.unwrap_err().status, Some(409));
    let result: Result<Value, _> = fixture.client().json(
        DELETE_PERMISSION_TEMPLATE,
        &[("id", admin["id"].to_string())],
        &[("expectedVersion", admin["versionNumber"].to_string())],
        None,
    );
    assert_eq!(result.unwrap_err().status, Some(409));
    let request = json!({"code":"DOC-TEAM","name":"部门单证","description":"业务权限方案","isActive":true,"isSystem":true,
        "grants":[{"resourceKey":"document.invoices","action":"view","dataScope":"department"}]});
    let saved = fixture.create(CREATE_PERMISSION_TEMPLATE, request.clone());
    assert_eq!(saved["isSystem"], false);
    assert!(
        saved["effectiveGrants"]
            .as_array()
            .unwrap()
            .iter()
            .any(|grant| grant["source"] == "dependency"
                && grant["sourceResourceKey"] == "document.invoices"
                && grant["dataScope"] == "department")
    );
    export_doc_contracts::validation::response(CREATE_PERMISSION_TEMPLATE.id, &saved).unwrap();
    for grants in [
        json!([{"resourceKey":"system.users","action":"manage","dataScope":"all"}]),
        json!([{"resourceKey":"common.product-reference","action":"view","dataScope":"all"}]),
        json!([{"resourceKey":"document.invoices","action":"view","dataScope":"invalid"}]),
    ] {
        let mut bad = contracts::overlay(
            contracts::object(CREATE_PERMISSION_TEMPLATE.id, true),
            &request,
        );
        bad["code"] = json!("BAD");
        bad["grants"] = grants;
        assert_eq!(
            fixture
                .client()
                .json::<Value>(CREATE_PERMISSION_TEMPLATE, &[], &[], Some(bad))
                .unwrap_err()
                .status,
            Some(400)
        );
    }
    let saved = fixture.client().publish_scheme(saved);
    let user = fixture.create(CREATE_USER_ACCOUNT, json!({"username":"scheme-user","fullName":"权限验收","role":"User",
        "permissionTemplateId":saved["id"],"permissionSchemeVersion":saved["publishedVersion"],"companyScope":"DEFAULT","departmentId":"GENERAL","isActive":true,"resetPassword":"Scope-Test-2026"}));
    assert!(user["user"]["id"].as_i64().is_some());
    let user_list = fixture.request(LIST_USERS, None, None);
    let account = user_list["users"]
        .as_array()
        .unwrap()
        .iter()
        .find(|row| row["username"] == "scheme-user")
        .unwrap();
    assert_eq!(account["permissionTemplateName"], "部门单证");
    let result: Result<Value, _> = fixture.client().json(
        DELETE_PERMISSION_TEMPLATE,
        &[("id", saved["id"].to_string())],
        &[("expectedVersion", saved["versionNumber"].to_string())],
        None,
    );
    assert_eq!(result.unwrap_err().status, Some(409));
}

#[test]
fn permission_target_endpoint_matches_persisted_bindings_and_denies_unprivileged_accounts() {
    let fixture = native_fixture::Fixture::new();
    let scheme = fixture.create(
        CREATE_PERMISSION_TEMPLATE,
        json!({"code":"TARGETS","name":"Targets","isActive":true,"grants":[]}),
    );
    fixture.request(PUBLISH_PERMISSION_SCHEME,None,Some(json!({"schemeId":scheme["id"].to_string(),"expectedVersion":scheme["versionNumber"],"note":"target regression","commandKey":"targets-publish-20261129"})));
    let saved = fixture.create(CREATE_USER_ACCOUNT,json!({"username":"target-reader","fullName":"Target reader","role":"User","companyScope":"DEFAULT","departmentId":"GENERAL","isActive":true,"resetPassword":"Target-Reader-2026","permissionTemplateId":scheme["id"],"permissionSchemeVersion":1}));
    let query = [
        ("schemeId", scheme["id"].to_string()),
        ("kind", "Account".into()),
        ("pageSize", "1".into()),
    ];
    let page: Value = fixture
        .client()
        .json(GET_PERMISSION_SCHEME_TARGETS, &[], &query, None)
        .unwrap();
    export_doc_contracts::validation::response(GET_PERMISSION_SCHEME_TARGETS.id, &page).unwrap();
    assert_eq!(page["totalCount"], 1);
    assert_eq!(page["items"][0]["id"], saved["user"]["id"].to_string());
    assert_eq!(
        page["items"][0]["expectedVersion"],
        saved["user"]["versionNumber"]
    );
    let (worker, _) = fixture
        .client()
        .login("target-reader".into(), "Target-Reader-2026".into())
        .unwrap();
    let denied = worker.json::<Value>(GET_PERMISSION_SCHEME_TARGETS, &[], &query, None);
    assert_eq!(denied.unwrap_err().status, Some(403));
}
