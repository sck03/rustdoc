use export_doc_storage::{BlobWrite, Connection, ErrorKind, RecordWrite};
#[path = "support/business_query.rs"]
mod business_query;
#[path = "support/capacity_query.rs"]
mod capacity_query;
#[path = "support/communication_query.rs"]
mod communication_query;
#[path = "support/crm_query.rs"]
mod crm_query;
#[path = "support/file_accounting.rs"]
mod file_accounting;
#[path = "support/foundation_query.rs"]
mod foundation_query;
#[path = "support/import_preview_query.rs"]
mod import_preview_query;
#[path = "support/integrity_query.rs"]
mod integrity_query;
#[path = "support/maintenance_query.rs"]
mod maintenance_query;
#[path = "support/normalized_search.rs"]
mod normalized_search;
#[path = "support/oa_period_query.rs"]
mod oa_period_query;
#[path = "support/office_query.rs"]
mod office_query;
#[path = "support/organization_fixture.rs"]
mod organization_fixture;
#[path = "support/organization_query.rs"]
mod organization_query;
#[path = "support/permission_usage.rs"]
mod permission_usage;
#[path = "support/personnel_query.rs"]
mod personnel_query;
#[cfg(feature = "postgres")]
#[path = "support/pool_recovery.rs"]
mod pool_recovery;
#[path = "support/query_plans.rs"]
mod query_plans;
#[path = "support/related_query.rs"]
mod related_query;
#[path = "support/resource_query.rs"]
mod resource_query;
#[path = "support/scaling_query.rs"]
mod scaling_query;
#[path = "support/supplier_overview_query.rs"]
mod supplier_overview_query;
#[path = "support/template_history_query.rs"]
mod template_history_query;
#[path = "support/template_query.rs"]
mod template_query;
#[path = "support/workspace.rs"]
mod test_workspace;
#[path = "support/transaction_cancellation.rs"]
mod transaction_cancellation;
#[path = "support/workflow_fixture.rs"]
mod workflow_fixture;
#[path = "support/workflow_versions.rs"]
mod workflow_versions;
#[path = "support/worklist_query.rs"]
mod worklist_query;
use serde_json::json;
use std::fs;
#[path = "support/workbench.rs"]
mod workbench;
#[test]
fn sqlite_workbench_queries() {
    let root = test_workspace::create("workbench");
    let c = Connection::sqlite(&root.join("store.db")).unwrap();
    workbench::exercise(&c);
    drop(c);
    test_workspace::remove(&root).unwrap();
}
#[cfg(feature = "postgres")]
#[test]
#[ignore = "requires an isolated PostgreSQL 18 database"]
fn postgres_workbench_queries() {
    let url = std::env::var("EXPORTDOC_TEST_POSTGRES_APP").unwrap();
    let c = Connection::postgres(&url).unwrap();
    workbench::exercise(&c);
}

#[test]
fn sqlite_communication_permissions() {
    let root = test_workspace::create("communication-permissions");
    let connection = Connection::sqlite(&root.join("store.db")).unwrap();
    communication_query::exercise(&connection);
    drop(connection);
    test_workspace::remove(&root).unwrap();
}

#[test]
fn sqlite_rejects_earlier_or_duplicate_schema_markers() {
    let root = test_workspace::create("storage-tests");
    for (name, versions) in [
        ("earlier", vec![1_i64]),
        ("previous", vec![export_doc_storage::SCHEMA_VERSION - 1]),
        ("duplicate", vec![export_doc_storage::SCHEMA_VERSION; 2]),
    ] {
        let file = root.join(format!("{name}.db"));
        let raw = rusqlite::Connection::open(&file).unwrap();
        raw.execute("CREATE TABLE schema_version(version INTEGER NOT NULL)", [])
            .unwrap();
        for version in versions {
            raw.execute("INSERT INTO schema_version(version) VALUES(?1)", [version])
                .unwrap();
        }
        drop(raw);
        let result = Connection::sqlite(&file);
        assert!(matches!(result,Err(ref cause) if cause.kind==ErrorKind::Unavailable));
    }
    test_workspace::remove(&root).unwrap();
}
#[test]
fn sqlite_model_and_structure_validation_preserve_rejected_files() {
    let root = test_workspace::create("storage-tests");
    for (name, statement) in [
        ("model", "UPDATE schema_model SET model='unknown-baseline'"),
        ("structure", "DROP INDEX positions_name"),
    ] {
        let file = root.join(format!("{name}.db"));
        drop(Connection::sqlite(&file).unwrap());
        let raw = rusqlite::Connection::open(&file).unwrap();
        raw.execute(statement, []).unwrap();
        drop(raw);
        let before = fs::read(&file).unwrap();
        assert!(Connection::sqlite(&file).is_err());
        assert_eq!(
            fs::read(&file).unwrap(),
            before,
            "rejection must not rewrite a database"
        );
    }
    test_workspace::remove(&root).unwrap();
}

fn single_window_versions(connection: &Connection) {
    connection.begin().unwrap();
    assert_eq!(
        connection
            .single_window_submission_version(12345, "CustomsCoo")
            .unwrap(),
        0
    );
    for (source, business, local, version) in [
        (12345, "CustomsCoo", true, 1),
        (12345, "CustomsCoo", true, 12),
        (12345, "CustomsCoo", true, 3),
        (12345, "CustomsCoo", false, 99),
        (12345, "AgentConsignment", true, 21),
        (12346, "CustomsCoo", true, 31),
    ] {
        connection
            .insert(&RecordWrite::unkeyed(
                "sw-batches",
                &json!({
                    "sourceId":source,"businessType":business,"_sourceLocal":local,
                    "submissionVersion":version,"versionNumber":1,"ownerUserId":1,"companyScope":"DEFAULT","departmentId":"GENERAL","_manifest":{"padding":"x".repeat(100_000)}
                }),
            ))
            .unwrap();
    }
    assert_eq!(
        connection
            .single_window_submission_version(12345, "CustomsCoo")
            .unwrap(),
        12
    );
    assert_eq!(
        connection
            .single_window_submission_version(12345, "AgentConsignment")
            .unwrap(),
        21
    );
    assert_eq!(
        connection
            .single_window_submission_version(12346, "CustomsCoo")
            .unwrap(),
        31
    );
    connection.rollback().unwrap();
    assert_eq!(
        connection
            .single_window_submission_version(12345, "CustomsCoo")
            .unwrap(),
        0
    );
}

fn roundtrip(connection: &Connection) {
    permission_usage::exercise(connection);
    file_accounting::exercise(connection);
    single_window_versions(connection);
    worklist_query::exercise(connection);
    query_plans::exercise(connection);
    normalized_search::exercise(connection);
    foundation_query::exercise(connection);
    maintenance_query::exercise(connection);
    organization_query::exercise(connection);
    template_history_query::exercise(connection);
    integrity_query::exercise(connection);
    related_query::exercise(connection);
    supplier_overview_query::exercise(connection);
    import_preview_query::exercise(connection);
    capacity_query::exercise(connection);
    office_query::exercise(connection);
    oa_period_query::exercise(connection);
    refactor_queries::exercise(connection);
    resource_query::exercise(connection);
    business_query::exercise(connection);
    personnel_query::exercise(connection);
    scaling_query::exercise(connection);
    template_query::exercise(connection);
    communication_query::exercise(connection);
    crm_query::exercise(connection);
    connection.begin().unwrap();
    connection
        .append_audit_details(
            &export_doc_storage::AuditWrite {
                kind: "invoices",
                record_id: 123,
                version: 1,
                action: "create",
                actor_id: 7,
                occurred_at: "2026-09-17T00:00:00Z",
                note: "Business history",
            },
            &json!({"newValues":{"status":"Draft"}}),
        )
        .unwrap();
    connection.commit().unwrap();
    let audit = connection.audit_events(i64::MAX, 20).unwrap();
    assert_eq!(audit[0]["body"]["newValues"]["status"], "Draft");
    let audit_id = audit[0]["id"].as_i64().unwrap();
    connection.begin().unwrap();
    assert_eq!(connection.delete_audits(&[audit_id]).unwrap(), 1);
    connection.rollback().unwrap();
    assert_eq!(connection.audit_events(i64::MAX, 20).unwrap().len(), 1);
    connection.begin().unwrap();
    assert_eq!(connection.delete_audits(&[audit_id]).unwrap(), 1);
    connection.commit().unwrap();
    assert!(connection.audit_events(i64::MAX, 20).unwrap().is_empty());
    assert_eq!(
        connection
            .history(Some("invoices"), Some(123))
            .unwrap()
            .len(),
        1
    );
    let body = json!({"versionNumber":1,"ownerUserId":7,"companyScope":"公司é","departmentId":"销售部","status":"Pending","submissionNumber":1,"amount":123456.789,"items":["零件",null]});
    connection.begin().unwrap();
    let id = connection
        .insert(&RecordWrite {
            kind: "contract",
            identity: Some("唯一记录"),
            body: &body,
        })
        .unwrap();
    connection.set_body(id, &body).unwrap();
    connection
        .set_credential(id, &[1; 32], &[2; 32], 600000)
        .unwrap();
    connection
        .insert_blob(&BlobWrite {
            kind: "document",
            record_id: id,
            file_name: "资料.pdf",
            media_type: "application/pdf",
            digest: "test",
            content: b"%PDF-test",
            created_at: "2026-09-16T00:00:00Z",
        })
        .unwrap();
    connection.commit().unwrap();
    assert_eq!(connection.get("contract", id).unwrap(), Some(body.clone()));
    assert_eq!(
        connection.credential(id).unwrap().unwrap().iterations,
        600000
    );
    assert_eq!(
        connection.blob(id, "document").unwrap().unwrap().content,
        b"%PDF-test"
    );

    connection.begin().unwrap();
    let duplicate = connection
        .insert(&RecordWrite {
            kind: "contract",
            identity: Some("唯一记录"),
            body: &body,
        })
        .unwrap_err();
    assert_eq!(duplicate.kind, ErrorKind::Conflict);
    connection.rollback().unwrap();
    assert_eq!(connection.all("contract").unwrap().len(), 1);

    let mut edited = body.clone();
    edited["versionNumber"] = json!(2);
    connection.begin().unwrap();
    assert!(
        !connection
            .update(
                id,
                99,
                &RecordWrite {
                    kind: "contract",
                    identity: Some("唯一记录"),
                    body: &edited
                }
            )
            .unwrap()
    );
    assert!(
        connection
            .update(
                id,
                1,
                &RecordWrite {
                    kind: "contract",
                    identity: Some("唯一记录"),
                    body: &edited
                }
            )
            .unwrap()
    );
    connection.rollback().unwrap();
    assert_eq!(connection.get("contract", id).unwrap(), Some(body));
    connection.begin().unwrap();
    connection.delete_blobs(id).unwrap();
    assert!(connection.delete("contract", id, 1).unwrap());
    connection.commit().unwrap();
    assert!(connection.credential(id).unwrap().is_none());
    transaction_cancellation::before_commit(connection);
    workflow_fixture::exercise(connection);
    workflow_versions::exercise(connection);
}

#[test]
fn sqlite_transactions_blobs_and_backup_use_one_database() {
    let root = test_workspace::create("storage-tests");
    {
        let connection = Connection::sqlite(&root.join("data.db")).unwrap();
        roundtrip(&connection);
        connection
            .set_settings("settings", 1, &json!({"revision":1,"name":"保存前"}))
            .unwrap();
        connection
            .backup(&root.join("backup.db"), &mut |_| Ok(()))
            .unwrap();
        connection
            .set_settings("settings", 2, &json!({"revision":2,"name":"保存后"}))
            .unwrap();
        let snapshot = Connection::sqlite_read_only(&root.join("backup.db")).unwrap();
        assert_eq!(
            snapshot.settings("settings").unwrap().unwrap()["name"],
            "保存前"
        );
        let missing = root.join("missing.db");
        assert!(export_doc_storage::verify_sqlite_backup(&missing).is_err());
        assert!(!missing.exists());
    }
    test_workspace::remove(&root).unwrap();
}

#[test]
fn sqlite_permission_targets() {
    let root = test_workspace::create("permission-target-tests");
    {
        permission_usage::exercise(&Connection::sqlite(&root.join("data.db")).unwrap());
    }
    test_workspace::remove(&root).unwrap();
}
#[test]
fn sqlite_workflow_version_summaries() {
    let root = test_workspace::create("workflow-version-tests");
    {
        workflow_versions::exercise(&Connection::sqlite(&root.join("data.db")).unwrap());
    }
    test_workspace::remove(&root).unwrap();
}
#[cfg(feature = "postgres")]
#[test]
#[ignore = "requires isolated PostgreSQL 18 roles"]
fn postgres_workflow_version_summaries() {
    let maintenance = std::env::var("EXPORTDOC_TEST_POSTGRES_MAINTENANCE").unwrap();
    let app = std::env::var("EXPORTDOC_TEST_POSTGRES_APP").unwrap();
    Connection::initialize_postgres(&maintenance, "native_owner").unwrap();
    workflow_versions::exercise(&Connection::postgres(&app).unwrap());
}
#[cfg(feature = "postgres")]
#[test]
#[ignore = "requires isolated PostgreSQL 18 roles"]
fn postgres_permission_targets() {
    let maintenance = std::env::var("EXPORTDOC_TEST_POSTGRES_MAINTENANCE").unwrap();
    let app = std::env::var("EXPORTDOC_TEST_POSTGRES_APP").unwrap();
    Connection::initialize_postgres(&maintenance, "native_owner").unwrap();
    permission_usage::exercise(&Connection::postgres(&app).unwrap());
}

#[test]
fn sqlite_business_query_projections_and_counts() {
    let root = test_workspace::create("storage-query-tests");
    {
        let connection = Connection::sqlite(&root.join("data.db")).unwrap();
        business_query::exercise(&connection);
    }
    test_workspace::remove(&root).unwrap();
}

#[cfg(windows)]
#[test]
fn test_directory_cleanup_retries_transient_handles_and_reports_persistent_locks() {
    use std::{os::windows::fs::OpenOptionsExt, time::Duration};

    for release_after in [Some(100), Some(2200), None] {
        let root = test_workspace::create("storage-tests");
        let file = fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .share_mode(0)
            .open(root.join("scanner-held.db"))
            .unwrap();
        if let Some(delay_ms) = release_after {
            let released = std::thread::spawn(move || {
                std::thread::sleep(Duration::from_millis(delay_ms));
                drop(file);
            });
            test_workspace::remove(&root).unwrap();
            released.join().unwrap();
        } else {
            let error =
                test_workspace::remove_with_timeout(&root, Duration::from_millis(100)).unwrap_err();
            assert_eq!(error.raw_os_error(), Some(32));
            assert!(root.exists());
            drop(file);
            test_workspace::remove(&root).unwrap();
        }
        assert!(!root.exists());
    }
}

#[cfg(feature = "postgres")]
#[test]
#[ignore = "requires an isolated PostgreSQL 18 cluster and separate maintenance/app roles"]
fn postgres_matches_the_sqlite_contract_and_holds_the_instance_lock() {
    let maintenance = std::env::var("EXPORTDOC_TEST_POSTGRES_MAINTENANCE")
        .expect("isolated maintenance connection");
    let app = std::env::var("EXPORTDOC_TEST_POSTGRES_APP").expect("isolated app connection");
    Connection::initialize_postgres(&maintenance, "native_owner").unwrap();
    {
        let mut raw = postgres::Client::connect(&maintenance, postgres::NoTls).unwrap();
        raw.batch_execute(r#"SET ROLE native_owner; INSERT INTO settings VALUES ('v5-preserved',1,'{"value":"原有业务数据"}'::jsonb);"#).unwrap();
    }
    Connection::initialize_postgres(&maintenance, "native_owner").unwrap();
    Connection::initialize_postgres(&maintenance, "native_owner").unwrap();
    assert!(
        Connection::postgres(&maintenance).is_err(),
        "maintenance credentials must not serve ordinary requests"
    );
    {
        let connection = Connection::postgres(&app).unwrap();
        assert_eq!(
            connection.settings("v5-preserved").unwrap().unwrap()["value"],
            "原有业务数据"
        );
        assert!(matches!(Connection::postgres(&app), Err(error) if error.kind == ErrorKind::Busy));
        roundtrip(&connection);
        assert_eq!(connection.provider(), "PostgreSQL");
    }
    Connection::postgres(&app).unwrap().health().unwrap();
    transaction_cancellation::during_postgres_commit(&app, &maintenance);
    pool_recovery::exercise(&app, &maintenance);
}

#[test]
fn sqlite_refactor_query_regressions() {
    let root = test_workspace::create("refactor-query-tests");
    {
        let connection = Connection::sqlite(&root.join("store.db")).unwrap();
        oa_period_query::exercise(&connection);
        refactor_queries::exercise(&connection);
        template_query::exercise(&connection);
    }
    test_workspace::remove(&root).unwrap();
}
#[path = "support/refactor_queries.rs"]
mod refactor_queries;

#[cfg(feature = "postgres")]
#[test]
#[ignore = "requires isolated PostgreSQL 18 maintenance and application roles"]
fn postgres_refactor_query_regressions() {
    let maintenance = std::env::var("EXPORTDOC_TEST_POSTGRES_MAINTENANCE").unwrap();
    let app = std::env::var("EXPORTDOC_TEST_POSTGRES_APP").unwrap();
    Connection::initialize_postgres(&maintenance, "native_owner").unwrap();
    let connection = Connection::postgres(&app).unwrap();
    oa_period_query::exercise(&connection);
    refactor_queries::exercise(&connection);
    template_query::exercise(&connection);
}
