use super::*;
use export_doc_contracts::timestamp::format_utc;
use std::sync::{
    Arc,
    atomic::{AtomicBool, Ordering},
};

struct MaintenanceFault {
    inner: io::Directory,
    scope: crate::operation::OperationScope,
    fail_receipt: Arc<AtomicBool>,
    cancel_delete: bool,
}
impl io::ObjectStore for MaintenanceFault {
    fn read(&self, name: &str, limit: usize) -> Result<Option<Vec<u8>>> {
        self.inner.read(name, limit)
    }
    fn create(&self, name: &str, bytes: &[u8]) -> Result<bool> {
        if name.starts_with("gc-completed-") && self.fail_receipt.load(Ordering::Acquire) {
            return Err(unavailable("模拟回收回执写入失败。"));
        }
        let created = self.inner.create(name, bytes)?;
        if name.starts_with("credential-") {
            self.scope.cancel();
        }
        Ok(created)
    }
    fn delete(&self, name: &str) -> Result<()> {
        self.inner.delete(name)?;
        if self.cancel_delete && name.starts_with("blob-") {
            self.scope.cancel();
        }
        Ok(())
    }
    fn list(&self, prefix: &str, after: &str, limit: usize) -> Result<Vec<String>> {
        self.inner.list(prefix, after, limit)
    }
    fn check(&self) -> Result<()> {
        self.inner.check()
    }
}
#[test]
fn maintenance_preserves_deleted_progress_and_finishes_after_credential_commit() {
    for mode in ["cancel", "receipt", "rotation"] {
        let work = super::super::super::tests::Workspace::new();
        let root = work.0.join(mode);
        fs::create_dir(&root).unwrap();
        let scope = crate::operation::OperationScope::new(std::time::Duration::from_secs(60));
        let fail_receipt = Arc::new(AtomicBool::new(mode == "receipt"));
        let repo = Repository::open(
            Box::new(MaintenanceFault {
                inner: io::Directory::open(root.clone(), None).unwrap(),
                scope: scope.clone(),
                fail_receipt: fail_receipt.clone(),
                cancel_delete: mode == "cancel",
            }),
            &"1".repeat(32),
            "first-recovery-password",
            true,
        )
        .unwrap();
        if mode == "rotation" {
            scope
                .run(|| repo.rotate_password("second-recovery-password"))
                .unwrap();
            drop(repo);
            Repository::open(
                Box::new(io::Directory::open(root, None).unwrap()),
                &"1".repeat(32),
                "second-recovery-password",
                false,
            )
            .unwrap();
            continue;
        }
        for value in [b"first", b"other"] {
            let name = repo
                .blob_name(&crate::engine::team_backup::hex(&Sha256::digest(value)))
                .unwrap();
            repo.put(&name, value).unwrap();
            repo.put(&format!("mark-{name}"), &serde_json::to_vec(&serde_json::json!({"name":name,"markedAt":format_utc(jiff::Timestamp::now()-jiff::SignedDuration::from_hours(25))})).unwrap()).unwrap();
        }
        let preview = repo.preview_gc().unwrap();
        assert_eq!(preview["count"], 2);
        let token = preview["token"].as_str().unwrap();
        let failure = scope.run(|| repo.execute_gc(token)).unwrap_err();
        assert!(failure.partially_committed, "{failure:?}");
        assert!(failure.message.contains("已回收"));
        assert_eq!(
            repo.io.list("blob-", "", 10).unwrap().len(),
            if mode == "cancel" { 1 } else { 0 }
        );
        fail_receipt.store(false, Ordering::Release);
        let receipt = repo.execute_gc(token).unwrap();
        assert_eq!(receipt["count"], 2);
        assert_eq!(repo.execute_gc(token).unwrap(), receipt);
    }
}
