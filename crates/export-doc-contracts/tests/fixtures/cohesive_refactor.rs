//! Reviewed 2026-11-29 changes: bounded account pages and safe workflow diagnostics.
use serde_json::{Value, json};

pub fn apply(baseline: &mut Value) {
    // A definition is addressed by scheme and version; only the version list is paged.
    baseline["paths"]["/api/organization/permission-versions/definition"]["get"]["parameters"]
        .as_array_mut()
        .unwrap()
        .retain(|parameter| !matches!(parameter["name"].as_str(), Some("pageNumber" | "pageSize")));
    permission_targets(baseline);
    workflow_versions(baseline);
    workflow_consistency(baseline);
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

fn workflow_consistency(baseline: &mut Value) {
    for (path, methods) in baseline["paths"].as_object_mut().unwrap() {
        if path.ends_with("/workflow-candidates") {
            methods["get"]["parameters"].as_array_mut().unwrap().insert(1,
                json!({"name":"targetNodeKey","in":"query","required":true,"schema":{"type":"string","minLength":1,"maxLength":180}}));
        }
    }
    let schemas = &mut baseline["components"]["schemas"];
    schemas["OaApprovalSettings"]["properties"]
        .as_object_mut()
        .unwrap()
        .remove("activations")
        .unwrap();
    let activation = &mut schemas["OaActivation"];
    activation["properties"]
        .as_object_mut()
        .unwrap()
        .remove("errorCode")
        .unwrap();
    activation["properties"]["failure"] =
        json!({"anyOf":[{"$ref":"#/components/schemas/ApiErrorResponse"},{"type":"null"}]});
    for field in activation["required"].as_array_mut().unwrap() {
        if field == "errorCode" {
            *field = json!("failure");
        }
    }
    let mut page = schemas["OaDefinitionVersions"].clone();
    page["properties"]["items"]["items"] = json!({"$ref":"#/components/schemas/OaActivation"});
    schemas["OaActivationPage"] = page;
    let mut operation = baseline["paths"]["/api/office/approval-settings/versions"]["get"].clone();
    operation["operationId"] = json!("ListOaActivations");
    operation["parameters"].as_array_mut().unwrap().remove(0);
    operation["x-exportdoc-office"]["action"] = json!("settings-activations");
    operation["responses"]["200"]["content"]["application/json"]["schema"] =
        json!({"$ref":"#/components/schemas/OaActivationPage"});
    baseline["paths"]["/api/office/approval-settings/activations"] = json!({"get":operation});
}

fn workflow_versions(baseline: &mut Value) {
    let schemas = &mut baseline["components"]["schemas"];
    let mut summary = schemas["OaDefinitionVersion"].clone();
    summary["properties"]
        .as_object_mut()
        .unwrap()
        .remove("definition")
        .unwrap();
    summary["required"]
        .as_array_mut()
        .unwrap()
        .retain(|field| field != "definition");
    schemas["OaDefinitionVersionSummary"] = summary;
    schemas["OaDefinitionVersions"]["properties"]["items"]["items"] =
        json!({"$ref":"#/components/schemas/OaDefinitionVersionSummary"});
    let list = &mut baseline["paths"]["/api/office/approval-settings/versions"]["get"];
    list["parameters"][2]["schema"]["maximum"] = json!(100);
    let mut detail = list.clone();
    detail["operationId"] = json!("GetOaDefinitionVersion");
    detail["x-exportdoc-office"]["action"] = json!("settings-version");
    detail["responses"]["200"]["content"]["application/json"]["schema"] =
        json!({"$ref":"#/components/schemas/OaDefinitionVersion"});
    detail["parameters"] = json!([
        detail["parameters"][0].clone(),
        {"name":"version","in":"query","required":true,"schema":{"type":"integer","format":"int64","minimum":1}}
    ]);
    baseline["paths"]["/api/office/approval-settings/version"] = json!({"get":detail});
}

fn permission_targets(baseline: &mut Value) {
    let schemas = &mut baseline["components"]["schemas"];
    let mut target = schemas["PermissionBindingTarget"].clone();
    target["properties"]["label"] = json!({"type":"string"});
    target["required"]
        .as_array_mut()
        .unwrap()
        .push(json!("label"));
    schemas["PermissionSchemeTarget"] = target;
    let mut page = schemas["PermissionSchemeVersions"].clone();
    page["properties"]["items"]["items"] =
        json!({"$ref":"#/components/schemas/PermissionSchemeTarget"});
    schemas["PermissionSchemeTargets"] = page;
    let mut operation = baseline["paths"]["/api/organization/permission-versions"]["get"].clone();
    operation["operationId"] = json!("GetPermissionSchemeTargets");
    operation["x-exportdoc-foundation"]["action"] = json!("targets");
    operation["responses"]["200"]["content"]["application/json"]["schema"] =
        json!({"$ref":"#/components/schemas/PermissionSchemeTargets"});
    operation["parameters"].as_array_mut().unwrap().splice(0..0, [
        json!({"name":"kind","in":"query","required":true,"schema":{"type":"string","enum":["Account","Unit"]}}),
        json!({"name":"keyword","in":"query","schema":{"type":"string","maxLength":100}}),
    ]);
    baseline["paths"]["/api/organization/permission-versions/targets"] = json!({"get":operation});
}
