//! Public source subscriptions and per-account reading state. Network I/O lives outside transactions.
use super::{desk::*, records::text, store::Connection, *};
use export_doc_contracts::validation;
use export_doc_storage::{DeskQuery, DeskView};
#[cfg(feature = "information")]
mod content;
#[cfg(feature = "information")]
mod fetch;
#[cfg(feature = "information")]
mod html;
#[cfg(feature = "information")]
mod json;
mod syndication;
pub(super) use syndication::feed;
#[cfg(feature = "information")]
mod publish;

#[cfg(feature = "information")]
const SOURCE: &str = "information-source";
const PREFS: &str = "information-preferences";
const MAX_SOURCES: usize = 64;
const SELECTORS: [&str; 5] = [
    "entrySelector",
    "titleSelector",
    "linkSelector",
    "summarySelector",
    "dateSelector",
];
const RULE_FIELDS: &[&str] = &[
    "encoding",
    "timeZone",
    "nextSelector",
    "entryPointer",
    "titlePointer",
    "linkPointer",
    "summaryPointer",
    "datePointer",
    "maxPages",
];
const DEFAULTS: &[(&str, &str, &str, &str)] = &[
    (
        "mofcom-announcements",
        "商务部 · 部令公告",
        "https://www.mofcom.gov.cn/zcfb/blgg/index.html",
        "政策公告",
    ),
    (
        "mofcom-trade",
        "商务部 · 对外贸易管理",
        "https://www.mofcom.gov.cn/zcfb/dwmygl/index.html",
        "外贸管理",
    ),
    (
        "chwang-policy",
        "出海网 · 贸易政策",
        "https://open.chwang.com/rss/tag/trade_policy",
        "贸易政策",
    ),
    (
        "chwang-customs",
        "出海网 · 报关清关",
        "https://open.chwang.com/rss/tag/customs_declaration_clearance",
        "报关清关",
    ),
    (
        "singlewindow-policy",
        "单一窗口 · 政策法规",
        "https://www.singlewindow.cn/?catalog=zcfg",
        "海关公告",
    ),
    (
        "singlewindow-notices",
        "单一窗口 · 通知公告",
        "https://www.singlewindow.cn/?catalog=tzgg",
        "申报通知",
    ),
    (
        "tax-policies",
        "税务总局 · 政策法规",
        "https://fgk.chinatax.gov.cn/",
        "出口退税",
    ),
    (
        "wto-news",
        "WTO · 国际贸易动态",
        "https://www.wto.org/library/rss/latest_news_e.xml",
        "国际贸易",
    ),
    (
        "eu-commission",
        "欧盟委员会 · 政策发布",
        "https://ec.europa.eu/commission/presscorner/api/rss?language=en",
        "欧盟政策",
    ),
    (
        "uk-dbt",
        "英国商业贸易部 · 公告",
        "https://www.gov.uk/government/organisations/department-for-business-and-trade.atom",
        "英国贸易",
    ),
    (
        "uk-tra",
        "英国贸易救济署 · 公告",
        "https://www.gov.uk/government/organisations/trade-remedies-authority.atom",
        "贸易救济",
    ),
    (
        "fed-monetary",
        "美联储 · 货币政策",
        "https://www.federalreserve.gov/feeds/press_monetary.xml",
        "国际金融",
    ),
    (
        "ecb-press",
        "欧洲央行 · 政策发布",
        "https://www.ecb.europa.eu/rss/press.html",
        "国际金融",
    ),
];
fn automatic_format(url: &url::Url) -> &'static str {
    match url.host_str() {
        Some("www.mofcom.gov.cn") => "MOFCOM",
        Some("www.singlewindow.cn") => "SINGLEWINDOW",
        Some("fgk.chinatax.gov.cn") => "MANUAL",
        _ => "RSS",
    }
}
fn preset(key: &str) -> Option<Value> {
    let &(_, name, url, category) = DEFAULTS.iter().find(|v| v.0 == key)?;
    let format = automatic_format(&url::Url::parse(url).expect("built-in source URL"));
    Some(json!({
        "key":key,"name":name,"url":url,"category":category,"enabled":false,"expectedVersion":0,
        "format":format,"checkedAt":"","successAt":"","error":"","nextCheck":"","count":0
    }))
}

fn source_settings(mut source: Value, manage: bool) -> Value {
    if !manage {
        source["url"] = json!("");
    }
    if source["parser"].is_null() {
        source["parser"] = json!("auto");
    }
    let show = manage && source["parser"] == "html";
    for key in SELECTORS {
        source[key] = if show {
            json!(text(&source, key))
        } else {
            json!("")
        };
    }
    let properties = &contracts::schema("InformationSource")["properties"];
    for &key in RULE_FIELDS {
        if !manage || source[key].is_null() {
            source[key] = properties[key]["default"].clone();
        }
    }
    project("InformationSource", source)
}
fn sources(tx: &Connection) -> Result<Vec<Value>> {
    let mut rows = tx
        .desk_page(&DeskQuery {
            view: DeskView::Sources,
            id: None,
            owner: 0,
            keyword: "",
            offset: 0,
            limit: MAX_SOURCES as i64,
        })?
        .1;
    for row in &mut rows {
        row["expectedVersion"] = row["versionNumber"].clone();
    }
    for (i, (key, ..)) in DEFAULTS.iter().enumerate() {
        if rows.len() >= MAX_SOURCES {
            break;
        }
        if !rows.iter().any(|s| s["key"] == *key) {
            rows.insert(i, preset(key).unwrap())
        }
    }
    Ok(rows)
}
fn prefs(tx: &Connection, id: i64) -> Result<Value> {
    Ok(tx.find_identity(PREFS, &id.to_string())?.unwrap_or_else(
        || json!({"sources":[],"keywords":"","exclude":"","market":"","versionNumber":0}),
    ))
}
fn split(s: &str) -> Vec<String> {
    s.split([',', '，', ';', '；', '\n'])
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .take(32)
        .map(str::to_owned)
        .collect()
}
fn articles(tx: &Connection, actor: &Actor, q: &[(&str, String)]) -> Result<Value> {
    let get = |k: &str| request_values::find(q, k).unwrap_or("");
    let view = get("view");
    if !matches!(
        view,
        "" | "all" | "subscribed" | "official" | "favorite" | "digest"
    ) {
        return Err(invalid("请选择有效的资讯视图。"));
    }
    let mut sources = vec![];
    let (mut terms, mut exclude, mut market) = (vec![], vec![], vec![]);
    if matches!(view, "subscribed" | "digest") {
        let p = prefs(tx, actor.id)?;
        sources = serde_json::from_value(p["sources"].clone())?;
        if sources.is_empty() {
            sources.push("!".into());
        }
        terms = split(&text(&p, "keywords"));
        exclude = split(&text(&p, "exclude"));
        market = split(&text(&p, "market"));
    }
    if !get("source").is_empty() {
        if !sources.is_empty() && !sources.iter().any(|s| s == get("source")) {
            sources = vec!["!".into()]
        } else {
            sources = vec![get("source").to_string()]
        }
    }
    if !get("market").is_empty() {
        market = split(get("market"))
    }
    let since = if view == "digest" {
        let day = tx.clock.now().map_err(unavailable)?.today;
        format!(
            "{:.9}",
            tx.clock
                .first_valid_at(day.at(0, 0, 0, 0))
                .map_err(unavailable)?
        )
    } else {
        String::new()
    };
    page(
        tx,
        actor,
        q,
        DeskView::Articles {
            sources: &sources,
            category: get("category"),
            official: view == "official",
            unread: get("unread") == "true",
            favorite: view == "favorite",
            terms: &terms,
            exclude: &exclude,
            market: &market,
            since: &since,
        },
        "InformationArticle",
    )
}
pub(super) fn dispatch(
    svc: &NativeService,
    actor: &Actor,
    op: Operation,
    q: &[(&str, String)],
    body: &Value,
) -> Result<Value> {
    let store = &svc.store;
    if matches!(op, LIST_INFORMATION | GET_INFORMATION_CATALOG) {
        return store.read_for(actor, op, q, |tx, actor| {
            if op == LIST_INFORMATION {
                return articles(tx, actor, q);
            }
            let manage = auth::authorize(actor, "common.information", "manage").is_ok();
            let sources = sources(tx)?
                .into_iter()
                .map(|s| source_settings(s, manage))
                .collect::<Vec<_>>();
            Ok(json!({"sources":sources,"preferences":project("InformationPreferences",prefs(tx,actor.id)?)}))
        });
    }
    validation::structure(contracts::request(op.id), body).map_err(invalid)?;
    match op {
        SAVE_INFORMATION_PREFERENCES => store.transaction_for(actor, op, q, |tx, actor| {
            let mut row = project("InformationPreferences", body.clone());
            let catalog = sources(tx)?;
            if row["sources"]
                .as_array()
                .into_iter()
                .flatten()
                .any(|k| !catalog.iter().any(|s| s["key"] == *k))
            {
                return Err(invalid("订阅来源已变化，请刷新来源列表。"));
            }
            for k in ["keywords", "exclude", "market"] {
                if text(body, k).split([',', '，', ';', '；', '\n']).count() > 32 {
                    return Err(invalid("每组选词最多 32 个，请精简筛选。"));
                }
                row[k] = json!(text(body, k).trim());
            }
            upsert(
                tx,
                PREFS,
                &actor.id.to_string(),
                actor.id,
                number(body, "expectedVersion")?,
                row,
            )
        }),
        SET_ARTICLE_STATE => store.transaction_for(actor, op, q, |tx, actor| {
            let id = number(body, "id")?;
            if tx.get("article", id)?.is_none() {
                return Err(error(404, "文章已清理，请刷新列表。"));
            }
            let key = format!("{}:{id}", actor.id);
            let state =
                json!({"article":id.to_string(),"read":body["read"],"favorite":body["favorite"]});
            let mut reply = upsert(
                tx,
                "article-state",
                &key,
                actor.id,
                number(body, "expectedVersion")?,
                state,
            )?;
            reply["id"] = json!(id);
            Ok(reply)
        }),
        #[cfg(feature = "information")]
        _ => publish::manage(svc, actor, op, body),
        #[cfg(not(feature = "information"))]
        _ => Err(unsupported("此版本未启用网络资讯采集。")),
    }
}
#[cfg(feature = "information")]
pub(super) fn tick(service: &NativeService) -> Result<()> {
    publish::tick(service)
}
