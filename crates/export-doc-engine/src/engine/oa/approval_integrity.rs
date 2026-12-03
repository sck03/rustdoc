//! Published routing obligations are checked against the same resolver used by submission.
use super::*;
use export_doc_domain::approval_policy::{ApprovalRule, ApproverSource};
use std::collections::HashSet;

pub(in crate::engine) fn company(tx: &Connection, actor: &Actor, company: &str) -> Result<()> {
    for definition in published_rules(tx, company)? {
        rule(tx, actor, company, &definition).map_err(|e| {
            if matches!(e.status, Some(400 | 403 | 404 | 409)) {
                conflict(format!(
                    "流程“{}”的职责无法解析：{}。请先交接负责人、重新发布或停用该流程。",
                    definition.name, e
                ))
            } else {
                e
            }
        })?;
    }
    Ok(())
}

/// Changes to a management unit can affect published definitions in other units.
pub(in crate::engine) fn organization_changed(
    tx: &Connection,
    actor: &Actor,
    changed: &str,
) -> Result<()> {
    use export_doc_domain::approval_policy::OrganizationRouteMode;
    let units = store::matching(tx, "companies", &[], &[("id", "id"), ("code", "code")])?;
    let changed_id = units
        .iter()
        .find(|u| u["code"] == changed)
        .and_then(|u| u["id"].as_i64());
    for unit in units {
        let code = text(&unit, "code");
        for definition in published_rules(tx, &code)? {
            if code == changed
                || definition
                    .stages
                    .iter()
                    .any(|s| match s.organization_route.mode {
                        OrganizationRouteMode::Specified => {
                            s.organization_route.unit_id == changed_id
                        }
                        // A changed parent edge can alter which ancestor supplies a duty.
                        OrganizationRouteMode::Ancestor => true,
                        OrganizationRouteMode::Current => false,
                    })
            {
                rule(tx, actor, &code, &definition).map_err(|e| {
                    if matches!(e.status, Some(400 | 403 | 404 | 409)) {
                        conflict(format!(
                            "组织调整影响单位 {code} 的流程“{}”：{e}。请先交接或调整发布流程。",
                            definition.name
                        ))
                    } else {
                        e
                    }
                })?;
            }
        }
    }
    Ok(())
}

fn published_rules(tx: &Connection, company: &str) -> Result<Vec<ApprovalRule>> {
    let settings = settings_store::registry(tx, company)?;
    let mut rules = vec![];
    for publication in settings["publications"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|p| p["enabled"] == true)
    {
        let key = text(publication, "key");
        let (kind, variant) = key.split_once(':').unwrap_or((&key, ""));
        rules.push(definitions::published(tx, company, kind, variant)?.0);
    }
    Ok(rules)
}

fn applies_to_department(
    stage: &export_doc_domain::approval_policy::ApprovalStage,
    department: &str,
) -> Result<bool> {
    stage
        .expression()
        .may_match_department(department)
        .map_err(invalid)
}

/// A top-level employee may have no reporting edge. Removing a configured edge
/// for an existing active appointment requires handing it over or disabling its definition.
pub(in crate::engine) fn personnel_changed(
    tx: &Connection,
    previous: &Value,
    saved: &Value,
) -> Result<()> {
    if !matches!(previous["status"].as_str(), Some("Active" | "Probation"))
        || !matches!(saved["status"].as_str(), Some("Active" | "Probation"))
    {
        return Ok(());
    }
    let companies: HashSet<_> = super::super::personnel_organization::assignments(previous)?
        .into_iter()
        .map(|a| a.company_code)
        .collect();
    for company in companies {
        let today = super::super::units::today(tx)?;
        let current = super::super::personnel_organization::assignments(saved)?;
        for rule in published_rules(tx, &company)? {
            if rule.kind == "personnel" && rule.variant == "Hire" {
                continue;
            }
            for stage in &rule.stages {
                let functional = match stage.source {
                    ApproverSource::LineManager => false,
                    ApproverSource::FunctionalManagers => true,
                    _ => continue,
                };
                for appointment in super::super::personnel_organization::assignments(previous)? {
                    if appointment.company_code != company
                        || !appointment
                            .active_on(today)
                            .map_err(super::super::error::unavailable)?
                    {
                        continue;
                    }
                    let still_active = current
                        .iter()
                        .find(|a| a.id == appointment.id)
                        .map(|a| a.active_on(today))
                        .transpose()
                        .map_err(super::super::error::unavailable)?
                        .unwrap_or(false);
                    if still_active
                        && rule.form.as_ref().is_none_or(|form| {
                            custom_forms::audience(form, &appointment.department_id)
                        })
                        && applies_to_department(stage, &appointment.department_id)?
                        && !super::super::personnel_organization::appointment_managers(
                            tx,
                            previous,
                            &company,
                            &appointment.id,
                            functional,
                        )?
                        .is_empty()
                        && super::super::personnel_organization::appointment_managers(
                            tx,
                            saved,
                            &company,
                            &appointment.id,
                            functional,
                        )?
                        .is_empty()
                    {
                        return Err(conflict(format!(
                            "流程“{}”仍使用此任职的{}，请移交负责人或停用该流程。",
                            rule.name, stage.name
                        )));
                    }
                }
            }
        }
    }
    Ok(())
}

pub(super) fn rule(
    tx: &Connection,
    actor: &Actor,
    company: &str,
    rule: &ApprovalRule,
) -> Result<()> {
    let compiled = super::subflows::compile(tx, company, rule)?;
    let rule = &compiled.rule;
    if let Some(form) = &rule.form {
        custom_forms::validate_definition(tx, company, form)?;
    }
    let mut scope = actor.clone();
    scope.company = company.into();
    // Hire routing uses the prospective registration, whose reporting edges do
    // not exist yet. It is validated in preview/submission and then by frozen tasks.
    let prospective = rule.kind == "personnel" && rule.variant == "Hire";
    let people = if !prospective
        && rule.stages.iter().any(|s| {
            matches!(
                s.source,
                ApproverSource::LineManager | ApproverSource::FunctionalManagers
            )
        }) {
        super::super::personnel_organization::directory(tx, company)?
    } else {
        vec![]
    };
    let departments = if rule.stages.iter().any(|s| {
        matches!(
            s.source,
            ApproverSource::DepartmentManager | ApproverSource::DepartmentLeaders
        )
    }) {
        store::matching(
            tx,
            "departments",
            &[("companyCode", company.into()), ("isActive", "true".into())],
            &[("code", "code")],
        )?
    } else {
        vec![]
    };
    for stage in &rule.stages {
        crate::operation::check()?;
        if !matches!(
            stage.kind,
            export_doc_domain::approval_graph::NodeKind::Approval
                | export_doc_domain::approval_graph::NodeKind::Handling
                | export_doc_domain::approval_graph::NodeKind::Copy
        ) {
            continue;
        }
        // These sources depend on the actual applicant or selected service. A
        // synthetic empty record cannot establish their scope. Publication
        // samples and submission resolve them; live tasks and service changes
        // separately protect already assigned obligations.
        if matches!(
            stage.source,
            ApproverSource::Handlers | ApproverSource::Requester
        ) {
            continue;
        }
        // Project-qualified duties require the real project and applicant. Validate
        // their reference here; publication samples and submission resolve actors.
        if matches!(
            stage.source,
            ApproverSource::ProjectLeader | ApproverSource::Responsibility
        ) {
            super::actor_binding::validate_context_source(tx, &scope, stage)?;
            continue;
        }
        if prospective
            && matches!(
                stage.source,
                ApproverSource::LineManager | ApproverSource::FunctionalManagers
            )
        {
            continue;
        }
        let contexts = match stage.source {
            ApproverSource::LineManager | ApproverSource::FunctionalManagers => {
                let mut contexts = vec![];
                for person in people
                    .iter()
                    .filter(|p| matches!(p["status"].as_str(), Some("Active" | "Probation")))
                {
                    for appointment in super::super::personnel_organization::assignments(person)? {
                        if appointment.company_code != company
                            || !appointment
                                .active_on(super::super::units::today(tx)?)
                                .map_err(super::super::error::unavailable)?
                        {
                            continue;
                        }
                        if !super::super::personnel_organization::appointment_managers(
                            tx,
                            person,
                            company,
                            &appointment.id,
                            stage.source == ApproverSource::FunctionalManagers,
                        )?
                        .is_empty()
                        {
                            contexts.push((
                                appointment.department_id,
                                person.clone(),
                                appointment.id,
                            ));
                        }
                    }
                }
                contexts
            }
            ApproverSource::DepartmentManager | ApproverSource::DepartmentLeaders => departments
                .iter()
                .map(|d| (text(d, "code"), Value::Null, String::new()))
                .collect(),
            _ => vec![(String::new(), Value::Null, String::new())],
        };
        let mut resolved = false;
        for (department, employee, appointment) in contexts {
            if !department.is_empty()
                && (!applies_to_department(stage, &department)?
                    || rule
                        .form
                        .as_ref()
                        .is_some_and(|form| !custom_forms::audience(form, &department)))
            {
                continue;
            }
            let row = json!({"kind":rule.kind,"departmentId":department,"applicantAppointmentId":appointment});
            let ids = super::actor_binding::resolve(tx, &scope, &row, &employee, stage)
                .map_err(|cause| {
                    if matches!(cause.status, Some(400 | 403 | 404 | 409)) {
                        error(
                            cause.status.unwrap_or(400),
                            format!("节点“{}”（部门 {}）：{}", stage.name, department, cause),
                        )
                    } else {
                        cause
                    }
                })?
                .into_iter()
                .map(|b| b.user_id)
                .collect::<Vec<_>>();
            if ids.is_empty() {
                return Err(invalid(format!(
                    "节点“{}”缺少负责人，请核对该节点的人员职责及动作权限。",
                    stage.name
                )));
            }
            if stage.kind == export_doc_domain::approval_graph::NodeKind::Approval
                && ids.len() < usize::from(stage.revision_policy.minimum_signers)
            {
                return Err(invalid(format!(
                    "节点“{}”至少需要 {} 位签署人，当前只有 {} 位，请补充合格人员。",
                    stage.name,
                    stage.revision_policy.minimum_signers,
                    ids.len()
                )));
            }
            resolved = true;
        }
        if !resolved {
            return Err(invalid(format!(
                "节点“{}”没有可解析的任职或部门",
                stage.name
            )));
        }
    }
    for id in &rule.notify_user_ids {
        let resource = approval::resource(&rule.kind).ok_or_else(|| invalid("未知审批类型。"))?;
        let user =
            super::super::units::for_operation(tx, *id, actor.edition, company, resource, "view")?;
        if user.company != company {
            return Err(invalid("抄送账号已调离公司。"));
        }
        auth::authorize(&user, resource, "view")?;
    }
    Ok(())
}
