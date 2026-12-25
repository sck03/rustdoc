use export_doc_storage::{Connection, DeskQuery, DeskView, RecordWrite};
use serde_json::json;
#[path = "support/workspace.rs"]
mod workspace;
#[test]
#[ignore = "explicit 1000/10000/50000-row measurement"]
fn personal_page_measurement() {
    for rows in [1000, 10000, 50000] {
        let root = workspace::create("personal-page-measurement");
        let c = Connection::sqlite(&root.join("store.db")).unwrap();
        c.begin().unwrap();
        for i in 0..rows {
            let body = json!({"ownerUserId":if i%2==0{701}else{702},"versionNumber":1,"itemType":"task","title":format!("任务{i}"),"search":"出口资料","state":"open","dueOn":"2026-12-24","lastDay":"2026-12-24","priority":i%4,"pinned":false});
            c.insert(&RecordWrite::unkeyed("personal", &body)).unwrap();
        }
        c.commit().unwrap();
        let q = DeskQuery {
            owner: 701,
            id: None,
            keyword: "",
            offset: 0,
            limit: 20,
            view: DeskView::Personal {
                kind: "task",
                completed: Some(false),
                from: "",
                until: "",
                list: "",
                unfiled: false,
                origin: "",
                alarm: "",
                undated: false,
                overdue: None,
            },
        };
        let mut elapsed = vec![];
        for _ in 0..5 {
            let start = std::time::Instant::now();
            let (total, page) = c.desk_page(&q).unwrap();
            elapsed.push(start.elapsed().as_secs_f64() * 1000.0);
            assert_eq!(total, rows / 2);
            assert_eq!(page.len(), 20);
        }
        eprintln!(
            "Personal query rows={rows}, samplesMs={elapsed:?}, page=20, ownershipCount={}",
            rows / 2
        );
        drop(c);
        workspace::remove(&root).unwrap();
    }
}
