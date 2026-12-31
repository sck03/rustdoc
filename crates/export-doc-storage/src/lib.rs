#[cfg(feature = "postgres")]
mod postgres;
#[cfg(test)]
#[path = "../tests/support/workspace.rs"]
mod test_workspace;
#[cfg(feature = "postgres")]
pub use postgres::tools::{
    ClientParameters as PostgresClientParameters, MaintenanceLease as PostgresMaintenanceLease,
    client_parameters as postgres_client_parameters,
};
mod audit_query;
mod business_query;
mod dashboard_query;
pub use dashboard_query::DashboardCounts;
mod party_query;
pub use audit_query::{AuditQuery, AuditStatistics};
mod workbench;
pub use workbench::{DeskQuery, DeskView};
mod crm_query;
pub use crm_query::{CrmFollowUpCounts, CrmList, CrmQuery};
mod attachment_history;
mod invoice_status_history;
pub use invoice_status_history::InvoiceStatusEvent;
mod capacity;
mod communication;
mod file_archive;
mod file_catalog;
mod generic_query;
mod retention;
pub use business_query::{BusinessList, BusinessQuery};
pub use file_catalog::{FileInfo, FileObject, FileObjectState, FileWrite};
mod hs_query;
mod import_preview_query;
mod import_preview_rows;
pub use import_preview_query::ImportPreviewUsage;
mod job_query;
pub use hs_query::HsQuery;
mod office_query;
mod ordered_query;
mod organization_query;
pub use ordered_query::RecordOrder;
pub use organization_query::OrganizationReference;
mod personnel_clearance_query;
mod personnel_links;
mod personnel_memberships;
mod personnel_query;
pub use personnel_clearance_query::PersonnelResourceClearance;
mod resource_open_query;
mod supplier_overview_query;
pub use job_query::{JobOutputRetention, JobQuery, JobRetention};
pub use office_query::OfficeQuery;
pub use personnel_query::PersonnelQuery;
mod record_projection;
mod record_query;
mod record_selection;
mod related_query;
mod resource_index;
mod resource_query;
pub use resource_index::ResourceQuery;
mod single_window_query;
mod workflow_origin;
mod worklist_query;
pub use generic_query::ScopedQuery;
pub use related_query::RelatedQuery;
pub use worklist_query::WorklistScan;
mod query_diagnostics;
mod query_source;
pub use query_diagnostics::QueryPlan;
mod sql;
mod template_history_query;
mod template_query;
pub use generic_query::{DataScope, GenericQuery, ScopeFilter};
pub use template_history_query::TemplateHistoryUsage;
pub mod maintenance;
pub mod metrics;
pub mod operation;
pub mod pool;
pub mod postgres_privileges;
pub use template_query::{
    EmailTemplateQuery, ReportTemplateQuery, TemplateAudience, TemplateVersionQuery,
};
struct QuerySql {
    source: query_source::Source,
    filter: String,
    order: String,
    values: Vec<String>,
}
mod access_scope;
mod command_receipts;
mod foundation;
mod identity_runtime;
mod permission_targets;
mod permission_usage;
mod permission_versions;
pub use permission_usage::PermissionSchemeUsage;
mod schema;
mod workflow;
mod workflow_decisions;
mod workflow_publications;
mod workflow_runtime;
mod workflow_schedule;
pub use communication::{CommunicationQuery, CommunicationView, NotificationScope};
pub use workflow::{WorkflowProgress, WorkflowSummaryQuery, WorkflowTaskQuery};
mod ownership_query;
mod sqlite;
#[cfg(test)]
mod workflow_constraints_tests;
pub use schema::SCHEMA_VERSION;
use serde_json::Value;
use std::{
    cell::Cell,
    path::Path,
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
};

pub type Result<T> = std::result::Result<T, Error>;
pub fn verify_sqlite_backup(path: &Path) -> Result<()> {
    sqlite::Sqlite::verify_file(path)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ErrorKind {
    Conflict,
    Busy,
    Unavailable,
    Timeout,
    Unsupported,
}
#[derive(Debug)]
pub struct Error {
    pub kind: ErrorKind,
    pub message: String,
    // Only known storage faults stop every connection; ordinary request failures do not.
    stops_pool: bool,
}
impl Error {
    pub fn new(kind: ErrorKind, message: impl Into<String>) -> Self {
        Self {
            kind,
            message: message.into(),
            stops_pool: false,
        }
    }
    pub fn unavailable(message: impl Into<String>) -> Self {
        Self::new(ErrorKind::Unavailable, message)
    }
}
impl std::fmt::Display for Error {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.message)
    }
}
impl std::error::Error for Error {}
impl From<serde_json::Error> for Error {
    fn from(_e: serde_json::Error) -> Self {
        Self::unavailable("数据库记录不符合当前契约，请核验数据库版本和数据完整性。")
    }
}
impl From<std::io::Error> for Error {
    fn from(e: std::io::Error) -> Self {
        Self::unavailable(match e.kind() {
            std::io::ErrorKind::NotFound => "存储文件不存在，请核对目录和挂载状态。",
            std::io::ErrorKind::PermissionDenied => "存储文件访问被拒绝，请核对服务目录权限。",
            std::io::ErrorKind::StorageFull => "存储卷空间已用尽，请扩容或清理无用临时文件。",
            _ => "存储文件读写未完成，请核对介质状态和目录权限。",
        })
    }
}

pub struct RecordWrite<'a> {
    pub kind: &'a str,
    pub identity: Option<&'a str>,
    pub body: &'a Value,
}
impl<'a> RecordWrite<'a> {
    pub fn unkeyed(kind: &'a str, body: &'a Value) -> Self {
        Self {
            kind,
            identity: None,
            body,
        }
    }
}
/// A principal's explicit limits intersect its delegated participation grant.
pub struct RecordApprover {
    pub restrictions: Vec<ScopeFilter>,
    pub user_id: i64,
    pub context: String,
}
/// Indexed, bounded reads with authorization scope applied before pagination.
#[derive(Clone)]
pub struct NodeAccess {
    pub action: &'static str,
    pub restrictions: Vec<ScopeFilter>,
}
#[derive(Default)]
pub struct RecordQuery<'a> {
    pub definition_key: Option<&'a str>,
    pub restrictions: Vec<ScopeFilter>,
    pub kind: &'a str,
    pub company: &'a str,
    pub department: Option<&'a str>,
    pub departments: Option<&'a [String]>,
    pub owner: Option<i64>,
    pub employee: Option<i64>,
    /// Candidate OA periods: inclusive business dates for leave/travel, exact
    /// RFC 3339 instants for overtime. Values are parameter-bound by adapters.
    pub period: Option<(&'a str, &'a str)>,
    pub parent: Option<i64>,
    /// Room or supply identity for internal resource queries.
    pub resource_id: Option<i64>,
    pub status: Option<&'a str>,
    pub statuses: &'a [&'a str],
    pub approvers: Option<&'a [RecordApprover]>,
    pub approval_actor: Option<i64>,
    pub visible_user: Option<i64>,
    /// None is reserved for internal account-wide responsibility audits.
    pub visible_context: Option<&'a str>,
    pub visible_principals: &'a [RecordApprover],
    pub node_access: Vec<NodeAccess>,
    /// Public participation queries use one business date; reference audits use None.
    pub workflow_date: Option<jiff::civil::Date>,
    /// Explicit participation extends ordinary visibility, without changing its scope.
    pub include_participants: bool,
    pub handling_key: Option<&'a str>,
    /// Additional assigned-service access, combined with the ordinary owner/department scope.
    pub handling_keys: Option<&'a [String]>,
    pub handling_states: &'a [&'a str],
    pub handling_only: bool,
    pub handling_user: Option<i64>,
    pub handling_context: Option<&'a str>,
    pub handling_principals: Option<&'a [RecordApprover]>,
    /// Project after authorization and pagination; an empty list returns the body.
    pub fields: &'a [(&'a str, &'a str)],
    pub offset: i64,
    pub limit: i64,
}
pub struct AuditWrite<'a> {
    pub kind: &'a str,
    pub record_id: i64,
    pub version: i64,
    pub action: &'a str,
    pub actor_id: i64,
    pub occurred_at: &'a str,
    pub note: &'a str,
}
pub struct BlobWrite<'a> {
    pub kind: &'a str,
    pub record_id: i64,
    pub file_name: &'a str,
    pub media_type: &'a str,
    pub digest: &'a str,
    pub content: &'a [u8],
    pub created_at: &'a str,
}
pub struct Blob {
    pub file_name: String,
    pub media_type: String,
    pub digest: String,
    pub content: Vec<u8>,
}
pub struct BlobInfo {
    pub file_name: String,
    pub media_type: String,
    pub digest: String,
    pub size: u64,
}
pub struct Credential {
    pub salt: Vec<u8>,
    pub hash: Vec<u8>,
    pub iterations: u32,
}

use adapter::Adapter;
mod adapter;
pub struct Connection {
    adapter: Box<dyn Adapter>,
    // Pooled connections share this flag, including leases currently in use.
    failed: Arc<AtomicBool>,
    in_transaction: Cell<bool>,
    metrics: std::sync::Arc<metrics::Metrics>,
}
impl Connection {
    fn from_adapter(adapter: Box<dyn Adapter>) -> Self {
        Self {
            adapter,
            failed: Default::default(),
            in_transaction: Cell::new(false),
            metrics: Default::default(),
        }
    }
    fn observed<T>(&self, operation: impl FnOnce(&dyn Adapter) -> Result<T>) -> Result<T> {
        let observation = self.metrics.start();
        let result = operation::check()
            .and_then(|_| self.health())
            .and_then(|_| operation(&*self.adapter));
        self.record_failure(&result);
        let result = operation::check().and(result);
        observation.finish(result.is_ok());
        result
    }
    fn record_failure<T>(&self, result: &Result<T>) {
        if result.as_ref().is_err_and(|cause| cause.stops_pool) || self.adapter.is_closed() {
            self.failed.store(true, Ordering::Release);
        }
    }
    pub fn query_records(&self, query: &RecordQuery<'_>) -> Result<(i64, Vec<Value>)> {
        self.observed(|adapter| adapter.query_records(query))
    }
    pub fn sqlite(path: &Path) -> Result<Self> {
        Ok(Self::from_adapter(Box::new(sqlite::Sqlite::open(path)?)))
    }
    /// Existing, verified snapshots and startup recovery receipts; never creates or migrates a file.
    pub fn sqlite_read_only(path: &Path) -> Result<Self> {
        Ok(Self::from_adapter(Box::new(
            sqlite::Sqlite::open_read_only(path)?,
        )))
    }
    #[cfg(feature = "postgres")]
    pub fn postgres(connection_string: &str) -> Result<Self> {
        Ok(Self::from_adapter(Box::new(postgres::Postgres::open(
            connection_string,
        )?)))
    }
    /// Schema creation uses a separately supplied maintenance connection.
    /// Existing databases are validated, never migrated or replaced.
    #[cfg(feature = "postgres")]
    pub fn initialize_postgres(connection_string: &str, owner: &str) -> Result<()> {
        postgres::initialize(connection_string, owner)
    }
    pub fn provider(&self) -> &'static str {
        self.adapter.provider()
    }
    pub fn health(&self) -> Result<()> {
        if self.failed.load(Ordering::Acquire) {
            return Err(Error::unavailable("数据库事务状态异常，已停止服务。"));
        }
        let result = self.adapter.health();
        if result
            .as_ref()
            .is_err_and(|error| !matches!(error.kind, ErrorKind::Busy | ErrorKind::Timeout))
            || self.adapter.is_closed()
        {
            self.failed.store(true, Ordering::Release);
        }
        result
    }
    pub fn begin(&self) -> Result<()> {
        self.health()?;
        let result = self.adapter.begin();
        self.record_failure(&result);
        result?;
        self.in_transaction.set(true);
        Ok(())
    }
    pub fn begin_read(&self) -> Result<()> {
        self.health()?;
        let result = self.adapter.begin_read();
        self.record_failure(&result);
        result?;
        self.in_transaction.set(true);
        Ok(())
    }
    pub fn commit(&self) -> Result<()> {
        if let Err(cause) = self.health().and_then(|_| operation::check()) {
            let _ = self.rollback();
            return Err(cause);
        }
        // Cancellation ends at dispatch: finish the commit under the adapter
        // timeout so caller cancellation cannot turn a known result uncertain.
        let result = operation::without_control(|| self.adapter.commit());
        if result
            .as_ref()
            .is_err_and(|cause| matches!(cause.kind, ErrorKind::Conflict | ErrorKind::Busy))
        {
            if self.rollback().is_err() {
                return Err(Error::unavailable("事务提交失败且无法回滚。"));
            }
        } else if result.is_err() {
            self.failed.store(true, Ordering::Release);
        } else {
            self.in_transaction.set(false);
        }
        result
    }
    pub fn rollback(&self) -> Result<()> {
        let result = operation::without_control(|| self.adapter.rollback());
        if result.is_err() {
            self.failed.store(true, Ordering::Release);
        } else {
            self.in_transaction.set(false);
        }
        result
    }
}
macro_rules! delegate{
    ($($name:ident($($arg:ident:$ty:ty),*)->$result:ty;)+)=>{
        impl Connection{$(pub fn $name(&self,$($arg:$ty),*)->Result<$result>{self.observed(|adapter| adapter.$name($($arg),*))})+}
    }
}
impl Connection {
    pub fn append_audit(&self, audit: &AuditWrite<'_>) -> Result<()> {
        self.append_audit_details(audit, &serde_json::json!({}))
    }
}
delegate! {
    personnel_resource_clearance(query:&PersonnelResourceClearance<'_>)->(i64,Vec<Value>);
    scan_dashboard(scope:&DataScope<'_>,fields:&[(&str,&str)],before:Option<i64>,window:Option<(&str,&str)>,status:&str,limit:i64)->Vec<Value>;
    dashboard_counts(scope:&DataScope<'_>)->DashboardCounts;
    party_candidates(kind:&str,company:&str,keys:&[(&str,String)])->Vec<Value>;
    existing_party_names(kind:&str,scope:&DataScope<'_>,names:&[String])->Vec<String>;
    insert_file(file:&FileWrite<'_>)->();
    file_info(record:i64,kind:&str)->Option<FileInfo>;
    file_page(record:i64,prefix:&str,after:&str,limit:i64)->(i64,Vec<FileInfo>);
    delete_files(record:i64,kind:Option<&str>)->();
    file_objects(after:&str,limit:i64,unused:bool)->Vec<FileObject>;
    invoice_worklist_count(scopes:&[DataScope<'_>],actor:i64)->u64;
    file_statistics()->Value;
    retained_files(after:&str,limit:i64)->Value;
    retained_file(id:&str)->Option<Value>;
    save_retention_policy(class:&str,days:i64,revision:i64)->();
    classify_retained_file(id:&str,class:&str,basis:&str,revision:i64)->();
    hold_retained_file(digest:&str,active:bool,reason:&str,revision:i64)->();
    remove_retained_file(id:&str,revision:i64)->();
    sample_capacity(day:&str,location:&str,physical:u64,logical:u64,reclaimable:u64,oldest:&str)->();
    capacity_history(since:&str)->Value;
    capacity_administrators()->Value;
    export_database_snapshot()->String;
    handling_service_page(company:&str,category:&str,after:&str,limit:i64)->Vec<Value>;
    search_handling_services(company:&str,category:&str,resource:&str,keyword:&str,state:&str,after:&str,limit:i64)->Vec<Value>;
    get_handling_service(company:&str,id:&str)->Option<Value>;
    save_handling_service(company:&str,service:&Value)->();
    remove_handling_service(company:&str,id:&str)->();
    verify_file_accounting()->();
    begin_file_migration(identity:&str)->();
    end_file_migration(identity:&str)->();
    file_usage(company:&str)->u64;
    file_owner_company(record:i64)->String;
    pending_file_copies(identity:&str)->Vec<FileObject>;
    locate_file(identity:&str,digest:&str)->();
    publish_online_file(identity:&str,digest:&str)->();
    file_object_states(digests:&[String])->Vec<FileObjectState>;
    archive_file(identity:&str,digest:&str)->();
    query_resources(query:&ResourceQuery<'_>)->(i64,Vec<Value>);
    append_attachment_history(record:i64,kind:&str,body:&Value)->();
    append_invoice_status(event:&InvoiceStatusEvent)->();
    invoice_status_history(record:i64,before:Option<i64>,limit:i64)->Value;
    attachment_history(record:i64,kind:&str,before:Option<i64>,limit:i64)->Value;
    file_is_referenced(digest:&str)->bool;
    file_object(digest:&str)->Option<FileObject>;
    remove_unused_file(digest:&str)->();
    access_restrictions(kind:&str,id:i64,resolved:bool)->Vec<Value>;
    save_access_restriction(kind:&str,id:i64,body:&Value)->Value;
    permission_scheme_targets(scheme:i64,kind:&str,unit:Option<i64>,keyword:&str,offset:i64,limit:i64)->Value;
    permission_scheme_versions(scheme:i64,offset:i64,limit:i64)->Value;
    unit_permission_publications(unit:i64,scheme:Option<i64>)->Vec<Value>;
    permission_scheme_usage(ids:&[i64])->std::collections::BTreeMap<i64,PermissionSchemeUsage>;
    permission_scheme_version(scheme:i64,version:i64)->Option<Value>;
    publish_permission_scheme(scheme:i64,body:&Value,actor:i64,time:&str)->i64;
    foundation_candidates(unit:i64,keyword:&str,date:&str,offset:i64,limit:i64)->Value;
    foundation_options(unit:i64,kind:&str,keyword:&str,selected:&[i64],offset:i64,limit:i64)->Value;
    foundation_list(kind:&str,unit:i64,scope:&DataScope<'_>,offset:i64,limit:i64)->Value;
    foundation_appointment(unit:i64,key:&str)->Option<Value>;
    foundation_get(kind:&str,unit:i64,id:i64)->Option<Value>;
    foundation_save(kind:&str,id:Option<i64>,unit:i64,expected:i64,body:&Value)->Value;
    responsibility_appointments(unit:i64,responsibility:i64,project:Option<i64>,kind:&str,date:&str)->Vec<Value>;
    placement_appointments(unit:i64,source:&str,id:i64,date:&str)->Vec<Value>;
    records_by_ids(kind:&str,ids:&[i64],fields:&[(&str,&str)])->Vec<Value>;
    records_by_identities(kind:&str,identities:&[String],fields:&[(&str,&str)])->Vec<Value>;
    records_by_field_values(kind:&str,field:&str,keys:&[String],fields:&[(&str,&str)])->Vec<Value>;
    personnel_account_options(company:&str,person:i64,include_inactive:bool,keyword:&str,offset:i64,limit:i64)->(i64,Vec<Value>);
    unit_account_options(company:&str,date:&str,all:bool,keyword:&str,selected:Option<i64>,offset:i64,limit:i64)->(i64,Vec<Value>);
    unit_account_page(company:&str,date:&str,all:bool,before:Option<i64>,limit:i64)->Vec<Value>;
    workflow_account_options(company:&str,date:&str,keyword:&str,before:Option<i64>,limit:i64)->Vec<Value>;
    workflow_notification_account_page(company:&str,date:&str,before:Option<i64>,limit:i64)->Vec<Value>;
    resource_has_open_requests(kind:&str,parent:i64,states:&[&str])->bool;
    booking_overlaps(company:&str,room:i64,from:&str,to:&str,states:&[&str])->bool;
    supplier_overview(scope:&DataScope<'_>, filter:&str, offset:i64, limit:i64)->Value;
    query_workflow_summary(query:&WorkflowSummaryQuery<'_>)->(i64,Vec<Value>);
    query_workflow_tasks(query:&WorkflowTaskQuery<'_>)->(i64,Vec<Value>);
    freeze_request_revision(id:i64,snapshot:&Value)->();
    due_personnel_orders(now:&str)->Vec<Value>;
    due_workflow_nodes(now:&str)->Vec<Value>;
    schedule_personnel_order(entry:&Value)->();
    personnel_order_state(id:i64,state:&str,error:&str)->();
    personnel_order(id:i64)->Option<Value>;
    workflow_version_next(company:&str,key:&str)->i64;
    single_window_submission_version(source:i64,business:&str)->i64;
    workflow_versions(company:&str,key:&str,offset:i64,limit:i64)->Value;
    workflow_activation_save(entry:&Value)->Value;
    workflow_activation_due(due:&str)->Vec<Value>;
    workflow_activation_get(company:&str,id:i64)->Option<Value>;
    workflow_activation_page(company:&str,offset:i64,limit:i64)->Value;
    workflow_activation_state(id:i64,expected:i64,state:&str,failure:&Value)->bool;
    workflow_activation_receipt(actor:i64,context:&str,key:&str)->Option<Value>;
    foundation_catalog(kind:&str,unit:i64,offset:i64,limit:i64)->Value;
    foundation_project_options(unit:i64,appointment:&str,day:&str,offset:i64,limit:i64)->Value;
    workflow_system_requests(action:&str)->Vec<Value>;
    workflow_exceptions(company:&str,offset:i64,limit:i64)->Value;
    workflow_decisions(request:i64,revision:i64,generation:Option<i64>,offset:i64,limit:i64)->Value;
    query_record_fields(query:&GenericQuery<'_>,search_fields:&[&str],count:bool)->(i64,Vec<Value>);
    export_primary_contacts(kind:&str,scope:&DataScope<'_>,relation:&str,parents:&[i64])->Vec<Value>;
    command_receipt(actor:i64,context:&str,key:&str)->Option<Value>;
    put_command_receipt(receipt:&Value,result:&Value)->();
    append_workflow_operation(entry:&Value)->();
    save_workflow_state(request:i64,revision:i64,progress:&WorkflowProgress<'_>,plan:&Value,active_tasks:&[String])->();
    audit_statistics()->AuditStatistics;
    query_audits(query:&AuditQuery<'_>)->(i64,Vec<Value>);
    query_audit_ids(query:&AuditQuery<'_>)->Vec<i64>;
    query_ordered_records(query:&GenericQuery<'_>,order:RecordOrder)->(i64,Vec<Value>);
    record_exists(kind:&str,filters:&[(&str,String)])->bool;
    has_other_active_administrator(account_id:i64)->bool;
    organization_referenced(reference:OrganizationReference,code:&str,company:&str,exclude:i64,kinds:&[&str])->bool;
    personnel_exists(query:&PersonnelQuery<'_>)->bool;
    personnel_for_accounts(users:&[i64],fields:&[(&str,&str)])->Vec<Value>;
    appointment_references(people:&[i64])->Vec<Value>;
    reporting_reference_count(company:&str,employee:i64,active_on:Option<&str>)->usize;
    attachment_category_counts(company:&str)->std::collections::BTreeMap<i64,i64>;
    import_preview_usage(owner:i64)->ImportPreviewUsage;
    insert_import_preview_rows(preview:i64,payload:&str)->();
    import_preview_row_count(preview:i64,change:&str)->i64;
    import_preview_rows(preview:i64,change:&str,offset:i64,limit:i64)->Vec<Value>;
    delete_import_preview_rows(preview:i64)->();
    expired_import_previews(before:&str)->Vec<Value>;
    query_hs(query:&HsQuery<'_>)->Vec<Value>;
    page_hs(query:&HsQuery<'_>)->(i64,Vec<Value>);
    scan_hs(query:&HsQuery<'_>,after:Option<&Value>)->(Option<Value>,Vec<Value>);
    query_jobs(query:&JobQuery<'_>)->(i64,Vec<Value>);
    job_counts()->Value;
    job_output_bytes()->u64;
    job_input_bytes()->u64;
    expired_job_outputs(policy:&JobOutputRetention)->Vec<Value>;
    expired_job_inputs(policy:&JobOutputRetention)->Vec<Value>;
    query_generic(query:&GenericQuery<'_>)->(i64, Vec<Value>);
    count_generic(query:&GenericQuery<'_>)->i64;
    explain_query(query:&QueryPlan<'_>)->Value;
    scan_generic(query:&GenericQuery<'_>,before_id:Option<i64>)->(Option<i64>, Vec<Value>);
    scan_worklist(query:&ScopedQuery<'_>,actor:i64,customer_scope:&DataScope<'_>,scan:&WorklistScan<'_>,cursor:Option<i64>)->(Option<i64>,Vec<Value>);
    scan_records(query:&RecordQuery<'_>,before_id:Option<i64>)->(Option<i64>,Vec<Value>);
    resource_references(kind:&str,ids:Option<&[&str]>,before_id:Option<i64>,limit:i64)->(Option<i64>,Vec<Value>);
    ownership_counts(kinds:&[&str])->Vec<(Option<i64>,i64)>;
    query_ordered_record_fields(query:&GenericQuery<'_>,search_fields:&[&str],order:RecordOrder)->(i64,Vec<Value>);
    query_business(query:&BusinessQuery<'_>)->(i64, Vec<Value>);
    next_invoice_batch(query:&BusinessQuery<'_>,date:&str,id:i64)->Vec<Value>;
    query_crm(query:&CrmQuery<'_>)->(i64, Vec<Value>);
    count_crm(query:&CrmQuery<'_>)->i64;
    list_crm(query:&CrmQuery<'_>)->Vec<Value>;
    desk_page(query:&DeskQuery<'_>)->(i64,Vec<Value>);
    desk_summary_page(query:&DeskQuery<'_>)->(i64,Vec<Value>);
    personal_notebooks(owner:i64,keyword:&str,offset:i64,limit:i64)->Value;
    personal_overview(owner:i64,today:&str,until:&str,now:&str)->Value;
    recycle_articles(before:&str,limit:i64)->usize;
    crm_reminders(query:&CrmQuery<'_>,until:&str)->Vec<Value>;
    crm_follow_up_counts(query:&CrmQuery<'_>,now:&str,tomorrow:&str,until:&str)->CrmFollowUpCounts;
    query_related(query:&RelatedQuery<'_>)->(i64, Vec<Value>);
    supplier_assessment_analytics(query:&RelatedQuery<'_>)->Value;
    scan_crm(query:&CrmQuery<'_>,after_id:i64)->Vec<Value>;
    query_personnel(query:&PersonnelQuery<'_>)->(i64, Vec<Value>);
    query_office(query:&OfficeQuery<'_>)->(i64, Vec<Value>);
    query_report_templates(query: &ReportTemplateQuery<'_>)->(i64, Vec<Value>);
    report_template_options(query: &ReportTemplateQuery<'_>)->Vec<Value>;
    report_template_metadata(id:i64)->Option<Value>;
    query_template_versions(query: &TemplateVersionQuery<'_>)->(i64, Vec<Value>);
    template_history_usage(query:&TemplateVersionQuery<'_>,keep:i64)->TemplateHistoryUsage;
    template_history_candidates(query:&TemplateVersionQuery<'_>)->Vec<Value>;
    query_email_templates(query: &EmailTemplateQuery<'_>)->(i64, Vec<Value>);
    email_template_name_exists(owner:i64,id:i64,name:&str,category:&str)->bool;
    template_version(kind:&str,id:i64,version:i64)->Option<Value>;
    query_communications(query: &CommunicationQuery<'_>)->(i64, Vec<Value>);
    checkpoint()->();
    get(kind:&str,id:i64)->Option<Value>;
    find_identity(kind:&str,identity:&str)->Option<Value>;
    all(kind:&str)->Vec<Value>;
    insert(record:&RecordWrite<'_>)->i64;
    personnel_private_profile(id:i64)->Option<Value>;
    set_personnel_private_profile(id:i64,body:&Value)->();
    update(id:i64,expected:i64,record:&RecordWrite<'_>)->bool;
    set_body(id:i64,body:&Value)->();
    delete(kind:&str,id:i64,expected:i64)->bool;
    append_audit_details(audit:&AuditWrite<'_>,details:&Value)->();
    audit_events(before_id:i64,limit:i64)->Vec<Value>;
    delete_audits(ids:&[i64])->usize;
    history(kind:Option<&str>,id:Option<i64>)->Vec<Value>;
    has_history_except(kind:&str,id:i64,allowed:&[&str])->bool;
    credential(id:i64)->Option<Credential>;
    set_credential(id:i64,salt:&[u8],hash:&[u8],iterations:u32)->();
    settings(name:&str)->Option<Value>;
    settings_revision(name:&str)->i64;
    compare_set_settings(name:&str,expected:i64,body:&Value)->bool;
    set_settings(name:&str,version:i64,body:&Value)->();
    attachment_bytes(invoice_id:i64)->i64;
    insert_blob(blob:&BlobWrite<'_>)->();
    blob(record_id:i64,kind:&str)->Option<Blob>;
    blob_info(record_id:i64,kind:&str)->Option<BlobInfo>;
    delete_blobs(record_id:i64)->();
    delete_blob(record_id:i64,kind:&str)->();
    backup(path:&Path,capacity:&mut dyn FnMut(u64)->Result<()>)->();
}
mod handling_services;
