use super::*;

#[test]
fn previews_are_bounded_single_use_and_release_payloads_transactionally() {
    let directory = crate::engine::test_support::ScratchDirectory::new();
    let path = directory.0.join("preview.db");
    let pool = export_doc_storage::pool::Pool::single(
        export_doc_storage::Connection::sqlite(&path).unwrap(),
    );
    let clock = BusinessClock::default();
    let tx = Connection::new(pool.acquire(|| false).unwrap(), &clock);
    let actor = Actor {
        company: "TEST".into(),
        department: "D".into(),
        admin: true,
        ..crate::engine::test_support::actor("test")
    };
    let rows = (0..405)
        .map(|index| json!({"name":"测试", "index":index}))
        .collect::<Vec<_>>();
    tx.begin().unwrap();
    let token = save(&tx, &actor, &clock, "suppliers", &rows).unwrap();
    tx.commit().unwrap();
    let mut wrong_actor = actor.clone();
    wrong_actor.id += 1;
    assert_eq!(
        page(&tx, &wrong_actor, &clock, "suppliers", &token, "", &[])
            .unwrap_err()
            .status,
        Some(404)
    );
    let mut wrong_company = actor.clone();
    wrong_company.company = "OTHER".into();
    assert_eq!(
        page(&tx, &wrong_company, &clock, "suppliers", &token, "", &[])
            .unwrap_err()
            .status,
        Some(404)
    );
    assert_eq!(
        page(
            &tx,
            &actor,
            &clock,
            "suppliers",
            &token,
            "",
            &[("pageSize", "50".into())]
        )
        .unwrap()["items"],
        json!(rows[..50].to_vec())
    );
    tx.begin().unwrap();
    assert_eq!(
        consume(&tx, &actor, &clock, "suppliers", &token).unwrap(),
        rows
    );
    assert_eq!(tx.import_preview_usage(actor.id).unwrap().bytes, 0);
    tx.rollback().unwrap();
    assert!(tx.import_preview_usage(actor.id).unwrap().bytes > 0);
    tx.begin().unwrap();
    consume(&tx, &actor, &clock, "suppliers", &token).unwrap();
    assert_eq!(
        consume(&tx, &actor, &clock, "suppliers", &token)
            .unwrap_err()
            .status,
        Some(409)
    );
    tx.commit().unwrap();
    tx.begin().unwrap();
    assert_eq!(
        save(&tx, &actor, &clock, "suppliers", &vec![json!({}); 5001])
            .unwrap_err()
            .status,
        Some(400)
    );
    let large = vec![json!({"value":"a".repeat(16*1024*1024)})];
    assert_eq!(
        save(&tx, &actor, &clock, "suppliers", &large)
            .unwrap_err()
            .status,
        Some(400)
    );
    for _ in 0..200 {
        save(&tx, &actor, &clock, "suppliers", &rows[..1]).unwrap();
    }
    assert_eq!(
        save(&tx, &actor, &clock, "suppliers", &rows)
            .unwrap_err()
            .status,
        Some(429)
    );
    tx.rollback().unwrap();
    drop(tx);
    drop(pool);
    std::fs::remove_file(path).unwrap();
}
