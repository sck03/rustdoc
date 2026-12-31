//! Audit maintenance leaves business history intact; invoice filters resolve current numbers.
use export_doc_contracts::timestamp;
#[cfg(test)]
mod tests;
#[allow(unused_imports)]
use super::error::error;
#[cfg(feature = "excel")]
use super::error::unavailable;
use super::{
    NativeService, auth,
    error::{Result, invalid},
    records::text,
    store::Actor,
};
use crate::engine::store::Connection;
use crate::{contracts, generated_api::*};
use export_doc_storage::AuditWrite;
use jiff::Timestamp;
use serde_json::{Value, json};

pub const OPERATIONS: &[Operation] = &[
    LIST_AUDIT_LOGS,
    DELETE_AUDIT_LOGS_BY_CRITERIA,
    CLEANUP_AUDIT_LOGS,
];
#[cfg(feature = "excel")]
pub const EXPORTS: &[Operation] = &[DOWNLOAD_AUDIT_LOGS, SAVE_AUDIT_LOGS_TO_PATH];
#[cfg(feature = "excel")]
mod export;
#[cfg(feature = "excel")]
pub(super) fn download(
    service: &NativeService,
    actor: &Actor,
    body: &Value,
) -> Result<super::backup_io::Download> {
    export::prepare(service, actor, DOWNLOAD_AUDIT_LOGS, &[], body).map(|(download, _)| download)
}
pub const ENTITIES: &[(&str, &str, &str)] = &[
    ("invoices", "Invoice", "发票"),
    ("customers", "Customer", "单证客户"),
    ("exporters", "Exporter", "出口商"),
    ("payments", "Payment", "付款报销"),
    ("payees", "Payee", "收款对象"),
    ("products", "Product", "商品资料"),
    ("hs-codes", "HsCode", "HS 编码"),
    ("users", "User", "系统账号"),
    ("permission-templates", "PermissionTemplate", "权限方案"),
    ("report-templates", "UserReportTemplate", "用户报表模板"),
    (
        "report-template-versions",
        "UserReportTemplateVersion",
        "模板版本",
    ),
    ("people", "Personnel", "人员档案"),
    ("bookings", "MeetingBooking", "会议室预约"),
    ("supply-requests", "OfficeSupplyRequest", "物品领用"),
    ("crm-customers", "CrmCustomer", "CRM 客户"),
    ("crm-contacts", "CrmContact", "客户联系人"),
    ("crm-follow-ups", "CrmFollowUp", "客户跟进"),
    ("opportunities", "SalesOpportunity", "商机与报价"),
    (
        "opportunity-events",
        "SalesOpportunityHistory",
        "商机版本历史",
    ),
    ("suppliers", "SupplierCompany", "供应商"),
    ("supplier-contacts", "SupplierContact", "供应商联系人"),
    ("supplier-products", "SupplierProductLink", "供应产品"),
    ("supplier-assessments", "SupplierAssessment", "供应商评价"),
    ("attachments", "BusinessAttachment", "业务资料"),
    (
        "attachment-categories",
        "BusinessAttachmentCategory",
        "资料分类",
    ),
];
const POLICY: &str = "仅查询、导出和清理独立审计记录；原业务数据与处理历史保持完整。";
const FILTERS: &[&str] = &[
    "invoiceKeyword",
    "entityName",
    "action",
    "userId",
    "startTime",
    "endTime",
    "keyword",
];

#[derive(Default)]
struct Criteria {
    invoice: String,
    entity: String,
    action: String,
    user: String,
    keyword: String,
    start: Option<Timestamp>,
    end: Option<Timestamp>,
}
impl Criteria {
    fn parse(body: &Value) -> Result<Self> {
        let option = |key| {
            let value = text(body, key);
            if value == "全部" {
                String::new()
            } else {
                value
            }
        };
        let instant = |key| {
            let value = text(body, key);
            if value.is_empty() {
                Ok(None)
            } else {
                timestamp::parse(&value)
                    .map(|time| Some(time))
                    .map_err(|_| invalid("审计时间必须包含日期、时间和时区偏移。"))
            }
        };
        let criteria = Self {
            invoice: option("invoiceKeyword").to_lowercase(),
            entity: option("entityName"),
            action: option("action"),
            user: option("userId").to_lowercase(),
            keyword: option("keyword").to_lowercase(),
            start: instant("startTime")?,
            end: instant("endTime")?,
        };
        if criteria
            .start
            .zip(criteria.end)
            .is_some_and(|(start, end)| start > end)
        {
            return Err(invalid("审计结束时间不能早于开始时间。"));
        }
        if FILTERS
            .iter()
            .any(|key| text(body, key).chars().count() > 250)
        {
            return Err(invalid("筛选条件不能超过 250 字。"));
        }
        Ok(criteria)
    }
    fn has_filter(&self) -> bool {
        !self.invoice.is_empty()
            || !self.entity.is_empty()
            || !self.action.is_empty()
            || !self.user.is_empty()
            || !self.keyword.is_empty()
            || self.start.is_some()
            || self.end.is_some()
    }
    fn query(
        &self,
        offset: usize,
        limit: usize,
        count_all: bool,
        before_id: Option<i64>,
    ) -> export_doc_storage::AuditQuery<'_> {
        export_doc_storage::AuditQuery {
            invoice: &self.invoice,
            entity: &self.entity,
            action: &self.action,
            user: &self.user,
            keyword: &self.keyword,
            start: self.start,
            end: self.end,
            entities: ENTITIES,
            offset: i64::try_from(offset).unwrap_or(i64::MAX),
            limit: limit as i64,
            count_all,
            before_id,
        }
    }
}
fn project(event: Value) -> Value {
    let kind = text(&event, "kind");
    let entity = ENTITIES
        .iter()
        .find(|(key, _, _)| *key == kind)
        .map(|(_, name, _)| *name)
        .unwrap_or(&kind);
    let action = match text(&event, "action").as_str() {
        "delete" => "Deleted",
        "create" => "Added",
        _ => "Modified",
    };
    let old = event["body"]
        .get("oldValues")
        .cloned()
        .unwrap_or(json!({}))
        .to_string();
    let new = event["body"]
        .get("newValues")
        .cloned()
        .unwrap_or_else(|| json!({"versionNumber":event["versionNumber"]}))
        .to_string();
    let preview = |text: &str| text.chars().take(400).collect::<String>();
    json!({"id":event["id"],"entityName":entity,"entityId":event["recordId"].to_string(),
        "action":action,"userId":event["actorUserId"].to_string(),"timestamp":event["timestamp"],
        "oldValuesPreview":preview(&old),"newValuesPreview":preview(&new),"oldValues":old,"newValues":new})
}
fn select(
    tx: &Connection,
    criteria: &Criteria,
    offset: usize,
    limit: usize,
    count_all: bool,
    before_id: Option<i64>,
) -> Result<(Vec<Value>, usize)> {
    let (total, events) = tx.query_audits(&criteria.query(offset, limit, count_all, before_id))?;
    let rows = events.into_iter().map(project).collect::<Vec<_>>();
    Ok((rows, total as usize))
}
#[cfg(feature = "excel")]
fn scan(
    tx: &Connection,
    criteria: &Criteria,
    limit: usize,
    mut consume: impl FnMut(&[Value]) -> Result<()>,
) -> Result<usize> {
    let mut before = i64::MAX;
    let mut count = 0;
    while count < limit {
        crate::operation::check()?;
        let (rows, _) = select(
            tx,
            criteria,
            0,
            (limit - count).min(2000),
            false,
            Some(before),
        )?;
        if rows.is_empty() {
            break;
        }
        let next = rows
            .last()
            .and_then(|row| row["id"].as_i64())
            .filter(|id| *id > 0 && *id < before)
            .ok_or_else(|| super::error::unavailable("审计导出游标损坏。"))?;
        consume(&rows)?;
        count += rows.len();
        before = next;
    }
    if count == limit
        && !tx
            .query_audit_ids(&criteria.query(0, 1, false, Some(before)))?
            .is_empty()
    {
        return Err(invalid(format!(
            "筛选结果超过本次导出上限 {limit} 条，未生成文件。请缩小日期范围或增加筛选条件后导出。"
        )));
    }
    Ok(count)
}
fn command(count: usize, destination: &str, message: &str) -> Value {
    json!({"success":true,"message":format!("{message}（{count} 条）"),"affectedCount":count,"destinationPath":destination,"storagePolicy":POLICY})
}
pub fn handle(
    service: &NativeService,
    actor: &Actor,
    operation: Operation,
    query: &[(&str, String)],
    body: &Value,
) -> Result<Vec<u8>> {
    auth::authorize(
        actor,
        "system.audit",
        if operation == LIST_AUDIT_LOGS {
            "view"
        } else {
            "manage"
        },
    )?;
    if operation == LIST_AUDIT_LOGS {
        let filters: Value = query
            .iter()
            .map(|(key, value)| ((*key).to_owned(), json!(value)))
            .collect();
        let criteria = Criteria::parse(&filters)?;
        let number = |key: &str, default: usize| {
            text(&filters, key)
                .parse::<usize>()
                .unwrap_or(default)
                .max(1)
        };
        let page = number("pageNumber", 1);
        let size = number("pageSize", 50).min(200);
        let (rows, total) = service
            .store
            .read_for(actor, operation, query, |tx, _actor| {
                select(
                    tx,
                    &criteria,
                    page.saturating_sub(1).saturating_mul(size),
                    size,
                    true,
                    None,
                )
            })?;
        return serde_json::to_vec(&contracts::page(rows, total, page, size)).map_err(Into::into);
    }
    #[cfg(feature = "excel")]
    if EXPORTS.contains(&operation) {
        let (download, count) = export::prepare(service, actor, operation, query, body)?;
        if operation == DOWNLOAD_AUDIT_LOGS {
            return Ok(download.into_memory()?.content);
        }
        if service.provider()? != "SQLite" {
            return Err(error(403, "服务器不支持本机保存路径。"));
        }
        let path = std::path::PathBuf::from(text(body, "destinationPath"));
        crate::paths::ensure_safe_absolute(&path).map_err(invalid)?;
        if !path
            .file_name()
            .and_then(|name| name.to_str())
            .is_some_and(crate::paths::valid_file_name)
            || !path
                .extension()
                .is_some_and(|ext| ext.eq_ignore_ascii_case("xlsx"))
        {
            return Err(invalid("请选择合法的 .xlsx 输出文件。"));
        }
        let super::backup_io::Download::File { mut file, .. } = download else {
            return Err(unavailable("审计导出文件状态无效。"));
        };
        crate::paths::atomic_write_with(&path, |output| {
            let mut output = service
                .paths
                .disk_space
                .at(path.parent().unwrap().to_path_buf())
                .writer(output)
                .map_err(|e| e.to_string())?;
            super::backup_io::copy_chunks(&mut file, &mut output, u64::MAX, |_| {})
                .map(|_| ())
                .map_err(|e| e.to_string())
        })
        .map_err(unavailable)?;
        return serde_json::to_vec(&command(count, &path.to_string_lossy(), "审计日志已导出"))
            .map_err(Into::into);
    }
    if body["confirmed"] != true {
        return Err(invalid("删除或清理审计记录前必须明确确认。"));
    }
    let mut criteria = Criteria::parse(body)?;
    if operation == CLEANUP_AUDIT_LOGS {
        let days = body["daysToKeep"]
            .as_i64()
            .filter(|days| (1..=365_000).contains(days))
            .ok_or_else(|| invalid("保留天数必须为有效的正整数。"))?;
        criteria.end = Some(Timestamp::now() - jiff::SignedDuration::from_hours((days) * 24));
    } else if operation != DELETE_AUDIT_LOGS_BY_CRITERIA || !criteria.has_filter() {
        return Err(invalid("删除筛选结果前请至少设置一个筛选条件。"));
    };
    // Keep one atomic, cancellable command within a short write-coordinator hold.
    let hard_limit = export_doc_contracts::audit_maintenance::MAX_BATCH as u64;
    let limit = body["maxCount"]
        .as_u64()
        .filter(|value| *value > 0)
        .unwrap_or(hard_limit)
        .min(hard_limit) as usize;
    let (count, remaining) =
        service
            .store
            .transaction_for(actor, operation, query, |tx, actor| {
                crate::operation::check()?;
                let ids = tx.query_audit_ids(&criteria.query(0, limit, false, None))?;
                let remaining = ids.len() == limit
                    && !tx
                        .query_audit_ids(&criteria.query(0, 1, false, ids.last().copied()))?
                        .is_empty();
                let count = tx.delete_audits(&ids)?;
                if count > 0 {
                    tx.append_audit_details(
                        &AuditWrite {
                            kind: "audit-maintenance",
                            record_id: 0,
                            version: 1,
                            action: operation.id,
                            actor_id: actor.id,
                            occurred_at: &Timestamp::now()
                                .strftime("%Y-%m-%dT%H:%M:%S.%3fZ")
                                .to_string(),
                            note: "",
                        },
                        &json!({"newValues":{"affectedCount":count}}),
                    )?;
                }
                Ok((count, remaining))
            })?;
    let message = if remaining {
        "本批审计记录已清理，仍有匹配记录；可继续执行清理"
    } else {
        "审计记录已清理"
    };
    serde_json::to_vec(&command(count, "", message)).map_err(Into::into)
}
