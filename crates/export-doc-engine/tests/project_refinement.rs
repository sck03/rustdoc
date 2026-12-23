#[path = "support/candidate_contract.rs"]
mod candidate_contract;
#[path = "support/fulfillment_candidates.rs"]
mod fulfillment_candidates;
#[path = "support/native_fixture.rs"]
mod native_fixture;
#[path = "support/approval_fixture.rs"]
mod workflow;
#[path = "support/workflow_commands.rs"]
mod workflow_commands;
use export_doc_engine::engine::NativeService;
#[cfg(feature = "postgres")]
use export_doc_engine::{generated_api::LOGIN, paths::nonce};
#[cfg(feature = "postgres")]
use serde_json::{Value, json};

fn exercise(service: &NativeService, token: &str) {
    candidate_contract::exercise(service, token);
    fulfillment_candidates::exercise(service, token);
}

#[test]
fn sqlite_candidates_and_fulfillment_handover() {
    native_fixture::Fixture::new().run_contract(exercise);
}

#[cfg(feature = "postgres")]
#[test]
#[ignore = "requires an isolated PostgreSQL 18 database"]
fn postgres_candidates_and_fulfillment_handover() {
    let maintenance = std::env::var("EXPORTDOC_TEST_ENGINE_MAINTENANCE").unwrap();
    let app = std::env::var("EXPORTDOC_TEST_ENGINE_APP").unwrap();
    export_doc_storage::Connection::initialize_postgres(&maintenance, "native_owner").unwrap();
    let fixture = native_fixture::Fixture::isolated();
    let root = fixture.root.join("postgres");
    std::fs::create_dir_all(&root).unwrap();
    let paths = export_doc_engine::paths::RuntimePaths::server(&root, &root.join("Data")).unwrap();
    let bootstrap = nonce().unwrap();
    let service =
        NativeService::open_postgres(paths, &app, bootstrap.clone(), Default::default()).unwrap();
    let login: Value = serde_json::from_slice(
        &service
            .dispatch_with_bootstrap(
                LOGIN,
                &[],
                &[],
                Some(json!({"username":"admin","password":"Refinement-Admin-2026"})),
                "",
                &bootstrap,
            )
            .unwrap(),
    )
    .unwrap();
    exercise(&service, login["accessToken"].as_str().unwrap());
    service.close().unwrap();
}
