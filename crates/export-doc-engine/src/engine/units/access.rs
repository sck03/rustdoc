use super::super::{error::conflict, store::Store};
use super::*;
use export_doc_contracts::timestamp;

pub(in crate::engine) fn directory(
    store: &Store,
    actor: &Actor,
    query: &[(&str, String)],
) -> Result<Value> {
    store.read(|tx| {
        let actor = auth::refresh_actor_in(tx, actor)?;
        let target =
            crate::engine::request_values::find(query, "companyCode").unwrap_or(&actor.company);
        demand(&actor, target, "organization.roles")?;
        let unit_record = company(tx, target)?;
        let (page, size, offset) = store::page_parameters(query);
        let (count, mut items) = tx.query_generic(&export_doc_storage::GenericQuery {
            kind: KIND,
            scope: export_doc_storage::DataScope {
                all: true,
                ..Default::default()
            },
            filters: &[("companyCode", target.into())],
            keyword: crate::engine::request_values::find(query, "keyword").unwrap_or(""),
            offset,
            limit: size.min(100) as i64,
            ..Default::default()
        })?;
        let role_users = items
            .iter()
            .filter_map(|item| item["userId"].as_i64())
            .collect::<std::collections::BTreeSet<_>>()
            .into_iter()
            .collect::<Vec<_>>();
        let role_names = tx
            .records_by_ids(
                "users",
                &role_users,
                &[("id", "id"), ("fullName", "fullName")],
            )?
            .into_iter()
            .map(|row| {
                Ok((
                    row["id"]
                        .as_i64()
                        .ok_or_else(|| unavailable("授权账号编号损坏。"))?,
                    text(&row, "fullName"),
                ))
            })
            .collect::<Result<std::collections::HashMap<_, _>>>()?;
        for item in &mut items {
            item["userName"] = json!(
                role_names
                    .get(&item["userId"].as_i64().unwrap_or(0))
                    .ok_or_else(|| unavailable("授权账号不存在。"))?
            );
        }
        let mut resources = crate::contracts::contract()["permissions"]["resources"]
            .as_array()
            .ok_or_else(|| unavailable("权限目录缺失。"))?
            .clone();
        resources.retain(|r| r["unitAssignable"] == true);
        for resource in &mut resources {
            for action in resource["actions"].as_array_mut().into_iter().flatten() {
                action["presetLevel"] = action["navigationAccessLevel"].clone();
            }
        }
        let ceiling = super::super::permission_templates::unit_publications::ceiling(tx, &actor)?;
        let mut schemes = vec![];
        for published in tx.unit_permission_publications(
            unit_record["id"]
                .as_i64()
                .ok_or_else(|| unavailable("单位编号缺失。"))?,
            None,
        )? {
            if super::super::permission_templates::validate_owner(&published, &unit_record).is_err()
            {
                continue;
            }
            if !super::super::permission_templates::unit_publications::eligible(
                &published, &ceiling,
            )? {
                continue;
            }
            schemes.push(super::super::permission_templates::project(published)?);
        }
        let mut result = crate::contracts::page(items, count as usize, page, size);
        result["companies"] = json!(companies(tx, &actor)?);
        result["resources"] = json!(resources);
        result["grantCeiling"] = json!(ceiling);
        result["permissionTemplates"] = json!(schemes);
        Ok(result)
    })
}

pub(in crate::engine) fn user_options(
    store: &Store,
    actor: &Actor,
    query: &[(&str, String)],
) -> Result<Value> {
    store.read(|tx| {
        let actor = auth::refresh_actor_in(tx, actor)?;
        let read = |key| crate::engine::request_values::find(query,key).unwrap_or("");
        let target = if read("companyCode").is_empty() { &actor.company } else { read("companyCode") };
        demand(&actor,target,"organization.roles")?;
        let date = today(tx)?;
        let (page,size,offset) = store::page_parameters(query);
        let (count,candidates) = tx.unit_account_options(target,&date.to_string(),actor.admin,
            read("keyword"),read("selectedUserId").parse::<i64>().ok(),offset,size.min(100) as i64)?;
        let ids = candidates.iter().filter_map(|user|user["id"].as_i64()).collect::<Vec<_>>();
        let links = super::super::personnel_accounts::links(tx,&ids)?;
        let mut names = std::collections::HashMap::new();
        let mut users = vec![];
        for user in candidates {
            let mut appointments = vec![];
            if let Some(person) = links.get(&user["id"].as_i64().unwrap_or(0)).filter(|person|matches!(person["status"].as_str(),Some("Active"|"Probation"))) {
                for appointment in super::super::personnel_organization::assignments(person)?.into_iter().filter(|appointment|appointment.company_code==target) {
                    if !appointment.active_on(date).map_err(unavailable)? { continue; }
                    if !names.contains_key(&appointment.department_id) {
                        let department = tx.find_identity("departments",&store::company_identity(target,&appointment.department_id)?)?
                            .ok_or_else(||unavailable("任职部门不存在。"))?;
                        names.insert(appointment.department_id.clone(),text(&department,"name"));
                    }
                    appointments.push(json!({"id":appointment.id,"departmentId":appointment.department_id,"departmentName":names[&appointment.department_id],"jobTitle":appointment.job_title}));
                }
            }
            users.push(json!({"id":user["id"],"name":format!("{} · {}",text(&user,"fullName"),text(&user,"username")),"companyCode":user["companyScope"],"appointments":appointments}));
        }
        Ok(crate::contracts::page(users,count as usize,page,size))
    })
}

pub(in crate::engine) fn approvers(store: &Store, actor: &Actor) -> Result<Value> {
    store.read(|tx| {
        let actor = auth::refresh_actor_in(tx, actor)?;
        demand(&actor, &actor.company, "organization.workflows")?;
        let mut users = vec![];
        let mut handlers = vec![];
        let mut names = super::super::organization::DepartmentNames::default();
        let mut directory = context::BusinessDirectory::default();
        store::visit_matching(
            tx,
            "users",
            &[("isActive", "true".into())],
            &[
                ("id", "id"),
                ("fullName", "fullName"),
                ("username", "username"),
                ("departmentId", "departmentId"),
            ],
            |mut user| {
                let id = user["id"]
                    .as_i64()
                    .ok_or_else(|| unavailable("账号编号损坏。"))?;
                let candidates = match directory.candidates(tx, id, actor.edition, &actor.company) {
                    Ok(candidates) => candidates,
                    Err(e) if matches!(e.status, Some(400 | 403 | 404)) => return Ok(()),
                    Err(e) => return Err(e),
                };
                if candidates.iter().any(|candidate| {
                    [
                        ("office.general", "complete"),
                        ("office.supplies", "issue"),
                        ("office.rooms", "issue"),
                    ]
                    .iter()
                    .any(|(resource, action)| {
                        auth::authorize(&candidate.actor, resource, "view").is_ok()
                            && auth::authorize(&candidate.actor, resource, action).is_ok()
                    })
                }) {
                    let options = approver_contexts(tx, &candidates, &mut names)?;
                    let mut handler = user.clone();
                    handler["departmentName"] =
                        json!(names.get(tx, &actor.company, &candidates[0].actor.department)?);
                    handler["contexts"] = json!(options);
                    handlers.push(handler);
                }
                if let Some(candidate) = candidates.iter().find(|c| can_approve(&c.actor)) {
                    let options = approver_contexts(tx, &candidates, &mut names)?;
                    user["departmentName"] =
                        json!(names.get(tx, &actor.company, &candidate.actor.department)?);
                    user["contexts"] = json!(options);
                    users.push(user);
                }
                Ok(())
            },
        )?;
        Ok(json!({"users":users,"handlers":handlers}))
    })
}

pub(in crate::engine) fn save(store: &Store, actor: &Actor, input: Value) -> Result<Value> {
    store.transaction_as(actor, |tx, actor| {
        let mut body = crate::contracts::dto(crate::contracts::schema("UnitAccessSave"), input);
        let id = body["id"].as_i64().unwrap_or(0);
        let user_id = super::super::records::positive(&body, "userId", "账号")?;
        let unit = text(&body, "companyCode");
        demand(actor, &unit, "organization.roles")?;
        let unit_record = company(tx, &unit)?;
        let user = store::get(tx, "users", user_id)?;
        let activating = body["isActive"] == true;
        if user["role"] == "Admin" || (activating && user["isActive"] != true) {
            return Err(invalid("启用单位授权须选择启用的普通账号。"));
        }
        let previous = if id > 0 {
            Some(store::get(tx, KIND, id)?)
        } else {
            None
        };
        if let Some(previous) = &previous {
            store::check_version(previous, store::expected(&body))?;
            if body["permissionTemplateId"] == previous["permissionTemplateId"]
                && body["permissionSchemeVersion"].is_null()
            {
                body["permissionSchemeVersion"] = previous["permissionSchemeVersion"].clone();
            }
            if previous["companyCode"] != unit
                || previous["userId"] != user_id
                || previous["mode"] != body["mode"]
            {
                return Err(invalid(
                    "已有授权的单位、账号与身份类型不能修改，请结束后另建。",
                ));
            }
            if activating
                && previous["mode"] == "Business"
                && previous["appointmentId"] != body["appointmentId"]
            {
                return Err(invalid(
                    "已有身份不能改绑其他任职，请先交接职责并结束旧身份，再建立新授权。",
                ));
            }
        }
        super::super::records::required(&body, "name", "单位身份名称", 120)?;
        if !body["permissionGrants"].is_null() {
            body["permissionTemplateId"] = Value::Null;
        }
        if body["mode"] == "Administration" && body["permissionGrants"].is_null() {
            return Err(invalid("管理授权的下放上限须独立配置。"));
        }
        if let Some(template_id) = body["permissionTemplateId"].as_i64() {
            let template = store::get(tx, "permission-templates", template_id)?;
            super::super::permission_templates::validate_owner(&template, &unit_record)?;
            if template["isActive"] != true && activating {
                return Err(invalid("不能启用使用已停用方案的身份。"));
            }
            if body["permissionSchemeVersion"]
                .as_i64()
                .is_none_or(|version| version <= 0)
            {
                return Err(invalid("请选择方案已发布的明确版本。"));
            }
        }
        let profile = super::super::account_permissions::profile(tx, &body)?;
        let grants = profile.direct;
        let grants = export_doc_domain::units::validate_grants(&grants).map_err(invalid)?;
        if !body["permissionGrants"].is_null() {
            body["permissionGrants"] = serde_json::to_value(&grants)?;
        }
        body["authorityRoleId"] = Value::Null;
        let disabled: Vec<String> = serde_json::from_value(body["disabledModules"].clone())
            .map_err(|_| invalid("关闭模块格式无效。"))?;
        body["disabledModules"] =
            json!(permissions::profile::disabled_modules(&disabled).map_err(invalid)?);
        let management: Management = serde_json::from_value(body["management"].clone())
            .map_err(|_| invalid("管理能力格式无效。"))?;
        body["management"] = serde_json::to_value(&management)?;
        let parse = |key| -> Result<Option<jiff::Timestamp>> {
            let text = text(&body, key);
            if text.is_empty() {
                return Ok(None);
            }
            timestamp::parse(&text)
                .map(Some)
                .map_err(|_| invalid("有效期须为包含时区的时间。"))
        };
        if let (Some(start), Some(end)) = (parse("startsAt")?, parse("endsAt")?) {
            if end <= start {
                return Err(invalid("授权结束时间须晚于开始时间。"));
            }
        }
        let mode = text(&body, "mode");
        if mode == "Administration" {
            if !actor.admin || !management.any() {
                return Err(error(
                    403,
                    "分级管理授权由系统管理员配置，且须选择管理能力。",
                ));
            }
            body["departmentId"] = json!("");
            body["appointmentId"] = json!("");
        } else {
            if management.any()
                || body["includeDescendants"] == true
                || unit_record["unitKind"] == "Group"
            {
                return Err(invalid(
                    "业务身份不能含管理转授权或下级单位范围，须选择经营单位。",
                ));
            }
            let person = super::super::personnel_accounts::person_for_account(tx, user_id)?;
            if activating
                && !person
                    .as_ref()
                    .is_some_and(|p| matches!(p["status"].as_str(), Some("Active" | "Probation")))
            {
                return Err(invalid("启用授权须关联在职人员。"));
            }
            if mode == "Business" {
                if activating {
                    let appointment = super::super::personnel_organization::appointment_by_id(
                        tx,
                        person.as_ref().unwrap(),
                        &unit,
                        &text(&body, "appointmentId"),
                    )?;
                    body["departmentId"] = json!(appointment.department_id);
                } else if let Some(previous) = &previous {
                    body["appointmentId"] = previous["appointmentId"].clone();
                    body["departmentId"] = previous["departmentId"].clone();
                }
            } else if mode == "Collaboration" {
                if text(&body, "endsAt").is_empty() {
                    return Err(invalid("跨单位协作须明确结束时间。"));
                }
                if grants.iter().any(|g| {
                    !super::super::oa::approval::resource_for_collaboration(&g.resource_key)
                        || !matches!(g.action.as_str(), "view" | "approve")
                }) {
                    return Err(invalid(
                        "协作身份只授予 OA 查看和任务审批，其他工作请建立正式任职。",
                    ));
                }
                body["departmentId"] = json!("");
                body["appointmentId"] = json!("");
                body["oaAssignedOnly"] = json!(true);
            } else {
                return Err(invalid("身份类型无效。"));
            }
            if !actor.admin {
                if user_id == actor.id {
                    return Err(error(403, "不能修改本人单位授权。"));
                }
                if activating
                    && person
                        .as_ref()
                        .map(|p| super::super::personnel_organization::departments_in(tx, p, &unit))
                        .transpose()?
                        .is_none_or(|d| d.is_empty())
                {
                    return Err(error(403, "跨单位外部协作由系统管理员授权。"));
                }
                let role_id = actor
                    .context
                    .strip_prefix("unit:")
                    .and_then(|v| v.split_once(':'))
                    .and_then(|(v, _)| v.parse::<i64>().ok())
                    .ok_or_else(|| error(403, "单位管理身份无效。"))?;
                let ceiling: Vec<Grant> = serde_json::from_value(
                    super::super::permission_templates::unit_publications::ceiling(tx, actor)?,
                )?;
                if !export_doc_domain::units::within_ceiling(&grants, &ceiling) {
                    return Err(error(403, "请求权限超过本单位可下放的授权上限。"));
                }
                body["authorityRoleId"] = json!(role_id);
            }
        }
        if id == 0
            && tx.record_exists(
                KIND,
                &[
                    ("userId", user_id.to_string()),
                    ("companyCode", unit.clone()),
                    ("name", text(&body, "name")),
                    ("isActive", "true".into()),
                ],
            )?
        {
            return Err(conflict("此账号在单位中已有同名身份。"));
        }
        body["companyScope"] = json!(unit);
        body["ownerUserId"] = json!(user_id);
        let scope = body.clone();
        let mut saved = store::save_in_scope(
            tx,
            KIND,
            id,
            body,
            None,
            actor,
            "unit-authorization",
            Some(&scope),
        )?;
        validate_user(tx, actor, &user)?;
        super::role_permissions::validate_dependents(
            tx,
            actor,
            saved["id"]
                .as_i64()
                .ok_or_else(|| unavailable("授权编号缺失。"))?,
        )?;
        super::role_permissions::invalidate_user(tx, actor, user_id)?;
        saved["userName"] = json!(text(&user, "fullName"));
        Ok(saved)
    })
}

fn approver_contexts(
    tx: &Connection,
    candidates: &[context::BusinessIdentity],
    names: &mut super::super::organization::DepartmentNames,
) -> Result<Vec<Value>> {
    candidates.iter().filter(|candidate| candidate.selectable)
        .map(|c| Ok(json!({"id":c.actor.context,"name":c.name,"departmentId":c.actor.department,"departmentName":names.get(tx,&c.actor.company,&c.actor.department)?}))).collect()
}
