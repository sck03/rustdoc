//! One instance collects shared sources; publishing rechecks the source version in a short transaction.
use super::*;
use sha2::{Digest, Sha256};

fn identity(entry: &Value) -> String {
    Sha256::digest(text(entry, "link"))
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}
fn official(link: &str) -> bool {
    url::Url::parse(link)
        .ok()
        .and_then(|url| url.host_str().map(str::to_owned))
        .is_some_and(|host| {
            host.ends_with(".gov.cn")
                || host == "www.singlewindow.cn"
                || host == "www.gov.uk"
                || matches!(
                    host.as_str(),
                    "www.wto.org" | "ec.europa.eu" | "www.federalreserve.gov" | "www.ecb.europa.eu"
                )
        })
}
fn source_metadata(row: &mut Value, source: &Value, old: Option<&Value>) -> Result<()> {
    for (field, key) in [("sourceKeys", "key"), ("categories", "category")] {
        let mut values: Vec<String> = match old {
            Some(previous) => serde_json::from_value(previous[field].clone())
                .map_err(|_| unavailable(format!("资讯的 {field} 集合损坏，请核对存储完整性。")))?,
            None => vec![],
        };
        let value = text(source, key);
        if !values.contains(&value) {
            values.push(value);
        }
        row[field] = json!(values);
    }
    row["source"] = old
        .map(|value| value["source"].clone())
        .unwrap_or_else(|| source["name"].clone());
    row["category"] = old
        .map(|value| value["category"].clone())
        .unwrap_or_else(|| source["category"].clone());
    Ok(())
}

fn validate(body: &Value) -> Result<Value> {
    let key = text(body, "key");
    if key.is_empty()
        || !key
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
    {
        return Err(invalid("来源标识须使用小写字母、数字或连字符。"));
    }
    if text(body, "name").trim().is_empty() {
        return Err(invalid("请填写来源名称。"));
    }
    let url = fetch::address(&text(body, "url"))?;
    let mut row = source_settings(body.clone(), true);
    row["url"] = json!(url.as_str());
    let format = match row["parser"].as_str() {
        Some("html") => {
            html::Selectors::parse(&row)?;
            "HTML"
        }
        Some("auto") => automatic_format(&url),
        Some("json") => "JSON",
        _ => return Err(invalid("请选择自动识别、静态网页或公开 JSON 解析方式。")),
    };
    if !text(&row, "timeZone").is_empty() {
        jiff::tz::TimeZone::get(&text(&row, "timeZone"))
            .map_err(|_| invalid("来源时区无效，请使用 IANA 时区名称。"))?;
    }
    let encoding = text(&row, "encoding");
    if !encoding.is_empty()
        && encoding != "auto"
        && encoding_rs::Encoding::for_label(encoding.as_bytes()).is_none()
    {
        return Err(invalid("来源编码无效，请选择实际网页编码。"));
    }
    for key in [
        "entryPointer",
        "titlePointer",
        "linkPointer",
        "summaryPointer",
        "datePointer",
    ] {
        let value = text(&row, key);
        if !value.is_empty() && !value.starts_with('/') {
            return Err(invalid(format!("{key} 须为空或以 / 开头的 JSON Pointer。")));
        }
    }
    if format == "MANUAL" && row["enabled"] == true {
        return Err(invalid(
            "此官方栏目尚不支持自动采集，请关闭定时采集并手工登记原文。",
        ));
    }
    row["format"] = json!(format);
    Ok(row)
}

pub(super) fn manage(
    svc: &NativeService,
    actor: &Actor,
    op: Operation,
    body: &Value,
) -> Result<Value> {
    if op == SAVE_MANUAL_INFORMATION {
        return manual(svc, actor, body);
    }
    if op == SAVE_INFORMATION_SOURCE {
        let mut row = validate(body)?;
        return svc.store.transaction_for(actor, op, &[], |tx, _| {
            let key = text(&row, "key");
            let previous = tx.find_identity(SOURCE, &key)?;
            if previous.is_none() {
                let catalog = sources(tx)?;
                if catalog.len() >= MAX_SOURCES && !catalog.iter().any(|s| s["key"] == key) {
                    return Err(invalid("最多登记 64 个公共来源，请复用已有来源。"));
                }
            }
            for field in [
                "checkedAt",
                "successAt",
                "error",
                "nextCheck",
                "count",
                "etag",
                "modified",
                "snapshot",
                "fetchUrl",
            ] {
                row[field] = previous
                    .as_ref()
                    .map(|p| p[field].clone())
                    .filter(|v| !v.is_null())
                    .unwrap_or_else(|| {
                        if field == "count" {
                            json!(0)
                        } else if field == "snapshot" {
                            json!([])
                        } else {
                            json!("")
                        }
                    });
            }
            if previous.as_ref().is_none_or(|p| {
                ["url", "format"]
                    .into_iter()
                    .chain(SELECTORS)
                    .chain(RULE_FIELDS.iter().copied())
                    .any(|key| text(p, key) != text(&row, key))
            }) {
                for field in [
                    "etag",
                    "modified",
                    "nextCheck",
                    "successAt",
                    "checkedAt",
                    "error",
                    "fetchUrl",
                ] {
                    row[field] = json!("");
                }
                row["snapshot"] = json!([]);
                row["count"] = json!(0);
            }
            upsert(
                tx,
                SOURCE,
                &key,
                0,
                number(body, "expectedVersion")?,
                row.clone(),
            )
        });
    }
    let _gate = match svc.information_gate.try_lock() {
        Ok(guard) => guard,
        Err(std::sync::TryLockError::WouldBlock) => {
            return Err(error(429, "资讯采集正在进行，请稍后查看来源状态。"));
        }
        Err(std::sync::TryLockError::Poisoned(_)) => {
            return Err(unavailable("资讯采集协调器异常，请核对运行日志后重启。"));
        }
    };
    let source = if op == PREVIEW_INFORMATION_SOURCE {
        validate(body)?
    } else {
        svc.store.read_for(actor, op, &[], |tx, _| {
            tx.find_identity(SOURCE, &text(body, "key"))?
                .ok_or_else(|| error(404, "请先保存并启用该来源。"))
        })?
    };
    if op == PREVIEW_INFORMATION_SOURCE {
        let batch = fetch::load(&source, &mut 3600, svc.clock.time_zone())?;
        return Ok(preview(&batch.entries, &batch.warnings, batch.rejected));
    }
    if source["enabled"] != true {
        return Err(invalid("该来源已停用，请先启用后刷新。"));
    }
    let now = svc.clock.now().map_err(unavailable)?.utc_now;
    if text(&source, "nextCheck").as_str() > format!("{now:.9}").as_str() {
        return Err(error(
            429,
            "尚未到该来源的下次检查时间，请按来源状态中的时间刷新。",
        ));
    }
    let (reply, fetched) = collect(svc, &source, Some((actor, op)))?;
    fetched.map(|_| reply)
}

fn manual(svc: &NativeService, actor: &Actor, body: &Value) -> Result<Value> {
    let link = fetch::article_address(&text(body, "link"))?;
    let title = text(body, "title").trim().to_owned();
    if title.is_empty() {
        return Err(invalid("请填写原文标题。"));
    }
    let date = text(body, "publishedOn");
    let now = svc.clock.now().map_err(unavailable)?.utc_now;
    let sort_at = if date.is_empty() {
        format!("{now:.9}")
    } else {
        let day = export_doc_domain::business_date::parse(&date).map_err(invalid)?;
        format!(
            "{:.9}",
            svc.clock
                .first_valid_at(day.at(0, 0, 0, 0))
                .map_err(unavailable)?
        )
    };
    svc.store.transaction_for(actor,SAVE_MANUAL_INFORMATION,&[],|tx,_|{
        let source=sources(tx)?.into_iter().find(|s|s["key"]==body["sourceKey"]).ok_or_else(||invalid("请选择已登记的资讯来源。"))?;
        let key=identity(&json!({"link":link.as_str()}));
        if let Some(existing)=tx.find_identity("article",&key)?{
            if existing["title"]!=title||existing["summary"]!=body["summary"]{return Err(error(409,"此原文已登记且内容不同，请先查阅现有资讯并核对原文。"))}
            let mut row=existing.clone();source_metadata(&mut row,&source,Some(&existing))?;
            if row==existing{return Ok(result(number(&existing,"id")?,number(&existing,"versionNumber")?))}
            return save(tx,"article",Some(&key),0,number(&existing,"id")?,number(&existing,"versionNumber")?,row)
        }
        let official=official(link.as_str());
        let row=json!({"title":title,"summary":body["summary"],"link":link.as_str(),"source":source["name"],"category":source["category"],"categories":[source["category"]],"sourceKeys":[source["key"]],"publishedAt":date,"fetchedAt":format!("{now:.9}"),"sortAt":sort_at,"official":official,"corrected":false,"read":false,"favorite":false,"search":format!("{} {} {}",title,text(body,"summary"),text(&source,"name"))});
        upsert(tx,"article",&key,0,0,row)
    })
}

fn preview(entries: &[Value], warnings: &[String], rejected: usize) -> Value {
    json!({"items":entries.iter().take(10).map(|v|project("InformationSample",v.clone())).collect::<Vec<_>>(),"count":entries.len(),"warnings":warnings,"rejectedCount":rejected})
}

fn collect(
    svc: &NativeService,
    source: &Value,
    caller: Option<(&Actor, Operation)>,
) -> Result<(Value, Result<()>)> {
    let mut retry = if matches!(text(source, "format").as_str(), "MOFCOM" | "SINGLEWINDOW") {
        21600
    } else {
        3600
    };
    let fetched = fetch::load(source, &mut retry, svc.clock.time_zone());
    crate::operation::check()?;
    let now = svc.clock.now().map_err(unavailable)?.utc_now;
    let publish = |tx: &Connection| -> Result<Value> {
        let key = text(source, "key");
        let mut current = tx
            .find_identity(SOURCE, &key)?
            .ok_or_else(|| error(404, "来源已不存在，请刷新来源列表。"))?;
        store::check_version(&current, number(source, "versionNumber")?)?;
        if current["enabled"] != true {
            return Err(invalid("采集期间来源已停用，结果未发布。"));
        }
        current["checkedAt"] = json!(format!("{now:.9}"));
        current["nextCheck"] = json!(format!(
            "{:.9}",
            now + jiff::SignedDuration::from_secs(retry as i64)
        ));
        match &fetched {
            Ok(batch) => {
                let mut keys = vec![];
                let ids = batch.entries.iter().map(identity).collect::<Vec<_>>();
                let existing = tx
                    .records_by_identities("article", &ids, &[])?
                    .into_iter()
                    .map(|row| (identity(&row), row))
                    .collect::<std::collections::BTreeMap<_, _>>();
                for entry in &batch.entries {
                    crate::operation::check()?;
                    let id = identity(entry);
                    keys.push(id.clone());
                    let old = existing.get(&id);
                    let mut row = entry.clone();
                    source_metadata(&mut row, source, old)?;
                    row["official"] = json!(official(&text(&row, "link")));
                    row["corrected"] = json!(old.as_ref().is_some_and(|v| v["corrected"] == true
                        || v["title"] != row["title"]
                        || v["summary"] != row["summary"]));
                    row["fetchedAt"] = old
                        .as_ref()
                        .map(|v| v["fetchedAt"].clone())
                        .unwrap_or(json!(format!("{now:.9}")));
                    let published = text(&row, "publishedAt");
                    let sort_at = if published.len() == 10 {
                        let day =
                            export_doc_domain::business_date::parse(&published).map_err(invalid)?;
                        format!(
                            "{:.9}",
                            svc.clock
                                .first_valid_at(day.at(0, 0, 0, 0))
                                .map_err(unavailable)?
                        )
                    } else {
                        published
                    };
                    row["sortAt"] = json!(if sort_at.is_empty() {
                        text(&row, "fetchedAt")
                    } else {
                        sort_at
                    });
                    row["read"] = json!(false);
                    row["favorite"] = json!(false);
                    row["search"] = json!(format!(
                        "{} {} {}",
                        text(&row, "title"),
                        text(&row, "summary"),
                        text(&row, "source")
                    ));
                    if old.as_ref().is_some_and(|old| {
                        [
                            "title",
                            "summary",
                            "link",
                            "publishedAt",
                            "sourceKeys",
                            "categories",
                            "official",
                            "corrected",
                            "sortAt",
                            "source",
                            "category",
                        ]
                        .iter()
                        .all(|key| old[*key] == row[*key])
                    }) {
                        continue;
                    }
                    save(
                        tx,
                        "article",
                        Some(&id),
                        0,
                        old.as_ref().and_then(|v| v["id"].as_i64()).unwrap_or(0),
                        old.as_ref()
                            .map(|v| number(v, "versionNumber"))
                            .transpose()?
                            .unwrap_or(0),
                        row,
                    )?;
                }
                let previous: Vec<String> =
                    serde_json::from_value(current["snapshot"].clone()).unwrap_or_default();
                let gap = if !batch.unchanged
                    && !previous.is_empty()
                    && !keys.iter().any(|k| previous.contains(k))
                {
                    "本轮与上次条目没有重合，离线期间可能遗漏，请核对官方栏目。"
                } else {
                    ""
                };
                let mut issues = batch.warnings.clone();
                if !gap.is_empty() {
                    issues.push(gap.into());
                }
                current["error"] = json!(issues.join("；"));
                if !batch.unchanged {
                    current["snapshot"] = json!(keys);
                    current["count"] = json!(batch.entries.len());
                }
                current["successAt"] = json!(format!("{now:.9}"));
                current["etag"] = json!(batch.etag);
                current["modified"] = json!(batch.modified);
                current["fetchUrl"] = json!(batch.resolved_url);
            }
            Err(cause) => {
                current["error"] = json!(cause.message);
            }
        }
        upsert(
            tx,
            SOURCE,
            &key,
            0,
            number(&current, "versionNumber")?,
            current,
        )?;
        Ok(fetched
            .as_ref()
            .map(|b| preview(&b.entries, &b.warnings, b.rejected))
            .unwrap_or_else(|_| preview(&[], &[], 0)))
    };
    let reply = if let Some((actor, op)) = caller {
        svc.store
            .transaction_for(actor, op, &[], |tx, _| publish(tx))?
    } else {
        svc.store.transaction(publish)?
    };
    Ok((reply, fetched.map(|_| ())))
}

pub(super) fn tick(svc: &NativeService) -> Result<()> {
    let _gate = match svc.information_gate.try_lock() {
        Ok(guard) => guard,
        Err(std::sync::TryLockError::WouldBlock) => return Ok(()),
        Err(std::sync::TryLockError::Poisoned(_)) => {
            return Err(unavailable("资讯采集协调器异常，请核对运行日志后重启。"));
        }
    };
    let now = format!("{:.9}", svc.clock.now().map_err(unavailable)?.utc_now);
    let before = format!(
        "{:.9}",
        svc.clock.now().map_err(unavailable)?.utc_now - jiff::SignedDuration::from_hours(24 * 180)
    );
    svc.store
        .transaction(|tx| Ok(tx.recycle_articles(&before, 200)?))?;
    let mut rows = svc.store.read(sources)?;
    rows.retain(|v| v["enabled"] == true && text(v, "nextCheck") <= now);
    rows.sort_by_key(|v| (text(v, "nextCheck"), text(v, "key")));
    let started = std::time::Instant::now();
    for source in rows.iter().take(4) {
        // Network failures are persisted on the source; publication/storage failures propagate.
        let _ = collect(svc, source, None)?;
        if started.elapsed() >= std::time::Duration::from_secs(8) {
            break;
        }
    }
    Ok(())
}
