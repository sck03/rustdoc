use super::*;
use std::time::Duration;

#[test]
fn catalog_reads_are_bounded_and_propagate_cancellation() {
    use std::sync::{
        Arc,
        atomic::{AtomicUsize, Ordering},
    };
    struct Delayed {
        inner: io::Directory,
        active: Arc<AtomicUsize>,
        peak: Arc<AtomicUsize>,
        reads: Arc<AtomicUsize>,
    }
    impl io::ObjectStore for Delayed {
        fn read(&self, name: &str, limit: usize) -> Result<Option<Vec<u8>>> {
            if name.starts_with("point-") {
                let current = self.active.fetch_add(1, Ordering::SeqCst) + 1;
                self.peak.fetch_max(current, Ordering::SeqCst);
                self.reads.fetch_add(1, Ordering::SeqCst);
                std::thread::sleep(Duration::from_millis(10));
                let result = self.inner.read(name, limit);
                self.active.fetch_sub(1, Ordering::SeqCst);
                result
            } else {
                self.inner.read(name, limit)
            }
        }
        fn create(&self, name: &str, bytes: &[u8]) -> Result<bool> {
            self.inner.create(name, bytes)
        }
        fn delete(&self, name: &str) -> Result<()> {
            self.inner.delete(name)
        }
        fn list(&self, prefix: &str, after: &str, limit: usize) -> Result<Vec<String>> {
            self.inner.list(prefix, after, limit)
        }
        fn check(&self) -> Result<()> {
            self.inner.check()
        }
    }
    let work = super::super::super::tests::Workspace::new();
    let root = work.0.join("parallel-catalog");
    fs::create_dir(&root).unwrap();
    let active = Arc::new(AtomicUsize::new(0));
    let peak = Arc::new(AtomicUsize::new(0));
    let reads = Arc::new(AtomicUsize::new(0));
    let repo = Repository::open(
        Box::new(Delayed {
            inner: io::Directory::open(root, None).unwrap(),
            active: active.clone(),
            peak: peak.clone(),
            reads: reads.clone(),
        }),
        &"1".repeat(32),
        "independent-recovery-password",
        true,
    )
    .unwrap();
    for n in 1..=40 {
        repo.writer(&format!("{n:032x}"), "SQLite", serde_json::json!({}))
            .unwrap()
            .finish()
            .unwrap();
    }
    reads.store(0, Ordering::SeqCst);
    peak.store(0, Ordering::SeqCst);
    let catalog = Catalog::default();
    let started = std::time::Instant::now();
    let page = catalog.page(&repo, 1, 1, 20).unwrap();
    eprintln!(
        "40 commits with 10ms read latency: {:?}, {} concurrent reads",
        started.elapsed(),
        peak.load(Ordering::SeqCst)
    );
    assert_eq!(page["totalCount"], 40);
    assert!((2..=4).contains(&peak.load(Ordering::SeqCst)));
    assert_eq!(active.load(Ordering::SeqCst), 0);
    assert_eq!(reads.load(Ordering::SeqCst), 40);
    catalog.page(&repo, 1, 2, 20).unwrap();
    assert_eq!(
        reads.load(Ordering::SeqCst),
        40,
        "warm page reuses authenticated summaries"
    );
    let scope = crate::operation::OperationScope::new(Duration::from_secs(10));
    std::thread::scope(|threads| {
        let task = threads.spawn(|| scope.run(|| catalog.page(&repo, 2, 1, 20)));
        let deadline = std::time::Instant::now() + Duration::from_secs(5);
        while active.load(Ordering::SeqCst) == 0 {
            assert!(std::time::Instant::now() < deadline);
            std::thread::yield_now();
        }
        scope.cancel();
        assert!(task.join().unwrap().is_err());
    });
    assert_eq!(
        active.load(Ordering::SeqCst),
        0,
        "no worker outlives repository protection"
    );
}

#[test]
fn corrupt_point_isolated_in_display_but_blocks_destructive_scans() {
    let work = super::super::super::tests::Workspace::new();
    let root = work.0.join("corrupt-catalog");
    fs::create_dir(&root).unwrap();
    let repo = Repository::open(
        Box::new(io::Directory::open(root.clone(), None).unwrap()),
        &"1".repeat(32),
        "independent-recovery-password",
        true,
    )
    .unwrap();
    for n in 1..=3 {
        repo.writer(&format!("{n:032x}"), "SQLite", serde_json::json!({}))
            .unwrap()
            .finish()
            .unwrap();
    }
    fs::write(root.join(format!("point-{:032x}.commit", 2)), b"broken").unwrap();
    let page = repo.page("", 2).unwrap();
    assert!(page.items[0].available);
    assert!(!page.items[1].available);
    assert!(!page.items[1].integrity_message.is_empty());
    assert!(repo.page(&page.next_cursor, 2).unwrap().items[0].available);
    let page = Catalog::default().page(&repo, 1, 1, 20).unwrap();
    assert_eq!(page["totalCount"], 3);
    assert_eq!(
        page["items"]
            .as_array()
            .unwrap()
            .iter()
            .filter(|v| v["available"] == true)
            .count(),
        2
    );
    assert!(repo.list("", 100).is_err());
    assert!(repo.preview_gc().is_err());
    assert!(repo.retain(1, 0).is_err());
}

#[test]
fn point_pages_do_not_offer_an_empty_page_at_exact_boundaries() {
    let work = super::super::super::tests::Workspace::new();
    let root = work.0.join("pages");
    fs::create_dir(&root).unwrap();
    let repo = Repository::open(
        Box::new(io::Directory::open(root, None).unwrap()),
        "11111111111111111111111111111111",
        "independent-recovery-password",
        true,
    )
    .unwrap();
    for n in 1..=3 {
        repo.writer(&format!("{n:032x}"), "SQLite", serde_json::json!({}))
            .unwrap()
            .finish()
            .unwrap();
    }
    let exact = repo.page("", 3).unwrap();
    assert_eq!(exact.items.len(), 3);
    assert!(exact.next_cursor.is_empty());
    let first = repo.page("", 2).unwrap();
    assert!(!first.next_cursor.is_empty());
    let last = repo.page(&first.next_cursor, 2).unwrap();
    assert_eq!(last.items.len(), 1);
    assert!(last.next_cursor.is_empty());
    assert_eq!(repo.page("", 2).unwrap().items[0].id, first.items[0].id);
}
#[test]
fn catalog_orders_instants_and_reuses_bounded_summaries_until_roots_change() {
    use std::sync::{
        Arc,
        atomic::{AtomicUsize, Ordering},
    };
    let work = super::super::super::tests::Workspace::new();
    let root = work.0.join("catalog-repository");
    fs::create_dir(&root).unwrap();
    let reads = Arc::new(AtomicUsize::new(0));
    let repo = Repository::open(
        Box::new(CountReads {
            inner: io::Directory::open(root.clone(), None).unwrap(),
            blobs: reads.clone(),
            prefix: "point-",
        }),
        "11111111111111111111111111111111",
        "independent-recovery-password",
        true,
    )
    .unwrap();
    let older = "ffffffffffffffffffffffffffffffff";
    let newer = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    for (id, at) in [
        (older, "2026-11-28T01:00:00+08:00"),
        (newer, "2026-11-27T20:00:00Z"),
    ] {
        let mut commit = repo
            .writer(id, "SQLite", serde_json::json!({}))
            .unwrap()
            .finish()
            .unwrap();
        commit.created_at = at.into();
        let name = format!("point-{id}.commit");
        fs::write(
            root.join(&name),
            repo.encrypted(&name, &serde_json::to_vec(&commit).unwrap())
                .unwrap(),
        )
        .unwrap();
    }
    reads.store(0, Ordering::Relaxed);
    let catalog = Catalog::default();
    assert_eq!(
        catalog.page(&repo, 1, 1, 1).unwrap()["items"][0]["id"],
        newer
    );
    assert_eq!(
        catalog.page(&repo, 1, 2, 1).unwrap()["items"][0]["id"],
        older
    );
    assert_eq!(
        reads.load(Ordering::Relaxed),
        2,
        "unchanged pagination must reuse authenticated summaries"
    );
    repo.io.delete(&format!("point-{newer}.commit")).unwrap();
    let page = catalog.page(&repo, 1, usize::MAX, 1).unwrap();
    assert_eq!(page["totalCount"], 1);
    assert_eq!(page["page"], 1);
    assert_eq!(page["items"][0]["id"], older);
    assert_eq!(
        reads.load(Ordering::Relaxed),
        2,
        "removing a point must reuse remaining immutable summaries"
    );
    catalog.page(&repo, 2, 1, 1).unwrap();
    assert_eq!(
        reads.load(Ordering::Relaxed),
        3,
        "configuration changes refresh the catalog"
    );
}
