use super::*;
use crate::engine::error::conflict;
use export_doc_contracts::timestamp::format_utc;
const CACHE: &str = "recovery-repository-maintenance";
pub(super) const ROTATION: &str = "recovery-repository-password-change";
pub(in crate::engine) fn maintenance_status(
    service: &NativeService,
    actor: &Actor,
) -> Result<Value> {
    administrator(actor)?;
    let target = points::target_key(
        &service.paths,
        &load(&service.store)?,
        &settings::current(&service.store)?,
    )?;
    let mut status = scoped_status(service.store.settings(CACHE)?, &target);
    status["targetId"] = json!(target);
    Ok(status)
}
fn scoped_status(saved: Option<Value>, target: &str) -> Value {
    saved
        .filter(|value| value["targetId"] == target)
        .unwrap_or_else(|| json!({}))
}
pub(in crate::engine) fn maintain(
    service: &NativeService,
    actor: &Actor,
    body: &Value,
) -> Result<Value> {
    administrator(actor)?;
    let saved = load(&service.store)?;
    let target = points::target_key(&service.paths, &saved, &settings::current(&service.store)?)?;
    if body["targetId"] != target {
        return Err(conflict("备份目标已改变，请刷新仓库维护状态后重新操作。"));
    }
    let (store, paths, protector, owner, body) = (
        service.store.clone(),
        service.paths.clone(),
        service.protector.clone(),
        actor.id,
        body.clone(),
    );
    service.jobs.start_backup(
        actor, MAINTAIN_RECOVERY_REPOSITORY, "RecoveryRepositoryMaintenance", "维护恢复仓库",
        move |_| {
            let _lock = package::lock(&paths)?;
            let actor = auth::current_actor(&store, owner)?;
            administrator(&actor)?;
            let current = load(&store)?;
            if current.revision != saved.revision || points::target_key(&paths, &current, &settings::current(&store)?)? != target {
                return Err(conflict("等待任务期间备份配置已改变，请刷新后重新操作。"));
            }
            let password = protector.unprotect(PASSWORD, &saved.password).map_err(unavailable)?;
            let fenced = body["action"] == "RecoverLock" && body["oldInstanceIsolated"] == true;
            let repository = points::open_with_fence(&store, &paths, &protector, &saved, &password, false, fenced)?;
            let mut result = if body["action"] == "RotatePassword" {
                let protected = protector.protect(PASSWORD, body["newPassword"].as_str().unwrap_or("")).map_err(unavailable)?;
                store.transaction_as(&actor, |tx, _| {
                    if tx.settings(ROTATION)?.is_some_and(|value| value.is_object()) {
                        return Err(conflict("已有未完成的凭证更换，请重新启动完成同步后再操作。"));
                    }
                    tx.set_settings(ROTATION, 1, &json!({"repository":saved.repository,"targetId":target,"password":protected}))?;
                    Ok(())
                })?;
                repository.rotate_password(body["newPassword"].as_str().unwrap_or(""))?;
                crate::operation::finish_committed("仓库凭证已更换，新凭证保存在恢复记录中，请重新启动完成同步", || {
                    store.transaction(|tx| {
                        let mut current: SavedPlan = serde_json::from_value(tx.settings(PLAN)?.ok_or_else(|| invalid("灾备计划缺失。"))?)?;
                        if points::target_key(&paths, &current, &settings::current_in(tx)?)? != target {
                            return Err(conflict("计划目标已变化，请接回更换凭证时的仓库后重新启动。"));
                        }
                        current.password = protected;
                        current.revision += 1;
                        tx.set_settings(PLAN, current.revision, &serde_json::to_value(current)?)?;
                        tx.set_settings(ROTATION, 2, &Value::Null)?;
                        Ok(())
                    })
                })?;
                json!({"message":"恢复凭证已重新包裹并核验。请在 A 之外保存新凭证；已有便携文件仍使用导出时的凭证。"})
            } else {
                run_action(&repository, &body)?
            };
            crate::operation::finish_committed("仓库操作已完成，状态或审计记录保存失败时请重新读取仓库状态", || {
                store.transaction(|tx| {
                    let current: SavedPlan = tx.settings(PLAN)?.map(serde_json::from_value).transpose()?.unwrap_or_default();
                    if points::target_key(&paths, &current, &settings::current_in(tx)?)? == target {
                        let previous = scoped_status(tx.settings(CACHE)?, &target);
                        if result.get("verifiedAt").is_none() {
                            if let Some(at) = previous.get("verifiedAt") { result["verifiedAt"] = at.clone(); }
                        }
                        result["targetId"] = json!(target);
                        tx.set_settings(CACHE, 1, &result)?;
                    }
                    tx.append_audit_details(&AuditWrite {
                        kind: "recovery-repository", record_id: 0, version: saved.revision,
                        action: body["action"].as_str().unwrap_or(""), actor_id: actor.id,
                        occurred_at: &store::timestamp(), note: body["reason"].as_str().unwrap_or(""),
                    }, &json!({"repository":saved.repository,"targetId":target,"result":result}))?;
                    Ok(())
                })
            })?;
            Ok(tasks::TaskOutput {
                committed: true, detail: result["message"].as_str().unwrap_or("仓库维护已完成。").into(),
                file: None, destination: None, directory: None, managed_file: None, publication: None, archive: None,
            })
        },
    )
}
fn run_action(repository: &super::super::repository::Repository, body: &Value) -> Result<Value> {
    match body["action"].as_str().unwrap_or("") {
        "Preview" => {
            let mut preview = repository.preview_gc()?;
            preview["message"] =
                json!("预览有效期 15 分钟；新发现的无引用对象至少隔离 24 小时后才可删除。");
            Ok(preview)
        }
        "Collect" => {
            let result = repository.execute_gc(body["token"].as_str().unwrap_or(""))?;
            Ok(
                json!({"count":result["count"],"bytes":result["bytes"],"message":"仓库回收已完成；有效恢复点和暂停保留对象保持受保护。"}),
            )
        }
        "Hold" | "Release" => {
            repository.hold(
                body["pointId"].as_str().unwrap_or(""),
                body["reason"].as_str().unwrap_or(""),
                body["action"] == "Hold",
            )?;
            Ok(json!({"message":"恢复点暂停保留状态已更新。"}))
        }
        "RecoverLock" => {
            if body["oldInstanceIsolated"] != true {
                return Err(invalid("请先确认旧写者、恢复和导出实例均已停止并隔离。"));
            }
            repository.release_stale_protection()?;
            Ok(json!({"message":"已解除中断操作的保护；请重新完整预检。"}))
        }
        "Verify" => {
            let mut cursor = String::new();
            let mut count = 0;
            loop {
                let page = repository.list(&cursor, 100)?;
                if page.is_empty() {
                    break;
                }
                for point in page {
                    cursor = format!("point-{}.commit", point.id);
                    repository.verify(&point.id, &mut Verify)?;
                    count += 1;
                }
            }
            Ok(
                json!({"count":count,"verifiedAt":format_utc(Timestamp::now()),"message":"所有当前有效恢复点已完整核验。"}),
            )
        }
        _ => Err(invalid("恢复仓库维护操作无效。")),
    }
}
struct Verify;
impl super::super::repository::Visitor for Verify {
    fn begin(&mut self, _: &str, _: &str, _: u64, _: &str) -> Result<()> {
        Ok(())
    }
    fn data(&mut self, _: &[u8]) -> Result<()> {
        Ok(())
    }
    fn end(&mut self) -> Result<()> {
        Ok(())
    }
}
pub(super) fn recover_rotation(service: &NativeService) -> Result<()> {
    let Some(pending) = service.store.settings(ROTATION)?.filter(|v| v.is_object()) else {
        return Ok(());
    };
    let mut saved = load(&service.store)?;
    if pending["repository"] != saved.repository
        || pending["targetId"]
            != points::target_key(&service.paths, &saved, &settings::current(&service.store)?)?
    {
        return Err(invalid("未完成的凭证更换与当前仓库不符，请核对维护记录。"));
    }
    let _lock = package::lock(&service.paths)?;
    let protected = pending["password"]
        .as_str()
        .ok_or_else(|| invalid("凭证更换恢复记录损坏。"))?;
    let password = service
        .protector
        .unprotect(PASSWORD, protected)
        .map_err(unavailable)?;
    match points::open(
        &service.store,
        &service.paths,
        &service.protector,
        &saved,
        &password,
        false,
    ) {
        Ok(_) => {
            saved.password = protected.into();
            saved.revision += 1;
        }
        Err(_) => {
            let old = service
                .protector
                .unprotect(PASSWORD, &saved.password)
                .map_err(unavailable)?;
            points::open(
                &service.store,
                &service.paths,
                &service.protector,
                &saved,
                &old,
                false,
            )?;
        }
    }
    service.store.transaction(|tx| {
        tx.set_settings(PLAN, saved.revision, &serde_json::to_value(saved)?)?;
        tx.set_settings(ROTATION, 2, &Value::Null)?;
        Ok(())
    })
}
