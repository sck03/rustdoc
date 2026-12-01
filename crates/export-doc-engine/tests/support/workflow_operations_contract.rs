//! Real signed workflows exercise revisions, task authority and durable command retries.
use export_doc_contracts::timestamp::format_utc;
use jiff::SignedDuration;
#[path = "approval_fixture.rs"]
mod fixture;
use export_doc_engine::{engine::NativeService, generated_api::*, paths::nonce};
use serde_json::{Value, json};

fn op(action: &str) -> Operation {
    super::oa_contract::operation("general", action)
}
fn execute(
    service: &NativeService,
    token: &str,
    row: &Value,
    command: &str,
    target: &str,
    users: &[i64],
) -> Result<Value, export_doc_engine::api::ApiError> {
    fixture::call(
        service,
        token,
        op("workflow-command"),
        row["id"].as_i64().unwrap(),
        Some(json!({
            "commandKey":nonce().unwrap(),"expectedVersion":row["versionNumber"],"command":command,
            "targetNodeKey":target,"userIds":users,"note":"受控流程调整验收"
        })),
    )
}
fn sign(service: &NativeService, token: &str, row: &Value, verification: bool) -> Value {
    let id = row["id"].as_i64().unwrap();
    fixture::call(
        service,
        token,
        APPROVE_GENERAL_REQUEST,
        id,
        fixture::decision_body(
            service,
            token,
            APPROVE_GENERAL_REQUEST,
            id,
            Some(json!({
                "expectedVersion":row["versionNumber"],"note":"核验后同意",
                "verificationValues":if verification {json!({"checked":true})}else{json!({})},
                "confirmedReviewPoints":if verification{json!([0])}else{json!([])}
            })),
        ),
    )
    .unwrap()
}
pub fn exercise(service: &NativeService, admin: &str) {
    let (first_id, first) = fixture::reviewer(service, admin);
    let (parallel_id, parallel) = fixture::reviewer(service, admin);
    let (last_id, last) = fixture::reviewer(service, admin);
    let (added_id, added) = fixture::reviewer(service, admin);
    fixture::configure_handling_services(service, admin, last_id, &["Other"]);
    let person = fixture::request(
        service,
        admin,
        CREATE_PERSONNEL,
        Some(json!({
            "requestKey":nonce().unwrap(),"employeeNumber":nonce().unwrap(),"departmentId":"GENERAL",
            "jobTitle":"申请人","employmentType":"FullTime","hireDate":"2026-01-01","profile":{"fullName":"流程申请人"}
        })),
    );
    let mut first_node = fixture::node("first", &[], "Named", json!([first_id]));
    first_node["revisionPolicy"] = json!({"allowAddSigners":true,"allowRemoveSigners":true,"allowReturnToNode":true,"minimumSigners":1,"protectedUserIds":[first_id]});
    first_node["reviewPoints"] = json!(["已核对申请原件"]);
    first_node["materialPolicy"] = json!({"requireReviewPoints":true,"verificationFields":[{"key":"checked","label":"原件核对","kind":"Boolean","required":true}]});
    let mut parallel_node = fixture::node("parallel", &[], "Named", json!([parallel_id]));
    parallel_node["revisionPolicy"] = json!({"allowAddSigners":true});
    let mut settings = fixture::request(service, admin, GET_OA_APPROVAL_SETTINGS, None);
    settings["rules"]
        .as_array_mut()
        .unwrap()
        .iter_mut()
        .find(|r| r["key"] == "general")
        .unwrap()["stages"] = json!([
        first_node,
        parallel_node,
        fixture::node("join", &["first", "parallel"], "Named", json!([last_id]))
    ]);
    settings["expectedVersion"] = settings["versionNumber"].clone();
    let settings = fixture::save_settings(service, admin, settings).unwrap();
    fixture::request(
        service,
        admin,
        PUBLISH_OA_DEFINITION,
        Some(json!({"expectedVersion":settings["versionNumber"],"definitionKey":"general"})),
    );
    let create = || {
        let draft = fixture::request(
            service,
            admin,
            CREATE_GENERAL_REQUEST,
            Some(json!({
                "requestKey":nonce().unwrap(),"employeeId":person["employee"]["id"],"title":"并行审批与异常操作","reason":"真实签署、幂等和历史验收","category":"Other","serviceId":"fixture-Other"
            })),
        );
        fixture::call(service, admin, SUBMIT_GENERAL_REQUEST, draft["id"].as_i64().unwrap(), Some(json!({
            "commandKey":nonce().unwrap(),"expectedVersion":draft["versionNumber"],"note":"正式提交"
        }))).unwrap()
    };
    let mut row = create();
    let candidates_for = |token: &str, row: &Value, target: &str| {
        fixture::query(
            service,
            token,
            op("workflow-candidates"),
            &[("id", row["id"].to_string())],
            &[("targetNodeKey", target.to_owned())],
            None,
        )
    };
    let candidates = candidates_for(&first, &row, "first").unwrap();
    assert!(
        candidates["users"]
            .as_array()
            .unwrap()
            .iter()
            .any(|u| u["id"] == added_id)
    );
    assert!(
        !candidates["users"]
            .as_array()
            .unwrap()
            .iter()
            .any(|u| u["id"] == row["ownerUserId"])
    );
    assert_eq!(
        candidates_for(&last, &row, "first").unwrap_err().status,
        Some(403)
    );
    // An approver cannot alter the other parallel branch merely because it is active.
    assert_eq!(
        execute(
            service,
            &first,
            &row,
            "AddParallel",
            "parallel",
            &[added_id]
        )
        .unwrap_err()
        .status,
        Some(403)
    );
    assert_eq!(
        execute(service, &first, &row, "Suspend", "", &[])
            .unwrap_err()
            .status,
        Some(403)
    );
    row = execute(service, &first, &row, "AddParallel", "first", &[added_id]).unwrap();
    let generation = row["approvalPlan"]["generation"].as_u64().unwrap();
    assert_eq!(generation, 2);
    assert_eq!(
        execute(service, &first, &row, "RemoveSigner", "first", &[first_id])
            .unwrap_err()
            .status,
        Some(400)
    );
    row = execute(service, &first, &row, "RemoveSigner", "first", &[added_id]).unwrap();
    assert_eq!(row["status"], "Pending");
    let id = row["id"].as_i64().unwrap();
    let suspend = json!({"commandKey":nonce().unwrap(),"expectedVersion":row["versionNumber"],"command":"Suspend","note":"等待补充核验"});
    row = fixture::call(
        service,
        admin,
        op("workflow-command"),
        id,
        Some(suspend.clone()),
    )
    .unwrap();
    assert_eq!(row["status"], "Suspended");
    let repeated = fixture::call(
        service,
        admin,
        op("workflow-command"),
        id,
        Some(suspend.clone()),
    )
    .unwrap();
    assert_eq!(repeated["versionNumber"], row["versionNumber"]);
    let mut changed = suspend.clone();
    changed["note"] = json!("不能借重试修改命令");
    assert_eq!(
        fixture::call(service, admin, op("workflow-command"), id, Some(changed))
            .unwrap_err()
            .status,
        Some(409)
    );
    let receipt: Value = serde_json::from_slice(
        &service
            .dispatch(
                op("command-result"),
                &[
                    ("id", id.to_string()),
                    ("commandKey", suspend["commandKey"].as_str().unwrap().into()),
                ],
                &[],
                None,
                admin,
            )
            .unwrap(),
    )
    .unwrap();
    assert_eq!(receipt["committedVersion"], row["versionNumber"]);
    let detail = fixture::call(service, &first, GET_GENERAL_REQUEST, id, None).unwrap();
    assert_eq!(detail["canReview"], false);
    row = execute(service, admin, &row, "Resume", "", &[]).unwrap();
    row = sign(service, &first, &row, true);
    let signed = row["approvalPlan"]["steps"][0].clone();
    row = sign(service, &parallel, &row, false);
    row = execute(service, &last, &row, "ReturnToNode", "first", &[]).unwrap();
    let new_step = &row["approvalPlan"]["steps"][0];
    assert_eq!(new_step["status"], "Waiting");
    assert!(new_step["actedByPersonId"].is_null());
    assert_eq!(new_step["verificationValues"], json!({}));
    assert_eq!(new_step["confirmedReviewPoints"], json!([]));
    assert_ne!(new_step["taskKey"], signed["taskKey"]);
    assert_eq!(row["approvalPlan"]["steps"][1]["status"], "Approved");
    assert!(row["approvalPlan"]["steps"][1]["sourceGeneration"].is_number());
    let history = fixture::call(service, admin, op("history"), id, None).unwrap();
    assert!(
        history["items"]
            .as_array()
            .unwrap()
            .iter()
            .any(|event| event["approvalGeneration"] == 1)
    );
    let decisions = fixture::call(service, admin, op("decisions"), id, None).unwrap();
    assert!(decisions["items"].as_array().unwrap().iter().any(
        |decision| decision["signature"]["actedAt"] == signed["actedAt"]
            && decision["signature"]["verificationValues"] == signed["verificationValues"]
    ));
    row = sign(service, &first, &row, true);
    row = sign(service, &last, &row, false);
    assert_eq!(row["status"], "Approved");
    // Before and after additions preserve the separate branch and final join.
    for command in ["AddBefore", "AddAfter"] {
        let mut row = create();
        row = execute(service, &first, &row, command, "first", &[added_id]).unwrap();
        row = sign(service, &parallel, &row, false);
        if command == "AddBefore" {
            let detail = fixture::call(
                service,
                &first,
                GET_GENERAL_REQUEST,
                row["id"].as_i64().unwrap(),
                None,
            )
            .unwrap();
            assert_eq!(detail["canReview"], false);
            row = sign(service, &added, &row, true);
            row = sign(service, &first, &row, true);
        } else {
            let detail = fixture::call(
                service,
                &added,
                GET_GENERAL_REQUEST,
                row["id"].as_i64().unwrap(),
                None,
            )
            .unwrap();
            assert_eq!(detail["canReview"], false);
            row = sign(service, &first, &row, true);
            row = sign(service, &added, &row, true);
        }
        assert_eq!(row["status"], "Pending");
        row = sign(service, &last, &row, false);
        assert_eq!(row["status"], "Approved");
    }
    let pending = create();
    let terminated = execute(service, admin, &pending, "Terminate", "", &[]).unwrap();
    assert_eq!(terminated["status"], "Terminated");
    assert!(
        terminated["approvalPlan"]["steps"]
            .as_array()
            .unwrap()
            .iter()
            .all(|s| s["status"] == "Cancelled")
    );
    let mut settings = fixture::request(service, admin, GET_OA_APPROVAL_SETTINGS, None);
    let mut collect = fixture::node("collect", &[], "Named", json!([first_id, added_id]));
    collect["rejectionPolicy"] = json!("Collect");
    collect["revisionPolicy"] = json!({"allowRemoveSigners":true,"minimumSigners":1});
    settings["rules"]
        .as_array_mut()
        .unwrap()
        .iter_mut()
        .find(|r| r["key"] == "general")
        .unwrap()["stages"] = json!([collect]);
    settings["expectedVersion"] = settings["versionNumber"].clone();
    let saved = fixture::save_settings(service, admin, settings).unwrap();
    fixture::request(
        service,
        admin,
        PUBLISH_OA_DEFINITION,
        Some(json!({"expectedVersion":saved["versionNumber"],"definitionKey":"general"})),
    );
    let pending = create();
    let id = pending["id"].as_i64().unwrap();
    let rejected_vote = fixture::call(
        service,
        &first,
        REJECT_GENERAL_REQUEST,
        id,
        fixture::decision_body(
            service,
            &first,
            REJECT_GENERAL_REQUEST,
            id,
            Some(json!({"expectedVersion":pending["versionNumber"],"note":"继续收集其他意见"})),
        ),
    )
    .unwrap();
    assert_eq!(rejected_vote["status"], "Pending");
    assert_eq!(
        execute(
            service,
            admin,
            &rejected_vote,
            "RemoveSigner",
            "collect",
            &[added_id]
        )
        .unwrap_err()
        .status,
        Some(400)
    );
    let unchanged = fixture::call(service, admin, GET_GENERAL_REQUEST, id, None).unwrap();
    assert_eq!(unchanged["versionNumber"], rejected_vote["versionNumber"]);
    assert_eq!(
        unchanged["approvalPlan"]["steps"],
        rejected_vote["approvalPlan"]["steps"]
    );
    let rejected = sign(service, &added, &unchanged, false);
    assert_eq!(
        rejected["status"], "Rejected",
        "the last actual signature settles the collected rejection"
    );
    assert!(
        rejected["approvalDocument"]["approvedAt"]
            .as_str()
            .is_none_or(str::is_empty)
    );
    resource_collected_rejection(
        service,
        admin,
        &person,
        (first_id, &first),
        (added_id, &added),
    );
    subflow_versions(
        service,
        admin,
        &person,
        (first_id, &first),
        (parallel_id, &parallel),
        (last_id, &last),
    );
}

pub fn fulfillment_candidates(service: &NativeService, admin: &str) {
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

fn resource_collected_rejection(
    service: &NativeService,
    admin: &str,
    applicant: &Value,
    first: (i64, &str),
    last: (i64, &str),
) {
    let mut node = fixture::node("collect-resource", &[], "Named", json!([first.0, last.0]));
    node["rejectionPolicy"] = json!("Collect");
    let mut settings = fixture::request(service, admin, GET_OA_APPROVAL_SETTINGS, None);
    for rule in settings["rules"]
        .as_array_mut()
        .unwrap()
        .iter_mut()
        .filter(|r| matches!(r["kind"].as_str(), Some("room" | "supply")))
    {
        rule["stages"] = json!([node.clone()]);
    }
    settings["expectedVersion"] = settings["versionNumber"].clone();
    let mut saved = fixture::save_settings(service, admin, settings).unwrap();
    for kind in ["room", "supply"] {
        saved = fixture::request(
            service,
            admin,
            PUBLISH_OA_DEFINITION,
            Some(json!({"expectedVersion":saved["versionNumber"],"definitionKey":kind})),
        );
    }
    let room = fixture::request(
        service,
        admin,
        CREATE_MEETING_ROOM,
        Some(
            json!({"name":format!("收集拒绝意见-{}",nonce().unwrap()),"capacity":4,"maximumBookingHours":8,"advanceBookingDays":90,"requiresKey":false,"isActive":true}),
        ),
    );
    let supply = fixture::request(
        service,
        admin,
        CREATE_OFFICE_SUPPLY,
        Some(
            json!({"name":format!("收集拒绝意见物品-{}",nonce().unwrap()),"unit":"件","minimumStock":0,"isReturnable":false,"isActive":true}),
        ),
    );
    fixture::call(service,admin,RESTOCK_OFFICE_SUPPLY,supply["id"].as_i64().unwrap(),Some(json!({"operationId":nonce().unwrap(),"expectedVersion":supply["versionNumber"],"quantity":3,"note":"准备匿名测试库存"}))).unwrap();
    let inventory = || {
        let directory: Value = serde_json::from_slice(
            &service
                .dispatch(
                    LIST_OFFICE_SUPPLIES,
                    &[],
                    &[("keyword", supply["name"].as_str().unwrap().into())],
                    None,
                    admin,
                )
                .unwrap(),
        )
        .unwrap();
        directory["items"]
            .as_array()
            .unwrap()
            .iter()
            .find(|s| s["id"] == supply["id"])
            .unwrap()
            .clone()
    };
    let stock = inventory();
    let start = jiff::Timestamp::now() + SignedDuration::from_hours(1);
    for (create, reject, approve, body) in [
        (
            CREATE_MEETING_BOOKING,
            REJECT_MEETING_BOOKING,
            APPROVE_MEETING_BOOKING,
            json!({"requestKey":nonce().unwrap(),"meetingRoomId":room["id"],"employeeId":applicant["employee"]["id"],"title":"继续收集拒绝票","attendeeCount":1,"startsAt":format_utc(start),"endsAt":format_utc(start+SignedDuration::from_hours(1))}),
        ),
        (
            CREATE_OFFICE_SUPPLY_REQUEST,
            REJECT_OFFICE_SUPPLY_REQUEST,
            APPROVE_OFFICE_SUPPLY_REQUEST,
            json!({"requestKey":nonce().unwrap(),"officeSupplyId":supply["id"],"employeeId":applicant["employee"]["id"],"quantity":1,"purpose":"继续收集拒绝票"}),
        ),
    ] {
        let row = fixture::request(service, admin, create, Some(body.clone()));
        let id = row["id"].as_i64().unwrap();
        let row = fixture::call(
            service,
            first.1,
            reject,
            id,
            fixture::decision_body(
                service,
                first.1,
                reject,
                id,
                Some(json!({"expectedVersion":row["versionNumber"],"note":"拒绝并收集其他意见"})),
            ),
        )
        .unwrap();
        assert_eq!(row["status"], "Pending");
        let row=fixture::call(service,last.1,approve,id,fixture::decision_body(service,last.1,approve,id,Some(json!({"expectedVersion":row["versionNumber"],"note":"同意意见不能覆盖已形成的拒绝结果"})))).unwrap();
        assert_eq!(
            row["status"], "Rejected",
            "resource status follows the voting outcome, not the endpoint name"
        );
        if create == CREATE_MEETING_BOOKING {
            let mut next = body;
            next["requestKey"] = json!(nonce().unwrap());
            let next = fixture::request(service, admin, create, Some(next));
            let id = next["id"].as_i64().unwrap();
            fixture::call(
                service,
                admin,
                CANCEL_MEETING_BOOKING,
                id,
                fixture::decision_body(
                    service,
                    admin,
                    CANCEL_MEETING_BOOKING,
                    id,
                    Some(json!({"expectedVersion":next["versionNumber"],"note":"回归结束"})),
                ),
            )
            .unwrap();
        } else {
            assert_eq!(row["reservationState"], "Unreserved");
            let after = inventory();
            assert_eq!(
                after["versionNumber"], stock["versionNumber"],
                "a rejected result does not reserve inventory"
            );
        }
    }
    // Each resource scenario must publish its own definition in a shared database.
    for kind in ["room", "supply"] {
        saved = fixture::request(
            service,
            admin,
            DISABLE_OA_DEFINITION,
            Some(json!({"expectedVersion":saved["versionNumber"],"definitionKey":kind})),
        );
    }
}

fn subflow_versions(
    service: &NativeService,
    admin: &str,
    person: &Value,
    first: (i64, &str),
    newer: (i64, &str),
    last: (i64, &str),
) {
    let publish = |nodes: Value| {
        let mut settings = fixture::request(service, admin, GET_OA_APPROVAL_SETTINGS, None);
        settings["rules"]
            .as_array_mut()
            .unwrap()
            .iter_mut()
            .find(|r| r["key"] == "general")
            .unwrap()["stages"] = nodes;
        settings["expectedVersion"] = settings["versionNumber"].clone();
        let saved = fixture::save_settings(service, admin, settings).unwrap();
        let published = fixture::request(
            service,
            admin,
            PUBLISH_OA_DEFINITION,
            Some(json!({"expectedVersion":saved["versionNumber"],"definitionKey":"general"})),
        );
        published["publications"]
            .as_array()
            .unwrap()
            .iter()
            .find(|p| p["key"] == "general")
            .unwrap()["version"]
            .as_i64()
            .unwrap()
    };
    let child_version = publish(json!([fixture::node(
        "child-review",
        &[],
        "Named",
        json!([first.0])
    )]));
    let mut wrapper = fixture::node("sub-review", &[], "Named", json!([first.0]));
    wrapper["kind"] = json!("Subflow");
    wrapper["approverUserIds"] = json!([]);
    wrapper["subflow"] = json!({"definitionKey":"general","version":child_version});
    let parent_version = publish(json!([
        wrapper,
        fixture::node("parent-join", &["sub-review"], "Named", json!([last.0]))
    ]));
    let create = || {
        let draft = fixture::request(
            service,
            admin,
            CREATE_GENERAL_REQUEST,
            Some(
                json!({"requestKey":nonce().unwrap(),"employeeId":person["employee"]["id"],"title":"固定版本子流程","reason":"版本变化不能改写在途实例","category":"Other","serviceId":"fixture-Other"}),
            ),
        );
        fixture::call(service,admin,SUBMIT_GENERAL_REQUEST,draft["id"].as_i64().unwrap(),Some(json!({"commandKey":nonce().unwrap(),"expectedVersion":draft["versionNumber"],"note":"提交固定版本流程"}))).unwrap()
    };
    let mut pending = create();
    assert_eq!(pending["approvalPlan"]["policyVersion"], parent_version);
    assert_eq!(
        pending["approvalPlan"]["subflows"][0]["version"],
        child_version
    );
    assert_eq!(
        pending["approvalPlan"]["subflows"][0]["nodeKeys"]
            .as_array()
            .unwrap()
            .len(),
        1
    );
    publish(json!([fixture::node(
        "new-review",
        &[],
        "Named",
        json!([newer.0])
    )]));
    let old = fixture::call(
        service,
        last.1,
        GET_GENERAL_REQUEST,
        pending["id"].as_i64().unwrap(),
        None,
    )
    .unwrap();
    assert_eq!(old["canReview"], false, "parent must wait for child leaves");
    pending = sign(service, first.1, &pending, false);
    assert_eq!(pending["status"], "Pending");
    pending = sign(service, last.1, &pending, false);
    assert_eq!(pending["status"], "Approved");
    let next = create();
    assert!(
        next["approvalPlan"]["subflows"]
            .as_array()
            .unwrap()
            .is_empty()
    );
    assert_eq!(sign(service, newer.1, &next, false)["status"], "Approved");
}
