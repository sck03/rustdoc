use super::error::{Result, concurrency, conflict, error, unavailable};
use super::operation_lock::{OperationLock, WriteGuard};
use crate::{contracts, paths::RuntimePaths};
use export_doc_contracts::timestamp;
#[cfg(feature = "postgres")]
use export_doc_storage::pool::PoolOptions;
use export_doc_storage::{
    AuditWrite, RecordWrite,
    metrics::Metrics,
    pool::{Lease, Pool},
};
use jiff::Timestamp;
use serde_json::{Value, json};
use std::{fs::File, time::Duration};
use unicode_normalization::UnicodeNormalization;
mod record_policy;
pub(in crate::engine) use record_policy::business_identity;
#[cfg(feature = "invoice-transfer")]
pub(in crate::engine) use record_policy::party_identity;
pub(in crate::engine) mod sqlite_layout;

pub struct Store {
    pub(crate) files: super::file_store::FileStore,
    pub(crate) clock: crate::clock::BusinessClock,
    pub(crate) edition: export_doc_domain::permissions::ProductEdition,
    pub(crate) data_root: std::path::PathBuf,
    pub(crate) cache_root: std::path::PathBuf,
    connection: Pool,
    writes: OperationLock<()>,
    write_waits: Metrics,
    transactions: Metrics,
    #[cfg(feature = "postgres")]
    postgres_connection: Option<zeroize::Zeroizing<String>>,
    _lock: Option<File>,
}
/// A leased application read/transaction carries the composition root's clock.
/// Storage remains unaware of business calendars and application authorization.
pub struct Connection<'a> {
    inner: Lease<'a>,
    pub(crate) clock: &'a crate::clock::BusinessClock,
    files: Option<&'a super::file_store::FileStore>,
    file_intents: std::cell::RefCell<Vec<std::path::PathBuf>>,
    file_copies: std::cell::RefCell<Vec<super::file_store::UploadLease>>,
}
impl<'a> std::ops::Deref for Connection<'a> {
    type Target = export_doc_storage::Connection;
    fn deref(&self) -> &Self::Target {
        &self.inner
    }
}
impl<'a> Connection<'a> {
    pub(crate) fn new(inner: Lease<'a>, clock: &'a crate::clock::BusinessClock) -> Self {
        Self {
            inner,
            clock,
            files: None,
            file_intents: Default::default(),
            file_copies: Default::default(),
        }
    }
    pub(crate) fn publish_file(
        &self,
        prepared: &super::file_store::PreparedObject,
        kind: &str,
        record_id: i64,
        file_name: &str,
        media_type: &str,
    ) -> Result<()> {
        let files = self.files.ok_or_else(|| unavailable("文件存储未配置。"))?;
        files.check_prepared(prepared)?;
        if let Some(previous) = self.inner.file_object(&prepared.object.digest)? {
            if let Some(lease) = files.journal_reactivation(&previous, &prepared.identity)? {
                self.file_copies.borrow_mut().push(lease);
            }
        }
        self.inner.insert_file(&export_doc_storage::FileWrite {
            kind,
            record_id,
            file_name,
            media_type,
            object: &prepared.object,
            created_at: &timestamp(),
        })?;
        self.inner
            .publish_online_file(&prepared.identity, &prepared.object.digest)?;
        let quota = files.configuration()?.policy.quota_bytes;
        if quota > 0 {
            let company = self.inner.file_owner_company(record_id)?;
            if self.inner.file_usage(&company)? > quota {
                return Err(conflict("所属组织的文件容量已达到配额，请联系管理员。"));
            }
        }
        self.file_intents.borrow_mut().push(prepared.intent_path());
        Ok(())
    }
    pub fn blob_info(
        &self,
        id: i64,
        kind: &str,
    ) -> export_doc_storage::Result<Option<export_doc_storage::BlobInfo>> {
        if let Some(file) = self.inner.file_info(id, kind)? {
            return Ok(Some(export_doc_storage::BlobInfo {
                file_name: file.file_name,
                media_type: file.media_type,
                digest: file.object.digest,
                size: file.object.size,
            }));
        }
        self.inner.blob_info(id, kind)
    }
    pub fn delete_blob(&self, id: i64, kind: &str) -> export_doc_storage::Result<()> {
        self.inner.delete_files(id, Some(kind))?;
        self.inner.delete_blob(id, kind)
    }
    pub fn delete_blobs(&self, id: i64) -> export_doc_storage::Result<()> {
        self.inner.delete_files(id, None)?;
        self.inner.delete_blobs(id)
    }
}
#[derive(Clone, Debug)]
pub struct Actor {
    pub scope_rules: Vec<export_doc_domain::access_scope::AccessRule>,
    pub context: String,
    pub edition: export_doc_domain::permissions::ProductEdition,
    pub id: i64,
    pub name: String,
    pub company: String,
    pub department: String,
    pub departments: Vec<String>,
    pub oa_assigned_only: bool,
    pub admin: bool,
    pub grants: Vec<export_doc_domain::permissions::Grant>,
}
pub fn invoice_identity(company: &Value, number: &Value, data_type: &Value) -> Result<String> {
    Ok(serde_json::to_string(&[company, number, data_type])?)
}
/// Company-owned natural keys use an unambiguous normalized tuple.
pub fn company_identity(company: &str, key: &str) -> Result<String> {
    Ok(serde_json::to_string(&[
        normalize(company),
        normalize(key),
    ])?)
}

impl Store {
    pub fn open(paths: &RuntimePaths) -> Result<Self> {
        let lock = sqlite_layout::prepare(paths)?;
        let database_path = paths.sqlite_database_path();
        super::team_backup::disaster::apply_pending(paths)?;
        let connection = Pool::sqlite(&database_path, 2)?;
        let files = super::file_store::FileStore::open(
            paths,
            !connection
                .acquire(|| false)?
                .file_objects("", 1, false)?
                .is_empty(),
        )?;
        Ok(Self {
            files,
            clock: Default::default(),
            edition: Default::default(),
            data_root: paths.data_root.clone(),
            cache_root: paths.cache_root.clone(),
            connection,
            writes: OperationLock::default(),
            write_waits: Default::default(),
            transactions: Default::default(),
            #[cfg(feature = "postgres")]
            postgres_connection: None,
            _lock: Some(lock),
        })
    }

    pub fn connection(&self) -> Result<Connection<'_>> {
        self.connection_for(false)
    }
    fn connection_for(&self, read: bool) -> Result<Connection<'_>> {
        crate::operation::check()?;
        if self.writes.is_poisoned() {
            return Err(unavailable("数据库写入协调状态异常。"));
        }
        let canceled = || crate::operation::check().is_err();
        let connection = if read {
            self.connection.acquire_read(canceled)
        } else {
            self.connection.acquire(canceled)
        };
        crate::operation::check()?;
        let mut connection = Connection::new(connection?, &self.clock);
        connection.files = Some(&self.files);
        Ok(connection)
    }
    pub fn metrics(&self) -> Value {
        let mut value = self.connection.snapshot();
        value["writeWait"] = self.write_waits.snapshot();
        value["writeTransactions"] = self.transactions.snapshot();
        value["writeCoordinatorFailed"] = json!(self.writes.is_poisoned());
        value
    }
    pub fn health(&self) -> Result<()> {
        if self.writes.is_poisoned() {
            return Err(unavailable("数据库写入协调状态异常。"));
        }
        self.connection.health().map_err(Into::into)
    }
    fn write_guard(&self) -> Result<WriteGuard<'_, ()>> {
        let observation = self.write_waits.start();
        let guard = self.writes.write(Duration::from_secs(30))?;
        observation.finish(true);
        Ok(guard)
    }
    /// Excludes application writers; read snapshots and their file access guards stay active.
    pub(crate) fn with_writes_paused<T>(&self, action: impl FnOnce() -> Result<T>) -> Result<T> {
        let _guard = self.write_guard()?;
        action()
    }
    #[cfg(feature = "postgres")]
    pub fn open_postgres(paths: &RuntimePaths, connection_string: &str) -> Result<Self> {
        Self::open_postgres_with_pool(paths, connection_string, PoolOptions::default())
    }
    #[cfg(feature = "postgres")]
    pub fn open_postgres_with_pool(
        paths: &RuntimePaths,
        connection_string: &str,
        options: PoolOptions,
    ) -> Result<Self> {
        export_doc_storage::maintenance::ensure_data_root_available(&paths.data_root)?;
        let connection = Pool::postgres(connection_string, options)?;
        let registered = !connection
            .acquire(|| false)?
            .file_objects("", 1, false)?
            .is_empty();
        Ok(Self {
            files: super::file_store::FileStore::open(paths, registered)?,
            clock: Default::default(),
            edition: Default::default(),
            data_root: paths.data_root.clone(),
            cache_root: paths.cache_root.clone(),
            connection,
            writes: OperationLock::default(),
            write_waits: Default::default(),
            transactions: Default::default(),
            postgres_connection: Some(zeroize::Zeroizing::new(connection_string.into())),
            _lock: None,
        })
    }
    pub fn transaction<T>(&self, operation: impl FnOnce(&Connection) -> Result<T>) -> Result<T> {
        self.write_scope(true, operation)
    }
    fn write_scope<T>(
        &self,
        commit: bool,
        operation: impl FnOnce(&Connection) -> Result<T>,
    ) -> Result<T> {
        let observation = self.transactions.start();
        let _write = self.write_guard()?;
        let connection = self.connection()?;
        connection.begin()?;
        // Catch while the transaction and coordinator are still owned, so a
        // recoverable use-case panic rolls back instead of poisoning the lock.
        let execution = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            operation(&connection).and_then(|value| crate::operation::check().map(|_| value))
        }))
        .unwrap_or_else(|_| {
            let mut cause = unavailable("应用操作异常终止，事务已请求回滚。");
            cause.diagnostic = Some("operation-panic");
            Err(cause)
        });
        let result: Result<T> = match execution {
            Ok(value) => (if commit {
                connection.commit()
            } else {
                connection.rollback()
            })
            .map(|_| value)
            .map_err(Into::into),
            Err(error) => connection.rollback().map_err(Into::into).and(Err(error)),
        };
        observation.finish(result.is_ok());
        if commit && result.is_ok() {
            // A failed/indeterminate commit keeps its intents for reconciliation.
            // Unlink failure is recoverable maintenance, never a failed business commit.
            for path in connection.file_intents.borrow().iter() {
                let _ = std::fs::remove_file(path);
            }
        }
        result
    }
    /// Apply the same relational validators in a write snapshot, then always
    /// roll it back. No external effects may be started inside this preview.
    pub(super) fn preview_as<T>(
        &self,
        actor: &Actor,
        work: impl FnOnce(&Connection, &Actor) -> Result<T>,
    ) -> Result<T> {
        self.write_scope(false, |tx| {
            let current = super::auth::refresh_actor_in(tx, actor)?;
            work(tx, &current)
        })
    }
    pub fn read<T>(&self, operation: impl FnOnce(&Connection) -> Result<T>) -> Result<T> {
        let connection = self.connection_for(true)?;
        connection.begin_read()?;
        match operation(&connection) {
            Ok(value) => {
                if let Err(cause) = crate::operation::check() {
                    connection.rollback()?;
                    return Err(cause);
                }
                connection.commit()?;
                Ok(value)
            }
            Err(cause) => {
                connection.rollback()?;
                Err(cause)
            }
        }
    }
    /// Refresh account status, organization and grants after acquiring the write
    /// transaction, so a queued request cannot write with a stale authorization.
    pub fn transaction_as<T>(
        &self,
        actor: &Actor,
        operation: impl FnOnce(&Connection, &Actor) -> Result<T>,
    ) -> Result<T> {
        self.transaction(|connection| {
            let current = super::auth::refresh_actor_in(connection, actor)?;
            operation(connection, &current)
        })
    }
    /// Revalidate generated operation permissions after the write coordinator is acquired.
    pub fn transaction_for<T>(
        &self,
        actor: &Actor,
        operation: crate::generated_api::Operation,
        query: &[(&str, String)],
        work: impl FnOnce(&Connection, &Actor) -> Result<T>,
    ) -> Result<T> {
        self.transaction_as(actor, |tx, current| {
            super::auth::authorize_operation(current, operation, query)?;
            work(tx, current)
        })
    }
    /// Queries use a read snapshot and the same current-account authorization boundary.
    pub fn read_for<T>(
        &self,
        actor: &Actor,
        operation: crate::generated_api::Operation,
        query: &[(&str, String)],
        work: impl FnOnce(&Connection, &Actor) -> Result<T>,
    ) -> Result<T> {
        self.read(|tx| {
            let current = super::auth::refresh_actor_in(tx, actor)?;
            super::auth::authorize_operation(&current, operation, query)?;
            work(tx, &current)
        })
    }
    #[cfg(feature = "postgres")]
    pub fn postgres_connection(&self) -> Result<&str> {
        self.postgres_connection
            .as_ref()
            .map(|value| value.as_str())
            .ok_or_else(|| unavailable("当前不是 PostgreSQL 数据库。"))
    }
    pub fn get(&self, kind: &str, id: i64) -> Result<Value> {
        self.read(|tx| get(tx, kind, id))
    }
    pub fn all(&self, kind: &str) -> Result<Vec<Value>> {
        self.read(|tx| all(tx, kind))
    }
    pub fn catalog(&self, kind: &str) -> Result<Vec<Value>> {
        self.read(|tx| matching(tx, kind, &[], &[]))
    }
    pub fn settings(&self, name: &str) -> Result<Option<Value>> {
        self.read(|tx| Ok(tx.settings(name)?))
    }
    pub fn close(&self) -> Result<()> {
        Ok(self.connection()?.checkpoint()?)
    }
    pub fn provider(&self) -> Result<&'static str> {
        Ok(self.connection_for(true)?.provider())
    }
}

pub(super) fn children(
    tx: &Connection,
    row: &Value,
    kind: &str,
    offset: i64,
    limit: i64,
) -> Result<(i64, Vec<Value>)> {
    Ok(tx.query_records(&export_doc_storage::RecordQuery {
        kind,
        company: row["companyScope"].as_str().unwrap_or(""),
        parent: row["id"].as_i64(),
        offset,
        limit,
        ..Default::default()
    })?)
}
pub fn get(connection: &Connection, kind: &str, id: i64) -> Result<Value> {
    connection
        .get(kind, id)?
        .ok_or_else(|| error(404, "记录不存在。"))
}
pub fn all(connection: &Connection, kind: &str) -> Result<Vec<Value>> {
    Ok(connection.all(kind)?)
}
/// Related sets share one snapshot and use bounded keyset pages without repeated counts.
pub fn matching(
    connection: &Connection,
    kind: &str,
    filters: &[(&str, String)],
    fields: &[(&str, &str)],
) -> Result<Vec<Value>> {
    let mut result = vec![];
    visit_matching(connection, kind, filters, fields, |row| {
        result.push(row);
        Ok(())
    })?;
    Ok(result)
}
/// Consume one bounded page at a time, within the caller's transaction snapshot.
pub fn visit_matching(
    connection: &Connection,
    kind: &str,
    filters: &[(&str, String)],
    fields: &[(&str, &str)],
    mut visit: impl FnMut(Value) -> Result<()>,
) -> Result<()> {
    let mut before_id = None;
    loop {
        crate::operation::check()?;
        let (cursor, rows) = connection.scan_generic(
            &export_doc_storage::GenericQuery {
                kind,
                scope: export_doc_storage::DataScope {
                    all: true,
                    ..Default::default()
                },
                filters,
                fields,
                limit: 200,
                ..Default::default()
            },
            before_id,
        )?;
        let complete = rows.len() < 200;
        for row in rows {
            crate::operation::check()?;
            visit(row)?;
        }
        if complete {
            return Ok(());
        }
        before_id = cursor;
    }
}

#[cfg(test)]
#[path = "store/tests/visiting.rs"]
mod visiting_tests;
pub fn normalize(text: &str) -> String {
    text.nfc().collect::<String>().trim().to_lowercase()
}
pub fn timestamp() -> String {
    Timestamp::now()
        .strftime("%Y-%m-%dT%H:%M:%S.%9fZ")
        .to_string()
}
pub fn check_version(previous: &Value, expected: i64) -> Result<()> {
    if expected <= 0 || previous["versionNumber"].as_i64() != Some(expected) {
        return Err(concurrency(
            "记录已被修改或缺少版本号。请重新读取后核对，当前草稿已保留。",
        ));
    }
    Ok(())
}
pub fn expected(body: &Value) -> i64 {
    body["expectedVersion"]
        .as_i64()
        .or_else(|| body["versionNumber"].as_i64())
        .or_else(|| {
            body["rowVersion"]
                .as_str()
                .and_then(|version| version.strip_prefix("native:")?.parse().ok())
        })
        .unwrap_or(0)
}

pub fn save(
    connection: &Connection,
    kind: &str,
    id: i64,
    body: Value,
    identity: Option<String>,
    actor: &Actor,
    action: &str,
) -> Result<Value> {
    save_in_scope(connection, kind, id, body, identity, actor, action, None)
}

/// A child record inherits the already-authorized parent's data scope. The
/// authenticated actor remains the audit author, including cross-company admins.
pub fn save_in_scope(
    connection: &Connection,
    kind: &str,
    id: i64,
    body: Value,
    identity: Option<String>,
    actor: &Actor,
    action: &str,
    scope: Option<&Value>,
) -> Result<Value> {
    let previous = if id > 0 {
        let mut previous = get(connection, kind, id)?;
        if kind == "people" {
            super::personnel_privacy::hydrate(connection, &mut previous)?;
        }
        Some(previous)
    } else {
        None
    };
    save_revision(
        connection,
        kind,
        id,
        body,
        identity,
        actor,
        action,
        scope,
        previous.as_ref(),
    )
}

/// Reuse an authorized snapshot from the same transaction. UPDATE still compares the version.
#[allow(clippy::too_many_arguments)]
pub(super) fn save_revision(
    connection: &Connection,
    kind: &str,
    id: i64,
    mut body: Value,
    identity: Option<String>,
    actor: &Actor,
    action: &str,
    scope: Option<&Value>,
    previous: Option<&Value>,
) -> Result<Value> {
    let now = timestamp();
    let command_receipt = body
        .as_object_mut()
        .and_then(|v| v.remove(super::command_receipts::FIELD));
    let version = if let Some(previous) = previous {
        check_version(previous, expected(&body))?;
        previous["versionNumber"].as_i64().unwrap_or(0) + 1
    } else {
        1
    };
    let identity = record_policy::prepare(
        kind,
        &mut body,
        identity,
        actor,
        action,
        record_policy::Revision {
            id,
            version,
            timestamp: &now,
            previous,
            inherited_scope: scope,
        },
    )?;
    let private_profile = if kind == "people" {
        Some(super::personnel_privacy::split(&mut body, previous)?)
    } else {
        None
    };
    let record = RecordWrite {
        kind,
        identity: identity.as_deref(),
        body: &body,
    };
    if matches!(kind, "customers" | "exporters")
        && let Some(key) = identity.as_deref()
        && let Some(other) = connection.find_identity(kind, key)?
        && other["id"] != id
    {
        let label = if kind == "customers" {
            "客户"
        } else {
            "出口商"
        };
        return Err(conflict(format!(
            "相同的{label}业务资料已存在，请选择已有档案，或核对地址、联系人等资料。"
        )));
    }
    let record_id = if id == 0 {
        connection.insert(&record)?
    } else {
        if !connection.update(id, version - 1, &record)? {
            return Err(concurrency("记录版本已变化，保存已取消。"));
        }
        id
    };
    if id == 0 {
        record_policy::identify_record(&mut body, kind, record_id);
        connection.set_body(record_id, &body)?;
    }
    if kind == "oa-submission" && id == 0 {
        connection.freeze_request_revision(record_id, &body)?;
    }
    super::workflow_tasks::persist(connection, kind, &body)?;
    if let Some(private_profile) = private_profile {
        connection.set_personnel_private_profile(record_id, &private_profile)?;
        super::personnel_privacy::restore(&mut body, private_profile)?;
    }
    connection.append_audit_details(
        &AuditWrite {
            kind,
            record_id,
            version,
            action,
            actor_id: actor.id,
            occurred_at: &now,
            note: "",
        },
        &super::audit_values::changes(previous, Some(&body)),
    )?;
    if let Some(receipt) = command_receipt {
        connection.put_command_receipt(&receipt, &body)?;
    }
    Ok(body)
}

pub fn page_only(items: Vec<Value>, query: &[(&str, String)]) -> Value {
    let (page, size, start) = page_parameters(query);
    let count = items.len();
    contracts::page(
        items.into_iter().skip(start as usize).take(size).collect(),
        count,
        page,
        size,
    )
}
pub fn page_parameters(query: &[(&str, String)]) -> (usize, usize, i64) {
    let query_value = |name: &str| crate::engine::request_values::find(query, name).unwrap_or("");
    let size = query_value("pageSize")
        .parse::<usize>()
        .unwrap_or(30)
        .clamp(1, 200);
    let page = query_value("pageNumber")
        .parse::<usize>()
        .unwrap_or(1)
        .max(1);
    let start = i64::try_from(page.saturating_sub(1).saturating_mul(size)).unwrap_or(i64::MAX);
    (page, size, start)
}
/// Persisted instants retain their offset and precision; corrupt data is unavailable.
pub(super) fn instant(value: &str) -> Result<jiff::Timestamp> {
    timestamp::parse(value).map_err(|_| unavailable("保存的时间缺少有效日期、时间或时区偏移。"))
}
