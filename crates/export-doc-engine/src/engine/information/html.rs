//! Public UTF-8 list pages use the same bounded publication pipeline as RSS/Atom.
use super::*;
use scraper::{ElementRef, Html, Selector};
use url::Url;

pub(super) struct Selectors {
    entry: Selector,
    title: Selector,
    link: Selector,
    summary: Option<Selector>,
    date: Option<Selector>,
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
        })
    }

    pub(super) fn entries(&self, bytes: &[u8], base: &Url) -> Result<Vec<Value>> {
        let content = std::str::from_utf8(bytes)
            .map_err(|_| unavailable("网页不是 UTF-8 内容，请选择 UTF-8 栏目或原生订阅。"))?;
        let document = Html::parse_document(content);
        let mut entries = vec![];
        let mut links = std::collections::HashSet::new();
        for (index, item) in document.select(&self.entry).take(200).enumerate() {
            crate::operation::check()?;
            let position = index + 1;
            let title = item
                .select(&self.title)
                .next()
                .map(|el| fetch::plain_text(el, 240))
                .filter(|s| !s.is_empty())
                .ok_or_else(|| {
                    unavailable(format!("网页第 {position} 条缺少标题，请核对标题选择器。"))
                })?;
            let link = item
                .select(&self.link)
                .next()
                .and_then(|el| el.attr("href"))
                .map(str::trim)
                .filter(|href| !href.is_empty() && *href != "#")
                .and_then(|href| base.join(href).ok())
                .filter(|url| url != base)
                .and_then(|url| fetch::article_address(url.as_str()).ok())
                .ok_or_else(|| {
                    unavailable(format!(
                        "网页第 {position} 条未找到公开 HTTPS 原文，请检查链接选择器和 href。"
                    ))
                })?;
            if !links.insert(link.clone()) {
                continue;
            }
            let summary = self
                .summary
                .as_ref()
                .and_then(|s| item.select(s).next())
                .map(|el| fetch::plain_text(el, 600))
                .unwrap_or_default();
            let published = self
                .date
                .as_ref()
                .and_then(|s| item.select(s).next())
                .map(|el| publication_date(el, position))
                .transpose()?
                .unwrap_or_default();
            entries.push(json!({
                "guid":"","title":title,"link":link.as_str(),"summary":summary,"publishedAt":published
            }));
        }
        if entries.is_empty() {
            return Err(unavailable(
                "网页没有匹配文章，请检查条目选择器；仅由 JavaScript 生成的内容需单独适配。",
            ));
        }
        Ok(entries)
    }
}

fn publication_date(element: ElementRef<'_>, position: usize) -> Result<String> {
    let value = element
        .attr("datetime")
        .map(|s| s.trim().to_owned())
        .unwrap_or_else(|| fetch::plain_text(element, 41));
    if export_doc_domain::business_date::parse(&value).is_ok() {
        return Ok(value);
    }
    export_doc_contracts::timestamp::parse(&value)
        .map(|timestamp| format!("{timestamp:.9}"))
        .map_err(|_| unavailable(format!(
            "网页第 {position} 条日期无效，请选取 YYYY-MM-DD 或带时区的 RFC 3339 时间，或清空日期选择器。"
        )))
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
        Selectors::parse(&rules())?.entries(
            page.as_bytes(),
            &Url::parse("https://example.com/news/").unwrap(),
        )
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
        assert!(
            entries("<article><h2>X</h2><a href='/b'>X</a><time>2026-02-29</time></article>")
                .is_err()
        );
    }
}
