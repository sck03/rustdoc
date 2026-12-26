//! Bounded HTTPS adapter. No source code, scripts or HTML are rendered by the client.
use super::*;
use scraper::{ElementRef, Html, Selector};
use std::time::{Duration, Instant};
use url::Url;
pub(super) struct Batch {
    pub entries: Vec<Value>,
    pub etag: String,
    pub modified: String,
    pub unchanged: bool,
    pub warnings: Vec<String>,
    pub rejected: usize,
    pub resolved_url: String,
}
fn network_error(cause: ureq::Error) -> crate::api::ApiError {
    if export_doc_network::fake_ip_rejected(&cause) {
        return invalid(
            "来源 DNS 返回 198.18.0.0/15 测试地址，可能使用了 OpenClash/Clash Fake-IP。请将此来源域名加入代理 DNS 的 Fake-IP 排除列表（fake-ip-filter），重载配置并清理本机 DNS 缓存，再验证样本；网站流量仍可按代理规则转发。",
        );
    }
    if export_doc_network::address_rejected(&cause) {
        return invalid(
            "来源没有可用的公网解析地址，连接已拒绝。请核对域名与 DNS，或改用公开来源。",
        );
    }
    match cause {
        ureq::Error::Timeout(_) => error(504, "来源连接或读取超时，请稍后检查网络与来源状态。"),
        ureq::Error::HostNotFound => unavailable("无法解析来源域名，请检查域名拼写与 DNS 配置。"),
        ureq::Error::BodyExceedsLimit(_) => {
            unavailable("来源解压后超过 2 MiB，请选择条目更少的订阅或栏目。")
        }
        ureq::Error::Tls(_) => unavailable("来源 TLS 连接失败，请检查站点证书、系统时间与网络。"),
        _ => unavailable("来源连接或读取未完成，请核对网络与来源访问要求。"),
    }
}
pub(super) fn address(raw: &str) -> Result<Url> {
    let url = article_address(raw)?;
    if url.fragment().is_some() {
        return Err(invalid(
            "订阅来源地址不支持片段，请填写公开栏目或 RSS 地址。",
        ));
    }
    Ok(url)
}
pub(super) fn article_address(raw: &str) -> Result<Url> {
    if raw.len() > 1024 {
        return Err(invalid(
            "来源或原文链接超过 1024 字符，请使用简洁的正式地址。",
        ));
    }
    let mut url = Url::parse(raw).map_err(|_| invalid("请填写完整的 HTTPS 来源地址。"))?;
    if url.scheme() != "https"
        || !url.username().is_empty()
        || url.password().is_some()
        || url.port().is_some()
        || url.host_str().is_none_or(|v| {
            export_doc_network::loopback_host(v) || !v.contains('.') || v.ends_with(".local")
        })
        || !matches!(url.host(), Some(url::Host::Domain(_)))
    {
        return Err(invalid(
            "来源须使用公开 HTTPS 域名和默认端口，不支持账号、密码、IP 或片段。",
        ));
    }
    let original_count = url.query_pairs().count();
    let pairs = url
        .query_pairs()
        .filter(|(key, _)| {
            !key.to_ascii_lowercase().starts_with("utm_")
                && !matches!(key.as_ref(), "gclid" | "fbclid")
        })
        .map(|(k, v)| (k.into_owned(), v.into_owned()))
        .collect::<Vec<_>>();
    if pairs.len() != original_count {
        url.set_query(None);
        if !pairs.is_empty() {
            url.query_pairs_mut().extend_pairs(pairs);
        }
    }
    Ok(url)
}
pub(super) fn plain_text(element: ElementRef<'_>, n: usize) -> String {
    let mut value = element
        .descendants()
        .filter_map(|node| {
            let content = node.value().as_text()?;
            let parent = node.parent().and_then(ElementRef::wrap)?;
            (!matches!(parent.value().name(), "script" | "style" | "noscript"))
                .then_some(&**content)
        })
        .flat_map(str::split_whitespace)
        .flat_map(|word| word.chars().chain(std::iter::once(' ')))
        .take(n)
        .collect::<String>();
    if value.ends_with(' ') {
        value.pop();
    }
    value
}
fn clean(html: &str, n: usize) -> String {
    plain_text(Html::parse_fragment(html).root_element(), n)
}
fn feed_at(data: &[u8], base: &Url) -> Result<Vec<Value>> {
    let channel = feed_rs::parser::Builder::new()
        .id_generator(|_, _, _| String::new())
        .build()
        .parse(data)
        .map_err(|_| unavailable("订阅内容无法解析，请核对 RSS 或 Atom 地址及站点访问限制。"))?;
    let mut out = vec![];
    for item in channel.entries.into_iter().take(200) {
        crate::operation::check()?;
        let Some(link) = item
            .links
            .iter()
            .filter(|l| l.rel.as_deref().is_none_or(|v| v == "alternate"))
            .find_map(|l| {
                base.join(&l.href)
                    .ok()
                    .and_then(|url| article_address(url.as_str()).ok())
            })
        else {
            continue;
        };
        let title = clean(&item.title.map(|t| t.content).unwrap_or_default(), 240);
        if title.is_empty() {
            continue;
        }
        let summary = clean(
            &item
                .summary
                .map(|s| s.content)
                .or_else(|| item.content.and_then(|c| c.body))
                .unwrap_or_default(),
            600,
        );
        let published = item
            .published
            .or(item.updated)
            .map(|t| format!("{:.9}", t.timestamp()))
            .unwrap_or_default();
        out.push(
            json!({"title":title,"summary":summary,"link":link.as_str(),"publishedAt":published}),
        );
    }
    Ok(out)
}
fn public_list(data: &[u8], base: &Url) -> Result<Url> {
    let doc = Html::parse_document(
        std::str::from_utf8(data).map_err(|_| unavailable("商务部页面编码有误。"))?,
    );
    let selector = Selector::parse("script[querydata]").unwrap();
    let script = doc
        .select(&selector)
        .next()
        .ok_or_else(|| unavailable("商务部栏目配置已变更，请检查原栏目。"))?;
    let params = script
        .attr("querydata")
        .ok_or_else(|| unavailable("商务部栏目缺少列表参数。"))?;
    let cfg = serde_json::from_str::<Value>(&params.replace('\'', "\""))
        .map_err(|_| unavailable("商务部列表参数无效。"))?;
    let endpoint = script
        .attr("url")
        .ok_or_else(|| unavailable("商务部栏目缺少公开列表地址，请核对来源。"))?;
    let mut url = address(
        base.join(endpoint)
            .map_err(|_| unavailable("商务部公开列表地址无效。"))?
            .as_str(),
    )?;
    for (k, v) in cfg
        .as_object()
        .ok_or_else(|| unavailable("商务部列表缺少栏目参数。"))?
    {
        url.query_pairs_mut().append_pair(
            k,
            &v.as_str()
                .map(str::to_owned)
                .unwrap_or_else(|| v.to_string()),
        );
    }
    Ok(url)
}
fn policies(data: &[u8], base: &Url) -> Result<Vec<Value>> {
    let result: Value = serde_json::from_slice(data)
        .map_err(|_| unavailable("商务部列表响应不是公开数据，请稍后检查。"))?;
    let fragment = Html::parse_fragment(
        result["data"]["html"]
            .as_str()
            .ok_or_else(|| unavailable("商务部列表缺少公开栏目内容。"))?,
    );
    let selector = Selector::parse("li a[href]").unwrap();
    let mut entries = vec![];
    for a in fragment.select(&selector).take(200) {
        let Ok(link) = base.join(a.attr("href").unwrap_or_default()) else {
            continue;
        };
        if link.host_str() != Some("www.mofcom.gov.cn")
            || link.scheme() != "https"
            || !link.path().contains("/art/")
        {
            continue;
        }
        let title = clean(a.attr("title").unwrap_or(&a.inner_html()), 240);
        if title.is_empty() {
            continue;
        }
        let date = a
            .ancestors()
            .filter_map(scraper::ElementRef::wrap)
            .find(|p| p.value().name() == "li")
            .and_then(|li| {
                li.text()
                    .map(str::trim)
                    .find_map(|v| export_doc_domain::business_date::parse(v).ok())
            })
            .map(|d| d.to_string())
            .unwrap_or_default();
        entries.push(json!({"title":title,"summary":"","link":link.as_str(),"publishedAt":date}));
    }
    Ok(entries)
}
pub(super) fn load(
    src: &Value,
    retry: &mut u64,
    default_zone: &jiff::tz::TimeZone,
) -> Result<Batch> {
    let base = address(&text(src, "url"))?;
    if src["format"] == "MANUAL" {
        return Err(unsupported("此栏目使用手工登记原文，不支持自动读取。"));
    }
    if src["format"] == "SINGLEWINDOW" {
        return single_window(&base);
    }
    let official = src["format"] == "MOFCOM";
    let mut url = if !official
        && src["format"] != "HTML"
        && src["format"] != "JSON"
        && !text(src, "fetchUrl").is_empty()
    {
        address(&text(src, "fetchUrl"))?
    } else {
        base.clone()
    };
    let mut list = false;
    let start = Instant::now();
    let zone = if text(src, "timeZone").is_empty() {
        default_zone.clone()
    } else {
        jiff::tz::TimeZone::get(&text(src, "timeZone"))
            .map_err(|_| invalid("来源时区无效，请使用 IANA 时区名称。"))?
    };
    let mut out = vec![];
    let mut warnings = vec![];
    let mut rejected = 0;
    let mut pages = 0;
    let max_pages = src["maxPages"].as_u64().unwrap_or(1).clamp(1, 3);
    let mut visited = std::collections::HashSet::new();
    let agent = export_doc_network::public_agent(Duration::from_secs(20));
    for _ in 0..8 {
        crate::operation::check()?;
        let timeout = Duration::from_secs(20)
            .checked_sub(start.elapsed())
            .ok_or_else(|| error(504, "来源请求超时，请稍后刷新。"))?;
        let mut request = agent
            .get(url.as_str())
            .config()
            .timeout_global(Some(timeout))
            .build();
        let conditional = !official
            && src["format"] != "HTML"
            && src["format"] != "JSON"
            && pages == 0
            && !src["successAt"].as_str().unwrap_or("").is_empty();
        if conditional {
            for (key, header) in [("etag", "If-None-Match"), ("modified", "If-Modified-Since")] {
                if let Some(value) = src[key].as_str().filter(|v| !v.is_empty()) {
                    request = request.header(header, value)
                }
            }
        }
        let mut response = request.call().map_err(network_error)?;
        let status = response.status().as_u16();
        let header = |name: &str| {
            response
                .headers()
                .get(name)
                .and_then(|h| h.to_str().ok())
                .filter(|s| s.len() <= 512)
                .unwrap_or("")
                .to_owned()
        };
        match status {
            200 => {}
            304 if conditional => {
                return Ok(Batch {
                    entries: vec![],
                    etag: text(src, "etag"),
                    modified: text(src, "modified"),
                    unchanged: true,
                    warnings: vec![],
                    rejected: 0,
                    resolved_url: url.to_string(),
                });
            }
            301 | 302 | 303 | 307 | 308 if !official => {
                let target = url
                    .join(&header("location"))
                    .map_err(|_| unavailable("来源跳转地址无效。"))?;
                url = address(target.as_str())?;
                continue;
            }
            429 | 503 => {
                *retry = header("retry-after")
                    .parse::<u64>()
                    .unwrap_or(3600)
                    .clamp(60, 604800);
                return Err(unavailable(format!(
                    "来源暂不可用（HTTP {status}），已延后采集。"
                )));
            }
            404 | 410 => {
                return Err(unavailable(format!(
                    "来源已移除（HTTP {status}），请检查地址。"
                )));
            }
            _ => {
                return Err(unavailable(format!(
                    "来源返回 HTTP {status}，请检查站点访问要求。"
                )));
            }
        }
        let etag = header("etag");
        let modified = header("last-modified");
        let content_type = header("content-type");
        let bytes = response
            .body_mut()
            .with_config()
            .limit(2 * 1024 * 1024)
            .read_to_vec()
            .map_err(network_error)?;
        if official && !list {
            url = public_list(&bytes, &base)?;
            list = true;
            continue;
        }
        let is_html = content_type.to_ascii_lowercase().contains("text/html")
            || bytes
                .iter()
                .take(512)
                .copied()
                .collect::<Vec<_>>()
                .to_ascii_lowercase()
                .windows(5)
                .any(|s| s == b"<html");
        let mut next = None;
        let entries = if official {
            policies(&bytes, &base)?
        } else if src["format"] == "JSON" {
            let (entries, issues, count) = super::json::entries(src, &bytes, &url, &zone)?;
            warnings.extend(issues);
            rejected += count;
            entries
        } else if src["format"] == "HTML" || is_html {
            let content = content::decode(&bytes, &text(src, "encoding"), &content_type)?;
            if src["format"] != "HTML" {
                if let Some(feed) = html::discover_feed(&content, &url)? {
                    if !visited.insert(url.to_string()) {
                        return Err(unavailable("来源订阅发现形成循环，请填写最终订阅地址。"));
                    }
                    url = feed;
                    continue;
                }
                if let Some(entries) = html::structured(&content, &url, &zone)? {
                    out.extend(entries);
                    return Ok(Batch {
                        entries: out,
                        etag: String::new(),
                        modified: String::new(),
                        unchanged: false,
                        warnings,
                        rejected,
                        resolved_url: String::new(),
                    });
                }
            }
            let mut source = src.clone();
            if src["format"] != "HTML" {
                source["entrySelector"] =
                    json!("article, main li, .news-list li, .article-list li");
                source["titleSelector"] = json!("h1,h2,h3,a[href]");
                source["linkSelector"] = json!("a[href]");
                source["summarySelector"] = json!("p,.summary");
                source["dateSelector"] = json!("time");
                warnings
                    .push("使用自动静态列表规则；如有遗漏，请切换静态网页并验证选择器。".into());
            }
            let result = html::Selectors::parse(&source)?.extract(&content, &url, &zone)?;
            next = result.next;
            warnings.extend(result.warnings);
            rejected += result.rejected;
            result.entries
        } else {
            feed_at(&bytes, &url)?
        };
        if entries.is_empty() {
            return Err(unavailable(
                "来源没有可用的标题和 HTTPS 原文链接，历史内容已保留。",
            ));
        }
        out.extend(entries);
        pages += 1;
        if let Some(next) = next.filter(|_| pages < max_pages && out.len() < 200) {
            if !visited.insert(url.to_string()) || visited.contains(next.as_str()) {
                return Err(unavailable("网页分页形成循环，请核对下一页选择器。"));
            }
            url = next;
            continue;
        }
        let mut links = std::collections::HashSet::new();
        out.retain(|entry| links.insert(text(entry, "link")));
        out.truncate(200);
        warnings.truncate(10);
        return Ok(Batch {
            entries: out,
            etag: if is_html { String::new() } else { etag },
            modified: if is_html { String::new() } else { modified },
            unchanged: false,
            warnings,
            rejected,
            resolved_url: if is_html || src["format"] == "HTML" {
                String::new()
            } else {
                url.to_string()
            },
        });
    }
    Err(unavailable("来源跳转次数超限，请使用最终订阅地址。"))
}

fn single_window(base: &Url) -> Result<Batch> {
    let catalog = base
        .query_pairs()
        .find(|(key, _)| key == "catalog")
        .map(|(_, value)| value.into_owned())
        .unwrap_or_else(|| "zcfg".into());
    if !matches!(catalog.as_str(), "zcfg" | "tzgg") {
        return Err(invalid(
            "单一窗口来源 catalog 参数须为 zcfg（政策法规）或 tzgg（通知公告）。",
        ));
    }
    let mut response = export_doc_network::public_agent(Duration::from_secs(20))
        .post("https://www.singlewindow.cn/access/ui/SW-SITE-FRONT/Article001")
        .header("Content-Type", "application/json")
        .send(
            json!({"catalogid":catalog,"pageNo":1,"rowsPerPage":200,"tagids":null,"keyword":null})
                .to_string(),
        )
        .map_err(|e| {
            if matches!(e, ureq::Error::Timeout(_)) {
                error(504, "单一窗口公开列表读取超时，请稍后检查。")
            } else {
                unavailable("单一窗口公开列表连接失败，请核对网络与 TLS 证书。")
            }
        })?;
    let status = response.status().as_u16();
    if status != 200 {
        return Err(error(
            503,
            format!("单一窗口公开列表返回 HTTP {status}，历史内容已保留，请核对站点访问要求。"),
        )
        .coded(crate::api::ErrorCode::DependencyUnavailable));
    }
    let bytes = response
        .body_mut()
        .with_config()
        .limit(2 * 1024 * 1024)
        .read_to_vec()
        .map_err(|_| unavailable("单一窗口公开列表读取中断或超出 2 MiB。"))?;
    crate::operation::check()?;
    let list: Value = serde_json::from_slice(&bytes)
        .map_err(|_| unavailable("单一窗口返回了非公开列表内容，请核对站点状态。"))?;
    let rows = list["data"]["data"]
        .as_array()
        .ok_or_else(|| unavailable("单一窗口公开列表结构已变化，请检查来源。"))?;
    let mut entries = vec![];
    for row in rows.iter().take(200) {
        let id = text(row, "articleid");
        let title = clean(&text(row, "title"), 240);
        if id.is_empty() || title.is_empty() {
            continue;
        }
        let mut link = Url::parse("https://www.singlewindow.cn/").unwrap();
        link.set_fragment(Some(&format!(
            "/detail?breadNum={}&articleId={}",
            if catalog == "zcfg" { "bc14" } else { "bc12" },
            url::form_urlencoded::byte_serialize(id.as_bytes()).collect::<String>()
        )));
        let published = row["releasetime"]
            .as_i64()
            .filter(|n| *n > 0)
            .and_then(|n| jiff::Timestamp::from_millisecond(n).ok())
            .map(|t| format!("{t:.9}"))
            .unwrap_or_default();
        entries.push(json!({"title":title,"summary":clean(&text(row,"summary"),600),"link":link.as_str(),"publishedAt":published}));
    }
    if entries.is_empty() {
        return Err(unavailable(
            "单一窗口未返回有效公告，历史内容已保留，请核对栏目。",
        ));
    }
    Ok(Batch {
        entries,
        etag: String::new(),
        modified: String::new(),
        unchanged: false,
        warnings: vec![],
        rejected: 0,
        resolved_url: base.to_string(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    fn feed(data: &[u8]) -> Result<Vec<Value>> {
        feed_at(data, &Url::parse("https://example.com/").unwrap())
    }
    #[test]
    fn rejects_private_endpoints_and_renders_text() {
        let signed = "https://example.com/a?q=a%20b&sig=abc%2Fdef";
        assert_eq!(article_address(signed).unwrap().as_str(), signed);
        for bad in [
            "http://site.example/rss",
            "https://localhost/",
            "https://127.0.0.1/",
            "https://user:pass@example.com/",
            "file:///feed",
        ] {
            assert!(address(bad).is_err())
        }
        let entries=feed(br#"<rss version="2.0"><channel><title>Test</title><link>https://example.com/</link><item><title>Trade</title><guid>abc</guid><link>https://example.com/a</link><description>&lt;b&gt;Rules&lt;/b&gt;</description></item></channel></rss>"#).unwrap();
        assert_eq!(entries[0]["summary"], "Rules");
        assert_eq!(entries[0]["publishedAt"], "");
    }

    #[test]
    fn atom_updates_sort_by_source_time_when_published_is_absent() {
        let entries = feed(
            br#"<feed xmlns="http://www.w3.org/2005/Atom">
            <title>Trade</title><entry><title>News</title>
            <link href="https://example.com/news" rel="alternate"/>
            <updated>2026-12-25T03:00:00+08:00</updated></entry></feed>"#,
        )
        .unwrap();
        assert_eq!(entries[0]["publishedAt"], "2026-12-24T19:00:00.000000000Z");
    }
}
