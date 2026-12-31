//! Independent evaluation of annotations and reviewed changes protects access semantics.
use export_doc_domain::{
    generated_api::*,
    permissions::{self, Grant, ProductEdition},
};
use serde_json::Value;
use std::sync::OnceLock;

// Frozen pre-refactor annotations are independent of the live access rules.
fn prior_policy(id: &str) -> &'static Value {
    // New operations inherit the independently frozen permissions of their equivalents.
    let id = if id == GET_SUPPLIER_ASSESSMENT_ANALYTICS.id {
        LIST_SUPPLIER_ASSESSMENTS.id
    } else if id == GET_IDENTITY_ASSIGNMENT_OPTIONS.id {
        GET_IDENTITY_CANDIDATES.id
    } else if id == DOWNLOAD_INFORMATION_FEED.id {
        LIST_INFORMATION.id
    } else if [
        DOWNLOAD_PERSONAL_IMAGE.id,
        GET_PERSONAL_OVERVIEW.id,
        GET_PERSONAL_COMMAND_RECEIPT.id,
    ]
    .contains(&id)
    {
        LIST_PERSONAL_ITEMS.id
    } else if id == UPLOAD_PERSONAL_IMAGE.id {
        SAVE_PERSONAL_ITEM.id
    } else {
        id
    };
    static POLICIES: OnceLock<Value> = OnceLock::new();
    &POLICIES.get_or_init(|| {
        let baseline: Value = serde_json::from_str(include_str!(
            "../../export-doc-contracts/tests/fixtures/native-contract-baseline.json"
        ))
        .unwrap();
        let mut policies = serde_json::Map::new();
        for path in baseline["paths"].as_object().unwrap().values() {
            for operation in path.as_object().unwrap().values() {
                if let Some(id) = operation["operationId"].as_str() {
                    policies.insert(id.into(), operation["x-exportdoc-policy"].clone());
                }
            }
        }
        let additions: Value = serde_json::from_str(include_str!(
            "fixtures/permission-annotations-2026-11-17.json"
        ))
        .unwrap();
        policies.extend(additions.as_object().unwrap().clone());
        let additions: Value = serde_json::from_str(include_str!(
            "fixtures/permission-annotations-2026-12-24.json"
        ))
        .unwrap();
        policies.extend(additions.as_object().unwrap().clone());
        // Reviewed storage/OA additions and the separate maintenance authentication context.
        let additions: Value = serde_json::from_str(include_str!(
            "fixtures/permission-annotations-2026-12-25.json"
        ))
        .unwrap();
        policies.extend(additions.as_object().unwrap().clone());
        let additions: Value = serde_json::from_str(include_str!(
            "fixtures/permission-annotations-2026-11-28.json"
        ))
        .unwrap();
        policies.extend(additions.as_object().unwrap().clone());
        // Reviewed self-service endpoint authorizes the authenticated account without a resource grant.
        policies.insert(
            CHANGE_OWN_PASSWORD.id.into(),
            serde_json::json!({"permissionBypass":true}),
        );
        // Office transport delegates to the source operation's grant and material scope.
        // Issuance and consumption independently recheck access in HTTP/engine tests.
        for operation in [
            CREATE_OFFICE_DOWNLOAD_TICKET,
            DOWNLOAD_OFFICE_FILE_WITH_TICKET,
            SAVE_OFFICE_FILE_TO_PATH,
        ] {
            policies.insert(
                operation.id.into(),
                serde_json::json!({"permissionBypass":true}),
            );
        }
        // Never-submitted draft deletion uses the existing edit right; ordering is directory management.
        for (operation, resource, action) in [
            (
                DELETE_PERSONNEL_CHANGE_REQUEST_DRAFT,
                "office.personnel-changes",
                "edit",
            ),
            (DELETE_LEAVE_REQUEST_DRAFT, "office.leave", "edit"),
            (DELETE_OVERTIME_REQUEST_DRAFT, "office.overtime", "edit"),
            (DELETE_EXPENSE_REQUEST_DRAFT, "office.expenses", "edit"),
            (DELETE_TRAVEL_REQUEST_DRAFT, "office.travel", "edit"),
            (DELETE_PURCHASE_REQUEST_DRAFT, "office.purchase", "edit"),
            (DELETE_GENERAL_REQUEST_DRAFT, "office.general", "edit"),
            (
                REORDER_ORGANIZATION_DEPARTMENTS,
                "organization.directory",
                "manage",
            ),
        ] {
            policies.insert(
                operation.id.into(),
                serde_json::json!({
                    "requirements":[{"resourceKey":resource,"action":action}]
                }),
            );
        }
        // Issuing and consuming browser tickets preserve the original invoice-view right.
        for operation in [
            CREATE_BUSINESS_ATTACHMENT_DOWNLOAD_TICKET,
            DOWNLOAD_BUSINESS_ATTACHMENT_WITH_TICKET,
        ] {
            policies.insert(
                operation.id.into(),
                serde_json::json!({
                    "requirements":[{"resourceKey":"document.invoices","action":"view"}]
                }),
            );
        }
        // Reading a private import preview keeps the importer's management right.
        policies.insert(
            LIST_HS_CODE_IMPORT_PREVIEW_ITEMS.id.into(),
            serde_json::json!({
                "requirements":[{"resourceKey":"document.hs-knowledge","action":"manage"}]
            }),
        );
        // Reviewed paginated selectors preserve organization management rights.
        for (operation, resource) in [
            (GET_PERMISSION_SCHEME_TARGETS, "organization.roles"),
            (GET_UNIT_ACCESS_USER_OPTIONS, "organization.roles"),
            (GET_OA_DEFINITION_VERSION, "organization.workflows"),
            (LIST_OA_ACTIVATIONS, "organization.workflows"),
        ] {
            policies.insert(
                operation.id.into(),
                serde_json::json!({
                    "requirements":[{"resourceKey":resource,"action":"manage"}]
                }),
            );
        }
        Value::Object(policies)
    })[id]
}

fn rank(value: &str) -> u8 {
    match value {
        "view" => 1,
        "operate" => 2,
        "manage" => 3,
        _ => 0,
    }
}
fn prior_action<'a>(key: &str, action: &'a str) -> &'a str {
    // The approved directory repair preserves view and maps only mutations to manage.
    if key == "organization.directory" && matches!(action, "create" | "edit" | "delete") {
        return "manage";
    }
    let Some(resource) = permissions::resource(key) else {
        return action;
    };
    if resource.actions.iter().any(|a| a.key == action) {
        return action;
    }
    if resource.actions.iter().any(|a| a.key == "operate")
        && resource.actions.iter().any(|a| a.key == "manage")
    {
        match action {
            "create" | "edit" => "operate",
            "delete" => "manage",
            _ => action,
        }
    } else {
        action
    }
}
fn prior_decision(
    grants: &[Grant],
    admin: bool,
    edition: ProductEdition,
    op: Operation,
    query: &[(&str, String)],
) -> bool {
    let policy = prior_policy(match op {
        HEAD_LIVENESS => GET_LIVENESS.id,
        HEAD_READINESS => GET_READINESS.id,
        // Releasing one's abandoned preview uses the same reviewed HS manage
        // permission as committing it; ownership is checked by the application.
        DISCARD_HS_CODE_IMPORT_PREVIEW => COMMIT_HS_CODES_IMPORT.id,
        _ => op.id,
    });
    if !policy.is_object() {
        return false;
    }
    let allows = |key: &str, action: &str| {
        edition.allows(key)
            && !action.is_empty()
            && (admin
                || !key.starts_with("system.")
                    && grants
                        .iter()
                        .any(|g| g.resource_key == key && g.action == prior_action(key, action)))
    };
    // Reviewed status access supports sending without granting delivery history.
    if matches!(
        op,
        IMPORT_LETTER_OF_CREDIT_DOCUMENT
            | UPLOAD_LETTER_OF_CREDIT_DOCUMENT
            | REVIEW_LETTER_OF_CREDIT_COMPLIANCE
    ) {
        return allows("document.invoices", "operate");
    }
    if op == FETCH_REMOTE_HS_CODE_DETAIL {
        return allows("document.hs-knowledge", "view");
    }
    if op == GET_EMAIL_TOOL_STATUS {
        return allows("common.email-delivery", "send")
            || allows("common.email-delivery", "view-delivery");
    }
    if matches!(
        op,
        GET_SALES_OPPORTUNITY | QUERY_SALES_OPPORTUNITIES | LIST_SALES_OPPORTUNITY_HISTORY
    ) {
        return allows("sales.opportunities", "view") && allows("common.product-reference", "view");
    }
    if let Some(requirements) = policy["requirements"]
        .as_array()
        .filter(|items| !items.is_empty())
    {
        return requirements.iter().all(|r| {
            allows(
                r["resourceKey"].as_str().unwrap_or(""),
                r["action"].as_str().unwrap_or(""),
            )
        });
    }
    if policy["permissionBypass"] == true {
        return true;
    }
    let metadata = &policy["permissions"];
    if !metadata.is_object() {
        return false;
    }
    let read = op.method == "GET";
    let mut module = if read {
        metadata["readModule"].as_str()
    } else {
        metadata["writeModule"]
            .as_str()
            .or(metadata["readModule"].as_str())
    }
    .unwrap_or("");
    if read && metadata["selector"] == 1 {
        module = match query
            .iter()
            .find(|(key, _)| *key == "reportType")
            .map(|(_, value)| value.as_str())
        {
            Some("PaymentVoucher") => "document.payment-reports",
            Some("ExportDocument") => "document.invoice-reports",
            _ => module,
        };
    }
    if module.is_empty() {
        return false;
    }
    let level = if read {
        metadata["readAccessLevel"].as_str().unwrap_or("view")
    } else {
        metadata["writeAccessLevel"]
            .as_str()
            .unwrap_or(if op.method == "DELETE" {
                "manage"
            } else {
                "operate"
            })
    };
    if permissions::resource(module).is_some() {
        return allows(module, level);
    }
    let catalog = permissions::catalog();
    rank(level) > 0
        && catalog
            .resources
            .iter()
            .any(|r| r.module_key == module && edition.allows(&r.key))
        && (admin
            || grants.iter().any(|g| {
                edition.allows(&g.resource_key)
                    && catalog.resources.iter().any(|r| {
                        r.key == g.resource_key
                            && r.module_key == module
                            && r.actions.iter().any(|a| {
                                a.key == g.action && rank(&a.navigation_access_level) >= rank(level)
                            })
                    })
            }))
}

#[test]
fn compiled_access_preserves_annotations_across_editions_actions_roles_and_selectors() {
    let mut configurations = vec![
        ("empty".into(), vec![], false),
        ("administrator".into(), vec![], true),
    ];
    for resource in &permissions::catalog().resources {
        for action in &resource.actions {
            configurations.push((
                format!("{}:{}", resource.key, action.key),
                vec![Grant {
                    resource_key: resource.key.clone(),
                    action: action.key.clone(),
                    data_scope: "own".into(),
                }],
                false,
            ));
        }
    }
    for role in &permissions::catalog().roles {
        configurations.push((
            role.code.clone(),
            permissions::role_grants(&role.code).unwrap(),
            false,
        ));
    }
    for op in ALL_OPERATIONS {
        let policy = prior_policy(op.id);
        let selectors = if op.method == "GET" && policy["permissions"]["selector"] == 1 {
            vec![
                vec![],
                vec![("reportType", "PaymentVoucher".into())],
                vec![("reportType", "ExportDocument".into())],
                vec![("reportType", "unknown".into())],
                vec![("reportType", "paymentvoucher".into())],
            ]
        } else {
            vec![vec![]]
        };
        for edition in [
            ProductEdition::Full,
            ProductEdition::Document,
            ProductEdition::Sales,
            ProductEdition::SingleWindow,
        ] {
            for (name, grants, admin) in &configurations {
                for query in &selectors {
                    assert_eq!(
                        permissions::allows_edition_operation(grants, *admin, edition, *op, query),
                        prior_decision(grants, *admin, edition, *op, query),
                        "{} / {edition:?} / {name} / {query:?}",
                        op.id
                    );
                }
            }
        }
    }
}

#[test]
fn station_exposes_only_single_window_settings_and_internal_file_tasks() {
    let edition = ProductEdition::parse("SingleWindow").unwrap();
    assert_eq!(edition.name(), "SingleWindow");
    let mut resources: Vec<_> = permissions::catalog()
        .resources
        .iter()
        .filter(|resource| edition.allows(&resource.key))
        .map(|resource| resource.key.as_str())
        .collect();
    resources.sort_unstable();
    assert_eq!(
        resources,
        [
            "document.jobs",
            "document.single-window",
            "system.about",
            "system.settings",
        ]
    );
}

#[test]
fn public_directory_view_does_not_allow_organization_mutations() {
    let grants = vec![Grant {
        resource_key: "organization.directory".into(),
        action: "view".into(),
        data_scope: "company".into(),
    }];
    assert!(permissions::allows_edition_operation(
        &grants,
        false,
        ProductEdition::Full,
        LIST_ORGANIZATION_MANAGERS,
        &[]
    ));
    assert!(!permissions::allows_edition_operation(
        &grants,
        false,
        ProductEdition::Full,
        CREATE_ORGANIZATION_COMPANY,
        &[]
    ));
    assert!(!permissions::allows_edition_operation(
        &grants,
        false,
        ProductEdition::Full,
        DELETE_ORGANIZATION_DEPARTMENT,
        &[]
    ));
}

#[test]
fn employee_scheme_is_unit_assignable_without_global_record_access() {
    let employee = &permissions::catalog()
        .roles
        .iter()
        .find(|r| r.code == "OfficeEmployee")
        .unwrap()
        .grants;
    let grants = export_doc_domain::units::validate_grants(employee).unwrap();
    for key in ["office.announcements", "office.notifications"] {
        assert!(
            grants
                .iter()
                .any(|g| g.resource_key == key && g.action == "view" && g.data_scope == "all")
        );
        let resource = permissions::resource(key).unwrap();
        assert!(
            resource.unit_assignable
                && !resource.supports_data_scope
                && !resource.workflow_resource
        );
    }
    assert!(
        !permissions::resource("sales.supplier-assessments")
            .unwrap()
            .workflow_resource
    );
    assert!(
        permissions::resource("office.rooms")
            .unwrap()
            .workflow_resource
    );
    for (key, scope) in [("office.leave", "all"), ("system.users", "company")] {
        assert!(
            export_doc_domain::units::validate_grants(&[Grant {
                resource_key: key.into(),
                action: "view".into(),
                data_scope: scope.into()
            }])
            .is_err()
        );
    }
}
