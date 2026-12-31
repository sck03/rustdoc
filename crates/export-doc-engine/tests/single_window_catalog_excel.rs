#![cfg(all(feature = "excel", feature = "single-window"))]
#[path = "support/native_fixture.rs"]
mod native_fixture;

use export_doc_engine::{generated_api::*, invoice::InvoiceDraft};
use native_fixture::Fixture;
use serde_json::{Value, json};
use std::io::{Cursor, Write};
use zip::{ZipWriter, write::SimpleFileOptions};

// A real workbook keeps the integration boundary (ZIP, styles, cells, mapping,
// persistence and defaults) under test without a second spreadsheet reader.
fn workbook(sheet: &str) -> Vec<u8> {
    let mut zip = ZipWriter::new(Cursor::new(Vec::new()));
    for (name, body) in [
        (
            "[Content_Types].xml",
            r#"<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>"#,
        ),
        (
            "_rels/.rels",
            r#"<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>"#,
        ),
        (
            "xl/workbook.xml",
            r#"<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="词典" sheetId="1" r:id="rId1"/></sheets></workbook>"#,
        ),
        (
            "xl/_rels/workbook.xml.rels",
            r#"<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>"#,
        ),
        (
            "xl/styles.xml",
            r#"<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="164" formatCode="000"/><numFmt numFmtId="165" formatCode="0000"/></numFmts><fonts count="1"><font/></fonts><fills count="1"><fill/></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0"/><xf numFmtId="164" applyNumberFormat="1"/><xf numFmtId="165" applyNumberFormat="1"/></cellXfs></styleSheet>"#,
        ),
        ("xl/worksheets/sheet1.xml", sheet),
    ] {
        zip.start_file(name, SimpleFileOptions::default()).unwrap();
        zip.write_all(body.as_bytes()).unwrap();
    }
    zip.finish().unwrap().into_inner()
}

const CURRENCIES: &str = r#"<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>标准数字代码</t></is></c><c r="B1" t="inlineStr"><is><t>字母代码</t></is></c></row><row r="2"><c r="A2" s="1"><v>36</v></c><c r="B2" t="inlineStr"><is><t>AUD</t></is></c></row><row r="3"><c r="A3" t="inlineStr"><is><t>044</t></is></c><c r="B3" t="inlineStr"><is><t>BSD</t></is></c></row></sheetData></worksheet>"#;
const TRADE_MODES: &str = r#"<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>代码</t></is></c><c r="B1" t="inlineStr"><is><t>简称</t></is></c></row><row r="2"><c r="A2" s="2"><v>110</v></c><c r="B2" t="inlineStr"><is><t>一般贸易</t></is></c></row></sheetData></worksheet>"#;

fn preview(fixture: &Fixture, metadata: Value, sheet: &str) -> Value {
    fixture
        .client()
        .upload(
            PREVIEW_SINGLE_WINDOW_REFERENCE_CATALOG_EXCEL_IMPORT,
            &[],
            metadata,
            "catalog.xlsx",
            &workbook(sheet),
        )
        .unwrap()
}
fn catalog(fixture: &Fixture) -> Value {
    fixture
        .client()
        .json(GET_SINGLE_WINDOW_REFERENCE_CATALOG, &[], &[], None)
        .unwrap()
}
fn mapping(preview: &Value, key: &str) -> i64 {
    preview["columnMappings"]
        .as_array()
        .unwrap()
        .iter()
        .find(|row| row["fieldKey"] == key)
        .unwrap()["columnNumber"]
        .as_i64()
        .unwrap()
}
fn save(fixture: &Fixture, current: &Value, value: Value) -> Value {
    fixture
        .client()
        .json(
            UPDATE_SINGLE_WINDOW_REFERENCE_CATALOG,
            &[],
            &[],
            Some(json!({"expectedRevision":current["revision"],"catalog":value})),
        )
        .unwrap()
}
fn defaults(fixture: &Fixture, currency: &str) -> Value {
    let reference = format!(
        "CATALOG-{currency}-{}",
        export_doc_engine::paths::nonce().unwrap()
    );
    let mut invoice = InvoiceDraft::demo("2026-12-31", &reference);
    invoice.header.currency = currency.into();
    let invoice = invoice.build().unwrap();
    let source: Value = fixture
        .client()
        .json(
            CREATE_SINGLE_WINDOW_SOURCE,
            &[],
            &[],
            Some(json!({"referenceNo":reference,"invoice":invoice})),
        )
        .unwrap();
    fixture
        .client()
        .json(
            BUILD_AGENT_CONSIGNMENT_DEFAULTS,
            &[("sourceId", source["id"].to_string())],
            &[],
            None,
        )
        .unwrap()
}

#[test]
fn real_xlsx_optional_columns_and_explicit_skips_never_reuse_alpha_codes() {
    let fixture = Fixture::new();
    let before = catalog(&fixture);
    for metadata in [
        json!({"catalogKey":"currencies"}),
        json!({"catalogKey":"currencies","acdCodeColumn":0,"aliasesColumn":0}),
    ] {
        let result = preview(&fixture, metadata, CURRENCIES);
        assert_eq!(result["success"], true, "{result}");
        assert_eq!(mapping(&result, "code"), 1);
        assert_eq!(mapping(&result, "alphaCode"), 2);
        assert_eq!(mapping(&result, "acdCode"), 0);
        assert_eq!(mapping(&result, "aliases"), 0);
        assert_eq!(
            result["catalog"]["currencies"],
            json!([
                {"code":"036","acdCode":"","alphaCode":"AUD","aliases":[]},
                {"code":"044","acdCode":"","alphaCode":"BSD","aliases":[]}
            ])
        );
    }
    assert_eq!(
        catalog(&fixture),
        before,
        "preview cannot save the dictionary"
    );
}

#[test]
fn real_xlsx_manual_columns_use_absolute_coordinates_and_resolve_ambiguity() {
    let fixture = Fixture::new();
    let sheet = r#"<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="3"><c r="C3" t="inlineStr"><is><t>来源码</t></is></c><c r="D3" t="inlineStr"><is><t>缩写</t></is></c><c r="E3" t="inlineStr"><is><t>海关值</t></is></c></row><row r="4"><c r="C4" s="1"><v>36</v></c><c r="D4" t="inlineStr"><is><t>AUD</t></is></c><c r="E4"><v>601</v></c></row></sheetData></worksheet>"#;
    let missing = preview(
        &fixture,
        json!({"catalogKey":"currencies","headerRowNumber":3,"dataStartRowNumber":4}),
        sheet,
    );
    assert_eq!(missing["success"], false);
    let manual = preview(
        &fixture,
        json!({"catalogKey":"currencies","headerRowNumber":3,"dataStartRowNumber":4,"codeColumn":3,"alphaCodeColumn":4,"acdCodeColumn":5,"aliasesColumn":0}),
        sheet,
    );
    assert_eq!(manual["success"], true, "{manual}");
    assert_eq!(
        manual["catalog"]["currencies"][0],
        json!({"code":"036","acdCode":"601","alphaCode":"AUD","aliases":[]})
    );
    let duplicate = TRADE_MODES.replace(
        "</row><row",
        "<c r=\"C1\" t=\"inlineStr\"><is><t>编码</t></is></c></row><row",
    );
    let ambiguous = preview(&fixture, json!({"catalogKey":"acdTradeModes"}), &duplicate);
    assert_eq!(ambiguous["success"], false);
    assert_eq!(mapping(&ambiguous, "code"), 0);
    let fixed = preview(
        &fixture,
        json!({"catalogKey":"acdTradeModes","codeColumn":1}),
        &duplicate,
    );
    assert_eq!(fixed["success"], true, "{fixed}");
    assert_eq!(fixed["catalog"]["acdTradeModes"][0]["code"], "0110");
}

#[test]
fn saved_xlsx_replacement_reopens_and_builds_acd_with_only_confirmed_currency_codes() {
    let mut fixture = Fixture::new();
    let initial = catalog(&fixture);
    assert_eq!(defaults(&fixture, "AUD")["curr"], "601");
    let currencies = preview(&fixture, json!({"catalogKey":"currencies"}), CURRENCIES);
    let trade = preview(&fixture, json!({"catalogKey":"acdTradeModes"}), TRADE_MODES);
    let mut replacement = initial["catalog"].clone();
    replacement["currencies"] = currencies["catalog"]["currencies"].clone();
    replacement["acdTradeModes"] = trade["catalog"]["acdTradeModes"].clone();
    let saved = save(&fixture, &initial, replacement);
    fixture.restart("Full");
    let reopened = catalog(&fixture);
    assert_eq!(reopened["catalog"], saved["catalog"]);
    let aud = defaults(&fixture, "AUD");
    assert_eq!(aud["tradeMode"], "0110");
    assert_eq!(
        aud["curr"], "",
        "missing ACD data stays empty after replacement"
    );
    assert_eq!(
        defaults(&fixture, "BSD")["curr"],
        "",
        "new currencies never substitute their alpha code"
    );
    let mut confirmed = reopened["catalog"].clone();
    confirmed["currencies"][0]["acdCode"] = json!("601");
    save(&fixture, &reopened, confirmed);
    assert_eq!(defaults(&fixture, "AUD")["curr"], "601");
}
