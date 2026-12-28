//! Reviewed removal of unused APIs and addition of bounded image preview.
use serde_json::{Value, json};

fn require_command(baseline: &mut Value, resource: &str, method: &str, suffix: &str) {
    let path = format!("/api/office/{resource}/{{id}}/{suffix}");
    let schema = &mut baseline["paths"][&path][method]["requestBody"]["content"]["application/json"]
        ["schema"]["$ref"];
    assert_eq!(schema, "#/components/schemas/OaAction", "{method} {path}");
    *schema = json!("#/components/schemas/OaCommandAction");
}

pub fn apply(baseline: &mut Value) {
    // Only the fixed summary has no external filters. Individual request lists
    // still accept the parameters passed by the dynamic OA client.
    let hub = &mut baseline["paths"]["/api/office/approval-hub"]["get"];
    assert_eq!(hub["operationId"], "GetOaApprovalHub");
    let parameters = hub.as_object_mut().unwrap().remove("parameters").unwrap();
    assert_eq!(
        parameters
            .as_array()
            .unwrap()
            .iter()
            .map(|p| p["name"].as_str().unwrap())
            .collect::<Vec<_>>(),
        [
            "pageNumber",
            "pageSize",
            "status",
            "mineOnly",
            "approvalsOnly"
        ]
    );
    let attachment = "attachments/{attachmentId}";
    for resource in ["bookings", "supply-requests"] {
        require_command(baseline, resource, "delete", attachment);
    }
    for kind in [
        "personnel",
        "leave",
        "overtime",
        "expense",
        "travel",
        "purchase",
        "general",
    ] {
        let resource = format!("{kind}-requests");
        require_command(baseline, &resource, "post", "remind");
        require_command(baseline, &resource, "delete", attachment);
        assert!(
            baseline["paths"]
                .as_object_mut()
                .unwrap()
                .remove(&format!(
                    "/api/office/{kind}-requests/{{id}}/approval-reassign"
                ))
                .is_some()
        );
    }
    let schemas = &mut baseline["components"]["schemas"];
    assert!(
        schemas
            .as_object_mut()
            .unwrap()
            .remove("OaApprovalReassign")
            .is_some()
    );
    for (name, fields) in [
        ("ApiSettingsValidationMessageDto", &["isAutoFixable"][..]),
        (
            "ApiSettingsValidationResponse",
            &["hasWarnings", "canAutoFix", "normalizedSettings"][..],
        ),
    ] {
        for field in fields {
            assert!(
                schemas[name]["properties"]
                    .as_object_mut()
                    .unwrap()
                    .remove(*field)
                    .is_some()
            );
            schemas[name]["required"]
                .as_array_mut()
                .unwrap()
                .retain(|value| value != field);
        }
    }
    schemas["ApiSettingsValidationMessageDto"]["properties"]["level"]["enum"] =
        json!(["error", "warning", "info"]);
    let path = &mut baseline["paths"]["/api/tools/ocr/preview-image"];
    path["get"]["x-exportdoc-processing-slot"] = json!(true);
    path["get"]["x-exportdoc-timeout-seconds"] = json!(30);
    let mut upload = path["get"].clone();
    upload["operationId"] = json!("PreviewUploadedOcrImage");
    upload.as_object_mut().unwrap().remove("parameters");
    upload["responses"].as_object_mut().unwrap().remove("206");
    upload["responses"].as_object_mut().unwrap().remove("416");
    upload["requestBody"] = json!({"required":true,"content":{"application/octet-stream":{"schema":{"type":"string","format":"byte"}}},"x-exportdoc-max-bytes":25 * 1024 * 1024});
    path["post"] = upload;
}
