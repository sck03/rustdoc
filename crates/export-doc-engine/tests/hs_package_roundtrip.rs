#![cfg(feature = "excel")]
#[path = "support/native_fixture.rs"]
mod native_fixture;

use export_doc_engine::{api::ApiError, generated_api::*};
use export_doc_storage::{Connection, RecordWrite};
use native_fixture::Fixture;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::io::{Cursor, Read, Write};
use zip::{ZipArchive, ZipWriter, write::SimpleFileOptions};

fn export(fixture: &Fixture, since: Option<&str>) -> Vec<u8> {
    fixture
        .client()
        .bytes(
            EXPORT_HS_CODE_KNOWLEDGE,
            &[],
            &since
                .map(|value| vec![("since", value.into())])
                .unwrap_or_default(),
            None,
            100 * 1024 * 1024,
        )
        .unwrap()
}
fn import(fixture: &Fixture, bytes: &[u8]) -> Result<Value, ApiError> {
    fixture.client().upload(
        IMPORT_HS_CODE_KNOWLEDGE,
        &[],
        json!({"fileName":"knowledge.edmhs"}),
        "knowledge.edmhs",
        bytes,
    )
}
fn entries(bytes: &[u8]) -> std::collections::BTreeMap<String, Value> {
    let mut archive = ZipArchive::new(Cursor::new(bytes)).unwrap();
    (0..archive.len())
        .map(|index| {
            let mut file = archive.by_index(index).unwrap();
            let mut data = Vec::new();
            file.read_to_end(&mut data).unwrap();
            (
                file.name().unwrap().into_owned(),
                serde_json::from_slice(&data).unwrap(),
            )
        })
        .collect()
}
fn changed(
    bytes: &[u8],
    edit: impl FnOnce(&mut std::collections::BTreeMap<String, Value>),
) -> Vec<u8> {
    let mut data = entries(bytes);
    edit(&mut data);
    let mut manifest = data.remove("manifest.json").unwrap();
    let mut output = ZipWriter::new(Cursor::new(Vec::new()));
    for (name, value) in data {
        let bytes = serde_json::to_vec(&value).unwrap();
        manifest["checksums"][&name] = json!(
            Sha256::digest(&bytes)
                .iter()
                .map(|n| format!("{n:02X}"))
                .collect::<String>()
        );
        output
            .start_file(name, SimpleFileOptions::default())
            .unwrap();
        output.write_all(&bytes).unwrap();
    }
    output
        .start_file("manifest.json", SimpleFileOptions::default())
        .unwrap();
    output
        .write_all(&serde_json::to_vec(&manifest).unwrap())
        .unwrap();
    output.finish().unwrap().into_inner()
}
fn code(fixture: &Fixture) -> Value {
    fixture
        .client()
        .json(GET_HS_CODE, &[("code", "6109100000".into())], &[], None)
        .unwrap()
}
fn seed() -> Fixture {
    let fixture = Fixture::new();
    let year = fixture.client().business_year();
    let row = fixture.create(CREATE_HS_CODE, json!({"code":"6109100000","name":"棉制针织T恤衫","status":"ReferenceOnly","unit":"件","notes":"人工核验备注"}));
    let db = Connection::sqlite(&fixture.root.join("Database/exportdoc-native.db")).unwrap();
    let id = row["id"].as_i64().unwrap();
    let mut body = db.get("hs-codes", id).unwrap().unwrap();
    body["status"] = json!("Active");
    body["sourceName"] = json!("官方年度税则");
    body["effectiveYear"] = json!(year);
    body["lastVerifiedAt"] = json!(jiff::Timestamp::now().to_string());
    assert!(
        db.update(
            id,
            body["versionNumber"].as_i64().unwrap(),
            &RecordWrite {
                kind: "hs-codes",
                identity: Some("6109100000"),
                body: &body
            }
        )
        .unwrap()
    );
    fixture.create(SAVE_HS_CODE_KNOWLEDGE_EXAMPLE, json!({"rawReportedHsCode":"6109100000","resolvedCurrentHsCode":"6109100000","productName":"男式棉制T恤衫","specification":"100%棉","source":"人工核验","sourceYear":year,"resolutionStatus":"ManuallyVerified","isManuallyVerified":true}));
    fixture.create(RECORD_HS_CODE_KNOWLEDGE_FEEDBACK, json!({"queryText":"棉制T恤衫","productName":"男式T恤","specification":"100%棉","candidateCode":"6109100000","accepted":true}));
    let relation = json!({"oldCode":"6109000000","newCode":"6109100000","effectiveYear":year,"confidence":100,"source":"官方变更表","isManuallyVerified":true,"fingerprint":export_doc_domain::hs::fingerprint(&["6109000000","6109100000",&year.to_string()])});
    let mut relation = relation;
    for key in [
        "ownerUserId",
        "companyScope",
        "departmentId",
        "versionNumber",
        "createdAt",
        "updatedAt",
    ] {
        relation[key] = body[key].clone();
    }
    let fingerprint = relation["fingerprint"].as_str().unwrap().to_owned();
    let id = db
        .insert(&RecordWrite {
            kind: "hs-replacements",
            identity: Some(&fingerprint),
            body: &relation,
        })
        .unwrap();
    relation["id"] = json!(id);
    db.set_body(id, &relation).unwrap();
    drop(db);
    fixture
}

#[test]
fn all_knowledge_records_roundtrip_without_revisions_and_incremental_counts_use_maxima() {
    let source = seed();
    let target = Fixture::new();
    let package = export(&source, None);
    let original = entries(&package);
    for name in [
        "hs-codes.json",
        "declaration-examples.json",
        "replacement-relations.json",
        "search-feedback.json",
    ] {
        assert_eq!(original[name].as_array().unwrap().len(), 1, "{name}");
    }
    let first = import(&target, &package).unwrap();
    for key in [
        "addedHsCodes",
        "addedExamples",
        "addedReplacements",
        "addedFeedback",
    ] {
        assert_eq!(first["result"][key], 1, "{key}");
    }
    let before = entries(&export(&target, None));
    let again = import(&target, &package).unwrap();
    let after = entries(&export(&target, None));
    for key in [
        "addedHsCodes",
        "updatedHsCodes",
        "addedExamples",
        "updatedExamples",
        "addedReplacements",
        "addedFeedback",
    ] {
        assert_eq!(
            again["result"][key], 0,
            "{key}: before={}, after={}",
            before["declaration-examples.json"], after["declaration-examples.json"]
        );
    }
    for name in [
        "hs-codes.json",
        "declaration-examples.json",
        "replacement-relations.json",
        "search-feedback.json",
    ] {
        assert_eq!(after[name], before[name], "no empty revisions: {name}");
    }
    let incremental = changed(&package, |files| {
        files.get_mut("declaration-examples.json").unwrap()[0]["useCount"] = json!(8);
        files.get_mut("declaration-examples.json").unwrap()[0]["lastUsedAt"] =
            json!("2026-12-30T08:00:00+08:00");
        files.get_mut("search-feedback.json").unwrap()[0]["acceptedCount"] = json!(7);
    });
    assert_eq!(
        import(&target, &incremental).unwrap()["result"]["updatedExamples"],
        1
    );
    import(&target, &package).unwrap();
    let latest = entries(&export(&target, None));
    assert_eq!(latest["declaration-examples.json"][0]["useCount"], 8);
    assert_eq!(
        export_doc_contracts::timestamp::parse(
            latest["declaration-examples.json"][0]["lastUsedAt"]
                .as_str()
                .unwrap()
        )
        .unwrap(),
        export_doc_contracts::timestamp::parse("2026-12-30T00:00:00Z").unwrap()
    );
    assert_eq!(latest["search-feedback.json"][0]["acceptedCount"], 7);
    let since = original["manifest.json"]["exportedAt"].as_str().unwrap();
    let delta = entries(&export(&target, Some(since)));
    assert_eq!(
        delta["declaration-examples.json"].as_array().unwrap().len(),
        1
    );
}

#[test]
fn stale_ambiguous_or_corrupt_packages_cannot_overwrite_local_verified_content() {
    let source = seed();
    let target = Fixture::new();
    let package = export(&source, None);
    import(&target, &package).unwrap();
    let original = code(&target);
    let older_year = changed(&package, |files| {
        let code = &mut files.get_mut("hs-codes.json").unwrap()[0];
        code["name"] = json!("旧年度名称");
        code["effectiveYear"] = json!(original["effectiveYear"].as_i64().unwrap() - 1);
        code["lastVerifiedAt"] = json!("2099-01-01T00:00:00Z");
    });
    assert!(
        import(&target, &older_year).unwrap()["warnings"]
            .as_array()
            .unwrap()
            .iter()
            .any(|warning| warning.as_str().unwrap().contains("旧年度"))
    );
    assert_eq!(
        code(&target),
        original,
        "a later timestamp cannot promote an older year"
    );
    let stale = changed(&package, |files| {
        let code = &mut files.get_mut("hs-codes.json").unwrap()[0];
        code["name"] = json!("旧名称");
        code["lastVerifiedAt"] = json!("2001-01-01T00:00:00Z");
    });
    assert!(
        !import(&target, &stale).unwrap()["warnings"]
            .as_array()
            .unwrap()
            .is_empty()
    );
    assert_eq!(code(&target), original);
    for different_source in [false, true] {
        let ambiguous = changed(&package, |files| {
            let code = &mut files.get_mut("hs-codes.json").unwrap()[0];
            code["name"] = json!("冲突名称");
            if different_source {
                code["sourceName"] = json!("其他来源");
                code["lastVerifiedAt"] = json!("2099-01-01T00:00:00Z");
            }
        });
        assert_eq!(import(&target, &ambiguous).unwrap_err().status, Some(409));
        assert_eq!(code(&target), original);
    }
    let newer = changed(&package, |files| {
        let code = &mut files.get_mut("hs-codes.json").unwrap()[0];
        code["name"] = json!("新验证名称");
        code["lastVerifiedAt"] = json!("2099-01-01T00:00:00Z");
    });
    assert_eq!(
        import(&target, &newer).unwrap()["result"]["updatedHsCodes"],
        1
    );
    assert_eq!(code(&target)["name"], "新验证名称");
    let invalid = changed(&newer, |files| {
        files.get_mut("hs-codes.json").unwrap()[0]["name"] = json!("不得部分保存");
        files.get_mut("hs-codes.json").unwrap()[0]["lastVerifiedAt"] =
            json!("2100-01-01T00:00:00Z");
        files.get_mut("search-feedback.json").unwrap()[0]["acceptedCount"] = json!(-1);
    });
    assert_eq!(import(&target, &invalid).unwrap_err().status, Some(400));
    assert_eq!(
        code(&target)["name"],
        "新验证名称",
        "all records roll back together"
    );
    assert_eq!(
        import(&target, b"corrupt zip").unwrap_err().status,
        Some(400)
    );
}
