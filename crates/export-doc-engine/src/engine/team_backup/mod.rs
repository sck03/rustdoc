//! 团队备份与灾备（Batch C）：PostgreSQL 物理备份／还原计划／受控下载票据、
//! WebDAV 完整加密副本、持卡机灾备包、服务器迁移包与共享库归属改派。
//!
//! PostgreSQL 物理备份与服务器迁移只在 `postgres` feature 下通过受控子进程调用
//! pg_dump／pg_restore／psql；未启用该 feature 的 SQLite 桌面构建访问这些操作时
//! 返回明确的 501。完整灾备与异机副本共用计划及受管配置；所有本地写入均落在受管数据根内。
use super::{
    NativeService, auth,
    error::{self, Result, error, invalid, unavailable, unsupported},
    settings,
    store::{self, Actor, Store},
    tasks,
};
use crate::{
    contracts,
    generated_api::*,
    paths::{RuntimePaths, ensure_safe_absolute, nonce},
};
use export_doc_storage::AuditWrite;
use pbkdf2::pbkdf2_hmac_array;
use serde_json::{Value, json};
#[cfg(test)]
use sha2::Digest;
use sha2::Sha256;
use std::{
    path::{Path, PathBuf},
    time::Duration,
};
use subtle::ConstantTimeEq;

pub mod cloud;
pub mod disaster;
pub mod migration;
pub mod ownership;
pub(in crate::engine) mod package;
mod portable;
mod portable_exports;
pub mod postgres;
mod restore_files;
#[cfg(feature = "s3-backup")]
use super::s3_transport as s3;
mod capture;
pub mod maintenance;
mod maintenance_artifacts;
mod maintenance_state;
pub(in crate::engine) mod repository;
pub(in crate::engine) mod scheduled;
mod scratch;
mod sealed;
pub mod snapshot;
mod tickets;
mod transfer;
pub(super) use tickets::Tickets;
pub use transfer::UploadAuthorization;
#[cfg(test)]
mod tests;

fn administrator(actor: &Actor) -> Result<()> {
    if !actor.admin {
        return Err(error(403, "只有系统管理员可以管理完整灾备。"));
    }
    auth::authorize(actor, "system.backup", "manage")?;
    auth::authorize(actor, "system.disaster-recovery", "manage")
}

pub const OPERATIONS: &[Operation] = &[
    GET_BACKUP_PLAN,
    MAINTAIN_RECOVERY_REPOSITORY,
    GET_RECOVERY_REPOSITORY_MAINTENANCE,
    LIST_RECOVERY_ARCHIVES,
    LIST_PORTABLE_RECOVERY_EXPORTS,
    CLEANUP_PORTABLE_RECOVERY_EXPORTS,
    SAVE_BACKUP_PLAN,
    RUN_BACKUP_PLAN,
    TEST_BACKUP_REPLICA,
    START_RECOVERY_ARCHIVE_SAVE_TO_PATH_JOB,
    STAGE_RECOVERY_ARCHIVE_RESTORE,
    CREATE_POSTGRE_SQL_PHYSICAL_BACKUP,
    CREATE_POSTGRE_SQL_PHYSICAL_BACKUP_DOWNLOAD_TICKET,
    DOWNLOAD_POSTGRE_SQL_PHYSICAL_BACKUP_WITH_TICKET,
    UPLOAD_AND_RESTORE_POSTGRE_SQL_PHYSICAL_BACKUP,
    RESTORE_POSTGRE_SQL_PHYSICAL_BACKUP,
    CREATE_POSTGRE_SQL_RESTORE_PLAN,
    LIST_POSTGRE_SQL_PHYSICAL_BACKUPS,
    GET_DISASTER_RECOVERY_STATUS,
    CREATE_DISASTER_RECOVERY_PACKAGE,
    RESTORE_DISASTER_RECOVERY_PACKAGE,
    GET_SERVER_MIGRATION_STATUS,
    CREATE_SERVER_MIGRATION_PACKAGE,
    STAGE_SERVER_MIGRATION_RESTORE,
    AUTHORIZE_SERVER_MIGRATION_OPERATION,
    GET_SHARED_DATABASE_OWNERSHIP_SUMMARY,
    TRANSFER_SHARED_DATABASE_OWNERSHIP,
];
/// 灾备包只能由受信任的桌面版创建和恢复；浏览器版请使用服务器迁移包。
pub const LOCAL: &[Operation] = &[
    CREATE_DISASTER_RECOVERY_PACKAGE,
    RESTORE_DISASTER_RECOVERY_PACKAGE,
];
/// 上传型操作：上传并恢复 PostgreSQL 物理备份、暂存服务器迁移包。
pub const UPLOADS: &[Operation] = &[
    UPLOAD_AND_RESTORE_POSTGRE_SQL_PHYSICAL_BACKUP,
    STAGE_SERVER_MIGRATION_RESTORE,
];

const CONFIRM_RESTORE_DATABASE: &str = "RESTORE DATABASE";
const CONFIRMATION_HEADER: &str = "X-ExportDocManager-Restore-Confirmation";
const TICKET_HEADER: &str = "X-ExportDocManager-Sensitive-Operation-Ticket";
const MIGRATION_PASSWORD_HEADER: &str = "X-ExportDocManager-Migration-Password";
pub(super) const ACTION_RESTORE_DATABASE: &str = "restore-database";
pub(super) const ACTION_RESTORE_SERVER: &str = "restore-server";
const MAX_PASSWORD_CHARS: usize = 1024;
const MIN_PACKAGE_PASSWORD_CHARS: usize = 8;
pub(super) const PG_STORAGE_POLICY: &str = "PostgreSQL 快照保存在 Backups/PostgreSQL/，须连同对应 .objects.jsonl 清单和 Objects/ 文件库保留；单独 .dump 不含附件原件且不加密。异机恢复请使用完整加密迁移包。工具使用受管 Tools/PostgreSQL/bin。";
pub(super) const PLAN_STORAGE_POLICY: &str = "PostgreSQL 还原计划写入运行数据根 Backups/PostgreSQL/RestorePlans/，仅供管理员复核后离线执行。日常恢复请使用界面暂存与 --restore-pending 维护流程，它同时校验数据库版本、实例锁和权限；生成脚本本身不会恢复数据。";
pub(super) const MIGRATION_STORAGE_POLICY: &str = "服务器迁移包保存在 Backups/ServerMigration/，包含数据库、永久文件对象、主密钥和用户模板，整体密码加密。暂存后停止应用并运行 --restore-pending，核验成功后再启动；普通重启不会自动恢复。";
pub(super) const DISASTER_STORAGE_POLICY: &str = "灾备包保存在 DisasterRecovery/，包含 SQLite 快照、永久文件对象、主密钥和用户模板，使用密码派生的 AES-256-GCM 密封；包与密码分开保管，并至少复制一份到脱机介质。";
pub(super) const OWNERSHIP_STORAGE_POLICY: &str = "共享库归属改派只更新发票、付款报销、客户、出口商、收款人、CRM、供应商、商机、邮件/报表模板和装柜方案的 ownerUserId、departmentId、companyScope 归属字段；关联子记录继续随所属业务聚合访问，不移动附件、不生成导出目录、不读取用户显式导出文件。";

// --- 受管目录与路径辅助。所有写入必须落在受管根目录内。 ---

pub(super) fn backup_root(paths: &RuntimePaths) -> Result<PathBuf> {
    directory(paths.data_root.join("Backups"))
}
pub(super) fn postgres_root(paths: &RuntimePaths) -> Result<PathBuf> {
    directory(backup_root(paths)?.join("PostgreSQL"))
}
pub(super) fn restore_plan_root(paths: &RuntimePaths) -> Result<PathBuf> {
    directory(postgres_root(paths)?.join("RestorePlans"))
}
pub(super) fn migration_root(paths: &RuntimePaths) -> Result<PathBuf> {
    directory(backup_root(paths)?.join("ServerMigration"))
}
pub(super) fn disaster_root(paths: &RuntimePaths) -> Result<PathBuf> {
    directory(paths.data_root.join("DisasterRecovery"))
}
fn directory(path: PathBuf) -> Result<PathBuf> {
    ensure_safe_absolute(&path).map_err(invalid)?;
    crate::secrets::private_directory(&path).map_err(unavailable)?;
    ensure_safe_absolute(&path).map_err(invalid)?;
    Ok(path)
}
/// 将一个已校验的文件名拼接到受管目录，拒绝路径穿越、符号链接与非法文件名。
pub(super) fn managed_file(root: &Path, file_name: &str, extension: &str) -> Result<PathBuf> {
    if !crate::paths::valid_file_name(file_name)
        || Path::new(file_name)
            .extension()
            .is_none_or(|value| !value.eq_ignore_ascii_case(extension))
    {
        return Err(invalid("只能选择当前备份列表中的文件名，不能传入路径。"));
    }
    let path = root.join(file_name);
    ensure_safe_absolute(&path).map_err(invalid)?;
    if path.is_symlink() {
        return Err(invalid("拒绝通过符号链接访问备份文件。"));
    }
    Ok(path)
}
/// 读取请求体中的文本字段（去首尾空白）。
pub(super) fn records_text(body: &Value, key: &str) -> String {
    super::records::text(body, key)
}

/// 取回声明在契约中的请求头参数（服务器已把 in: header 参数放进 parameters）。
pub(super) fn header<'a>(parameters: &'a [(&str, String)], name: &str) -> &'a str {
    crate::engine::request_values::find(parameters, name)
        .unwrap_or("")
        .trim()
}
pub(super) fn confirmation(parameters: &[(&str, String)], expected: &str) -> Result<()> {
    if header(parameters, CONFIRMATION_HEADER) != expected {
        return Err(invalid(format!("恢复前需要输入确认文本 {expected}。")));
    }
    Ok(())
}
/// 重新认证当前管理员。密码使用与登录相同的 PBKDF2-HMAC-SHA256 哈希验证。
pub(super) fn verify_admin_password(store: &Store, actor: &Actor, password: &str) -> Result<()> {
    if !actor.admin {
        return Err(error(403, "只有管理员可以执行敏感操作。"));
    }
    if password.is_empty() || password.chars().count() > MAX_PASSWORD_CHARS {
        return Err(invalid("管理员密码无效。"));
    }
    let credential = store
        .connection()?
        .credential(actor.id)?
        .ok_or_else(|| error(401, "管理员凭证缺失，不能执行敏感操作。"))?;
    let computed = pbkdf2_hmac_array::<Sha256, 32>(
        password.as_bytes(),
        &credential.salt,
        credential.iterations,
    );
    if credential.hash.len() != computed.len() || computed.ct_eq(&credential.hash).unwrap_u8() != 1
    {
        return Err(error(401, "管理员密码不正确。"));
    }
    Ok(())
}
pub(super) fn validate_package_password(password: &str) -> Result<()> {
    let length = password.chars().count();
    if !(MIN_PACKAGE_PASSWORD_CHARS..=MAX_PASSWORD_CHARS).contains(&length) {
        return Err(invalid(format!(
            "恢复包密码须为 {MIN_PACKAGE_PASSWORD_CHARS}–{MAX_PASSWORD_CHARS} 个字符。"
        )));
    }
    Ok(())
}
pub(super) fn audit(store: &Store, actor: &Actor, action: &str, note: &str) -> Result<()> {
    store.transaction(|connection| audit_in(connection, actor, action, note))
}
fn audit_in(
    connection: &super::store::Connection,
    actor: &Actor,
    action: &str,
    note: &str,
) -> Result<()> {
    connection.append_audit_details(
        &AuditWrite {
            kind: "team-backup",
            record_id: 0,
            version: 1,
            action,
            actor_id: actor.id,
            occurred_at: &super::store::timestamp(),
            note,
        },
        &json!({}),
    )?;
    Ok(())
}
#[cfg(test)]
pub(super) fn sha256_hex(bytes: &[u8]) -> String {
    let mut digest = Sha256::new();
    digest.update(bytes);
    hex(&digest.finalize())
}
pub(super) use crate::paths::hex;
pub fn handle(
    service: &NativeService,
    actor: &Actor,
    operation: Operation,
    parameters: &[(&str, String)],
    query: &[(&str, String)],
    body: &Value,
) -> Result<Value> {
    match operation {
        GET_BACKUP_PLAN => scheduled::status(service, actor),
        MAINTAIN_RECOVERY_REPOSITORY => scheduled::maintain(service, actor, body),
        GET_RECOVERY_REPOSITORY_MAINTENANCE => scheduled::maintenance_status(service, actor),
        LIST_RECOVERY_ARCHIVES => scheduled::archives(service, actor, query),
        LIST_PORTABLE_RECOVERY_EXPORTS => portable_exports::list(service, actor, query),
        CLEANUP_PORTABLE_RECOVERY_EXPORTS => portable_exports::cleanup(service, actor, body),
        SAVE_BACKUP_PLAN => scheduled::save(service, actor, body),
        RUN_BACKUP_PLAN => scheduled::run_now(service, actor),
        TEST_BACKUP_REPLICA => scheduled::test_replica(service, actor),
        START_RECOVERY_ARCHIVE_SAVE_TO_PATH_JOB => {
            scheduled::save_to_path(service, actor, header(parameters, "id"), body)
        }
        STAGE_RECOVERY_ARCHIVE_RESTORE => {
            scheduled::stage_restore(service, actor, header(parameters, "id"), body)
        }
        GET_DISASTER_RECOVERY_STATUS => disaster::status(service, actor),
        CREATE_DISASTER_RECOVERY_PACKAGE => disaster::create_package(service, actor, body),
        RESTORE_DISASTER_RECOVERY_PACKAGE => disaster::restore_package(service, actor, body),
        GET_SHARED_DATABASE_OWNERSHIP_SUMMARY => ownership::summary(service, actor),
        TRANSFER_SHARED_DATABASE_OWNERSHIP => ownership::transfer(service, actor, body),
        LIST_POSTGRE_SQL_PHYSICAL_BACKUPS => postgres::list(service, actor),
        CREATE_POSTGRE_SQL_PHYSICAL_BACKUP => postgres::create_backup(service, actor),
        CREATE_POSTGRE_SQL_RESTORE_PLAN => postgres::create_restore_plan(service, actor, body),
        CREATE_POSTGRE_SQL_PHYSICAL_BACKUP_DOWNLOAD_TICKET => {
            postgres::create_download_ticket(service, actor, query)
        }
        RESTORE_POSTGRE_SQL_PHYSICAL_BACKUP => postgres::restore(service, actor, parameters, body),
        GET_SERVER_MIGRATION_STATUS => migration::status(service, actor),
        CREATE_SERVER_MIGRATION_PACKAGE => migration::create_package(service, actor, body),
        STAGE_SERVER_MIGRATION_RESTORE => migration::stage_restore(service, actor, parameters),
        AUTHORIZE_SERVER_MIGRATION_OPERATION => migration::authorize(service, actor, body),
        _ => Err(unsupported(format!(
            "此项原生操作尚未接入：{}。",
            operation.id
        ))),
    }
}

/// 上传型操作：上传并恢复 PostgreSQL 物理备份、暂存服务器迁移包。
pub fn upload(
    service: &NativeService,
    actor: &Actor,
    operation: Operation,
    parameters: &[(&str, String)],
    _metadata: &Value,
    file_name: &str,
    content: &[u8],
) -> Result<Value> {
    let authorization = transfer::begin(service, actor, operation, parameters, file_name)?;
    transfer::finish(service, actor, authorization, content)
}
