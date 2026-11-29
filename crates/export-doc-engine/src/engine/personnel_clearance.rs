//! Personnel and account handover: bounded storage summaries and one set of blockers.
use super::{
    error::{Result, conflict, invalid},
    records::text,
    store::{self, Connection},
};
use serde_json::{Value, json};

pub fn clearance(tx: &Connection, person: &Value) -> Result<Value> {
    let id = person["id"]
        .as_i64()
        .ok_or_else(|| invalid("人员编号无效。"))?;
    let account = person["account"]["id"].as_i64();
    clearance_all(tx, Some(id), account, &person["companyScope"])
}
pub fn account_clearance(tx: &Connection, account: &Value) -> Result<Value> {
    let id = account["id"]
        .as_i64()
        .ok_or_else(|| invalid("账号编号无效。"))?;
    let employee =
        super::personnel_accounts::linked_person(tx, id)?.and_then(|person| person["id"].as_i64());
    clearance_all(tx, employee, Some(id), &account["companyScope"])
}
fn clearance_all(
    tx: &Connection,
    employee: Option<i64>,
    account: Option<i64>,
    primary: &Value,
) -> Result<Value> {
    let business_counts = match account {
        Some(user) => super::team_backup::ownership::owned_counts(tx, user)?,
        None => [0; 3],
    };
    let mut result = clearance_for(tx, employee, account, primary, business_counts)?;
    let mut counts = [(0_i64, 0_i64); BLOCKERS.len()];
    accumulate(&result, false, &mut counts);
    // Global obligations block departure. Only the primary unit exposes names or documents.
    for company in store::matching(tx, "companies", &[], &[("code", "code")])? {
        if company["code"] == *primary {
            continue;
        }
        let other = clearance_for(tx, employee, account, &company["code"], [0; 3])?;
        accumulate(&other, true, &mut counts);
        for field in [
            "meetingCount",
            "supplyCount",
            "approvalCount",
            "handlingCount",
            "reportingCount",
        ] {
            result[field] =
                json!(result[field].as_i64().unwrap_or(0) + other[field].as_i64().unwrap_or(0));
        }
        result["isCompanyExecutive"] =
            json!(result["isCompanyExecutive"] == true || other["isCompanyExecutive"] == true);
    }
    Ok(summarize(result, counts))
}

fn summarize(mut result: Value, counts: [(i64, i64); BLOCKERS.len()]) -> Value {
    let blockers = BLOCKERS.iter().zip(counts).filter(|(_, (count, _))| *count > 0).map(|(definition, (count, other))| {
        let (kind, _, label, action, departure_only) = definition;
        json!({"kind":kind,"count":count,"otherUnitCount":other,"departureOnly":departure_only,"message":format!("{label} {count} 项；{action}。")})
    }).collect::<Vec<_>>();
    result["canDepart"] = json!(blockers.is_empty());
    result["isClear"] = json!(
        blockers
            .iter()
            .all(|blocker| blocker["departureOnly"] == true)
    );
    result["blockers"] = json!(blockers);
    result.as_object_mut().unwrap().remove("_departmentCount");
    result
}

// Kind, count field, safe description, resolution, departure-only responsibility.
const BLOCKERS: [(&str, &str, &str, &str, bool); 8] = [
    (
        "meetings",
        "meetingCount",
        "未结预约",
        "请结束使用或取消预约",
        false,
    ),
    (
        "supplies",
        "supplyCount",
        "未结物品申请／借用",
        "请完成申请、归还物品或取消申请",
        false,
    ),
    (
        "approvals",
        "approvalCount",
        "未结申请／审批",
        "请完成或移交审批任务",
        false,
    ),
    (
        "handling",
        "handlingCount",
        "办理／保管职责",
        "请在办理分工设置中指定接任人",
        false,
    ),
    (
        "business",
        "businessDataCount",
        "业务资料归属",
        "请由管理员改派业务归属",
        false,
    ),
    (
        "departments",
        "_departmentCount",
        "部门负责人职责",
        "请在组织架构中指定接任人",
        true,
    ),
    (
        "reporting",
        "reportingCount",
        "直属／职能汇报关系",
        "请调整相关人员的汇报负责人",
        true,
    ),
    (
        "executive",
        "isCompanyExecutive",
        "公司领导审批负责人职责",
        "请在组织架构中指定接任人",
        true,
    ),
];
fn accumulate(summary: &Value, other: bool, counts: &mut [(i64, i64); BLOCKERS.len()]) {
    for ((_, field, _, _, _), (total, outside)) in BLOCKERS.iter().zip(counts.iter_mut()) {
        let count = summary[*field]
            .as_i64()
            .unwrap_or_else(|| i64::from(summary[*field] == true));
        *total += count;
        if other {
            *outside += count;
        }
    }
}

pub(super) fn ensure(check: &Value, departure: bool) -> Result<()> {
    let messages = check["blockers"]
        .as_array()
        .ok_or_else(|| super::error::unavailable("交接核对结果缺少阻碍明细。"))?
        .iter()
        .filter(|blocker| departure || blocker["departureOnly"] != true)
        .map(|blocker| {
            let mut message = text(blocker, "message");
            if blocker["otherUnitCount"].as_i64().unwrap_or(0) > 0 {
                message.push_str("其中包含其他单位的事项，请联系相应单位管理员交接。");
            }
            message
        })
        .collect::<Vec<_>>();
    if messages.is_empty() {
        Ok(())
    } else {
        Err(conflict(format!("交接未完成：{}", messages.join(" "))))
    }
}

fn clearance_for(
    tx: &Connection,
    employee: Option<i64>,
    account: Option<i64>,
    company: &Value,
    business_counts: [i64; 3],
) -> Result<Value> {
    let related = |kind, open_states| -> Result<(i64, Vec<Value>)> {
        Ok(
            tx.personnel_resource_clearance(&export_doc_storage::PersonnelResourceClearance {
                kind,
                company: company.as_str().unwrap_or(""),
                employee,
                account,
                open_states,
            })?,
        )
    };
    let (meeting_count, meetings) = related("bookings", export_doc_domain::oa::ROOM_OPEN_STATES)?;
    let (supply_count, supplies) =
        related("supply-requests", export_doc_domain::oa::SUPPLY_OPEN_STATES)?;
    let meetings = meetings.into_iter().map(|booking| json!({"kind":"rooms","requestId":booking["id"],"resourceName":booking["roomName"],"status":booking["status"],"outstandingQuantity":if booking["status"]=="InUse"{1}else{0}}));
    let supplies = supplies.into_iter().map(|request| {
        let remaining = request["quantity"].as_i64().unwrap_or(0) - request["returnedQuantity"].as_i64().unwrap_or(0);
        json!({"kind":"supplies","requestId":request["id"],"resourceName":request["supplyName"],"status":request["status"],"outstandingQuantity":if request["status"]=="Issued"{remaining}else{0}})
    });
    let departments = match employee {
        Some(_) => store::matching(
            tx,
            "departments",
            &[("companyCode", company.as_str().unwrap_or("").into())],
            &[
                ("code", "code"),
                ("name", "name"),
                ("managerEmployeeId", "managerEmployeeId"),
                ("additionalLeaders", "additionalLeaders"),
            ],
        )?,
        None => vec![],
    }
    .into_iter()
    .map(|r| {
        Ok((
            super::organization::leads(&r, employee.unwrap_or(0), "managerEmployeeId")?,
            r,
        ))
    })
    .collect::<Result<Vec<_>>>()?
    .into_iter()
    .filter(|(managed, _)| *managed)
    .map(|(_, r)| r)
    .map(|r| json!({"code":r["code"],"name":r["name"]}))
    .collect::<Vec<_>>();
    let mut approval_count =
        super::oa::references(tx, company.as_str().unwrap_or(""), employee, account, true)?;
    let mut handling_services = vec![];
    let business_count = business_counts.iter().sum::<i64>();
    if let Some(user) = account {
        handling_services = super::handling::services(tx, company.as_str().unwrap_or(""))?
            .iter()
            .filter(|s| {
                s["handlerUserIds"]
                    .as_array()
                    .is_some_and(|ids| ids.contains(&json!(user)))
            })
            .map(|s| text(s, "name"))
            .collect();
        approval_count += super::oa::approval_references::assigned(
            tx,
            company.as_str().unwrap_or(""),
            user,
            true,
        )?;
    }
    let reporting_count = if let Some(employee) = employee {
        super::personnel_organization::references(
            tx,
            company.as_str().unwrap_or(""),
            employee,
            true,
        )?
    } else {
        0
    };
    let executive = match employee {
        Some(id) => match tx.find_identity(
            "companies",
            &store::normalize(company.as_str().unwrap_or("")),
        )? {
            Some(c) => super::organization::leads(&c, id, "executiveEmployeeId")?,
            None => false,
        },
        None => false,
    };
    Ok(
        json!({"meetingCount":meeting_count,"supplyCount":supply_count,"approvalCount":approval_count,"handlingCount":handling_services.len(),"handlingServices":handling_services,"businessDataCount":business_count,"invoiceCount":business_counts[0],"paymentCount":business_counts[1],"otherBusinessDataCount":business_counts[2],"items":meetings.chain(supplies).collect::<Vec<_>>(),"_departmentCount":departments.len(),"managedDepartments":departments,"reportingCount":reporting_count,"isCompanyExecutive":executive}),
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn other_unit_responsibilities_block_departure_without_disclosing_names() {
        let primary =
            json!({"managedDepartments":[],"handlingServices":[],"items":[],"_departmentCount":0});
        let other = json!({"managedDepartments":[{"name":"不可披露的单位部门"}],"_departmentCount":2,"handlingCount":1,"isCompanyExecutive":true,"reportingCount":3});
        let mut counts = [(0, 0); BLOCKERS.len()];
        accumulate(&primary, false, &mut counts);
        accumulate(&other, true, &mut counts);
        let result = summarize(primary, counts);
        assert_eq!(result["canDepart"], false);
        assert_eq!(result["isClear"], false);
        assert_eq!(result["blockers"].as_array().unwrap().len(), 4);
        assert!(!result.to_string().contains("不可披露"));
        assert!(!result.to_string().contains("_departmentCount"));
        assert!(
            ensure(&result, true)
                .unwrap_err()
                .message
                .contains("其他单位")
        );
        assert!(
            ensure(&result, false)
                .unwrap_err()
                .message
                .contains("办理／保管")
        );
        let only_organization = json!({"_departmentCount":1});
        let mut counts = [(0, 0); BLOCKERS.len()];
        accumulate(&only_organization, true, &mut counts);
        let result = summarize(json!({}), counts);
        assert_eq!(result["isClear"], true);
        assert_eq!(result["canDepart"], false);
        assert_eq!(result["blockers"][0]["otherUnitCount"], 1);
        assert!(ensure(&result, false).is_ok());
        assert!(ensure(&result, true).is_err());
    }
}
