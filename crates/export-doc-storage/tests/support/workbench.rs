use export_doc_storage::{Connection, DeskQuery, DeskView, RecordWrite};
use serde_json::{Value, json};
fn insert(c: &Connection, kind: &str, key: &str, owner: i64, body: Value) -> i64 {
    let mut body = body;
    body["ownerUserId"] = json!(owner);
    body["versionNumber"] = json!(1);
    let id = c
        .insert(&RecordWrite {
            kind,
            identity: Some(key),
            body: &body,
        })
        .unwrap();
    body["id"] = json!(id);
    c.set_body(id, &body).unwrap();
    id
}
pub fn exercise(c: &Connection) {
    c.begin().unwrap();
    let personal = |overdue| DeskView::Personal {
        kind: "task",
        completed: Some(false),
        from: "",
        until: "",
        list: "",
        unfiled: false,
        origin: "",
        alarm: "",
        undated: false,
        overdue,
    };
    let task = |due: &str, start: &str| json!({"itemType":"task","state":"open","dueOn":due,"lastDay":due,"startAt":start,"priority":0,"pinned":false,"search":"出口资料"});
    insert(
        c,
        "personal",
        "own",
        701,
        task("2026-12-24", "2026-12-24T00:00:00.000000000Z"),
    );
    insert(c, "personal", "other", 702, task("2026-12-01", ""));
    let q = DeskQuery {
        owner: 701,
        id: None,
        keyword: "出口",
        offset: 0,
        limit: 1,
        view: personal(Some(("2026-12-24", "2026-12-24T01:00:00.000000000Z"))),
    };
    assert_eq!(c.desk_page(&q).unwrap().0, 1);
    let article = |title: &str| json!({"title":title,"sourceKeys":["policy","customs"],"categories":["政策","清关"],"sortAt":"2026-12-24T00:00:00.000000000Z","fetchedAt":"2020-01-01T00:00:00.000000000Z","search":format!("{title} 出口"),"official":true,"read":false,"favorite":false});
    let first = insert(c, "article", "first", 0, article("公告一"));
    let second = insert(c, "article", "second", 0, article("公告二"));
    insert(
        c,
        "article-state",
        &format!("701:{first}"),
        701,
        json!({"article":first.to_string(),"read":true,"favorite":true}),
    );
    let sources = vec!["customs".into()];
    let view = |unread, favorite| DeskView::Articles {
        sources: &sources,
        category: "",
        official: true,
        unread,
        favorite,
        terms: &[],
        exclude: &[],
        market: &[],
        since: "",
    };
    let mut q = DeskQuery {
        owner: 701,
        id: None,
        keyword: "",
        offset: 0,
        limit: 1,
        view: view(true, false),
    };
    let (count, rows) = c.desk_page(&q).unwrap();
    assert_eq!(count, 1);
    assert_eq!(rows[0]["title"], "公告二");
    q.view = view(false, true);
    let (count, rows) = c.desk_page(&q).unwrap();
    assert_eq!(count, 1);
    assert_eq!(rows[0]["favorite"], true);
    q.owner = 702;
    assert_eq!(c.desk_page(&q).unwrap().0, 0);
    q.view = view(true, false);
    assert_eq!(c.desk_page(&q).unwrap().0, 2);
    q.view = DeskView::Articles {
        sources: &sources,
        category: "清关",
        official: false,
        unread: false,
        favorite: false,
        terms: &[],
        exclude: &[],
        market: &[],
        since: "",
    };
    assert_eq!(c.desk_page(&q).unwrap().0, 2);
    insert(
        c,
        "personal",
        "linked-article",
        701,
        json!({"origin":format!("article:{second}")}),
    );
    let expired = insert(c, "article", "expired", 0, article("过期公告"));
    let state = insert(
        c,
        "article-state",
        &format!("702:{expired}"),
        702,
        json!({"article":expired.to_string(),"read":true,"favorite":false}),
    );
    assert_eq!(
        c.recycle_articles("2026-01-01T00:00:00.000000000Z", 200)
            .unwrap(),
        1
    );
    assert!(c.get("article", first).unwrap().is_some());
    assert!(c.get("article", second).unwrap().is_some());
    assert!(c.get("article", expired).unwrap().is_none());
    assert!(c.get("article-state", state).unwrap().is_none());
    c.rollback().unwrap();
}
