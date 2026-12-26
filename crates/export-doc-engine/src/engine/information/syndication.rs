//! Authenticated RSS output uses the account's current subscriptions and public summaries.
use super::*;
use quick_xml::{
    Writer,
    events::{BytesDecl, BytesEnd, BytesStart, BytesText, Event},
};
fn element(writer: &mut Writer<Vec<u8>>, name: &str, value: &str) -> Result<()> {
    writer.write_event(Event::Start(BytesStart::new(name)))?;
    writer.write_event(Event::Text(BytesText::new(value)))?;
    writer.write_event(Event::End(BytesEnd::new(name)))?;
    Ok(())
}
pub(in crate::engine) fn feed(service: &NativeService, actor: &Actor) -> Result<tasks::FileOutput> {
    let entries = service
        .store
        .read_for(actor, DOWNLOAD_INFORMATION_FEED, &[], |tx, actor| {
            let mut out = vec![];
            for number in 1..=2 {
                let query = [
                    ("view", "subscribed".into()),
                    ("pageNumber", number.to_string()),
                    ("pageSize", "100".into()),
                ];
                let page = articles(tx, actor, &query)?;
                let rows = page["items"]
                    .as_array()
                    .ok_or_else(|| unavailable("订阅资讯投影无效。"))?;
                out.extend(rows.iter().cloned());
                if rows.len() < 100 {
                    break;
                }
            }
            Ok(out)
        })?;
    let mut writer = Writer::new(Vec::with_capacity(64 * 1024));
    writer.write_event(Event::Decl(BytesDecl::new("1.0", Some("UTF-8"), None)))?;
    writer.write_event(Event::Start(
        BytesStart::new("rss").with_attributes([("version", "2.0")]),
    ))?;
    writer.write_event(Event::Start(BytesStart::new("channel")))?;
    element(&mut writer, "title", "关注资讯")?;
    element(
        &mut writer,
        "link",
        &entries
            .first()
            .map(|row| text(row, "link"))
            .unwrap_or_else(|| "https://github.com/sck03/rustdoc".into()),
    )?;
    element(
        &mut writer,
        "description",
        "当前账号关注来源的最近 200 条公开资讯摘要",
    )?;
    for entry in entries {
        crate::operation::check()?;
        writer.write_event(Event::Start(BytesStart::new("item")))?;
        for (key, name) in [
            ("title", "title"),
            ("link", "link"),
            ("summary", "description"),
        ] {
            element(&mut writer, name, &text(&entry, key))?;
        }
        let link = text(&entry, "link");
        writer.write_event(Event::Start(
            BytesStart::new("guid").with_attributes([("isPermaLink", "true")]),
        ))?;
        writer.write_event(Event::Text(BytesText::new(&link)))?;
        writer.write_event(Event::End(BytesEnd::new("guid")))?;
        if let Ok(at) = export_doc_contracts::timestamp::parse(&text(&entry, "publishedAt")) {
            element(
                &mut writer,
                "pubDate",
                &at.strftime("%a, %d %b %Y %H:%M:%S %z").to_string(),
            )?;
        }
        writer.write_event(Event::End(BytesEnd::new("item")))?;
    }
    writer.write_event(Event::End(BytesEnd::new("channel")))?;
    writer.write_event(Event::End(BytesEnd::new("rss")))?;
    Ok(tasks::FileOutput {
        file_name: "关注资讯.rss".into(),
        media_type: "application/rss+xml".into(),
        content: writer.into_inner(),
    })
}
