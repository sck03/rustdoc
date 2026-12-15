//! Explicit published-node fixtures shared by workflow regression contracts.
#![allow(dead_code)]
use export_doc_engine::{contracts, engine::NativeService, generated_api::*, paths::nonce};
use serde_json::{Value, json};
pub fn node(key: &str, deps: &[&str], source: &str, ids: Value) -> Value {
    json!({"key":key,"name":key,"dependsOn":deps,"source":source,"approverUserIds":ids,"decision":"All","selfApproval":"Skip","repeatedApprover":"Allow","conditions":[],"dueHours":48})
}

pub fn verify_handover_roundtrip(
    service: &NativeService,
    admin: &str,
    get: Operation,
    mut row: Value,
    alternate: i64,
) -> Value {
    let original = row["approvalPlan"]["steps"][0]["approverUserId"]
        .as_i64()
        .unwrap();
    let key = row["approvalPlan"]["steps"][0]["taskKey"].clone();
    for (from, to) in [(original, alternate), (alternate, original)] {
        let result = call(service, admin, REASSIGN_UNIT_WORKFLOW_TASK, 0, Some(json!({
            "requestKind":format!("oa-{}", row["kind"].as_str().unwrap()), "requestId":row["id"],
            "expectedVersion":row["versionNumber"], "taskKey":key,
            "fromUserId":from, "toUserId":to, "note":"统一入口移交合同"
        }))).unwrap();
        let next = call(service, admin, get, row["id"].as_i64().unwrap(), None).unwrap();
        assert_eq!(next["versionNumber"], result["versionNumber"]);
        assert_eq!(next["approvalPlan"]["steps"][0]["taskKey"], key);
        assert_eq!(next["approvalPlan"]["steps"][0]["approverUserId"], to);
        assert_eq!(next["status"], row["status"]);
        row = next;
    }
    row
}
pub fn rule(kind: &str, variant: &str, stages: Value) -> Value {
    let key = format!(
        "{kind}{}",
        if variant.is_empty() {
            String::new()
        } else {
            format!(":{variant}")
        }
    );
    json!({"key":key,"kind":kind,"variant":variant,"name":key,"stages":stages,"notifyUserIds":[]})
}
pub fn handling_service(category: &str, reviewer: i64) -> Value {
    let name = export_doc_contracts::native_contract::general_categories::CATEGORIES
        .iter()
        .find(|(key, _)| *key == category)
        .unwrap()
        .1;
    json!({"key":format!("fixture-{category}"),"name":name,"category":category,"handlerUserIds":[reviewer],"isActive":true})
}
/// Explicit positive-scenario setup; negative configuration tests skip this helper.
pub fn configure_handling_services(
    service: &NativeService,
    admin: &str,
    handler: i64,
    categories: &[&str],
) {
    let current = services(service, admin).unwrap();
    for category in categories {
        let mut value = handling_service(category, handler);
        value["revision"] = current
            .iter()
            .find(|row| row["key"] == value["key"])
            .map(|row| row["revision"].clone())
            .unwrap_or(json!(0));
        request(
            service,
            admin,
            SAVE_HANDLING_SERVICE,
            Some(json!({"service":value,"commandKey":nonce().unwrap()})),
        );
    }
}
#[track_caller]
pub fn request(service: &NativeService, token: &str, op: Operation, body: Option<Value>) -> Value {
    call(service, token, op, 0, body).unwrap_or_else(|error| panic!("{}: {error:?}", op.id))
}
#[track_caller]
pub fn call(
    service: &NativeService,
    token: &str,
    op: Operation,
    id: i64,
    body: Option<Value>,
) -> Result<Value, export_doc_engine::api::ApiError> {
    let parameters = if id > 0 {
        vec![("id", id.to_string())]
    } else {
        vec![]
    };
    let body = body.map(|value| {
        if op == PUBLISH_OA_DEFINITION {
            publication_body(service, token, value)
        } else if matches!(op, SCHEDULE_OA_DEFINITION | DISABLE_OA_DEFINITION) {
            definition_revision(service, token, value)
        } else {
            value
        }
    });
    query(service, token, op, &parameters, &[], body)
}
pub fn query(
    service: &NativeService,
    token: &str,
    op: Operation,
    parameters: &[(&str, String)],
    query: &[(&str, String)],
    body: Option<Value>,
) -> Result<Value, export_doc_engine::api::ApiError> {
    let body = body.map(|value| {
        let mut defaults = contracts::object(op.id, true);
        if op == REASSIGN_UNIT_WORKFLOW_TASK && value.get("toContextId").is_none() {
            defaults.as_object_mut().unwrap().remove("toContextId");
        }
        if op == SIMULATE_OA_DEFINITION && value.get("reporting").is_none() {
            defaults.as_object_mut().unwrap().remove("reporting");
        }
        contracts::overlay(defaults, &value)
    });
    dispatch(service, token, op, parameters, query, body)
}
pub fn dispatch(
    service: &NativeService,
    token: &str,
    op: Operation,
    parameters: &[(&str, String)],
    query: &[(&str, String)],
    body: Option<Value>,
) -> Result<Value, export_doc_engine::api::ApiError> {
    let bytes = service.dispatch(op, parameters, query, body, token)?;
    let value = serde_json::from_slice(&bytes).unwrap();
    export_doc_contracts::validation::response(op.id, &value).unwrap();
    Ok(value)
}
pub fn publish_builtins(service: &NativeService, token: &str, mut settings: Value) -> Value {
    settings["expectedVersion"] = settings["versionNumber"].clone();
    let mut saved = save_settings(service, token, settings).unwrap();
    let keys: Vec<_> = saved["rules"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|rule| rule["form"].is_null())
        .map(|r| r["key"].clone())
        .collect();
    for key in keys {
        saved = request(
            service,
            token,
            PUBLISH_OA_DEFINITION,
            Some(json!({"expectedVersion":saved["versionNumber"],"definitionKey":key})),
        );
    }
    saved["handlingServices"] = json!(services(service, token).unwrap());
    saved
}
/// Configure test scenarios through the same independent mutations as the editor.
pub fn save_settings(
    service: &NativeService,
    token: &str,
    desired: Value,
) -> Result<Value, export_doc_engine::api::ApiError> {
    let mut saved = call(service, token, GET_OA_APPROVAL_SETTINGS, 0, None)?;
    if let Some(desired_services) = desired["handlingServices"].as_array() {
        let current = services(service, token)?;
        for old in &current {
            if !desired_services.iter().any(|row| row["key"] == old["key"]) {
                call(
                    service,
                    token,
                    REMOVE_HANDLING_SERVICE,
                    0,
                    Some(json!({"service":old,"commandKey":nonce().unwrap()})),
                )?;
            }
        }
        for row in desired_services {
            let mut row = row.clone();
            if row.get("revision").is_none() {
                row["revision"] = current
                    .iter()
                    .find(|old| old["key"] == row["key"])
                    .map(|old| old["revision"].clone())
                    .unwrap_or(json!(0));
            }
            call(
                service,
                token,
                SAVE_HANDLING_SERVICE,
                0,
                Some(json!({"service":row,"commandKey":nonce().unwrap()})),
            )?;
        }
        saved = call(service, token, GET_OA_APPROVAL_SETTINGS, 0, None)?;
    }
    for rule in desired["rules"].as_array().into_iter().flatten() {
        if saved["rules"]
            .as_array()
            .is_some_and(|rules| rules.iter().any(|r| r == rule))
        {
            continue;
        }
        let key = rule["key"].as_str().unwrap();
        saved = call(
            service,
            token,
            SAVE_OA_APPROVAL_SETTINGS,
            0,
            Some(
                json!({"section":"rules","definitionKey":key,"rule":rule,"expectedRevision":saved["revisions"][format!("rule:{key}")].as_i64().unwrap_or(0)}),
            ),
        )?;
    }
    for section in ["delegations", "sheetTemplates", "calendar"] {
        if desired
            .get(section)
            .is_some_and(|value| !value.is_null() && value != &saved[section])
        {
            saved = call(
                service,
                token,
                SAVE_OA_APPROVAL_SETTINGS,
                0,
                Some(
                    json!({"section":section,"expectedRevision":saved["revisions"][section].as_i64().unwrap_or(0),section:desired[section]}),
                ),
            )?;
        }
    }
    saved["handlingServices"] = json!(services(service, token)?);
    Ok(saved)
}
/// Test setup composes separate public directories, never an obsolete settings payload.
pub fn services(
    service: &NativeService,
    token: &str,
) -> Result<Vec<Value>, export_doc_engine::api::ApiError> {
    let mut result = vec![];
    let mut after = String::new();
    loop {
        let page = query(
            service,
            token,
            LIST_MANAGED_HANDLING_SERVICES,
            &[],
            &[("after", after), ("pageSize", "100".into())],
            None,
        )?;
        result.extend(page["items"].as_array().unwrap().iter().cloned());
        after = page["nextCursor"].as_str().unwrap().into();
        if after.is_empty() {
            return Ok(result);
        }
    }
}
pub fn configure(service: &NativeService, admin: &str, reviewer: i64) -> Value {
    // A published sample needs an applicant independent of the signing person.
    // The fixture establishes that real public identity through the normal API.
    let department = active_department(service, admin);
    request(
        service,
        admin,
        CREATE_PERSONNEL,
        Some(
            json!({"requestKey":nonce().unwrap(),"employeeNumber":format!("SAMPLE-{}",nonce().unwrap()),"departmentId":department,"jobTitle":"流程仿真申请人","employmentType":"FullTime","hireDate":"2026-01-01","profile":{"fullName":"独立发布样例"}}),
        ),
    );
    let mut settings = request(service, admin, GET_OA_APPROVAL_SETTINGS, None);
    configure_handling_services(
        service,
        admin,
        reviewer,
        &export_doc_contracts::native_contract::general_categories::CATEGORIES
            .iter()
            .map(|(category, _)| *category)
            .collect::<Vec<_>>(),
    );
    for rule in settings["rules"]
        .as_array_mut()
        .unwrap()
        .iter_mut()
        .filter(|rule| rule["form"].is_null())
    {
        rule["stages"] = json!([node("review", &[], "Named", json!([reviewer]))]);
    }
    publish_builtins(service, admin, settings)
}
/// Exercise a formal change through its published workflow, never through a test bypass.
pub fn personnel_change(
    service: &NativeService,
    admin: &str,
    action: &str,
    id: i64,
    body: Option<Value>,
) -> Result<Value, export_doc_engine::api::ApiError> {
    let body = body.unwrap();
    let mut change = body.clone();
    change["action"] = json!(action);
    change["expectedPersonnelVersion"] = body["expectedVersion"].clone();
    if let Some(value) = body.get("appointmentId") {
        change["primaryAppointmentId"] = value.clone();
    }
    for key in ["expectedVersion", "note", "appointmentId"] {
        change.as_object_mut().unwrap().remove(key);
    }
    let draft = call(
        service,
        admin,
        CREATE_PERSONNEL_CHANGE_REQUEST,
        0,
        Some(
            json!({"requestKey":nonce().unwrap(),"employeeId":id,"title":"人员变动合同验收","reason":body["note"],"personnelChange":change}),
        ),
    )?;
    let (reviewer_id, reviewer) = reviewer(service, admin);
    let mut settings = request(service, admin, GET_OA_APPROVAL_SETTINGS, None);
    let definition = format!("personnel:{action}");
    let rule = settings["rules"]
        .as_array_mut()
        .unwrap()
        .iter_mut()
        .find(|r| r["key"] == definition)
        .unwrap();
    rule["stages"] = json!([node(
        "independent-review",
        &[],
        "Named",
        json!([reviewer_id])
    )]);
    settings["expectedVersion"] = settings["versionNumber"].clone();
    let saved = save_settings(service, admin, settings).unwrap();
    request(
        service,
        admin,
        PUBLISH_OA_DEFINITION,
        Some(json!({"expectedVersion":saved["versionNumber"],"definitionKey":definition})),
    );
    let request_id = draft["id"].as_i64().unwrap();
    let command = |token: &str, op: Operation, row: &Value| {
        call(
            service,
            token,
            op,
            request_id,
            decision_body(
                service,
                token,
                op,
                request_id,
                Some(json!({"expectedVersion":row["versionNumber"],"note":"独立业务身份签署"})),
            ),
        )
    };
    let pending = command(admin, SUBMIT_PERSONNEL_CHANGE_REQUEST, &draft)?;
    match command(&reviewer, APPROVE_PERSONNEL_CHANGE_REQUEST, &pending) {
        Ok(_) => call(service, admin, GET_PERSONNEL, id, None),
        Err(error) => {
            let withdrawn = command(admin, WITHDRAW_PERSONNEL_CHANGE_REQUEST, &pending).unwrap();
            command(admin, CANCEL_PERSONNEL_CHANGE_REQUEST, &withdrawn).unwrap();
            Err(error)
        }
    }
}
pub fn publish_scheme(service: &NativeService, admin: &str, mut scheme: Value) -> Value {
    let result = request(
        service,
        admin,
        PUBLISH_PERMISSION_SCHEME,
        Some(
            json!({"schemeId":scheme["id"].to_string(),"expectedVersion":scheme["versionNumber"],"note":"明确发布匿名验收方案","commandKey":nonce().unwrap()}),
        ),
    );
    scheme["versionNumber"] = result["versionNumber"].clone();
    scheme["publishedVersion"] = result["version"].clone();
    scheme
}
pub fn apply_scheme(
    service: &NativeService,
    admin: &str,
    scheme: &Value,
    kind: &str,
    target: &Value,
) -> Result<Value, export_doc_engine::api::ApiError> {
    call(
        service,
        admin,
        APPLY_PERMISSION_SCHEME_VERSION,
        0,
        Some(
            json!({"schemeId":scheme["id"].to_string(),"version":scheme["publishedVersion"],"targets":[{"kind":kind,"id":target["id"].to_string(),"expectedVersion":target["versionNumber"]}],"note":"明确应用已发布版本","commandKey":nonce().unwrap()}),
        ),
    )
}
pub fn reviewer(service: &NativeService, admin: &str) -> (i64, String) {
    let current = request(service, admin, GET_CURRENT_USER, None);
    let username = format!("workflow-review-{}", nonce().unwrap());
    let department = active_department(service, admin);
    let mut grants = export_doc_domain::permissions::catalog()
        .resources
        .iter()
        .filter(|r| r.workflow_resource)
        .flat_map(|r| {
            r.actions
                .iter()
                .filter(|a| {
                    matches!(
                        a.key.as_str(),
                        "view" | "approve" | "complete" | "receive" | "issue" | "return"
                    )
                })
                .map(|a| json!({"resourceKey":r.key,"action":a.key,"dataScope":"company"}))
        })
        .collect::<Vec<_>>();
    for grant in export_doc_domain::permissions::role_grants("OfficeManager").unwrap() {
        if export_doc_domain::permissions::catalog()
            .resources
            .iter()
            .any(|resource| resource.key == grant.resource_key && resource.is_technical)
        {
            continue;
        }
        if !grants
            .iter()
            .any(|g| g["resourceKey"] == grant.resource_key && g["action"] == grant.action)
        {
            grants.push(serde_json::to_value(grant).unwrap());
        }
    }
    if !grants
        .iter()
        .any(|g| g["resourceKey"] == "office.notifications" && g["action"] == "view")
    {
        grants
            .push(json!({"resourceKey":"office.notifications","action":"view","dataScope":"own"}));
    }
    if !grants
        .iter()
        .any(|g| g["resourceKey"] == "office.people" && g["action"] == "view-details")
    {
        grants.push(
            json!({"resourceKey":"office.people","action":"view-details","dataScope":"company"}),
        );
    }
    let user = request(
        service,
        admin,
        CREATE_USER_ACCOUNT,
        Some(
            json!({"username":username,"fullName":"独立审批验收","role":"OfficeManager","companyScope":current["companyScope"],"departmentId":department,"permissionGrants":grants,"isActive":true,"resetPassword":"Workflow-Review-2026"}),
        ),
    );
    let person = request(
        service,
        admin,
        CREATE_PERSONNEL,
        Some(
            json!({"requestKey":nonce().unwrap(),"employeeNumber":format!("REVIEW-{}",&nonce().unwrap()[..8]),"departmentId":department,"jobTitle":"审批验收人","hireDate":"2026-01-01","employmentType":"FullTime","onProbation":false,"profile":{"fullName":"独立审批验收"}}),
        ),
    );
    call(service,admin,LINK_PERSONNEL_ACCOUNT,person["employee"]["id"].as_i64().unwrap(),Some(json!({"expectedVersion":person["versionNumber"],"userId":user["user"]["id"],"expectedAccountVersion":user["user"]["versionNumber"]}))).unwrap();
    let login = request(
        service,
        "",
        LOGIN,
        Some(json!({"username":username,"password":"Workflow-Review-2026"})),
    );
    (
        user["user"]["id"].as_i64().unwrap(),
        login["accessToken"].as_str().unwrap().into(),
    )
}
fn active_department(service: &NativeService, admin: &str) -> Value {
    let current = request(service, admin, GET_CURRENT_USER, None);
    let directory = request(service, admin, GET_ORGANIZATION_DIRECTORY, None);
    directory["departments"].as_array().and_then(|rows|rows.iter().find(|row|row["companyCode"]==current["companyScope"]&&row["isActive"]==true)).map(|row|row["code"].clone()).unwrap_or_else(||request(service,admin,CREATE_ORGANIZATION_DEPARTMENT,Some(json!({"code":format!("REVIEW-{}",&nonce().unwrap()[..8]),"name":"审批验收部门","companyCode":current["companyScope"],"isActive":true})))["code"].clone())
}
/// Test clients select a server-authorized task just as the detail form does.
pub fn decision_body(
    service: &NativeService,
    token: &str,
    op: Operation,
    id: i64,
    body: Option<Value>,
) -> Option<Value> {
    let mut body = body?;
    if op == PUBLISH_OA_DEFINITION {
        return Some(publication_body(service, token, body));
    }
    let metadata = &contracts::contract()["operations"][op.id]["office"];
    if matches!(
        metadata["action"].as_str(),
        Some(
            "submit"
                | "remind"
                | "delete-attachment"
                | "approve"
                | "reject"
                | "return"
                | "withdraw"
                | "cancel"
                | "void"
                | "fulfillment"
                | "resource-submit"
                | "workflow-command"
                | "personnel-execute"
                | "personnel-cancel"
        )
    ) || matches!(
        op,
        APPROVE_MEETING_BOOKING
            | REJECT_MEETING_BOOKING
            | APPROVE_OFFICE_SUPPLY_REQUEST
            | REJECT_OFFICE_SUPPLY_REQUEST
            | CANCEL_MEETING_BOOKING
            | ISSUE_MEETING_ROOM_KEY
            | RETURN_MEETING_ROOM_KEY
            | CANCEL_OFFICE_SUPPLY_REQUEST
            | ISSUE_OFFICE_SUPPLY
            | RETURN_OFFICE_SUPPLY
    ) {
        if body["commandKey"].is_null() {
            body["commandKey"] = json!(nonce().unwrap());
        }
    }
    let resource_list = match op {
        APPROVE_MEETING_BOOKING | REJECT_MEETING_BOOKING => Some(LIST_MEETING_BOOKINGS),
        APPROVE_OFFICE_SUPPLY_REQUEST | REJECT_OFFICE_SUPPLY_REQUEST => {
            Some(LIST_OFFICE_SUPPLY_REQUESTS)
        }
        _ => None,
    };
    if let Some(list) = resource_list {
        if id > 0 && !body["taskKey"].as_str().is_some_and(|s| !s.is_empty()) {
            if let Ok(bytes) =
                service.dispatch(list, &[], &[("requestId", id.to_string())], None, token)
            {
                let page: Value = serde_json::from_slice(&bytes).unwrap();
                body["taskKey"] = page["items"][0]["reviewTaskKeys"][0].clone();
            }
        }
        return Some(body);
    }
    let meta = &contracts::contract()["operations"][op.id]["office"];
    let review = matches!(
        meta["action"].as_str(),
        Some("approve" | "reject" | "return")
    );
    if id <= 0 || !review || body["taskKey"].as_str().is_some_and(|s| !s.is_empty()) {
        return Some(body);
    }
    let get = ALL_OPERATIONS.iter().find(|o| {
        let m = &contracts::contract()["operations"][o.id]["office"];
        m["kind"] == meta["kind"] && m["action"] == "get"
    });
    if let Some(get) = get {
        if let Ok(bytes) = service.dispatch(*get, &[("id", id.to_string())], &[], None, token) {
            let row: Value = serde_json::from_slice(&bytes).unwrap();
            body["taskKey"] = row["reviewTaskKeys"][0].clone();
        }
    }
    Some(body)
}
/// Old scenario fixtures now submit an explicit, successfully simulated sample.
/// Negative publication tests call dispatch directly so no invalid request is repaired.
pub fn publication_body(service: &NativeService, token: &str, mut body: Value) -> Value {
    body = definition_revision(service, token, body);
    if body["commandKey"].as_str().is_none_or(|key| key.is_empty()) {
        body["commandKey"] = json!(nonce().unwrap());
    }
    if body["samples"]
        .as_array()
        .is_some_and(|samples| !samples.is_empty())
    {
        return body;
    }
    let fetch = |op, query: &[(&str, String)]| -> Result<Value, export_doc_engine::api::ApiError> {
        Ok(serde_json::from_slice(&service.dispatch(op, &[], query, None, token)?).unwrap())
    };
    let current = fetch(GET_CURRENT_USER, &[]).unwrap();
    let settings = match fetch(GET_OA_APPROVAL_SETTINGS, &[]) {
        Ok(value) => value,
        Err(error) if error.status == Some(403) => return body,
        Err(error) => panic!("Publication fixture settings: {error}"),
    };
    let rule = settings["rules"]
        .as_array()
        .unwrap()
        .iter()
        .find(|r| r["key"] == body["definitionKey"])
        .unwrap();
    let people = fetch(
        LIST_ORGANIZATION_MANAGERS,
        &[
            ("companyCode", text_value(&current, "companyScope")),
            ("pageSize", "100".into()),
        ],
    )
    .unwrap();
    // Single-definition publication accepts explicit examples. Build the same input a user
    // can enter in its simulation dialog instead of relying on internal batch evidence.
    let mut templates = vec![];
    if rule["kind"] == "general" {
        let services = services(service, token).unwrap();
        for (category, _) in export_doc_contracts::native_contract::general_categories::CATEGORIES {
            if rule["generalHandling"][*category] == "ApprovalOnly" {
                templates.push(json!({"category":category}));
            } else if let Some(item) = services
                .iter()
                .find(|s| s["category"] == *category && s["isActive"] == true)
            {
                templates.push(json!({"category":category,"serviceId":item["key"],"serviceRevision":item["revision"]}));
            }
        }
    } else {
        templates.push(json!({"category":if rule["kind"]=="leave" {"Annual"} else {"Other"}}));
    }
    let mut failures = vec![];
    'applicants: for (person, appointment) in people["items"]
        .as_array()
        .into_iter()
        .flatten()
        .flat_map(|person| {
            person["appointments"]
                .as_array()
                .into_iter()
                .flatten()
                .map(move |appointment| (person, appointment))
        })
    {
        let mut samples = vec![];
        for template in &templates {
            let sample = contracts::overlay(
                json!({"employeeId":person["id"],"appointmentId":appointment["id"],"amount":"0","currency":"CNY","duration":"1","isReturnable":true}),
                template,
            );
            let input = contracts::overlay(sample.clone(), &json!({"definition":rule}));
            match dispatch(
                service,
                token,
                SIMULATE_OA_DEFINITION,
                &[],
                &[],
                Some(input),
            ) {
                Ok(result) => samples.push(contracts::overlay(
                    sample,
                    &json!({"catalogRevision":result["catalogRevision"]}),
                )),
                Err(error) if matches!(error.status, Some(400 | 403 | 409)) => {
                    failures.push(error.message);
                    continue 'applicants;
                }
                Err(error) => panic!("Publication sample failed: {error}"),
            }
        }
        body["samples"] = json!(samples);
        return body;
    }
    panic!(
        "No valid publication sample for {} in {}: {:?}",
        body["definitionKey"], current["companyScope"], failures
    );
}
fn text_value(value: &Value, key: &str) -> String {
    value[key].as_str().unwrap_or("").into()
}
fn definition_revision(service: &NativeService, token: &str, mut body: Value) -> Value {
    if body.get("expectedRevision").is_none() {
        if let Ok(bytes) = service.dispatch(GET_OA_APPROVAL_SETTINGS, &[], &[], None, token) {
            let settings: Value = serde_json::from_slice(&bytes).unwrap();
            let key = format!("rule:{}", body["definitionKey"].as_str().unwrap_or(""));
            body["expectedRevision"] = json!(settings["revisions"][key].as_i64().unwrap_or(0));
        }
    }
    body
}
