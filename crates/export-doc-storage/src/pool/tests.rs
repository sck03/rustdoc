use super::*;
use serde_json::json;
use std::sync::atomic::AtomicBool;

#[test]
fn sqlite_readers_keep_committed_snapshots_during_writes_and_share_failure() {
    let root = crate::test_workspace::create("pool-readers");
    let pool = Pool::sqlite(&root.join("pool.db"), 2).unwrap();
    let writer = pool.acquire(|| false).unwrap();
    writer.begin().unwrap();
    let id = writer
        .insert(&crate::RecordWrite::unkeyed(
            "snapshot-test",
            &json!({"versionNumber":1,"ownerUserId":0,"companyScope":"POOL","departmentId":"TEST"}),
        ))
        .unwrap();
    let first = pool.acquire_read(|| false).unwrap();
    first.begin_read().unwrap();
    assert!(first.get("snapshot-test", id).unwrap().is_none());
    assert_eq!(first.adapter.query_json(
        "SELECT json_object('date',record_date('2026-12-31'),'time',job_time('2026-12-31T00:00:00Z'))", &[],
    ).unwrap()["date"], "2026-12-31");
    writer.commit().unwrap();
    let second = pool.acquire_read(|| false).unwrap();
    assert!(second.get("snapshot-test", id).unwrap().is_some());
    assert!(
        first.get("snapshot-test", id).unwrap().is_none(),
        "a read keeps its WAL snapshot"
    );
    assert!(
        second.set_settings("read-only", 1, &json!({})).is_err(),
        "reader is enforced read-only by SQLite"
    );
    assert!(
        pool.health().is_ok(),
        "a rejected read-only write does not indicate storage failure"
    );
    assert_eq!(
        pool.acquire_read(|| true).err().unwrap().kind,
        ErrorKind::Timeout
    );
    first.commit().unwrap();
    drop(first);
    writer.failed.store(true, Release);
    assert!(
        second.get("snapshot-test", id).is_err(),
        "leased readers share the failure boundary"
    );
    drop(second);
    drop(writer);
    assert!(
        pool.acquire_read(|| false).is_err(),
        "writer failure stops readers too"
    );
    assert!(pool.health().is_err());
    drop(pool);
    crate::test_workspace::remove(&root).unwrap();
}

#[test]
fn sqlite_storage_fault_stops_leased_writer_before_commit_and_cleanup_ignores_cancellation() {
    let root = crate::test_workspace::create("pool-shared-fault");
    let path = root.join("pool.db");
    let pool = Pool::sqlite(&path, 2).unwrap();
    let writer = pool.acquire(|| false).unwrap();
    writer.begin().unwrap();
    let id = writer
        .insert(&crate::RecordWrite::unkeyed(
            "fault-test",
            &json!({"versionNumber":1,"ownerUserId":0,"companyScope":"POOL","departmentId":"TEST"}),
        ))
        .unwrap();
    let reader = pool.acquire_read(|| false).unwrap();
    reader.begin_read().unwrap();
    let failure = reader
        .observed(|_| {
            Err::<(), _>(
                rusqlite::Error::SqliteFailure(
                    rusqlite::ffi::Error::new(rusqlite::ffi::SQLITE_IOERR),
                    None,
                )
                .into(),
            )
        })
        .unwrap_err();
    assert_eq!(failure.kind, ErrorKind::Unavailable);
    assert!(
        pool.health().is_err(),
        "fault is visible before either lease is returned"
    );
    assert!(
        writer.commit().is_err(),
        "an existing writer must not commit after a reader fault"
    );
    crate::operation::run(Arc::new(AtomicBool::new(true)), Instant::now(), || {
        drop((writer, reader));
    });
    assert_eq!(pool.snapshot()["leased"], 0);
    assert!(pool.acquire(|| false).is_err());
    assert!(pool.acquire_read(|| false).is_err());
    drop(pool);
    assert!(
        Connection::sqlite_read_only(&path)
            .unwrap()
            .get("fault-test", id)
            .unwrap()
            .is_none()
    );
    crate::test_workspace::remove(&root).unwrap();
}

#[test]
fn bounded_wait_cancellation_and_abandoned_transactions_are_observable() {
    let root = crate::test_workspace::create("pool-tests");
    let pool = Arc::new(Pool::new(
        vec![Connection::sqlite(&root.join("pool.db")).unwrap()],
        PoolOptions {
            size: 1,
            acquire_timeout: Duration::from_millis(100),
        },
    ));
    let held = pool.acquire(|| false).unwrap();
    assert!(
        pool.health().is_ok(),
        "saturation must not invalidate readiness"
    );
    let waiting = pool.clone();
    let failed = std::thread::spawn(move || waiting.acquire(|| false).err().unwrap().kind)
        .join()
        .unwrap();
    assert_eq!(failed, ErrorKind::Busy);
    assert_eq!(pool.snapshot()["acquireTimeouts"], 1);
    let canceled = AtomicBool::new(true);
    assert_eq!(
        pool.acquire(|| canceled.load(Relaxed)).err().unwrap().kind,
        ErrorKind::Timeout
    );
    drop(held);
    let id = {
        let lease = pool.acquire(|| false).unwrap();
        lease.begin().unwrap();
        lease.insert(&crate::RecordWrite {kind:"pool-contract",identity:None,body:&json!({"versionNumber":1,"ownerUserId":1,"companyScope":"A","departmentId":"D"})}).unwrap()
    };
    assert!(
        pool.acquire(|| false)
            .unwrap()
            .get("pool-contract", id)
            .unwrap()
            .is_none()
    );
    let snapshot = pool.snapshot();
    assert_eq!(snapshot["leased"], 0);
    assert_eq!(snapshot["failed"], false);
    assert!(snapshot["wait"]["failures"].as_u64().unwrap() >= 2);
    assert!(
        snapshot["wait"]["buckets"]
            .as_array()
            .unwrap()
            .last()
            .unwrap()["upperBoundMicroseconds"]
            .is_null()
    );
    drop(pool);
    crate::test_workspace::remove(&root).unwrap();
}
