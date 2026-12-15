use export_doc_contracts::timestamp::format_utc;
use jiff::SignedDuration;
#[path = "support/native_fixture.rs"]
mod native_fixture;
#[path = "support/office_contract.rs"]
mod office_contract;

#[test]
fn sqlite_office_directory_schedule_handover_and_stock_follow_the_original_contract() {
    let fixture = native_fixture::Fixture::new();
    let person = fixture.employee();
    use export_doc_engine::generated_api::*;
    use serde_json::json;
    let account=fixture.create(CREATE_USER_ACCOUNT,json!({"username":"resource-applicant","fullName":"资源申请人","role":"OfficeEmployee","companyScope":"DEFAULT","departmentId":"GENERAL","isActive":true,"resetPassword":"Resource-2026-Test"}));
    fixture.request(LINK_PERSONNEL_ACCOUNT,person["employee"]["id"].as_i64(),Some(json!({"expectedVersion":person["versionNumber"],"userId":account["user"]["id"],"expectedAccountVersion":account["user"]["versionNumber"]})));
    let applicant = fixture
        .client()
        .login("resource-applicant".into(), "Resource-2026-Test".into())
        .unwrap()
        .0;
    let applicant_call = |op, id: Option<i64>, query: &[(&str, String)], body| {
        applicant.json(
            op,
            &id.map(|id| vec![("id", id.to_string())])
                .unwrap_or_default(),
            query,
            body,
        )
    };
    let call = |operation, id: Option<i64>, query: &[(&str, String)], body| {
        fixture.client().json(
            operation,
            &id.map(|id| vec![("id", id.to_string())])
                .unwrap_or_default(),
            query,
            body,
        )
    };
    let reviewer = fixture.client().business_reviewer();
    let reviewer_call = |op, id: Option<i64>, query: &[(&str, String)], body| {
        reviewer.json(
            op,
            &id.map(|id| vec![("id", id.to_string())])
                .unwrap_or_default(),
            query,
            body,
        )
    };
    office_contract::exercise(&call, &applicant_call, &reviewer_call);
}

#[test]
fn administrator_cannot_register_other_company_resources_or_people() {
    use export_doc_engine::{contracts, generated_api::*, paths::nonce};
    use serde_json::{Value, json};
    let fixture = native_fixture::Fixture::new();
    let person = fixture.employee();
    fixture.create(
        CREATE_ORGANIZATION_COMPANY,
        json!({"code":"OTHER","name":"另一公司","isActive":true}),
    );
    fixture.create(
        CREATE_ORGANIZATION_DEPARTMENT,
        json!({"code":"OTHER-HR","name":"行政部","companyCode":"OTHER","isActive":true}),
    );
    fixture.create(CREATE_USER_ACCOUNT,json!({"username":"other-admin","fullName":"另一公司管理员","role":"Admin","departmentId":"OTHER-HR","companyScope":"OTHER","isActive":true,"resetPassword":"Office-Tenant-2026"}));
    let other = fixture
        .client()
        .clone()
        .login("other-admin".into(), "Office-Tenant-2026".into())
        .unwrap()
        .0;
    let room:Value=other.json(CREATE_MEETING_ROOM,&[],&[],Some(contracts::overlay(contracts::object(CREATE_MEETING_ROOM.id,true),&json!({"name":"另一公司会议室","capacity":10,"maximumBookingHours":8,"advanceBookingDays":90,"isActive":true})))).unwrap();
    let start = jiff::Timestamp::now() + SignedDuration::from_hours(1);
    let body = json!({"requestKey":nonce().unwrap(),"meetingRoomId":room["id"],"employeeId":person["employee"]["id"],"title":"跨公司登记应被拒绝","attendeeCount":2,"startsAt":format_utc(start),"endsAt":format_utc(start+SignedDuration::from_hours(1))});
    assert_eq!(
        fixture
            .client()
            .json::<Value>(CREATE_MEETING_BOOKING, &[], &[], Some(body.clone()))
            .unwrap_err()
            .status,
        Some(403)
    );
    assert_eq!(
        other
            .json::<Value>(CREATE_MEETING_BOOKING, &[], &[], Some(body))
            .unwrap_err()
            .status,
        Some(403)
    );
    let visible: Value = fixture
        .client()
        .json(LIST_MEETING_ROOMS, &[], &[], None)
        .unwrap();
    assert_eq!(visible["totalCount"], 0);
}

#[test]
fn unit_access_pages_and_candidate_endpoint_share_the_native_contract() {
    use export_doc_engine::generated_api::*;
    use serde_json::{Value, json};
    let fixture = native_fixture::Fixture::new();
    let mut ids = vec![];
    for name in ["unit-page-a", "unit-page-b"] {
        let account=fixture.create(CREATE_USER_ACCOUNT,json!({"username":name,"fullName":name,"role":"User","companyScope":"DEFAULT","departmentId":"GENERAL","isActive":true,"resetPassword":"Unit-2026-Test"}));
        ids.push(account["user"]["id"].as_i64().unwrap());
        fixture.create(SAVE_UNIT_ACCESS,json!({"userId":ids.last().unwrap(),"companyCode":"DEFAULT","name":name,"mode":"Administration","appointmentId":"","permissionGrants":[],"management":{"roles":true},"disabledModules":[],"oaAssignedOnly":false,"includeDescendants":false,"startsAt":"","endsAt":"","isActive":true,"expectedVersion":0}));
    }
    let query = |op: Operation, values: &[(&str, String)]| {
        let response: Value = fixture.client().json(op, &[], values, None).unwrap();
        export_doc_contracts::validation::response(op.id, &response).unwrap();
        response
    };
    let first = query(
        GET_UNIT_ACCESS_DIRECTORY,
        &[("companyCode", "DEFAULT".into()), ("pageSize", "1".into())],
    );
    let second = query(
        GET_UNIT_ACCESS_DIRECTORY,
        &[
            ("companyCode", "DEFAULT".into()),
            ("pageSize", "1".into()),
            ("pageNumber", "2".into()),
        ],
    );
    assert_eq!(first["totalCount"], 2);
    assert_eq!(first["items"].as_array().unwrap().len(), 1);
    assert_ne!(first["items"][0]["id"], second["items"][0]["id"]);
    assert!(first.get("users").is_none());
    let users = query(
        GET_UNIT_ACCESS_USER_OPTIONS,
        &[
            ("companyCode", "DEFAULT".into()),
            ("keyword", "unit-page".into()),
            ("pageSize", "1".into()),
        ],
    );
    assert_eq!(users["totalCount"], 2);
    assert_eq!(users["items"].as_array().unwrap().len(), 1);
    let selected = query(
        GET_UNIT_ACCESS_USER_OPTIONS,
        &[
            ("companyCode", "DEFAULT".into()),
            ("selectedUserId", ids[0].to_string()),
        ],
    );
    assert_eq!(selected["items"][0]["id"], ids[0]);
}

#[test]
fn approver_options_honor_unit_purpose_cursor_and_retained_selection() {
    use export_doc_engine::generated_api::*;
    use serde_json::{Value, json};
    let fixture = native_fixture::Fixture::new();
    let mut ids = vec![];
    for name in ["option-a", "option-b"] {
        let account=fixture.create(CREATE_USER_ACCOUNT,json!({"username":name,"fullName":name,"role":"OfficeManager","companyScope":"DEFAULT","departmentId":"GENERAL","isActive":true,"resetPassword":"Options-2026-Test"}));
        let person = fixture.employee();
        fixture.request(LINK_PERSONNEL_ACCOUNT,person["employee"]["id"].as_i64(),Some(json!({"expectedVersion":person["versionNumber"],"userId":account["user"]["id"],"expectedAccountVersion":account["user"]["versionNumber"]})));
        ids.push(account["user"]["id"].as_i64().unwrap());
    }
    let query = |values: &[(&str, String)]| {
        let response: Value = fixture
            .client()
            .json(GET_UNIT_APPROVER_OPTIONS, &[], values, None)
            .unwrap();
        export_doc_contracts::validation::response(GET_UNIT_APPROVER_OPTIONS.id, &response)
            .unwrap();
        response
    };
    let first = query(&[("keyword", "option-".into()), ("pageSize", "1".into())]);
    assert_eq!(first["items"].as_array().unwrap().len(), 1);
    assert_eq!(first["items"][0]["id"], ids[1]);
    let repeated = query(&[
        ("keyword", "option-".into()),
        ("selectedIds", format!("{},{},{}", ids[0], ids[1], ids[0])),
    ]);
    assert_eq!(repeated["selected"], repeated["items"]);
    assert_eq!(repeated["selected"].as_array().unwrap().len(), 2);
    let second = query(&[
        ("keyword", "option-".into()),
        ("pageSize", "1".into()),
        ("beforeId", first["nextCursor"].to_string()),
        ("selectedIds", ids[1].to_string()),
    ]);
    assert_eq!(second["items"][0]["id"], ids[0]);
    assert_eq!(second["selected"][0]["id"], ids[1]);
    assert!(second["nextCursor"].is_null());
    let search = query(&[
        ("keyword", "option-a".into()),
        ("selectedIds", ids[1].to_string()),
    ]);
    assert_eq!(search["items"].as_array().unwrap().len(), 1);
    assert_eq!(search["selected"].as_array().unwrap().len(), 1);
    let invalid = fixture
        .client()
        .json::<Value>(
            GET_UNIT_APPROVER_OPTIONS,
            &[],
            &[("companyCode", "MISSING".into())],
            None,
        )
        .unwrap_err();
    assert_eq!(invalid.status, Some(403));
    let handler=fixture.create(CREATE_USER_ACCOUNT,json!({"username":"handler-only","fullName":"handler-only","role":"OfficeEmployee","companyScope":"DEFAULT","departmentId":"GENERAL","isActive":true,"resetPassword":"Options-2026-Test","permissionGrants":[{"resourceKey":"office.general","action":"view","dataScope":"company"},{"resourceKey":"office.general","action":"complete","dataScope":"company"}]}));
    let person = fixture.employee();
    fixture.request(LINK_PERSONNEL_ACCOUNT,person["employee"]["id"].as_i64(),Some(json!({"expectedVersion":person["versionNumber"],"userId":handler["user"]["id"],"expectedAccountVersion":handler["user"]["versionNumber"]})));
    assert!(
        query(&[("keyword", "handler-only".into())])["items"]
            .as_array()
            .unwrap()
            .is_empty()
    );
    assert_eq!(
        query(&[
            ("keyword", "handler-only".into()),
            ("purpose", "Handling".into())
        ])["items"][0]["id"],
        handler["user"]["id"]
    );
}
