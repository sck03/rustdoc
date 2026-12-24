#[path = "support/native_fixture.rs"]
mod native_fixture;
#[path = "support/workbench_contract.rs"]
mod workbench_contract;
#[test]
fn account_private_planning_and_subscription_contract() {
    native_fixture::Fixture::new().run_contract(workbench_contract::exercise);
}
#[test]
fn personal_planning_is_available_in_both_desktop_editions() {
    use export_doc_engine::{contracts, generated_api::*};
    use serde_json::{Value, json};
    for edition in ["Document", "Sales"] {
        let fixture = native_fixture::Fixture::edition(edition);
        let body = contracts::overlay(
            contracts::object(SAVE_PERSONAL_ITEM.id, true),
            &json!({"itemType":"task","title":"版本事项","commandKey":"edition-item"}),
        );
        let reply: Value = fixture
            .client()
            .json(SAVE_PERSONAL_ITEM, &[], &[], Some(body))
            .unwrap();
        assert!(reply["id"].as_i64().unwrap() > 0);
    }
}

#[cfg(feature = "postgres")]
#[test]
#[ignore = "requires an isolated PostgreSQL 18 database"]
fn postgres_account_private_workbench_contract() {
    use export_doc_engine::{
        engine::NativeService,
        generated_api::LOGIN,
        paths::{RuntimePaths, nonce},
    };
    use export_doc_storage::Connection;
    use serde_json::{Value, json};
    let maintenance = std::env::var("EXPORTDOC_TEST_WORKBENCH_MAINTENANCE").unwrap();
    let app = std::env::var("EXPORTDOC_TEST_WORKBENCH_APP").unwrap();
    Connection::initialize_postgres(&maintenance, "native_owner").unwrap();
    let root = native_fixture::Fixture::isolated();
    let paths =
        RuntimePaths::server(&root.paths.app_root, &root.paths.data_root.join("Data")).unwrap();
    let bootstrap = nonce().unwrap();
    let service =
        NativeService::open_postgres(paths, &app, bootstrap.clone(), Default::default()).unwrap();
    let login: Value = serde_json::from_slice(
        &service
            .dispatch_with_bootstrap(
                LOGIN,
                &[],
                &[],
                Some(json!({"username":"admin","password":"Native-Admin-2026"})),
                "",
                &bootstrap,
            )
            .unwrap(),
    )
    .unwrap();
    workbench_contract::exercise(&service, login["accessToken"].as_str().unwrap());
    service.close().unwrap();
}
