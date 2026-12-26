//! JSON pointers adapt public list APIs without customer-specific parsers.
use super::*;
pub(super) fn entries(
    source: &Value,
    bytes: &[u8],
    base: &url::Url,
    zone: &jiff::tz::TimeZone,
) -> Result<(Vec<Value>, Vec<String>, usize)> {
    let root: Value = serde_json::from_slice(bytes)
        .map_err(|_| unavailable("公开列表不是有效 JSON，请核对来源地址。"))?;
    let pointer = text(source, "entryPointer");
    let items = root
        .pointer(&pointer)
        .and_then(Value::as_array)
        .ok_or_else(|| unavailable("条目 JSON Pointer 未匹配数组，请核对公开列表结构。"))?;
    let mut entries = vec![];
    let mut warnings = vec![];
    let mut rejected = 0;
    for (index, item) in items.iter().take(200).enumerate() {
        crate::operation::check()?;
        let get = |key: &str, fallback: &str| {
            let pointer = text(source, key);
            item.pointer(if pointer.is_empty() {
                fallback
            } else {
                &pointer
            })
            .and_then(Value::as_str)
            .unwrap_or("")
            .trim()
            .to_owned()
        };
        let title = get("titlePointer", "/title");
        let link = base
            .join(&get("linkPointer", "/url"))
            .ok()
            .and_then(|u| fetch::article_address(u.as_str()).ok());
        if title.is_empty() || link.as_ref().is_none_or(|u| u == base) {
            rejected += 1;
            if warnings.len() < 10 {
                warnings.push(format!("第 {} 条缺少标题或公开 HTTPS 链接。", index + 1));
            }
            continue;
        }
        let published =
            content::publication(&get("datePointer", "/date"), zone).unwrap_or_else(|error| {
                if warnings.len() < 10 {
                    warnings.push(format!("第 {} 条：{}", index + 1, error.message));
                }
                String::new()
            });
        entries.push(json!({"title":title.chars().take(240).collect::<String>(),"link":link.unwrap().as_str(),
            "summary":get("summaryPointer","/summary").chars().take(600).collect::<String>(),"publishedAt":published}));
    }
    if entries.is_empty() {
        return Err(unavailable(
            "公开 JSON 列表没有有效资讯，请核对条目和字段 Pointer。",
        ));
    }
    Ok((entries, warnings, rejected))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn pointers_resolve_relative_links_and_isolate_invalid_entries() {
        let source = json!({"entryPointer":"/data/items","titlePointer":"/headline","linkPointer":"/link","datePointer":"/published"});
        let data=br#"{"data":{"items":[{"headline":"Trade","link":"../article","published":"2026/12/26"},{"headline":"Bad","link":"javascript:alert(1)"}]}}"#;
        let (items, warnings, rejected) = entries(
            &source,
            data,
            &url::Url::parse("https://example.com/news/").unwrap(),
            &jiff::tz::TimeZone::UTC,
        )
        .unwrap();
        assert_eq!(items.len(), 1);
        assert_eq!(items[0]["link"], "https://example.com/article");
        assert_eq!(items[0]["publishedAt"], "2026-12-26");
        assert_eq!(rejected, 1);
        assert_eq!(warnings.len(), 1);
    }
}
