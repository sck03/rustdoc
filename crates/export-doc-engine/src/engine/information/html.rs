//! Scoped static lists share decoding, date normalization and bounded publication.
use super::*;
use scraper::{ElementRef, Html, Selector};
use url::Url;

pub(super) struct Selectors {
    entry: Selector,
    title: Selector,
    link: Selector,
    summary: Option<Selector>,
    date: Option<Selector>,
    next: Option<Selector>,
}
pub(super) struct Extraction {
    pub entries: Vec<Value>,
    pub warnings: Vec<String>,
    pub rejected: usize,
    pub next: Option<Url>,
}
fn select<'a>(item: ElementRef<'a>, selector: &Selector) -> Option<ElementRef<'a>> {
    if selector.matches(&item) {
        Some(item)
    } else {
        item.select(selector).next()
    }
}
pub(super) fn discover_feed(content: &str, base: &Url) -> Result<Option<Url>> {
    let document = Html::parse_document(content);
    let selector = Selector::parse("link[rel~='alternate'][href]").expect("fixed selector");
    let href = document
        .select(&selector)
        .find(|el| {
            matches!(
                el.attr("type"),
                Some("application/rss+xml" | "application/atom+xml" | "application/feed+json")
            )
        })
        .and_then(|el| el.attr("href"));
    href.map(|href| {
        base.join(href)
            .map_err(|_| unavailable("网页声明的订阅链接无效。"))
    })
    .transpose()?
    .map(|url| fetch::address(url.as_str()))
    .transpose()
}
pub(super) fn structured(
    content: &str,
    base: &Url,
    zone: &jiff::tz::TimeZone,
) -> Result<Option<Vec<Value>>> {
    fn collect(
        value: &Value,
        base: &Url,
        zone: &jiff::tz::TimeZone,
        depth: usize,
        out: &mut Vec<Value>,
    ) {
        if depth > 6 || out.len() >= 200 {
            return;
        }
        if let Some(array) = value.as_array() {
            for item in array {
                collect(item, base, zone, depth + 1, out);
            }
            return;
        }
        let Some(object) = value.as_object() else {
            return;
        };
        let types = &value["@type"];
        let article = types
            .as_str()
            .is_some_and(|t| matches!(t, "Article" | "NewsArticle" | "BlogPosting" | "Report"))
            || types.as_array().is_some_and(|a| {
                a.iter().any(|t| {
                    matches!(
                        t.as_str(),
                        Some("Article" | "NewsArticle" | "BlogPosting" | "Report")
                    )
                })
            });
        if article {
            let title = value["headline"]
                .as_str()
                .or(value["name"].as_str())
                .unwrap_or("")
                .trim();
            let link = value["url"]
                .as_str()
                .or(value["mainEntityOfPage"]["@id"].as_str())
                .unwrap_or(base.as_str());
            if !title.is_empty() {
                if let Some(link) = base
                    .join(link)
                    .ok()
                    .and_then(|u| fetch::article_address(u.as_str()).ok())
                {
                    out.push(json!({"title":title.chars().take(240).collect::<String>(),"link":link.as_str(),
                    "summary":text(value,"description").chars().take(600).collect::<String>(),
                    "publishedAt":content::publication(&text(value,"datePublished"),zone).unwrap_or_default()}));
                }
            }
        }
        for child in object.values().filter(|v| v.is_object() || v.is_array()) {
            collect(child, base, zone, depth + 1, out);
        }
    }
    let document = Html::parse_document(content);
    let selector = Selector::parse("script[type='application/ld+json']").expect("fixed selector");
    let mut entries = vec![];
    for script in document.select(&selector).take(20) {
        crate::operation::check()?;
        if let Ok(value) = serde_json::from_str::<Value>(&script.text().collect::<String>()) {
            collect(&value, base, zone, 0, &mut entries);
        }
    }
    let mut links = std::collections::HashSet::new();
    entries.retain(|v| links.insert(text(v, "link")));
    Ok((!entries.is_empty()).then_some(entries))
}

impl Selectors {
    pub(super) fn parse(source: &Value) -> Result<Self> {
        let required = |key: &str, label: &str| {
            let rule = text(source, key);
            if rule.is_empty() {
                return Err(invalid(format!("请填写网页的{label}选择器。")));
            }
            Selector::parse(&rule)
                .map_err(|_| invalid(format!("网页的{label}选择器无效，请核对 CSS 语法。")))
        };
        let optional = |key: &str, label: &str| {
            (!text(source, key).is_empty())
                .then(|| required(key, label))
                .transpose()
        };
        Ok(Self {
            entry: required("entrySelector", "条目")?,
            title: required("titleSelector", "标题")?,
            link: required("linkSelector", "原文链接")?,
            summary: optional("summarySelector", "摘要")?,
            date: optional("dateSelector", "日期")?,
            next: optional("nextSelector", "下一页")?,
        })
    }

    pub(super) fn extract(
        &self,
        content: &str,
        base: &Url,
        zone: &jiff::tz::TimeZone,
    ) -> Result<Extraction> {
        let document = Html::parse_document(content);
        let base_selector = Selector::parse("base[href]").expect("fixed selector");
        let resolved = document
            .select(&base_selector)
            .next()
            .and_then(|el| el.attr("href"))
            .and_then(|href| base.join(href).ok())
            .and_then(|u| fetch::address(u.as_str()).ok())
            .unwrap_or_else(|| base.clone());
        let base = &resolved;
        let mut entries = vec![];
        let mut links = std::collections::HashSet::new();
        let mut warnings = vec![];
        let mut rejected = 0;
        for (index, item) in document.select(&self.entry).take(200).enumerate() {
            crate::operation::check()?;
            let position = index + 1;
            let title = select(item, &self.title)
                .map(|el| fetch::plain_text(el, 240))
                .filter(|s| !s.is_empty());
            let link = select(item, &self.link)
                .and_then(|el| el.attr("href"))
                .map(str::trim)
                .filter(|href| !href.is_empty() && *href != "#")
                .and_then(|href| base.join(href).ok())
                .filter(|url| url != base)
                .and_then(|url| fetch::article_address(url.as_str()).ok());
            let (Some(title), Some(link)) = (title, link) else {
                rejected += 1;
                if warnings.len() < 10 {
                    warnings.push(format!(
                        "第 {position} 条缺少标题或公开 HTTPS 链接，请核对选择器。"
                    ));
                }
                continue;
            };
            if !links.insert(link.clone()) {
                continue;
            }
            let summary = self
                .summary
                .as_ref()
                .and_then(|s| select(item, s))
                .map(|el| fetch::plain_text(el, 600))
                .unwrap_or_default();
            let published = self
                .date
                .as_ref()
                .and_then(|s| select(item, s))
                .map(|el| {
                    let value = el
                        .attr("datetime")
                        .map(str::to_owned)
                        .unwrap_or_else(|| fetch::plain_text(el, 100));
                    content::publication(&value, zone).unwrap_or_else(|error| {
                        if warnings.len() < 10 {
                            warnings.push(format!("第 {position} 条：{}", error.message));
                        }
                        String::new()
                    })
                })
                .unwrap_or_default();
            entries.push(json!({
                "title":title,"link":link.as_str(),"summary":summary,"publishedAt":published
            }));
        }
        if entries.is_empty() {
            return Err(unavailable(
                "网页没有匹配文章，请检查条目选择器；仅由 JavaScript 生成的内容需单独适配。",
            ));
        }
        let next = self
            .next
            .as_ref()
            .and_then(|s| document.select(s).next())
            .and_then(|el| el.attr("href"))
            .and_then(|href| base.join(href).ok())
            .filter(|url| url != base)
            .map(|url| fetch::address(url.as_str()))
            .transpose()?;
        Ok(Extraction {
            entries,
            warnings,
            rejected,
            next,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rules() -> Value {
        json!({
            "entrySelector":"article", "titleSelector":"h2", "linkSelector":"a",
            "summarySelector":"p", "dateSelector":"time"
        })
    }

    fn entries(page: &str) -> Result<Vec<Value>> {
        Selectors::parse(&rules())?
            .extract(
                page,
                &Url::parse("https://example.com/news/").unwrap(),
                &jiff::tz::TimeZone::UTC,
            )
            .map(|result| result.entries)
    }

    #[test]
    fn extracts_scoped_text_and_dates_and_deduplicates_resolved_links() {
        let rows = entries(
            r#"
            <h2>Outside</h2>
            <article><h2>Industry <b>update</b></h2><a href="../a">Read</a>
            <p>Public <script>hidden()</script><b>summary</b></p>
            <time datetime="2026-12-25"></time></article>
            <article><h2>Repeated</h2><a href="/a">Read</a></article>
            <article><h2>Next</h2><a href="item/2">Read</a>
            <time>2026-12-25T03:00:00+08:00</time></article>
        "#,
        )
        .unwrap();
        assert_eq!(rows.len(), 2);
        assert_eq!(rows[0]["title"], "Industry update");
        assert_eq!(rows[0]["link"], "https://example.com/a");
        assert_eq!(rows[0]["summary"], "Public summary");
        assert_eq!(rows[0]["publishedAt"], "2026-12-25");
        assert_eq!(rows[1]["link"], "https://example.com/news/item/2");
        assert_eq!(rows[1]["summary"], "");
        assert_eq!(rows[1]["publishedAt"], "2026-12-24T19:00:00.000000000Z");
    }

    #[test]
    fn rejects_invalid_rules_and_changed_or_unusable_pages() {
        for key in SELECTORS {
            let mut source = rules();
            source[key] = json!("[");
            assert!(Selectors::parse(&source).is_err());
        }
        assert!(entries("<div>Changed layout</div>").is_err());
        assert!(entries("<article><h2>Missing link</h2></article>").is_err());
        assert!(entries("<article><a href='/b'>Missing title</a></article>").is_err());
        for href in [
            "",
            "#",
            "javascript:alert(1)",
            "http://example.com",
            "https://127.0.0.1/",
        ] {
            assert!(
                entries(&format!(
                    "<article><h2>X</h2><a href='{href}'>X</a></article>"
                ))
                .is_err()
            );
        }
        let partial=Selectors::parse(&rules()).unwrap().extract("<article><h2>X</h2><a href='/b'>X</a><time>2026-02-29</time></article><article><h2>Missing link</h2></article>",&Url::parse("https://example.com/news/").unwrap(),&jiff::tz::TimeZone::UTC).unwrap();
        assert_eq!(partial.entries.len(), 1);
        assert_eq!(partial.rejected, 1);
        assert_eq!(partial.warnings.len(), 2);
    }
    #[test]
    fn matches_link_containers_and_document_base() {
        let source = json!({"entrySelector":"a.news","titleSelector":"a","linkSelector":"a"});
        let result = Selectors::parse(&source)
            .unwrap()
            .extract(
                "<base href='https://example.com/articles/'><a class='news' href='1'>Trade</a>",
                &Url::parse("https://example.com/list").unwrap(),
                &jiff::tz::TimeZone::UTC,
            )
            .unwrap();
        assert_eq!(result.entries[0]["link"], "https://example.com/articles/1");
    }
}
