//! Reviewed preview/candidate changes and common HTTP error projection.
use serde_json::{Value, json};

pub(super) fn apply(baseline: &mut Value) {
    super::file_storage::changes(
        baseline,
        include_str!("../tests/fixtures/project-refinement-changes.jsonl")
            .lines()
            .chain(include_str!("../tests/fixtures/oa-deployment-check-changes.jsonl").lines())
            .chain(include_str!("../tests/fixtures/output-version-changes.jsonl").lines()),
    );
    let schemas = &mut baseline["components"]["schemas"];
    let positive = json!({"type":"integer","format":"int64","minimum":1});
    schemas["ApiCrmCustomerTarget"] = json!({"type":"object","properties":{"id":positive,"expectedVersion":positive},"required":["id","expectedVersion"]});
    schemas["ApiCrmCustomerBatchStatusRequest"] = json!({"type":"object","properties":{
        "targets":{"type":"array","minItems":1,"maxItems":500,"items":{"$ref":"#/components/schemas/ApiCrmCustomerTarget"}},
        "status":{"type":"string","minLength":1}},"required":["targets","status"]});
    schemas["ApiCrmCustomerBatchStatusResult"] = json!({"type":"object","properties":{
        "affectedCount":{"type":"integer"},"unchangedCount":{"type":"integer"},"skippedCount":{"type":"integer"},"status":{"type":"string"}},
        "required":["affectedCount","unchangedCount","skippedCount","status"]});
    baseline["paths"]["/api/crm/customers/batch-status"]["post"]["responses"]["409"] =
        json!({"description":"Conflict"});
    let descriptions = std::collections::BTreeMap::from([
        ("400", "Bad Request"),
        ("401", "Unauthorized"),
        ("403", "Forbidden"),
        ("404", "Not Found"),
        ("409", "Conflict"),
        ("413", "Payload Too Large"),
        ("416", "Range Not Satisfiable"),
        ("426", "Upgrade Required"),
        ("429", "Too Many Requests"),
        ("500", "Internal Server Error"),
        ("503", "Service Unavailable"),
        ("504", "Gateway Timeout"),
    ]);
    for (path, methods) in baseline["paths"].as_object_mut().unwrap() {
        if !path.starts_with("/api/") {
            continue;
        }
        for (method, operation) in methods.as_object_mut().unwrap() {
            let policy = &operation["x-exportdoc-policy"];
            let mut codes = vec!["400", "429", "500", "503", "504"];
            if policy["requiresAuthentication"] == true || policy["requiresDesktopAccess"] == true {
                codes.push("401");
            }
            if policy["requiresLicense"] == true || policy["access"].get("match").is_some() {
                codes.push("403");
            }
            if operation.get("requestBody").is_some() {
                codes.push("413");
            }
            if [
                "ImportInvoiceTransferPackage",
                "ImportUploadedInvoiceTransferPackage",
            ]
            .iter()
            .any(|id| operation["operationId"] == *id)
            {
                codes.extend(["404", "409"]);
            }
            let replies = operation["responses"].as_object_mut().unwrap();
            for code in codes {
                replies
                    .entry(code.to_owned())
                    .or_insert_with(|| json!({"description":descriptions[code]}));
            }
            for (code, response) in replies {
                if code.parse::<u16>().is_ok_and(|code| code >= 400) {
                    response["description"] = json!(descriptions[code.as_str()]);
                    if method == "head" {
                        response.as_object_mut().unwrap().remove("content");
                    } else {
                        response["content"] = json!({"application/json":{"schema":{"$ref":"#/components/schemas/ApiErrorResponse"}}});
                    }
                }
            }
        }
    }
}

#[test]
fn api_errors_are_typed_and_preview_writes_declare_conflicts() {
    let spec = super::document();
    for (path, methods) in spec["paths"].as_object().unwrap() {
        if !path.starts_with("/api/") {
            continue;
        }
        for (method, operation) in methods.as_object().unwrap() {
            for (code, response) in operation["responses"].as_object().unwrap() {
                if code.parse::<u16>().is_ok_and(|code| code >= 400) {
                    if method == "head" {
                        assert!(response.get("content").is_none());
                    } else {
                        assert_eq!(
                            response["content"]["application/json"]["schema"]["$ref"],
                            "#/components/schemas/ApiErrorResponse",
                            "{path} {method} {code}"
                        );
                    }
                }
            }
        }
    }
    for path in [
        "/api/invoices/transfer-package/import",
        "/api/invoices/transfer-package/upload/import",
    ] {
        assert!(
            spec["paths"][path]["post"]["responses"]
                .get("409")
                .is_some()
        );
    }
}
