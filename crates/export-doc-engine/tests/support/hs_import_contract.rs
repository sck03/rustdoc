use export_doc_engine::{api::ApiError, engine::NativeService, generated_api::*};
use serde_json::{Value, json};

pub fn exercise(service: &NativeService, token: &str, day: &str) {
    let year: i32 = day[..4].parse().unwrap();
    let csv = "HS编码,商品名称,退税率,申报要素,备注\n9900987653,原名称,13%,原要素,原备注\n";
    let preview = |csv: &str| {
        service
            .upload(
                PREVIEW_HS_CODES_IMPORT_UPLOAD,
                &[],
                json!({"mode":"Incremental","sourceName":"字段保留回归","effectiveYear":year}),
                "tariff.csv",
                csv.as_bytes(),
                token,
            )
            .unwrap()
    };
    let call =
        |op, path: &[(&str, String)], query: &[(&str, String)], body| -> Result<Value, ApiError> {
            serde_json::from_slice(&service.dispatch(op, path, query, body, token)?).map_err(|e| {
                ApiError {
                    status: Some(500),
                    message: e.to_string(),
                    code: None,
                    diagnostic: None,
                    ..Default::default()
                }
            })
        };
    let commit = |p: &Value| {
        call(
            COMMIT_HS_CODES_IMPORT,
            &[],
            &[],
            Some(json!({"token":p["token"]})),
        )
    };
    let first = preview(csv);
    assert!(
        first.get("items").is_none(),
        "preview creation must return only the summary"
    );
    commit(&first).unwrap();

    // The last row is in the second batch. Recreating it at the same version
    // must roll back both the first batch and consumption of the preview.
    let get = |code: &str| call(GET_HS_CODE, &[("code", code.into())], &[], None);
    let original = get("9900987653").unwrap();
    let mut batch = String::from("HS编码,商品名称\n");
    for index in 0..200 {
        batch.push_str(&format!("9800{index:06},批量新增\n"));
    }
    batch.push_str("9900987653,原名称\n");
    let stale = preview(&batch);
    assert_eq!(stale["addCount"], 200);
    assert_eq!(stale["unchangedCount"], 1);
    call(
        DELETE_HS_CODE,
        &[("id", original["id"].to_string())],
        &[(
            "expectedRowVersion",
            original["rowVersion"].as_str().unwrap().into(),
        )],
        None,
    )
    .unwrap();
    commit(&preview(csv)).unwrap();
    let recreated = get("9900987653").unwrap();
    assert_ne!(recreated["id"], original["id"]);
    assert_eq!(recreated["rowVersion"], original["rowVersion"]);
    let error = commit(&stale).unwrap_err();
    assert_eq!(error.status, Some(409));
    assert!(error.message.contains("9900987653"));
    assert_eq!(get("9800000000").unwrap_err().status, Some(404));
    let stale_path = [("token", stale["token"].as_str().unwrap().into())];
    assert_eq!(
        call(LIST_HS_CODE_IMPORT_PREVIEW_ITEMS, &stale_path, &[], None).unwrap()["totalCount"],
        201
    );

    let update = preview("HS编码,商品名称\n9900987653,新名称\n");
    let path = [("token", update["token"].as_str().unwrap().into())];
    let page = call(
        LIST_HS_CODE_IMPORT_PREVIEW_ITEMS,
        &path,
        &[("changeType", "Update".into()), ("pageSize", "1".into())],
        None,
    )
    .unwrap();
    export_doc_contracts::validation::response(LIST_HS_CODE_IMPORT_PREVIEW_ITEMS.id, &page)
        .unwrap();
    assert_eq!(page["totalCount"], 1);
    assert_eq!(page["items"][0]["item"]["notes"], "原备注");
    assert_eq!(page["items"][0]["item"]["rebateRate"], "13%");
    assert_eq!(page["items"][0]["item"]["elements"], "原要素");
    assert_eq!(
        page["items"][0]["changes"],
        json!([{"field":"name","before":"原名称","after":"新名称"}])
    );
    assert_eq!(
        call(
            LIST_HS_CODE_IMPORT_PREVIEW_ITEMS,
            &path,
            &[("changeType", "Add".into())],
            None
        )
        .unwrap()["totalCount"],
        0
    );
    commit(&update).unwrap();
    assert_eq!(
        call(LIST_HS_CODE_IMPORT_PREVIEW_ITEMS, &path, &[], None)
            .unwrap_err()
            .status,
        Some(409)
    );
    let clear = preview("HS编码,商品名称,备注\n9900987653,新名称,\n");
    assert_eq!(clear["clearedFieldCount"], 1);
    assert_eq!(clear["clearedRowCount"], 1);
    assert_eq!(clear["requiresClearConfirmation"], true);
    assert_eq!(commit(&clear).unwrap_err().status, Some(400));
    assert_eq!(get("9900987653").unwrap()["notes"], "原备注");
    call(
        COMMIT_HS_CODES_IMPORT,
        &[],
        &[],
        Some(json!({"token":clear["token"],"confirmClears":true})),
    )
    .unwrap();
    let saved = get("9900987653").unwrap();
    assert_eq!(saved["notes"], "");
    assert_eq!(saved["rebateRate"], "13%");
    assert_eq!(saved["elements"], "原要素");

    // Releasing a consumed preview keeps its receipt. Releasing one tab does
    // not release another tab, and repeats are harmless.
    let released = preview("HS编码,商品名称,未知列\n9900987653,新名称,需要检查\n");
    assert_eq!(released["recognizedColumnCount"], 2);
    assert!(
        released["unmappedColumns"][0]
            .as_str()
            .unwrap()
            .contains("第 3 列")
    );
    let kept = preview("HS编码,商品名称\n9900987653,新名称\n");
    for p in [&clear, &released, &released] {
        call(
            DISCARD_HS_CODE_IMPORT_PREVIEW,
            &[("token", p["token"].as_str().unwrap().into())],
            &[],
            None,
        )
        .unwrap();
    }
    assert_eq!(commit(&released).unwrap_err().status, Some(404));
    commit(&kept).unwrap();
    let ambiguous = preview("HS编码,商品名称,退税率\n9900987653,新名称,0.13\n");
    assert_eq!(ambiguous["invalidCount"], 1);
    let conflicting = preview("HS编码,商品名称,退税率,出口退税率\n9900987653,新名称,13%,9%\n");
    assert_eq!(conflicting["conflictCount"], 1);
}
