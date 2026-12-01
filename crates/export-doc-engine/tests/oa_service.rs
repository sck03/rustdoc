#[path = "support/appointment_contract.rs"]
mod appointment_contract;
#[path = "support/approval_contract.rs"]
mod approval_contract;
#[path = "support/handling_contract.rs"]
mod handling_contract;
#[path = "support/material_contract.rs"]
mod material_contract;
#[path = "support/native_fixture.rs"]
mod native_fixture;
#[path = "support/oa_archive_contract.rs"]
mod oa_archive_contract;
#[path = "support/oa_contract.rs"]
mod oa_contract;
#[path = "support/oa_integration_contract.rs"]
mod oa_integration_contract;
#[path = "support/oa_review_contract.rs"]
mod oa_review_contract;
#[path = "support/organization_workflow_contract.rs"]
mod organization_workflow_contract;
#[path = "support/permission_identity_contract.rs"]
mod permission_identity_contract;
#[path = "support/personnel_scope_contract.rs"]
mod personnel_scope_contract;
#[path = "support/unit_contract.rs"]
mod unit_contract;
#[path = "support/workflow_operations_contract.rs"]
mod workflow_operations_contract;
use export_doc_engine::{engine::NativeService, generated_api::*, paths::nonce};
use serde_json::{Value, json};
#[path = "support/advanced_workflow_contract.rs"]
mod advanced_workflow_contract;
#[path = "support/custom_oa_contract.rs"]
mod custom_oa_contract;
#[test]
fn custom_applications_publish_submit_and_preserve_versions() {
    let mut fixture = native_fixture::Fixture::new();
    fixture.client.take();
    let service = NativeService::open(fixture.paths.clone()).unwrap();
    let login = oa_contract::call(
        &service,
        "",
        LOGIN,
        0,
        Some(json!({"username":"admin","password":""})),
    )
    .unwrap();
    custom_oa_contract::exercise(&service, login["accessToken"].as_str().unwrap());
    service.close().unwrap();
}
#[test]
fn advanced_duties_subflow_outputs_and_fulfillment_execute_on_sqlite() {
    let mut fixture = native_fixture::Fixture::new();
    fixture.client.take();
    fixture.paths.font_path = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../Resources/Fonts/OpenSource/NotoSansCJKsc-Regular.otf")
        .canonicalize()
        .unwrap();
    let service = NativeService::open(fixture.paths.clone()).unwrap();
    let login = oa_contract::call(
        &service,
        "",
        LOGIN,
        0,
        Some(json!({"username":"admin","password":""})),
    )
    .unwrap();
    advanced_workflow_contract::exercise(&service, login["accessToken"].as_str().unwrap());
    service.close().unwrap();
}

#[test]
fn participation_limits_and_same_department_appointments_are_consistent() {
    let mut fixture = native_fixture::Fixture::new();
    fixture.client.take();
    let service = NativeService::open(fixture.paths.clone()).unwrap();
    let login = oa_contract::call(
        &service,
        "",
        LOGIN,
        0,
        Some(json!({"username":"admin","password":""})),
    )
    .unwrap();
    oa_review_contract::exercise(&service, login["accessToken"].as_str().unwrap());
    service.close().unwrap();
}

#[test]
fn revisions_preserve_task_authority_signatures_and_command_receipts() {
    let mut fixture = native_fixture::Fixture::new();
    fixture.client.take();
    let service = NativeService::open(fixture.paths.clone()).unwrap();
    let login = oa_contract::call(
        &service,
        "",
        LOGIN,
        0,
        Some(json!({"username":"admin","password":""})),
    )
    .unwrap();
    workflow_operations_contract::exercise(&service, login["accessToken"].as_str().unwrap());
    service.close().unwrap();
}

#[test]
fn add_signer_candidates_match_fulfillment_action_permissions() {
    let mut fixture = native_fixture::Fixture::new();
    fixture.client.take();
    let service = NativeService::open(fixture.paths.clone()).unwrap();
    let login = oa_contract::call(
        &service,
        "",
        LOGIN,
        0,
        Some(json!({"username":"admin","password":""})),
    )
    .unwrap();
    workflow_operations_contract::fulfillment_candidates(
        &service,
        login["accessToken"].as_str().unwrap(),
    );
    service.close().unwrap();
}

#[test]
fn material_projection_protects_details_inboxes_history_and_archives() {
    let mut fixture = native_fixture::Fixture::new();
    fixture.client.take();
    let service = NativeService::open(fixture.paths.clone()).unwrap();
    let login = oa_contract::call(
        &service,
        "",
        LOGIN,
        0,
        Some(json!({"username":"admin","password":""})),
    )
    .unwrap();
    material_contract::exercise(&service, login["accessToken"].as_str().unwrap());
    service.close().unwrap();
}

#[test]
fn employee_schemes_and_public_management_identity_keep_unit_boundaries() {
    let mut fixture = native_fixture::Fixture::new();
    fixture.client.take();
    let service = NativeService::open(fixture.paths.clone()).unwrap();
    let login = oa_contract::call(
        &service,
        "",
        LOGIN,
        0,
        Some(json!({"username":"admin","password":""})),
    )
    .unwrap();
    permission_identity_contract::exercise(&service, login["accessToken"].as_str().unwrap());
    service.close().unwrap();
}

#[test]
fn appointment_policy_resource_inbox_and_archived_documents_share_the_contract() {
    let mut fixture = native_fixture::Fixture::new();
    fixture.client.take();
    fixture.paths.font_path = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../Resources/Fonts/OpenSource/NotoSansCJKsc-Regular.otf")
        .canonicalize()
        .unwrap();
    let service = NativeService::open(fixture.paths.clone()).unwrap();
    let login = oa_contract::call(
        &service,
        "",
        LOGIN,
        0,
        Some(json!({"username":"admin","password":""})),
    )
    .unwrap();
    appointment_contract::exercise(&service, login["accessToken"].as_str().unwrap());
    service.close().unwrap();
}

#[test]
fn unit_identity_scoped_administration_and_cross_company_approval() {
    let mut fixture = native_fixture::Fixture::new();
    fixture.client.take();
    let service = NativeService::open(fixture.paths.clone()).unwrap();
    let login = oa_contract::call(
        &service,
        "",
        LOGIN,
        0,
        Some(json!({"username":"admin","password":""})),
    )
    .unwrap();
    unit_contract::exercise(&service, login["accessToken"].as_str().unwrap());
    service.close().unwrap();
}

#[test]
fn submitted_versions_originals_and_stored_pdf_survive_draft_changes() {
    let mut fixture = native_fixture::Fixture::new();
    let employee = fixture.employee();
    fixture.client.take();
    fixture.paths.font_path = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../Resources/Fonts/OpenSource/NotoSansCJKsc-Regular.otf")
        .canonicalize()
        .unwrap();
    let service = NativeService::open(fixture.paths.clone()).unwrap();
    let login = oa_contract::call(
        &service,
        "",
        LOGIN,
        0,
        Some(json!({"username":"admin","password":""})),
    )
    .unwrap();
    let token = login["accessToken"].as_str().unwrap();
    let defaults = oa_contract::call(&service, token, GET_OA_APPROVAL_SETTINGS, 0, None).unwrap();
    assert!(
        defaults["rules"]
            .as_array()
            .unwrap()
            .iter()
            .all(
                |rule| rule["stages"][1]["source"] == "CompanyExecutive" && rule["key"].is_string()
            )
    );
    oa_archive_contract::exercise(&service, token, token, employee["employee"]["id"].as_i64());
    service.close().unwrap();
}

#[test]
fn sqlite_office_approvals_attachments_and_concurrency() {
    let mut fixture = native_fixture::Fixture::new();
    let employee = fixture.employee();
    fixture.client.take();
    let service = NativeService::open(fixture.paths.clone()).unwrap();
    let login = oa_contract::call(
        &service,
        "",
        LOGIN,
        0,
        Some(json!({"username":"admin","password":""})),
    )
    .unwrap();
    let token = login["accessToken"].as_str().unwrap();
    oa_contract::exercise(&service, token, token, employee["employee"]["id"].as_i64());
    let person_id = employee["employee"]["id"].as_i64().unwrap();
    let draft=oa_contract::call(&service,token,oa_contract::operation("general","create"),0,Some(json!({"requestKey":nonce().unwrap(),"employeeId":person_id,"title":"未结交接","reason":"IT事项","category":"IT"}))).unwrap();
    let clearance =
        oa_contract::call(&service, token, GET_PERSONNEL_CLEARANCE, person_id, None).unwrap();
    assert_eq!(clearance["approvalCount"], 1);
    assert_eq!(clearance["isClear"], false);
    let id = draft["id"].as_i64().unwrap();
    oa_contract::call(
        &service,
        token,
        oa_contract::operation("general", "cancel"),
        id,
        Some(json!({"expectedVersion":draft["versionNumber"],"note":"测试结清"})),
    )
    .unwrap();
    let clearance =
        oa_contract::call(&service, token, GET_PERSONNEL_CLEARANCE, person_id, None).unwrap();
    assert_eq!(clearance["approvalCount"], 0);
    service.close().unwrap();
    drop(service);
    let reopened = NativeService::open(fixture.paths.clone()).unwrap();
    let login = oa_contract::call(
        &reopened,
        "",
        LOGIN,
        0,
        Some(json!({"username":"admin","password":""})),
    )
    .unwrap();
    let record: Value = oa_contract::call(
        &reopened,
        login["accessToken"].as_str().unwrap(),
        oa_contract::operation("general", "get"),
        id,
        None,
    )
    .unwrap();
    assert_eq!(record["status"], "Cancelled");
    reopened.close().unwrap();
}

#[test]
fn configured_approval_chain_delegation_reminders_and_finance() {
    let mut fixture = native_fixture::Fixture::new();
    fixture.client.take();
    let service = NativeService::open(fixture.paths.clone()).unwrap();
    let login = oa_contract::call(
        &service,
        "",
        LOGIN,
        0,
        Some(json!({"username":"admin","password":""})),
    )
    .unwrap();
    approval_contract::exercise(&service, login["accessToken"].as_str().unwrap());
    handling_contract::exercise(&service, login["accessToken"].as_str().unwrap());
    service.close().unwrap();
}

#[test]
fn appointments_countersign_conditions_and_visibility_form_a_closed_workflow() {
    let mut fixture = native_fixture::Fixture::new();
    fixture.client.take();
    let service = NativeService::open(fixture.paths.clone()).unwrap();
    let login = oa_contract::call(
        &service,
        "",
        LOGIN,
        0,
        Some(json!({"username":"admin","password":""})),
    )
    .unwrap();
    organization_workflow_contract::exercise(&service, login["accessToken"].as_str().unwrap());
    organization_workflow_contract::exercise_nodes(
        &service,
        login["accessToken"].as_str().unwrap(),
    );
    personnel_scope_contract::exercise(&service, login["accessToken"].as_str().unwrap());
    service.close().unwrap();
}

#[test]
fn assignment_leadership_and_ownership_share_one_consistent_contract() {
    let mut fixture = native_fixture::Fixture::new();
    fixture.client.take();
    let service = NativeService::open(fixture.paths.clone()).unwrap();
    let login = oa_contract::call(
        &service,
        "",
        LOGIN,
        0,
        Some(json!({"username":"admin","password":""})),
    )
    .unwrap();
    oa_integration_contract::exercise(&service, login["accessToken"].as_str().unwrap());
    service.close().unwrap();
}

#[test]
fn request_scope_is_enforced_for_viewers_and_other_company_administrators() {
    let fixture = native_fixture::Fixture::new();
    let person = fixture.employee();
    let body = json!({"requestKey":nonce().unwrap(),"employeeId":person["employee"]["id"],"title":"部门内部申请","reason":"测试权限隔离","category":"Certificate"});
    let row = fixture.request(
        oa_contract::operation("general", "create"),
        None,
        Some(body),
    );
    fixture.create(CREATE_USER_ACCOUNT,json!({"username":"oa-viewer","fullName":"普通员工","role":"OfficeEmployee","companyScope":"DEFAULT","departmentId":"GENERAL","isActive":true,"resetPassword":"Office-Scope-2026"}));
    fixture.create(
        CREATE_ORGANIZATION_COMPANY,
        json!({"code":"OTHER","name":"另一个公司","isActive":true}),
    );
    fixture.create(
        CREATE_ORGANIZATION_DEPARTMENT,
        json!({"code":"OTHER-HR","name":"行政部","companyCode":"OTHER","isActive":true}),
    );
    fixture.create(CREATE_USER_ACCOUNT,json!({"username":"oa-other","fullName":"另一公司管理员","role":"Admin","companyScope":"OTHER","departmentId":"OTHER-HR","isActive":true,"resetPassword":"Office-Scope-2026"}));
    for username in ["oa-viewer", "oa-other"] {
        let client = fixture
            .client()
            .clone()
            .login(username.into(), "Office-Scope-2026".into())
            .unwrap()
            .0;
        let path = [("id", row["id"].to_string())];
        assert_eq!(
            client
                .json::<Value>(oa_contract::operation("general", "get"), &path, &[], None)
                .unwrap_err()
                .status,
            Some(403)
        );
        let page: Value = client
            .json(
                oa_contract::operation("general", "list"),
                &[],
                &[("mineOnly", "false".into())],
                None,
            )
            .unwrap();
        assert_eq!(page["totalCount"], 0);
        assert_eq!(
            client
                .upload(
                    oa_contract::operation("general", "upload"),
                    &path,
                    json!({"expectedVersion":row["versionNumber"]}),
                    "cross.pdf",
                    b"%PDF-1.7\n%%EOF"
                )
                .unwrap_err()
                .status,
            Some(403)
        );
    }
}
