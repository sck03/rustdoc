//! One instance collects shared sources; publishing rechecks the source version in a short transaction.
use super::*;
use sha2::{Digest, Sha256};

fn identity(source: &Value, entry: &Value) -> String {
    let url = url::Url::parse(&text(source, "url")).expect("validated source");
    let guid = text(entry, "guid");
    let namespace = if source["format"] == "MOFCOM" {
        "mofcom".to_owned()
    } else if source["format"] == "SINGLEWINDOW" && !guid.is_empty() {
        "singlewindow".to_owned()
    } else if source["format"] == "RSS"
        && url.host_str() == Some("open.chwang.com")
        && !guid.is_empty()
    {
        "chwang".to_owned()
    } else {
        url.to_string()
    };
    let value = if guid.is_empty() {
        text(entry, "link")
    } else {
        guid
    };
    Sha256::digest(format!("{namespace}\n{value}"))
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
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
        _ => return Err(invalid("请选择自动识别或静态网页解析方式。")),
    };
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
                    .any(|key| text(p, key) != text(&row, key))
            }) {
                for field in [
                    "etag",
                    "modified",
                    "nextCheck",
                    "successAt",
                    "checkedAt",
                    "error",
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
        let batch = fetch::load(&source, &mut 3600)?;
        return Ok(preview(&batch.entries));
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
        let key=format!("manual:{}",super::super::media::digest(link.as_str().as_bytes()));
        if let Some(existing)=tx.find_identity("article",&key)?{
            if existing["title"]!=title||existing["summary"]!=body["summary"]{return Err(error(409,"此原文已登记且内容不同，请先查阅现有资讯并核对原文。"))}
            return Ok(result(number(&existing,"id")?,number(&existing,"versionNumber")?))
        }
        let official=link.host_str().is_some_and(|host|host.ends_with(".gov.cn")||host=="www.singlewindow.cn");
        let row=json!({"title":title,"summary":body["summary"],"link":link.as_str(),"source":source["name"],"category":source["category"],"categories":[source["category"]],"sourceKeys":[source["key"]],"publishedAt":date,"fetchedAt":format!("{now:.9}"),"sortAt":sort_at,"official":official,"corrected":false,"read":false,"favorite":false,"search":format!("{} {} {}",title,text(body,"summary"),text(&source,"name"))});
        upsert(tx,"article",&key,0,0,row)
    })
}

fn preview(entries: &[Value]) -> Value {
    json!({"titles":entries.iter().take(10).map(|v|text(v,"title")).collect::<Vec<_>>(),"count":entries.len()})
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
    let fetched = fetch::load(source, &mut retry);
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
                for entry in &batch.entries {
                    crate::operation::check()?;
                    let id = identity(source, entry);
                    keys.push(id.clone());
                    let old = tx.find_identity("article", &id)?;
                    let mut row = entry.clone();
                    let mut source_keys: Vec<String> = old
                        .as_ref()
                        .and_then(|v| serde_json::from_value(v["sourceKeys"].clone()).ok())
                        .unwrap_or_default();
                    if !source_keys.contains(&key) {
                        source_keys.push(key.clone());
                    }
                    row["sourceKeys"] = json!(source_keys);
                    let mut categories: Vec<String> = old
                        .as_ref()
                        .and_then(|v| serde_json::from_value(v["categories"].clone()).ok())
                        .unwrap_or_default();
                    let category = text(source, "category");
                    if !categories.contains(&category) {
                        categories.push(category);
                    }
                    row["categories"] = json!(categories);
                    row["source"] = old
                        .as_ref()
                        .map(|v| v["source"].clone())
                        .unwrap_or(source["name"].clone());
                    row["category"] = old
                        .as_ref()
                        .map(|v| v["category"].clone())
                        .unwrap_or(source["category"].clone());
                    row["official"] = json!(
                        matches!(
                            text(source, "format").as_str(),
                            "MOFCOM" | "SINGLEWINDOW" | "MANUAL"
                        ) || old.as_ref().is_some_and(|v| v["official"] == true)
                    );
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
                    upsert(
                        tx,
                        "article",
                        &id,
                        0,
                        old.as_ref()
                            .map(|v| number(v, "versionNumber"))
                            .transpose()?
                            .unwrap_or(0),
                        row,
                    )?;
                }
                let previous: Vec<String> =
                    serde_json::from_value(current["snapshot"].clone()).unwrap_or_default();
                current["error"] = json!(if !batch.unchanged
                    && !previous.is_empty()
                    && !keys.iter().any(|k| previous.contains(k))
                {
                    "本轮与上次条目没有重合，离线期间可能遗漏，请核对官方栏目。"
                } else {
                    ""
                });
                if !batch.unchanged {
                    current["snapshot"] = json!(keys);
                    current["count"] = json!(batch.entries.len());
                }
                current["successAt"] = json!(format!("{now:.9}"));
                current["etag"] = json!(batch.etag);
                current["modified"] = json!(batch.modified);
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
            .map(|b| preview(&b.entries))
            .unwrap_or_else(|_| preview(&[])))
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
    if let Some(source) = rows.first() {
        // Network failures are persisted on the source; publication/storage failures propagate.
        let _ = collect(svc, source, None)?;
    }
    Ok(())
}
