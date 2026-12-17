//! Follow-up workflows share canonical completion, relationship and scope rules.
use super::{
    auth, crm_queries,
    error::{Result, conflict, error, invalid, unavailable},
    records::{id, text},
    store::{self, Actor, Store},
};
use crate::engine::store::Connection;
use crate::{clock::BusinessClock, contracts, generated_api::*};
use export_doc_contracts::timestamp::{self, format_utc};
use export_doc_domain::crm;
use export_doc_storage::{AuditWrite, CrmList, RecordWrite};
use jiff::Timestamp;
use serde_json::{Value, json};

pub const OPERATIONS: &[Operation] = &[
    QUERY_CRM_FOLLOW_UPS,
    CREATE_CRM_FOLLOW_UP,
    UPDATE_CRM_FOLLOW_UP,
    COMPLETE_CRM_FOLLOW_UP,
    RESTORE_CRM_FOLLOW_UP,
    TRANSFER_CRM_FOLLOW_UP,
    DELETE_CRM_FOLLOW_UP,
    UPDATE_CRM_CUSTOMER_BATCH_STATUS,
];
const KIND: &str = "crm-follow-ups";
const PERMISSION: &str = "sales.follow-ups";

fn checked(tx: &Connection, actor: &Actor, record_id: i64, action: &str) -> Result<Value> {
    let value = store::get(tx, KIND, record_id)?;
    if !auth::visible(actor, PERMISSION, action, &value) {
        return Err(error(403, "跟进记录不在当前账号的操作范围内。"));
    }
    Ok(value)
}
fn related(
    tx: &Connection,
    actor: &Actor,
    customer_id: i64,
    contact_id: Option<i64>,
    action: &str,
) -> Result<(Value, String)> {
    let customer = store::get(tx, "crm-customers", customer_id)?;
    if !auth::visible(actor, PERMISSION, action, &customer) {
        return Err(error(403, "客户不在当前账号的跟进范围内。"));
    }
    let contact_name = if let Some(contact_id) = contact_id.filter(|id| *id > 0) {
        let contact = store::get(tx, "crm-contacts", contact_id)?;
        if contact["crmCustomerId"] != customer_id {
            return Err(invalid("联系人不属于所选客户。"));
        }
        text(&contact, "name")
    } else {
        String::new()
    };
    Ok((customer, contact_name))
}
pub fn project(tx: &Connection, mut value: Value) -> Result<Value> {
    let customer = store::get(
        tx,
        "crm-customers",
        value["crmCustomerId"]
            .as_i64()
            .ok_or_else(|| unavailable("跟进缺少客户编号。"))?,
    )?;
    value["customerName"] = customer["name"].clone();
    value["contactName"] = if let Some(id) = value["crmContactId"].as_i64().filter(|id| *id > 0) {
        tx.get("crm-contacts", id)?
            .map(|contact| contact["name"].clone())
            .unwrap_or(json!(""))
    } else {
        json!("")
    };
    Ok(contracts::project(
        contracts::schema("ApiCrmFollowUpDto"),
        value,
    ))
}
fn instant(value: &str) -> Result<Timestamp> {
    timestamp::parse(value).map_err(|_| invalid("跟进时间必须包含有效日期、时间和时区。"))
}
fn query(store: &Store, actor: &Actor, query: &[(&str, String)]) -> Result<Value> {
    let read = |key: &str| crate::engine::request_values::find(query, key).unwrap_or("");
    let filter_id = |key: &str| -> Result<Option<i64>> {
        if read(key).is_empty() {
            return Ok(None);
        }
        read(key)
            .parse::<i64>()
            .ok()
            .filter(|value| *value > 0)
            .map(Some)
            .ok_or_else(|| invalid("跟进或客户编号必须大于零。"))
    };
    let customer_id = filter_id("crmCustomerId")?;
    let follow_up_id = filter_id("followUpId")?;
    let size = read("pageSize")
        .parse::<usize>()
        .unwrap_or(20)
        .clamp(1, 100);
    let page = read("pageNumber").parse::<usize>().unwrap_or(1).max(1);
    let offset = i64::try_from(page.saturating_sub(1).saturating_mul(size)).unwrap_or(i64::MAX);
    store.read_for(actor, QUERY_CRM_FOLLOW_UPS, query, |tx, actor| {
        let (total, rows) = crm_queries::page(
            tx,
            actor,
            CrmList::FollowUps {
                include_completed: read("includeCompleted") == "true",
                customer_id,
                record_id: follow_up_id,
            },
            &crm_queries::fields("ApiCrmFollowUpDto"),
            offset,
            size as i64,
        )?;
        Ok(contracts::page(
            rows.into_iter()
                .map(|row| contracts::project(contracts::schema("ApiCrmFollowUpDto"), row))
                .collect(),
            total,
            page,
            size,
        ))
    })
}
fn save(
    store: &Store,
    actor: &Actor,
    record_id: i64,
    body: &Value,
    clock: &BusinessClock,
) -> Result<Value> {
    let request: ApiCrmFollowUpSaveRequest = serde_json::from_value(body.clone())
        .map_err(|cause| invalid(format!("跟进资料无效：{cause}")))?;
    if record_id == 0 && request.id > 0 {
        return Err(invalid("新增跟进不能包含已有编号。"));
    }
    let action = if record_id > 0 { "edit" } else { "create" };
    store.transaction_as(actor, |tx, actor| {
        let mut row = if record_id > 0 {
            let value = checked(tx, actor, record_id, action)?;
            store::check_version(&value, request.expected_version.unwrap_or(0))?;
            if value["crmCustomerId"] != request.crm_customer_id {
                return Err(invalid("已有跟进不能通过编辑更换客户，请使用转移跟进。"));
            }
            value
        } else {
            contracts::initial(contracts::schema("ApiCrmFollowUpDto"))
        };
        let contact_id = request.crm_contact_id.filter(|id| *id > 0);
        related(tx, actor, request.crm_customer_id, contact_id, action)?;
        row["crmCustomerId"] = json!(request.crm_customer_id);
        row["crmContactId"] = json!(contact_id);
        row["type"] = json!(
            crm::choice(
                request.r#type.as_deref().unwrap_or(""),
                crm::FOLLOW_UP_TYPES,
                "其他",
                "跟进方式"
            )
            .map_err(invalid)?
        );
        row["summary"] = json!(
            crm::text(
                request.summary.as_deref().unwrap_or(""),
                "跟进摘要",
                500,
                true
            )
            .map_err(invalid)?
        );
        row["nextAction"] = json!(
            crm::text(
                request.next_action.as_deref().unwrap_or(""),
                "下一步动作",
                300,
                false
            )
            .map_err(invalid)?
        );
        if let Some(value) = &request.followed_up_at {
            row["followedUpAt"] = json!(format_utc(instant(value)?));
        } else if record_id == 0 {
            row["followedUpAt"] = json!(format_utc(clock.now().map_err(unavailable)?.utc_now));
        }
        row["nextFollowUpAt"] = json!(
            request
                .next_follow_up_at
                .as_ref()
                .map(|value| instant(value).map(|time| format_utc(time)))
                .transpose()?
        );
        project(
            tx,
            store::save(tx, KIND, record_id, row, None, actor, action)?,
        )
    })
}
fn mutate(
    store: &Store,
    actor: &Actor,
    operation: Operation,
    record_id: i64,
    body: &Value,
    query: &[(&str, String)],
) -> Result<Value> {
    let action = match operation {
        COMPLETE_CRM_FOLLOW_UP => "complete",
        RESTORE_CRM_FOLLOW_UP => "restore",
        TRANSFER_CRM_FOLLOW_UP => "assign",
        _ => "delete",
    };
    let permission_action = auth::operation_action(operation, PERMISSION)?;
    store.transaction_as(actor, |tx, actor| {
        let mut row = checked(tx, actor, record_id, permission_action)?;
        let version = if operation == DELETE_CRM_FOLLOW_UP {
            query
                .iter()
                .find(|(key, _)| *key == "expectedVersion")
                .and_then(|(_, value)| value.parse().ok())
                .unwrap_or(0)
        } else {
            store::expected(body)
        };
        store::check_version(&row, version)?;
        if operation == DELETE_CRM_FOLLOW_UP {
            if !tx.delete(KIND, record_id, version)? {
                return Err(crate::engine::error::concurrency("跟进版本已变化。"));
            }
            tx.append_audit_details(
                &AuditWrite {
                    kind: KIND,
                    record_id,
                    version,
                    action,
                    actor_id: actor.id,
                    occurred_at: &store::timestamp(),
                    note: "",
                },
                &super::audit_values::changes(Some(&row), None),
            )?;
            return Ok(json!({"success":true,"message":"跟进记录已删除。"}));
        }
        let owner = if operation == TRANSFER_CRM_FOLLOW_UP {
            let request: ApiCrmFollowUpTransferRequest =
                serde_json::from_value(body.clone()).map_err(|cause| invalid(cause.to_string()))?;
            let contact = request.crm_contact_id.filter(|id| *id > 0);
            if row["crmCustomerId"] == request.crm_customer_id
                && row["crmContactId"] == json!(contact)
            {
                return Err(conflict("跟进记录已属于所选客户和联系人。"));
            }
            let (customer, _) = related(tx, actor, request.crm_customer_id, contact, action)?;
            row["crmCustomerId"] = json!(request.crm_customer_id);
            row["crmContactId"] = json!(contact);
            Some(customer)
        } else {
            let completed = operation == COMPLETE_CRM_FOLLOW_UP;
            if row["isCompleted"] == completed {
                return Err(conflict(if completed {
                    "跟进已经完成。"
                } else {
                    "跟进尚未完成。"
                }));
            }
            row["isCompleted"] = json!(completed);
            None
        };
        let mut saved = store::save(tx, KIND, record_id, row, None, actor, action)?;
        if let Some(owner) = owner {
            for key in ["ownerUserId", "departmentId", "companyScope"] {
                saved[key] = owner[key].clone();
            }
            if !tx.update(
                record_id,
                saved["versionNumber"].as_i64().unwrap_or(0),
                &RecordWrite::unkeyed(KIND, &saved),
            )? {
                return Err(conflict("跟进归属已变化，请重新读取。"));
            }
        }
        project(tx, saved)
    })
}
pub fn handle(
    store: &Store,
    actor: &Actor,
    clock: &BusinessClock,
    operation: Operation,
    parameters: &[(&str, String)],
    query_values: &[(&str, String)],
    body: &Value,
) -> Result<Value> {
    match operation {
        QUERY_CRM_FOLLOW_UPS => query(store, actor, query_values),
        CREATE_CRM_FOLLOW_UP => save(store, actor, 0, body, clock),
        UPDATE_CRM_FOLLOW_UP => save(store, actor, id(parameters)?, body, clock),
        UPDATE_CRM_CUSTOMER_BATCH_STATUS => batch_status(store, actor, body),
        _ => mutate(store, actor, operation, id(parameters)?, body, query_values),
    }
}

pub fn batch_status(store: &Store, actor: &Actor, body: &Value) -> Result<Value> {
    auth::authorize(actor, "sales.customers", "deactivate")?;
    let normalized = crm::choice(
        &text(body, "status"),
        crm::CUSTOMER_STATUSES,
        "跟进中",
        "客户状态",
    )
    .map_err(invalid)?;
    let request: ApiCrmCustomerBatchStatusRequest = serde::Deserialize::deserialize(body)
        .map_err(|_| invalid("请重新选择客户并提交记录版本。"))?;
    if !(1..=500).contains(&request.targets.len()) || request.status.trim().is_empty() {
        return Err(invalid("请选择 1 至 500 家 CRM 客户和目标状态。"));
    }
    let mut versions = std::collections::BTreeMap::new();
    for target in request.targets {
        if target.id <= 0
            || target.expected_version <= 0
            || versions
                .insert(target.id, target.expected_version)
                .is_some()
        {
            return Err(invalid("客户编号重复或记录版本无效，请刷新后重新选择。"));
        }
    }
    let ids: Vec<_> = versions.keys().copied().collect();
    store.transaction_as(actor, |transaction, actor| {
        auth::authorize(actor, "sales.customers", "deactivate")?;
        let (mut updated, mut unchanged) = (0usize, 0usize);
        for mut row in transaction.records_by_ids("crm-customers", &ids, &[])? {
            if !auth::visible(actor, "sales.customers", "deactivate", &row) {
                continue;
            }
            let id = row["id"]
                .as_i64()
                .ok_or_else(|| unavailable("客户记录缺少编号。"))?;
            let version = versions
                .get(&id)
                .ok_or_else(|| unavailable("客户编号与选择不一致。"))?;
            if row["versionNumber"] != *version {
                return Err(super::error::concurrency(format!(
                    "客户 #{id} 已被修改，本批未更新。请刷新并重新选择。"
                )));
            }
            if text(&row, "status") == normalized {
                unchanged += 1;
                continue;
            }
            row["status"] = json!(normalized);
            store::save(
                transaction,
                "crm-customers",
                id,
                row,
                None,
                actor,
                "deactivate",
            )?;
            updated += 1;
        }
        Ok(json!({"affectedCount":updated,"unchangedCount":unchanged,
            "skippedCount":ids.len()-updated-unchanged,"status":normalized}))
    })
}
