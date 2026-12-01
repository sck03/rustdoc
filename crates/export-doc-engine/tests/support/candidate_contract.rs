use export_doc_engine::{engine::NativeService, generated_api::*, paths::nonce};
use serde_json::{Value, json};
#[path = "approval_fixture.rs"]
mod workflow;

pub fn exercise(service: &NativeService, admin: &str) {
    for (label, resource, action) in [
        ("copy-only", "office.general", "view"),
        ("return-only", "office.supplies", "return"),
        ("expense-complete", "office.expenses", "complete"),
    ] {
        let mut grants =
            vec![json!({"resourceKey":resource,"action":"view","dataScope":"company"})];
        if action != "view" {
            grants.push(json!({"resourceKey":resource,"action":action,"dataScope":"company"}));
        }
        let username = format!("{label}-{}", &nonce().unwrap()[..8]);
        let user = workflow::request(service, admin, CREATE_USER_ACCOUNT, Some(json!({"username":username,"fullName":label,"role":"OfficeEmployee","companyScope":"DEFAULT","departmentId":"GENERAL","isActive":true,"resetPassword":"Candidates-2026-Test","permissionGrants":grants})))["user"].clone();
        let person = workflow::request(
            service,
            admin,
            CREATE_PERSONNEL,
            Some(
                json!({"requestKey":nonce().unwrap(),"employeeNumber":nonce().unwrap(),"departmentId":"GENERAL","jobTitle":"候选人员","hireDate":"2026-01-01","employmentType":"FullTime","profile":{"fullName":label}}),
            ),
        );
        workflow::call(service, admin, LINK_PERSONNEL_ACCOUNT, person["employee"]["id"].as_i64().unwrap(), Some(json!({"expectedVersion":person["versionNumber"],"userId":user["id"],"expectedAccountVersion":user["versionNumber"]}))).unwrap();
        let query = |values: &[(&str, String)]| {
            let mut query = vec![("keyword", username.clone())];
            query.extend_from_slice(values);
            let result = service
                .dispatch(GET_UNIT_APPROVER_OPTIONS, &[], &query, None, admin)
                .unwrap();
            let page: Value = serde_json::from_slice(&result).unwrap();
            page["items"]
                .as_array()
                .unwrap()
                .iter()
                .any(|row| row["id"] == user["id"])
        };
        assert!(!query(&[]), "least-privilege actor cannot approve");
        assert!(query(&[(
            "purpose",
            if action == "view" { "Copy" } else { "Handling" }.into()
        )]));
        let (kind, node, handling) = match action {
            "view" => ("general", "Copy", "Complete"),
            "return" => ("supply", "Handling", "Return"),
            _ => ("expense", "Approval", "Acceptance"),
        };
        let context = [
            ("kind", kind.into()),
            ("phase", "Fulfillment".into()),
            ("nodeKind", node.into()),
            ("handlingAction", handling.into()),
        ];
        assert!(
            query(&context),
            "candidate must match its actual node action"
        );
        let mut wrong = context.clone();
        wrong[0].1 = "leave".into();
        assert!(
            !query(&wrong),
            "another workflow's permission does not qualify"
        );
    }
}
