//! Publish actual submitted material, instances, nodes and immutable decisions.
use export_doc_contracts::timestamp::{self, format_utc};
use export_doc_storage::{
    Connection, DataScope, GenericQuery, RecordWrite, Result, WorkflowProgress,
};
use serde_json::json;
pub struct Task {
    pub key: String,
    pub node: String,
    pub assignee: i64,
    pub context: String,
    pub acted_by: Option<i64>,
    pub acted_by_context: String,
    pub status: String,
    pub active: bool,
    pub independent: bool,
    pub due_at: String,
    pub started_at: String,
    pub acted_at: String,
    pub elapsed_seconds: Option<i64>,
}
pub trait WorkflowFixture {
    fn publish_workflow(&self, request: i64, revision: i64, tasks: &[Task]) -> Result<()>;
}
fn person(tx: &Connection, account: i64) -> i64 {
    let identity = format!("workflow-fixture-person-{account}");
    if let Some(row) = tx.find_identity("people", &identity).unwrap() {
        return row["id"].as_i64().unwrap();
    }
    let unit = "WORKFLOW-SIGNATURES";
    if tx
        .find_identity("companies", &unit.to_lowercase())
        .unwrap()
        .is_none()
    {
        super::organization_fixture::unit(tx, unit, &["D"]);
    }
    let mut body = json!({"versionNumber":1,"companyScope":unit,"departmentId":"D","employeeNumber":identity,"status":"Active","employmentType":"FullTime","hireDate":"2020-01-01","jobTitle":"复核人","ownerUserId":account,"account":{"id":account},"profile":{"fullName":"匿名复核人员"},"organization":{"primaryAssignmentId":identity,"additionalAssignments":[]}});
    let id = tx
        .insert(&RecordWrite {
            kind: "people",
            identity: Some(&identity),
            body: &body,
        })
        .unwrap();
    body["id"] = json!(id);
    tx.set_body(id, &body).unwrap();
    id
}
impl WorkflowFixture for Connection {
    fn publish_workflow(&self, request: i64, revision: i64, tasks: &[Task]) -> Result<()> {
        let row = self
            .get("oa-general", request)?
            .expect("fixture OA request");
        let nodes:Vec<_>=tasks.iter().enumerate().map(|(i,t)|{
            let start=match t.elapsed_seconds {
                Some(seconds)=>format_utc(timestamp::parse(&t.acted_at).expect("fixture timestamp")-jiff::SignedDuration::from_secs(seconds)),
                None=>t.started_at.clone(),
            };
            json!({"key":format!("{}-{i}",t.node),"name":"复核","kind":"Approval","phase":"Decision","state":match t.status.as_str(){"Approved"|"Rejected"|"Returned"|"Skipped"=>"Completed","Cancelled"=>"Cancelled",_ if t.active=>"Active",_=>"Pending"},"decision":"All","dependsOn":[],"approvalPercentage":100,"rejectionPolicy":"Immediate","skipped":false,"independentReview":t.independent,"dueHours":1,"reviewPoints":[],"startedAt":start,"dueAt":t.due_at})
        }).collect();
        let steps:Vec<_>=tasks.iter().enumerate().map(|(i,t)|json!({"taskKey":t.key,"stage":i,"decision":"All","approverUserId":t.assignee,"approverPersonId":person(self,t.assignee),"approverName":"匿名责任人","approverContext":t.context,"status":t.status,"actedByUserId":t.acted_by,"actedByPersonId":t.acted_by.map(|id|person(self,id)),"verificationValues":{},"confirmedReviewPoints":[],"actedByName":if t.acted_by.is_some(){"匿名签署人"}else{""},"actedByContext":t.acted_by_context,"actedAt":t.acted_at,"note":"","delegationKey":"","sourceGeneration":null})).collect();
        let plan = json!({"definitionKey":"query-fixture","policyVersion":1,"generation":1,"notifyUserIds":[],"calendars":{},"subflows":[],"nodes":nodes,"steps":steps});
        let mut snapshot = json!({"versionNumber":1,"requestId":request,"submissionNumber":revision,"ownerUserId":row["ownerUserId"],"companyScope":row["companyScope"],"departmentId":row["departmentId"],"request":row,"approvalPlan":plan});
        let archive = self.insert(&RecordWrite::unkeyed("oa-submission", &snapshot))?;
        snapshot["id"] = json!(archive);
        self.freeze_request_revision(archive, &snapshot)?;
        self.freeze_request_revision(archive, &snapshot)?;
        let active = tasks
            .iter()
            .filter(|t| t.active)
            .map(|t| t.key.clone())
            .collect::<Vec<_>>();
        let state = if tasks.iter().any(|t| t.status == "Returned") {
            "Returned"
        } else {
            row["status"].as_str().unwrap_or("Pending")
        };
        self.save_workflow_state(
            request,
            revision,
            &WorkflowProgress {
                approval: state,
                handling: None,
            },
            &plan,
            &active,
        )
    }
}
pub fn exercise(tx: &Connection) {
    tx.begin().unwrap();
    super::organization_fixture::unit(tx, "WORKFLOW-FIXTURE", &["D"]);
    let account=tx.insert(&RecordWrite{kind:"users",identity:Some("workflow-fixture-account"),body:&json!({"versionNumber":1,"ownerUserId":0,"companyScope":"WORKFLOW-FIXTURE","departmentId":"D","username":"workflow-fixture-account","fullName":"匿名查询账号","role":"OfficeEmployee","isActive":true,"permissionGrants":[]})}).unwrap();
    let mut body = json!({"versionNumber":1,"ownerUserId":7,"companyScope":"WORKFLOW-FIXTURE","departmentId":"D","status":"Pending","submissionNumber":1,"title":"匿名申请"});
    let request = tx
        .insert(&RecordWrite::unkeyed("oa-general", &body))
        .unwrap();
    body["id"] = json!(request);
    tx.set_body(request, &body).unwrap();
    let task = Task {
        key: "review".into(),
        node: "review".into(),
        assignee: account,
        context: String::new(),
        acted_by: None,
        acted_by_context: String::new(),
        status: "Waiting".into(),
        active: true,
        independent: false,
        due_at: "2026-10-30T00:00:00Z".into(),
        started_at: "2026-10-29T00:00:00Z".into(),
        acted_at: String::new(),
        elapsed_seconds: None,
    };
    tx.publish_workflow(request, 1, &[task]).unwrap();
    let principals = [export_doc_storage::RecordApprover {
        restrictions: vec![],
        user_id: account,
        context: String::new(),
    }];
    let query = export_doc_storage::RecordQuery {
        kind: "oa-general",
        company: "WORKFLOW-FIXTURE",
        approvers: Some(&principals),
        limit: 20,
        ..Default::default()
    };
    super::query_plans::save(
        tx,
        "authority",
        &json!({"login":tx.explain_query(&export_doc_storage::QueryPlan::Identity {kind:"users",identity:"workflow-fixture-account"}).unwrap(),"approvalInbox":tx.explain_query(&export_doc_storage::QueryPlan::Records(&query)).unwrap(),"workflowSummary":tx.explain_query(&export_doc_storage::QueryPlan::WorkflowSummary(&export_doc_storage::WorkflowSummaryQuery {companies:&["WORKFLOW-FIXTURE".into()],as_of:"2026-11-04T00:00:00Z",completed_since:"2026-11-01T00:00:00Z",offset:0,limit:20})).unwrap()}),
    );
    for keyword in ["匿名申请", "匿名责任人"] {
        let (count, _) = tx
            .query_generic(&GenericQuery {
                kind: "oa-submission",
                scope: DataScope {
                    company_wide: true,
                    company: "WORKFLOW-FIXTURE",
                    ..Default::default()
                },
                keyword,
                fields: &[("id", "id")],
                limit: 20,
                ..Default::default()
            })
            .unwrap();
        assert_eq!(
            count, 1,
            "archives search frozen material and runtime plans"
        );
    }
    let saved = tx.get("oa-general", request).unwrap().unwrap();
    let plan = &saved["approvalPlan"];
    let person_id = plan["steps"][0]["approverPersonId"].as_i64().unwrap();
    assert!(
        tx.get("people", person_id).unwrap().is_some(),
        "unsigned assignments retain a real stable person"
    );
    tx.save_workflow_state(
        request,
        1,
        &WorkflowProgress {
            approval: "Pending",
            handling: None,
        },
        plan,
        &["review".into()],
    )
    .unwrap();
    assert_eq!(
        tx.get("oa-general", request).unwrap().unwrap()["approvalPlan"],
        *plan
    );
    let principals = [export_doc_storage::RecordApprover {
        restrictions: vec![],
        user_id: account,
        context: String::new(),
    }];
    for (submission, expected) in [(1, 1), (2, 0)] {
        body["submissionNumber"] = json!(submission);
        tx.set_body(request, &body).unwrap();
        for approval in [false, true] {
            let query = export_doc_storage::RecordQuery {
                kind: "oa-general",
                company: "WORKFLOW-FIXTURE",
                visible_user: (!approval).then_some(account),
                approvers: approval.then_some(principals.as_slice()),
                limit: 1,
                ..Default::default()
            };
            assert_eq!(
                tx.query_records(&query).unwrap().0,
                expected,
                "only the current submission grants participation"
            );
        }
    }
    // Retry uses the separately supplied id even before a DTO id is assigned.
    let snapshot = json!({"requestId":request,"submissionNumber":2,"versionNumber":1,"ownerUserId":7,"companyScope":"WORKFLOW-FIXTURE","departmentId":"D","request":body});
    let archive = tx
        .insert(&RecordWrite::unkeyed("oa-submission", &snapshot))
        .unwrap();
    tx.freeze_request_revision(archive, &snapshot).unwrap();
    tx.freeze_request_revision(archive, &snapshot).unwrap();
    // A paused first batch must not starve the next eligible personnel order.
    let mut scheduled = vec![];
    for index in 0..21 {
        let mut row = json!({"versionNumber":1,"ownerUserId":account,"companyScope":"WORKFLOW-FIXTURE","departmentId":"D","status":"Approved","submissionNumber":1});
        let id = tx
            .insert(&RecordWrite::unkeyed("oa-general", &row))
            .unwrap();
        row["id"] = json!(id);
        tx.set_body(id, &row).unwrap();
        tx.publish_workflow(
            id,
            1,
            &[Task {
                key: "approved".into(),
                node: "review".into(),
                assignee: account,
                context: String::new(),
                acted_by: Some(account),
                acted_by_context: String::new(),
                status: "Approved".into(),
                active: false,
                independent: false,
                due_at: "2026-11-02T00:00:00Z".into(),
                started_at: "2026-11-01T00:00:00Z".into(),
                acted_at: "2026-11-01T01:00:00Z".into(),
                elapsed_seconds: Some(3600),
            }],
        )
        .unwrap();
        let mut plan = tx.get("oa-general", id).unwrap().unwrap()["approvalPlan"].clone();
        plan["suspendedAt"] = json!(if index < 20 {
            "2026-11-01T00:00:00Z"
        } else {
            ""
        });
        tx.save_workflow_state(
            id,
            1,
            &WorkflowProgress {
                approval: "Approved",
                handling: None,
            },
            &plan,
            &[],
        )
        .unwrap();
        tx.schedule_personnel_order(&json!({"requestId":id,"revision":1,"actorId":account,"contextId":"","effectiveAt":"2026-11-02T00:00:00Z"})).unwrap();
        scheduled.push((id, plan));
    }
    for _ in 0..3 {
        let due = tx.due_personnel_orders("2026-11-03T00:00:00Z").unwrap();
        assert_eq!(due.len(), 1);
        assert_eq!(due[0]["requestId"], scheduled[20].0);
    }
    scheduled[0].1["suspendedAt"] = json!("");
    tx.save_workflow_state(
        scheduled[0].0,
        1,
        &WorkflowProgress {
            approval: "Approved",
            handling: None,
        },
        &scheduled[0].1,
        &[],
    )
    .unwrap();
    assert_eq!(
        tx.due_personnel_orders("2026-11-03T00:00:00Z")
            .unwrap()
            .len(),
        2
    );
    assert!(
        tx.due_personnel_orders("2026-11-01T00:00:00Z")
            .unwrap()
            .is_empty()
    );
    // A rejected statement aborts a PostgreSQL transaction, so keep it last.
    assert!(
        tx.delete("oa-general", request, 1).is_err(),
        "submitted material protects its parent"
    );
    tx.rollback().unwrap();
}
