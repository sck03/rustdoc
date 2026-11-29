//! Reviewed 2026-11-29 changes: bounded account pages and safe workflow diagnostics.
use serde_json::{Value, json};

pub fn apply(baseline: &mut Value) {
    let codes = baseline["components"]["schemas"]["ApiErrorCode"]["enum"]
        .as_array_mut()
        .unwrap();
    let index = codes
        .iter()
        .position(|code| code == "STORAGE_IDENTITY_MISMATCH")
        .unwrap();
    codes.splice(
        index..index,
        [
            "ACCOUNT_INACTIVE",
            "PERSONNEL_IDENTITY_UNAVAILABLE",
            "UNIT_IDENTITY_UNAVAILABLE",
            "APPOINTMENT_UNAVAILABLE",
        ]
        .map(|s| json!(s)),
    );
    let schemas = &mut baseline["components"]["schemas"];
    schemas["OaWorkflowBlocker"] = json!({"type":"object","properties":{
        "code":{"type":"string"},"message":{"type":"string"},"action":{"type":"string"},"nodeKey":{"type":"string"},"requiredAction":{"type":"string"}},
        "required":["code","message","action","nodeKey","requiredAction"]});
    for name in ["OaApprovalNode", "OaSubflowProgress", "OaFulfillmentTask"] {
        schemas[name]["properties"]["blocker"] =
            json!({"$ref":"#/components/schemas/OaWorkflowBlocker"});
    }
    let history = &mut schemas["HsCodeHistoryCandidatePage"];
    history["properties"]["inspectedSourceCount"] = json!({"type":"integer","minimum":0});
    let required = history["required"].as_array_mut().unwrap();
    let notice = required.iter().position(|field| field == "notice").unwrap();
    required.insert(notice, json!("inspectedSourceCount"));
    let directory = &mut schemas["UnitAccessDirectory"];
    assert!(
        directory["properties"]
            .as_object_mut()
            .unwrap()
            .remove("users")
            .is_some()
    );
    for field in ["totalCount", "pageNumber", "pageSize", "totalPages"] {
        directory["properties"][field] = json!({"type":"integer"});
    }
    directory["properties"]["totalCount"]["format"] = json!("int64");
    directory["required"] = json!([
        "items",
        "totalCount",
        "pageNumber",
        "pageSize",
        "totalPages",
        "companies",
        "resources",
        "permissionTemplates"
    ]);
    let mut users = schemas["PagedResultOfPersonnelAccountRecord"].clone();
    users["properties"]["items"]["items"] = json!({"$ref":"#/components/schemas/UnitUserOption"});
    schemas["PagedResultOfUnitUserOption"] = users;
    let directory = &mut baseline["paths"]["/api/organization/unit-access"]["get"];
    directory["parameters"].as_array_mut().unwrap().extend([
        json!({"name":"keyword","in":"query","schema":{"type":"string","maxLength":200}}),
        json!({"name":"pageNumber","in":"query","schema":{"type":"integer","format":"int32","minimum":1}}),
        json!({"name":"pageSize","in":"query","schema":{"type":"integer","format":"int32","minimum":1,"maximum":100}}),
    ]);
    // All errors, authentication, permissions, timeouts and capacity inherit the reviewed directory contract.
    let mut options = directory.clone();
    options["operationId"] = json!("GetUnitAccessUserOptions");
    options["responses"]["200"]["content"]["application/json"]["schema"] =
        json!({"$ref":"#/components/schemas/PagedResultOfUnitUserOption"});
    options["parameters"].as_array_mut().unwrap().push(json!({"name":"selectedUserId","in":"query","schema":{"type":"integer","format":"int64","minimum":1}}));
    baseline["paths"]["/api/organization/unit-access/users"] = json!({"get":options});
}
