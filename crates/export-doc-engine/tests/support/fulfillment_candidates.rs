use super::{
    workflow as fixture,
    workflow_commands::{execute, op, sign},
};
use export_doc_engine::{engine::NativeService, generated_api::*, paths::nonce};
use serde_json::{Value, json};

pub fn exercise(service: &NativeService, admin: &str) {
    let (approver_id, approver_token) = fixture::reviewer(service, admin);
    let (handler_id, handler_token) = fixture::reviewer(service, admin);
    let approver = (approver_id, approver_token.as_str());
    let handler = (handler_id, handler_token.as_str());
    fixture::configure_handling_services(service, admin, handler.0, &["Other"]);
    let applicant = fixture::request(
        service,
        admin,
        CREATE_PERSONNEL,
        Some(json!({
            "requestKey":nonce().unwrap(),"employeeNumber":nonce().unwrap(),"departmentId":"GENERAL",
            "jobTitle":"申请人","hireDate":"2026-01-01","employmentType":"FullTime","profile":{"fullName":"加签申请人"}
        })),
    );
    let user = fixture::request(
        service,
        admin,
        CREATE_USER_ACCOUNT,
        Some(json!({
            "username":format!("complete-only-{}", nonce().unwrap()), "fullName":"仅办理候选",
            "role":"OfficeEmployee", "companyScope":"DEFAULT", "departmentId":"GENERAL",
            "permissionGrants":[
                {"resourceKey":"office.general","action":"view","dataScope":"company"},
                {"resourceKey":"office.general","action":"complete","dataScope":"company"}
            ], "isActive":true, "resetPassword":"Workflow-Review-2026"
        })),
    )["user"]
        .clone();
    let person = fixture::request(
        service,
        admin,
        CREATE_PERSONNEL,
        Some(json!({
            "requestKey":nonce().unwrap(),"employeeNumber":nonce().unwrap(),"departmentId":"GENERAL",
            "jobTitle":"办理员","hireDate":"2026-01-01","employmentType":"FullTime","profile":{"fullName":"仅办理候选"}
        })),
    );
    fixture::call(service,admin,LINK_PERSONNEL_ACCOUNT,person["employee"]["id"].as_i64().unwrap(),Some(json!({
        "expectedVersion":person["versionNumber"],"userId":user["id"],"expectedAccountVersion":user["versionNumber"]
    }))).unwrap();
    let mut decision = fixture::node("decision", &[], "Named", json!([approver.0]));
    decision["revisionPolicy"] = json!({"allowAddSigners":true});
    let mut delivery = fixture::node("delivery", &["decision"], "Named", json!([handler.0]));
    delivery["phase"] = json!("Fulfillment");
    delivery["kind"] = json!("Approval");
    delivery["handlingAction"] = json!("Acceptance");
    delivery["revisionPolicy"] = json!({"allowAddSigners":true});
    let mut completion = fixture::node("complete", &["delivery"], "Named", json!([handler.0]));
    completion["phase"] = json!("Fulfillment");
    completion["kind"] = json!("Handling");
    let mut settings = fixture::request(service, admin, GET_OA_APPROVAL_SETTINGS, None);
    settings["rules"]
        .as_array_mut()
        .unwrap()
        .iter_mut()
        .find(|r| r["key"] == "general")
        .unwrap()["stages"] = json!([decision, delivery, completion]);
    settings["expectedVersion"] = settings["versionNumber"].clone();
    let saved = fixture::save_settings(service, admin, settings).unwrap();
    fixture::request(
        service,
        admin,
        PUBLISH_OA_DEFINITION,
        Some(json!({"expectedVersion":saved["versionNumber"],"definitionKey":"general"})),
    );
    let draft = fixture::request(
        service,
        admin,
        CREATE_GENERAL_REQUEST,
        Some(json!({
            "requestKey":nonce().unwrap(),"employeeId":applicant["employee"]["id"],"title":"办理节点加签资格",
            "reason":"候选和执行使用同一目标节点动作","category":"Other","serviceId":"fixture-Other"
        })),
    );
    let row = fixture::call(service,admin,SUBMIT_GENERAL_REQUEST,draft["id"].as_i64().unwrap(),Some(json!({"commandKey":nonce().unwrap(),"expectedVersion":draft["versionNumber"],"note":"提交"}))).unwrap();
    let candidates = |token: &str, row: &Value, target: &str| {
        fixture::query(
            service,
            token,
            op("workflow-candidates"),
            &[("id", row["id"].to_string())],
            &[("targetNodeKey", target.into())],
            None,
        )
        .unwrap_or_else(|error| {
            panic!(
                "candidates for {target}: {error:?}; tasks={}; nodes={}",
                row["workflowTasks"], row["approvalPlan"]["nodes"]
            )
        })
    };
    assert!(
        !candidates(approver.1, &row, "decision")["users"]
            .as_array()
            .unwrap()
            .iter()
            .any(|r| r["id"] == user["id"])
    );
    let row = sign(service, approver.1, &row, false);
    assert_eq!(row["status"], "Approved");
    assert!(
        candidates(handler.1, &row, "delivery")["users"]
            .as_array()
            .unwrap()
            .iter()
            .any(|r| r["id"] == user["id"])
    );
    let task = row["approvalPlan"]["steps"]
        .as_array()
        .unwrap()
        .iter()
        .find(|step| {
            row["approvalPlan"]["nodes"][step["stage"].as_u64().unwrap() as usize]["key"]
                == "delivery"
        })
        .unwrap();
    let managed = fixture::request(service, admin, GET_UNIT_WORKFLOW_TASKS, None);
    let summary = fixture::request(service, admin, GET_UNIT_WORKFLOW_SUMMARY, None);
    assert!(
        summary["items"]
            .as_array()
            .unwrap()
            .iter()
            .any(|unit| unit["companyCode"] == "DEFAULT"
                && unit["activeTaskCount"]
                    .as_i64()
                    .is_some_and(|count| count > 0)),
        "approved fulfillment tasks must remain in the unit summary"
    );
    assert!(
        managed["items"]
            .as_array()
            .unwrap()
            .iter()
            .any(|entry| entry["requestId"] == row["id"]
                && entry["taskKey"] == task["taskKey"]
                && entry["identityAvailable"] == true)
    );
    let bytes = service
        .dispatch(
            GET_UNIT_APPROVER_OPTIONS,
            &[],
            &[
                ("kind", "general".into()),
                ("requestId", row["id"].to_string()),
                ("taskKey", task["taskKey"].as_str().unwrap().into()),
                ("keyword", user["username"].as_str().unwrap().into()),
            ],
            None,
            admin,
        )
        .unwrap();
    let options: Value = serde_json::from_slice(&bytes).unwrap();
    let candidate = options["items"]
        .as_array()
        .unwrap()
        .iter()
        .find(|candidate| candidate["id"] == user["id"])
        .expect("completion-only successor must be selectable");
    let mut handed = row.clone();
    for (from, to, context) in [
        (
            handler.0,
            user["id"].as_i64().unwrap(),
            Some(candidate["contexts"][0]["id"].clone()),
        ),
        (user["id"].as_i64().unwrap(), handler.0, None),
    ] {
        let mut body = json!({"requestId":handed["id"],"requestKind":"oa-general","expectedVersion":handed["versionNumber"],"taskKey":task["taskKey"],"fromUserId":from,"toUserId":to,"note":"办理任务交接"});
        if let Some(context) = context {
            body["toContextId"] = context;
        }
        fixture::request(service, admin, REASSIGN_UNIT_WORKFLOW_TASK, Some(body));
        handed = fixture::call(
            service,
            admin,
            GET_GENERAL_REQUEST,
            handed["id"].as_i64().unwrap(),
            None,
        )
        .unwrap();
        let tasks = fixture::request(service, admin, GET_UNIT_WORKFLOW_TASKS, None);
        assert!(
            tasks["items"]
                .as_array()
                .unwrap()
                .iter()
                .any(|entry| entry["requestId"] == handed["id"]
                    && entry["taskKey"] == task["taskKey"]
                    && entry["assigneeId"] == to
                    && entry["identityAvailable"] == true)
        );
    }
    let row = handed;
    let added = execute(
        service,
        handler.1,
        &row,
        "AddParallel",
        "delivery",
        &[user["id"].as_i64().unwrap()],
    )
    .unwrap();
    assert!(
        added["approvalPlan"]["steps"]
            .as_array()
            .unwrap()
            .iter()
            .any(|s| s["approverUserId"] == user["id"] && s["status"] == "Waiting")
    );
}
