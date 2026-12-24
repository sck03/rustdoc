#![cfg(feature = "postgres")]
use export_doc_contracts::timestamp::format_utc;
use jiff::SignedDuration;
#[path = "support/account_lifecycle_contract.rs"]
mod account_lifecycle_contract;
#[path = "support/account_permissions.rs"]
mod account_permissions;
#[path = "support/account_scope.rs"]
mod account_scope;
#[path = "support/advanced_workflow_contract.rs"]
mod advanced_workflow_contract;
#[path = "support/appointment_contract.rs"]
mod appointment_contract;
#[path = "support/approval_contract.rs"]
mod approval_contract;
#[path = "support/business_consistency_contract.rs"]
mod business_consistency_contract;
#[path = "support/business_contract.rs"]
mod business_contract;
#[path = "support/communication_contract.rs"]
mod communication_contract;
#[path = "support/custom_oa_contract.rs"]
mod custom_oa_contract;
#[path = "support/handling_contract.rs"]
mod handling_contract;
#[path = "support/identity_contract.rs"]
mod identity_contract;
#[path = "support/invoice_clone_contract.rs"]
mod invoice_clone_contract;
#[path = "support/material_contract.rs"]
mod material_contract;
#[path = "support/oa_archive_contract.rs"]
mod oa_archive_contract;
#[path = "support/oa_contract.rs"]
mod oa_contract;
#[path = "support/oa_integration_contract.rs"]
mod oa_integration_contract;
#[path = "support/oa_review_contract.rs"]
mod oa_review_contract;
#[path = "support/office_contract.rs"]
mod office_contract;
#[path = "support/organization_workflow_contract.rs"]
mod organization_workflow_contract;
#[path = "support/permission_identity_contract.rs"]
mod permission_identity_contract;
#[path = "support/personnel_contract.rs"]
mod personnel_contract;
#[path = "support/personnel_policy_contract.rs"]
mod personnel_policy_contract;
#[path = "support/personnel_scope_contract.rs"]
mod personnel_scope_contract;
#[cfg(feature = "single-window")]
#[path = "support/single_window_sources_contract.rs"]
mod sources_contract;
#[path = "support/template_contract.rs"]
mod template_contract;
#[path = "support/tools_contract.rs"]
mod tools_contract;
#[path = "support/unit_contract.rs"]
mod unit_contract;
#[path = "support/workbench_contract.rs"]
mod workbench_contract;
use oa_contract::workflow;
#[path = "support/workflow_commands.rs"]
mod workflow_commands;
#[path = "support/workflow_operations_contract.rs"]
mod workflow_operations_contract;
use export_doc_engine::{
    contracts,
    engine::NativeService,
    generated_api::*,
    invoice::InvoiceDraft,
    paths::{RuntimePaths, nonce},
};
use export_doc_storage::Connection;
use serde_json::{Value, json};
use std::{path::PathBuf, sync::Arc};

use oa_contract::call;

fn phase<T>(name: &str, run: impl FnOnce() -> T) -> T {
    let start = std::time::Instant::now();
    eprintln!("PostgreSQL workflow phase: {name}");
    let result = run();
    eprintln!(
        "PostgreSQL workflow phase complete: {name} ({:.1}s)",
        start.elapsed().as_secs_f64()
    );
    result
}

#[test]
#[ignore = "requires an isolated PostgreSQL 18 database"]
fn team_bootstrap_permissions_personnel_and_approval_share_the_rust_services() {
    let maintenance = std::env::var("EXPORTDOC_TEST_ENGINE_MAINTENANCE").unwrap();
    let app = std::env::var("EXPORTDOC_TEST_ENGINE_APP").unwrap();
    Connection::initialize_postgres(&maintenance, "native_owner").unwrap();
    let root = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .unwrap()
        .parent()
        .unwrap()
        .join(".codex-runtime")
        .join("team-tests")
        .join(nonce().unwrap());
    std::fs::create_dir_all(&root).unwrap();
    let mut paths = RuntimePaths::server(&root, &root.join("Data")).unwrap();
    paths.font_path = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../Resources/Fonts/OpenSource/NotoSansCJKsc-Regular.otf")
        .canonicalize()
        .unwrap();
    let bootstrap = nonce().unwrap();
    let service =
        NativeService::open_postgres(paths.clone(), &app, bootstrap.clone(), Default::default())
            .unwrap();
    let login = json!({"username":"admin","password":"Native-Admin-2026"});
    assert_eq!(
        service
            .dispatch_with_bootstrap(LOGIN, &[], &[], Some(login.clone()), "", "invalid")
            .unwrap_err()
            .status,
        Some(401)
    );
    let admin: Value = serde_json::from_slice(
        &service
            .dispatch_with_bootstrap(LOGIN, &[], &[], Some(login), "", &bootstrap)
            .unwrap(),
    )
    .unwrap();
    assert!(
        admin["user"]["capabilities"]
            .get("usesOfficeRegister")
            .is_none()
    );
    let token = admin["accessToken"].as_str().unwrap();
    phase("workbench_contract::exercise", || {
        workbench_contract::exercise(&service, token)
    });
    phase("account_lifecycle_contract::exercise", || {
        account_lifecycle_contract::exercise(&service, token)
    });
    phase("business_consistency_contract::exercise", || {
        business_consistency_contract::exercise(&service, token)
    });
    phase("custom_oa_contract::exercise", || {
        custom_oa_contract::exercise(&service, token)
    });
    phase("advanced_workflow_contract::exercise", || {
        advanced_workflow_contract::exercise(&service, token)
    });
    phase("oa_review_contract::exercise", || {
        oa_review_contract::exercise(&service, token)
    });
    phase("material_contract::exercise", || {
        material_contract::exercise(&service, token)
    });
    phase("workflow_operations_contract::exercise", || {
        workflow_operations_contract::exercise(&service, token)
    });
    phase("permission_identity_contract::exercise", || {
        permission_identity_contract::exercise(&service, token)
    });
    #[cfg(feature = "single-window")]
    sources_contract::exercise(&|operation, parameters, query, body| {
        let bytes = service.dispatch(operation, parameters, query, body, token)?;
        Ok(serde_json::from_slice(&bytes).unwrap())
    });
    invoice_clone_contract::exercise(&|operation, parameters, query, body| {
        let bytes = service.dispatch(operation, parameters, query, body, token)?;
        Ok(serde_json::from_slice(&bytes).unwrap())
    });
    business_contract::exercise(&|operation, parameters, query, body| {
        let bytes = service.dispatch(operation, parameters, query, body, token)?;
        Ok(serde_json::from_slice(&bytes).unwrap())
    });
    #[cfg(feature = "excel")]
    for (preview_op, import_op, count_key) in [
        (
            PREVIEW_CRM_CUSTOMER_IMPORT,
            IMPORT_CRM_CUSTOMERS,
            "createdCustomers",
        ),
        (
            PREVIEW_SUPPLIER_IMPORT,
            IMPORT_SUPPLIERS,
            "createdSuppliers",
        ),
    ] {
        let data = format!(
            "公司名称,联系人,邮箱\n导入-{0},测试,invalid\n导入-{0},测试,valid@example.test\n导入-{0},,",
            nonce().unwrap()
        );
        let preview = service
            .upload(
                preview_op,
                &[],
                json!({}),
                "names.csv",
                data.as_bytes(),
                token,
            )
            .unwrap();
        assert_eq!(preview["validRows"], 1);
        assert_eq!(preview["duplicateRows"], 1);
        let imported: Value = serde_json::from_slice(
            &service
                .dispatch(
                    import_op,
                    &[],
                    &[],
                    Some(json!({"previewId":preview["previewId"]})),
                    token,
                )
                .unwrap(),
        )
        .unwrap();
        assert_eq!(imported[count_key], 1);
        assert_eq!(imported["createdContacts"], 1);
    }
    tools_contract::exercise(&|operation, parameters, query, body| {
        let bytes = service.dispatch(operation, parameters, query, body, token)?;
        Ok(serde_json::from_slice(&bytes).unwrap())
    });
    let suffix = nonce().unwrap();
    let create = |operation: Operation, body: Value| {
        call(
            &service,
            token,
            operation,
            0,
            Some(contracts::overlay(
                contracts::object(operation.id, true),
                &body,
            )),
        )
        .unwrap()
    };
    let account = create(CREATE_USER_ACCOUNT, json!({"username":format!("employee-{}",&suffix[..8]),"fullName":"团队员工","role":"OfficeManager","departmentId":"GENERAL","companyScope":"DEFAULT","isActive":true,"resetPassword":"Native-Employee-2026"}))["user"].clone();
    let employee = create(
        CREATE_PERSONNEL,
        json!({"requestKey":nonce().unwrap(),"employeeNumber":format!("E-{}",&suffix[..8]),"departmentId":"GENERAL","jobTitle":"行政","employmentType":"FullTime","hireDate":"2026-09-01","profile":{"fullName":"团队员工"}}),
    );
    call(&service, token, LINK_PERSONNEL_ACCOUNT, employee["employee"]["id"].as_i64().unwrap(), Some(json!({"expectedVersion":employee["versionNumber"],"userId":account["id"],"expectedAccountVersion":account["versionNumber"]}))).unwrap();
    let staff = call(
        &service,
        "",
        LOGIN,
        0,
        Some(json!({"username":account["username"],"password":"Native-Employee-2026"})),
    )
    .unwrap();
    let staff_token = staff["accessToken"].as_str().unwrap();
    let room = create(
        CREATE_MEETING_ROOM,
        json!({"name":format!("会议室-{}",&suffix[..8]),"location":"一楼","capacity":12,"maximumBookingHours":8,"advanceBookingDays":90,"requiresKey":true,"isActive":true}),
    );
    let room_id = room["id"].as_i64().unwrap();
    let start = jiff::Timestamp::now() + SignedDuration::from_hours(24);
    let end = start + SignedDuration::from_hours(1);
    let body = json!({"requestKey":nonce().unwrap(),"employeeId":employee["employee"]["id"],"meetingRoomId":room_id,"title":"原生团队验收","attendeeCount":3,"startsAt":format_utc(start),"endsAt":format_utc(end)});
    assert_eq!(
        call(
            &service,
            staff_token,
            CREATE_MEETING_BOOKING,
            0,
            Some(body.clone())
        )
        .unwrap_err()
        .status,
        Some(409)
    );
    let (reviewer_id, reviewer_token) = workflow::reviewer(&service, token);
    workflow::configure(&service, token, reviewer_id);
    let mut delegated = body.clone();
    delegated["employeeId"] = json!(i64::MAX);
    assert_eq!(
        call(
            &service,
            staff_token,
            CREATE_MEETING_BOOKING,
            0,
            Some(delegated)
        )
        .unwrap_err()
        .status,
        Some(403)
    );
    let booking = call(&service, staff_token, CREATE_MEETING_BOOKING, 0, Some(body)).unwrap();
    assert_eq!(booking["status"], "Pending");
    let booking_id = booking["id"].as_i64().unwrap();
    let decision = json!({"expectedVersion":booking["versionNumber"],"taskKey":booking["approvalPlan"]["steps"][0]["taskKey"],"note":"同意"});
    assert_eq!(
        call(
            &service,
            staff_token,
            APPROVE_MEETING_BOOKING,
            booking_id,
            Some(decision.clone())
        )
        .unwrap_err()
        .status,
        Some(403)
    );
    let approved = call(
        &service,
        &reviewer_token,
        APPROVE_MEETING_BOOKING,
        booking_id,
        Some(decision),
    )
    .unwrap();
    assert_eq!(approved["status"], "Approved");
    assert_eq!(call(&service, staff_token, UPDATE_DRAFT_OF_MEETING_BOOKING, booking_id, Some(json!({"expectedVersion":approved["versionNumber"],"meetingRoomId":room_id,"title":"修改后重新审批","attendeeCount":4,"startsAt":format_utc(start),"endsAt":format_utc(end)}))).unwrap_err().status, Some(409));
    let cancelled = call(
        &service,
        staff_token,
        CANCEL_MEETING_BOOKING,
        booking_id,
        Some(json!({"expectedVersion":approved["versionNumber"],"note":"修改内容，重新申请"})),
    )
    .unwrap();
    assert_eq!(cancelled["status"], "Cancelled");
    let resubmitted = call(&service, staff_token, CREATE_MEETING_BOOKING, 0, Some(json!({"requestKey":nonce().unwrap(),"meetingRoomId":room_id,"title":"修改后重新审批","attendeeCount":4,"startsAt":format_utc(start),"endsAt":format_utc(end)}))).unwrap();
    assert_eq!(resubmitted["status"], "Pending");
    assert_ne!(resubmitted["id"], booking["id"]);

    let invoice = InvoiceDraft::demo("2026-09-16", &format!("PG-{}", &suffix[..8]))
        .build()
        .unwrap();
    let saved = call(&service, token, CREATE_INVOICE, 0, Some(json!(invoice))).unwrap();
    assert_eq!(
        saved["invoice"]["items"][0]["quantity"],
        json!(invoice.items[0].quantity.to_string())
    );
    assert_eq!(
        call(
            &service,
            staff_token,
            GET_INVOICE,
            saved["invoice"]["id"].as_i64().unwrap(),
            None
        )
        .unwrap_err()
        .status,
        Some(403)
    );
    let renewed = call(&service, token, RENEW_SESSION, 0, None).unwrap();
    assert_ne!(renewed["accessToken"], token);
    assert_eq!(
        call(&service, token, GET_CURRENT_USER, 0, None)
            .unwrap_err()
            .status,
        Some(401)
    );
    #[cfg(feature = "excel")]
    let persisted_job = {
        let template_root = root.join("Resources/ExcelTemplates");
        std::fs::create_dir_all(&template_root).unwrap();
        std::fs::write(
            template_root.join("invoice-import-template.xlsx"),
            include_bytes!("../../../Resources/ExcelTemplates/invoice-import-template.xlsx"),
        )
        .unwrap();
        let token = renewed["accessToken"].as_str().unwrap();
        let job = call(&service, token, START_EXCEL_TEMPLATE_DOWNLOAD_JOB, 0, None).unwrap();
        let id = job["jobId"].as_str().unwrap().to_owned();
        let parameters = [("jobId", id.clone())];
        let deadline = std::time::Instant::now() + std::time::Duration::from_secs(30);
        loop {
            let job: Value = serde_json::from_slice(
                &service
                    .dispatch(GET_JOB, &parameters, &[], None, token)
                    .unwrap(),
            )
            .unwrap();
            if job["status"] == "Succeeded" {
                break;
            }
            assert_ne!(job["status"], "Failed", "{job}");
            assert!(std::time::Instant::now() < deadline);
            std::thread::sleep(std::time::Duration::from_millis(20));
        }
        assert_eq!(
            service
                .dispatch(GET_JOB, &parameters, &[], None, staff_token)
                .unwrap_err()
                .status,
            Some(403)
        );
        let bytes = service
            .dispatch(DOWNLOAD_JOB_RESULT, &parameters, &[], None, token)
            .unwrap();
        assert!(bytes.starts_with(b"PK"));
        (id, bytes)
    };
    let admin_token = renewed["accessToken"].as_str().unwrap();
    let request = |token: &str, operation, id: Option<i64>, query: &[(&str, String)], body| {
        let parameters = id
            .map(|id| vec![("id", id.to_string())])
            .unwrap_or_default();
        let body = workflow::decision_body(&service, token, operation, id.unwrap_or(0), body);
        service
            .dispatch(operation, &parameters, query, body, token)
            .map(|bytes| serde_json::from_slice(&bytes).unwrap())
    };
    office_contract::exercise(
        &|op, id, query, body| request(admin_token, op, id, query, body),
        &|op, id, query, body| request(staff_token, op, id, query, body),
        &|op, id, query, body| request(&reviewer_token, op, id, query, body),
    );
    phase("oa_contract::exercise", || {
        oa_contract::exercise(&service, admin_token, staff_token, None)
    });
    phase("oa_archive_contract::exercise", || {
        oa_archive_contract::exercise(&service, admin_token, staff_token, None)
    });
    phase("approval_contract::exercise", || {
        approval_contract::exercise(&service, admin_token)
    });
    phase("organization_workflow_contract::exercise", || {
        organization_workflow_contract::exercise(&service, admin_token)
    });
    phase("oa_integration_contract::exercise", || {
        oa_integration_contract::exercise(&service, admin_token)
    });
    phase("organization_workflow_contract::exercise_nodes", || {
        organization_workflow_contract::exercise_nodes(&service, admin_token)
    });
    phase("personnel_scope_contract::exercise", || {
        personnel_scope_contract::exercise(&service, admin_token)
    });
    phase("handling_contract::exercise", || {
        handling_contract::exercise(&service, admin_token)
    });
    phase("communication_contract::exercise", || {
        communication_contract::exercise(&service, admin_token)
    });
    phase("account_scope::exercise", || {
        account_scope::exercise(&service, admin_token)
    });
    phase("template_contract::exercise", || {
        template_contract::exercise(&service, admin_token)
    });
    phase("account_permissions::exercise", || {
        account_permissions::exercise(&service, admin_token)
    });
    phase("personnel_contract::exercise", || {
        personnel_contract::exercise(&service, admin_token)
    });
    phase("identity_contract::exercise", || {
        identity_contract::exercise(&service, admin_token)
    });
    phase("personnel_policy_contract::exercise", || {
        personnel_policy_contract::exercise(&service, admin_token)
    });
    phase("appointment_contract::exercise", || {
        appointment_contract::exercise(&service, admin_token)
    });
    phase("unit_contract::exercise", || {
        unit_contract::exercise(&service, admin_token)
    });
    service.close().unwrap();
    drop(Arc::clone(&service));
    drop(service);
    #[cfg(feature = "excel")]
    {
        let reopened =
            NativeService::open_postgres(paths, &app, bootstrap, Default::default()).unwrap();
        let login = call(
            &reopened,
            "",
            LOGIN,
            0,
            Some(json!({"username":"admin","password":"Native-Admin-2026"})),
        )
        .unwrap();
        let token = login["accessToken"].as_str().unwrap();
        let parameters = [("jobId", persisted_job.0)];
        assert_eq!(
            reopened
                .dispatch(DOWNLOAD_JOB_RESULT, &parameters, &[], None, token)
                .unwrap(),
            persisted_job.1
        );
        reopened.close().unwrap();
        drop(reopened);
    }
    std::fs::remove_dir_all(root).unwrap();
}
