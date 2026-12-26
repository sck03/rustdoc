//! Apply account ownership and reading preferences before count, sort and pagination.
use crate::{QuerySql, Result, sql};
pub struct DeskQuery<'a> {
    pub owner: i64,
    pub id: Option<i64>,
    pub keyword: &'a str,
    pub offset: i64,
    pub limit: i64,
    pub view: DeskView<'a>,
}
pub enum DeskView<'a> {
    Personal {
        kind: &'a str,
        completed: Option<bool>,
        from: &'a str,
        until: &'a str,
        list: &'a str,
        unfiled: bool,
        origin: &'a str,
        alarm: &'a str,
        undated: bool,
        overdue: Option<(&'a str, &'a str)>,
    },
    Articles {
        sources: &'a [String],
        category: &'a str,
        official: bool,
        unread: bool,
        favorite: bool,
        terms: &'a [String],
        exclude: &'a [String],
        market: &'a [String],
        since: &'a str,
    },
    Sources,
    Expired {
        before: &'a str,
    },
}
pub(crate) fn build(q: &DeskQuery<'_>, pg: bool) -> Result<(QuerySql, String)> {
    let mut values = vec![];
    let mut filters = vec![];
    let mut bind = |v: &str| sql::bind(&mut values, v, pg);
    if let Some(id) = q.id {
        filters.push(format!("r.id=CAST({} AS BIGINT)", bind(&id.to_string())))
    }
    let search = |needle: &str| sql::contains("r.body->>'search'", needle, pg);
    if !q.keyword.is_empty() {
        filters.push(search(&bind(q.keyword)))
    }
    let mut projection = if pg { "r.body::text" } else { "r.body" }.to_owned();
    let order = match &q.view {
        DeskView::Personal {
            kind,
            completed,
            from,
            until,
            list,
            unfiled,
            origin,
            alarm,
            undated,
            overdue,
        } => {
            filters.push(format!(
                "r.kind='personal' AND r.owner_id=CAST({} AS BIGINT)",
                bind(&q.owner.to_string())
            ));
            if *kind == "plans" {
                filters.push("r.body->>'itemType' IN ('task','event')".into());
            }
            if *unfiled {
                filters.push("COALESCE(r.body->>'listName','')=''".into());
            }
            for (key, val) in [
                ("itemType", if *kind == "plans" { "" } else { *kind }),
                ("listName", *list),
                ("origin", *origin),
            ] {
                if !val.is_empty() {
                    filters.push(format!("r.body->>'{key}'={}", bind(val)))
                }
            }
            if let Some(done) = completed {
                filters.push(format!(
                    "r.body->>'state'='{}'",
                    if *done { "closed" } else { "open" }
                ))
            }
            if *undated {
                filters.push("r.body->>'dueOn'=''".into())
            }
            if let Some((today, now)) = overdue {
                filters.push(format!("((r.body->>'startAt'<>'' AND r.body->>'startAt'<{}) OR (r.body->>'startAt'='' AND r.body->>'dueOn'<>'' AND r.body->>'dueOn'<{}))",bind(now),bind(today)));
            }
            if !from.is_empty() {
                filters.push(format!("r.body->>'lastDay'>={}", bind(from)))
            }
            if !until.is_empty() {
                filters.push(format!(
                    "r.body->>'dueOn'<>'' AND r.body->>'dueOn'<{}",
                    bind(until)
                ))
            }
            if !alarm.is_empty() {
                filters.push(format!(
                    "r.body->>'alarm'<>'' AND r.body->>'alarm'<={}",
                    bind(alarm)
                ));
                "r.body->>'alarm',r.id"
            } else if *kind == "note" || *completed == Some(true) {
                "r.body->>'pinned' DESC,r.body->>'updatedAt' DESC,r.id DESC"
            } else {
                "r.body->>'pinned' DESC,NULLIF(r.body->>'dueOn','') NULLS LAST,r.body->>'startAt',CAST(r.body->>'priority' AS INTEGER) DESC,r.id DESC"
            }
        }
        DeskView::Articles {
            sources,
            category,
            official,
            unread,
            favorite,
            terms,
            exclude,
            market,
            since,
        } => {
            filters.push("r.kind='article'".into());
            let owner = bind(&q.owner.to_string());
            let state =
                format!("s.kind='article-state' AND s.identity={owner}||':'||CAST(r.id AS TEXT)");
            for (required, field, neg) in [(*unread, "read", "NOT "), (*favorite, "favorite", "")] {
                if required {
                    filters.push(format!("{neg}EXISTS (SELECT 1 FROM records s WHERE {state} AND CAST(s.body->>'{field}' AS TEXT) IN ('true','1'))"))
                }
            }
            projection = if pg {
                format!(
                    "(r.body||COALESCE((SELECT s.body-'id' FROM records s WHERE {state}),'{{}}'::jsonb))::text"
                )
            } else {
                format!(
                    "json_patch(r.body,COALESCE((SELECT json_remove(s.body,'$.id') FROM records s WHERE {state}),'{{}}'))"
                )
            };
            if *official {
                filters.push("CAST(r.body->>'official' AS TEXT) IN ('true','1')".into())
            }
            if !since.is_empty() {
                filters.push(format!("r.body->>'sortAt'>={}", bind(since)))
            }
            if !category.is_empty() {
                let list = if pg {
                    "jsonb_array_elements_text(r.body->'categories')"
                } else {
                    "json_each(r.body,'$.categories')"
                };
                filters.push(format!(
                    "EXISTS (SELECT 1 FROM {list} cat WHERE cat.value={})",
                    bind(category)
                ));
            }
            if !sources.is_empty() {
                let opts = sources
                    .iter()
                    .map(|s| bind(s))
                    .collect::<Vec<_>>()
                    .join(",");
                let list = if pg {
                    "jsonb_array_elements_text(r.body->'sourceKeys')"
                } else {
                    "json_each(r.body,'$.sourceKeys')"
                };
                filters.push(format!(
                    "EXISTS (SELECT 1 FROM {list} src WHERE src.value IN ({opts}))"
                ));
            }
            for (words, negative) in [(*terms, ""), (*market, ""), (*exclude, "NOT ")] {
                if !words.is_empty() {
                    let clause = words
                        .iter()
                        .map(|s| search(&bind(s)))
                        .collect::<Vec<_>>()
                        .join(" OR ");
                    filters.push(format!("{negative}({clause})"));
                }
            }
            "r.body->>'sortAt' DESC,r.id DESC"
        }
        DeskView::Sources => {
            filters.push("r.kind='information-source'".into());
            "r.id"
        }
        DeskView::Expired { before } => {
            filters.push(format!("r.kind='article' AND r.body->>'fetchedAt'<{} AND NOT EXISTS (SELECT 1 FROM records s WHERE s.kind='article-state' AND s.body->>'article'=CAST(r.id AS TEXT) AND CAST(s.body->>'favorite' AS TEXT) IN ('true','1'))",bind(before)));
            filters.push("NOT EXISTS (SELECT 1 FROM records p WHERE p.kind='personal' AND p.body->>'origin'='article:'||CAST(r.id AS TEXT))".into());
            "r.id"
        }
    };
    Ok((
        QuerySql {
            source: crate::query_source::Source::Records,
            filter: filters.join(" AND "),
            values,
            order: order.into(),
        },
        projection,
    ))
}
pub(crate) fn build_summary(q: &DeskQuery<'_>, pg: bool) -> Result<(QuerySql, String)> {
    let (query, _) = build(q, pg)?;
    let projection = if pg {
        "(jsonb_set(r.body-'search','{body}',to_jsonb(substring(r.body->>'body',1,120)),false))::text"
    } else {
        "json_remove(json_set(r.body,'$.body',substr(r.body->>'body',1,120)),'$.search')"
    };
    Ok((query, projection.into()))
}

/// Counts and names are independent of the note list's search, archive and pagination.
pub(crate) fn notebooks(
    db: &(impl crate::Adapter + ?Sized),
    owner: i64,
    keyword: &str,
    offset: i64,
    limit: i64,
) -> Result<serde_json::Value> {
    let mut statement = sql::Statement::new(db);
    let owner = statement.number(owner);
    let filter = if keyword.is_empty() {
        "name<>''".to_owned()
    } else {
        let word = statement.text(keyword);
        format!(
            "name<>'' AND {}",
            sql::contains("name", &word, statement.pg)
        )
    };
    let object = sql::object(statement.pg);
    let body = format!("{object}('name',name,'count',count)");
    let items = if statement.pg {
        format!("(SELECT COALESCE(jsonb_agg({body}),'[]'::jsonb) FROM page)")
    } else {
        format!("json((SELECT json_group_array({body}) FROM page))")
    };
    let cast = if statement.pg { "::text" } else { "" };
    let collation = if statement.pg { "\"C\"" } else { "BINARY" };
    statement.query(
        db,
        format!(
            "WITH groups AS (
            SELECT COALESCE(r.body->>'listName','') AS name,COUNT(*) AS count FROM records r
            WHERE r.kind='personal' AND r.owner_id={owner} AND r.body->>'itemType'='note'
            GROUP BY COALESCE(r.body->>'listName','')
        ), matches AS (SELECT * FROM groups WHERE {filter}),
        page AS (SELECT * FROM matches ORDER BY name COLLATE {collation} LIMIT {} OFFSET {})
        SELECT {object}('items',{items},'totalCount',(SELECT COUNT(*) FROM matches),
        'unfiledCount',COALESCE((SELECT count FROM groups WHERE name=''),0)){cast}",
            limit.clamp(1, 100),
            offset.max(0)
        ),
    )
}

pub(crate) fn overview(
    db: &(impl crate::Adapter + ?Sized),
    owner: i64,
    today: &str,
    until: &str,
    now: &str,
) -> Result<serde_json::Value> {
    let mut statement = sql::Statement::new(db);
    let owner = statement.number(owner);
    let today = statement.text(today);
    let until = statement.text(until);
    let now = statement.text(now);
    let object = sql::object(statement.pg);
    let cast = if statement.pg { "::text" } else { "" };
    let planned = format!(
        "r.body->>'dueOn'<>'' AND r.body->>'dueOn'<{until} AND r.body->>'lastDay'>={today}"
    );
    statement.query(db,format!("SELECT {object}(
        'plannedCount',COALESCE(SUM(CASE WHEN {planned} THEN 1 ELSE 0 END),0),
        'completedCount',COALESCE(SUM(CASE WHEN {planned} AND r.body->>'state'='closed' THEN 1 ELSE 0 END),0),
        'overdueCount',COALESCE(SUM(CASE WHEN r.body->>'itemType'='task' AND r.body->>'state'='open' AND
            ((r.body->>'startAt'<>'' AND r.body->>'startAt'<{now}) OR (r.body->>'startAt'='' AND r.body->>'dueOn'<>'' AND r.body->>'dueOn'<{today})) THEN 1 ELSE 0 END),0),
        'reminderCount',COALESCE(SUM(CASE WHEN r.body->>'state'='open' AND r.body->>'alarm'<>'' AND r.body->>'alarm'<={now} THEN 1 ELSE 0 END),0)
        ){cast} FROM records r WHERE r.kind='personal' AND r.owner_id={owner} AND r.body->>'itemType' IN ('task','event')"))
}
