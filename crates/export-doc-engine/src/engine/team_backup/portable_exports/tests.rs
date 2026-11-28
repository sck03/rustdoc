use super::*;
use crate::engine::team_backup::tests::{Workspace, admin, open_service};

#[test]
fn explicit_cleanup_checks_revision_and_preserves_unselected_backups() {
    let workspace = Workspace::new();
    let service = open_service(&workspace);
    let root = service.paths.data_root.join("Backups/PortableRecovery");
    let folder = root.join(format!("export-{}", "a".repeat(32)));
    fs::create_dir_all(&folder).unwrap();
    let first = root.join(format!("edm-{}.edmpoint", "b".repeat(32)));
    let second = folder.join(format!("{}.edmpoint", "c".repeat(32)));
    let unrelated = root.join("manual-backup.edmpoint");
    fs::write(&first, b"first").unwrap();
    fs::write(&second, b"second").unwrap();
    fs::write(&unrelated, b"preserve").unwrap();
    let rows = list(&service, &admin(), &[]).unwrap();
    assert_eq!(rows["totalCount"], 2);
    assert_eq!(rows["totalBytes"], 11);
    let row = rows["items"]
        .as_array()
        .unwrap()
        .iter()
        .find(|r| r["id"].as_str().unwrap().starts_with("edm-"))
        .unwrap();
    assert!(
        cleanup(
            &service,
            &admin(),
            &json!({"entries":[{"id":row["id"],"revision":"stale"}]})
        )
        .is_err()
    );
    assert!(first.exists());
    let result = cleanup(
        &service,
        &admin(),
        &json!({"entries":[{"id":row["id"],"revision":row["revision"]}]}),
    )
    .unwrap();
    assert_eq!(result["bytes"], 5);
    assert!(!first.exists());
    assert!(second.exists());
    assert!(unrelated.exists());
    assert!(
        cleanup(
            &service,
            &admin(),
            &json!({"entries":[{"id":"../../outside.edmpoint","revision":"bad"}]})
        )
        .is_err()
    );
    let page = list(&service, &admin(), &[("page", "99".into())]).unwrap();
    assert_eq!(page["page"], 1);
    let row = &page["items"][0];
    cleanup(
        &service,
        &admin(),
        &json!({"entries":[{"id":row["id"],"revision":row["revision"]}]}),
    )
    .unwrap();
    assert!(!folder.exists());
    assert!(unrelated.exists());
}
