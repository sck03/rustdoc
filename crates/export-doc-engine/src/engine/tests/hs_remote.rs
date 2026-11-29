use super::*;

#[test]
fn capture_resolves_only_related_codes_and_keeps_empty_searches_read_free() {
    let root = super::super::test_support::ScratchDirectory::new();
    let service = root.service();
    let actor = super::super::auth::current_actor(&service.store, 1).unwrap();
    let year = i64::from(service.clock.now().unwrap().today.year());
    service.store.transaction(|tx| {
        // An unrelated malformed record would fail a full-catalog deserialize.
        let code = json!({"code":"6109100000","name":"年度税则","description":"","elements":"","status":"Active","sourceName":"税则","effectiveYear":year,"lastVerifiedAt":"2026-11-29T00:00:00Z"});
        let mut unrelated = code.clone();
        unrelated["code"] = json!("9999999999");
        unrelated["name"] = json!(7);
        store::save(tx, hs::CODES, 0, unrelated, Some("9999999999".into()), &actor, "create")?;
        store::save(tx, hs::CODES, 0, code, Some("6109100000".into()), &actor, "create")?;
        store::save(tx, hs::REPLACEMENTS, 0, json!({"oldCode":"6109000000","newCode":"6109100000","isManuallyVerified":true}), Some("replacement-test".into()), &actor, "create")?;
        Ok(())
    }).unwrap();
    assert!(hs::codes_for_prefix(&service.store.connection().unwrap(), year as i32, "").is_err());
    capture(
        &service,
        &actor,
        CAPTURE_REMOTE_HS_CODES,
        "空查询",
        &SearchBundle {
            records: vec![],
            replacements: vec![],
        },
    )
    .unwrap();
    let bundle = SearchBundle {
        records: vec![RemoteRecord {
            item: ApiHsCodeDto {
                code: "6109000000".into(),
                name: "棉制上衣".into(),
                ..Default::default()
            },
            kind: RemoteRecordKind::DeclarationExample,
            expired: true,
            instance_count: None,
            summary_url: String::new(),
            evidence_url: String::new(),
        }],
        replacements: vec![],
    };
    capture(
        &service,
        &actor,
        CAPTURE_REMOTE_HS_CODES,
        "棉制上衣",
        &bundle,
    )
    .unwrap();
    capture(
        &service,
        &actor,
        CAPTURE_REMOTE_HS_CODES,
        "棉制上衣",
        &bundle,
    )
    .unwrap();
    let rows = service
        .store
        .connection()
        .unwrap()
        .all(hs::CANDIDATES)
        .unwrap();
    assert_eq!(rows.len(), 1);
    assert_eq!(rows[0]["suggestedCurrentHsCode"], "6109100000");
    assert_eq!(rows[0]["resolutionStatus"], "ObsoleteMapped");
    assert_eq!(rows[0]["seenCount"], 2);
}

#[test]
fn response_preserves_source_order_and_prefers_instance_evidence_before_description() {
    let record = |code: &str, count: Option<i64>, description: &str| RemoteRecord {
        item: ApiHsCodeDto {
            code: code.into(),
            normalized_code: code.into(),
            description: description.into(),
            ..Default::default()
        },
        kind: RemoteRecordKind::StandardCode,
        expired: false,
        instance_count: count,
        summary_url: String::new(),
        evidence_url: String::new(),
    };
    let bundle = SearchBundle {
        records: vec![
            record("6109909000", Some(7), ""),
            record("6109100000", Some(0), "cotton"),
            record("6109909000", None, "inferior duplicate"),
        ],
        replacements: vec![],
    };
    let response = search_response(&bundle, false);
    assert_eq!(response["source"], "remote");
    assert_eq!(response["items"][0]["code"], "6109909000");
    assert_eq!(response["items"][0]["instanceCount"], 7);
    assert_eq!(response["items"][1]["code"], "6109100000");
}
