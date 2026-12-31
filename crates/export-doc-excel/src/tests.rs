use super::*;
use calamine::{Reader, open_workbook_auto_from_rs};
use export_doc_domain::invoice::InvoiceDraft;
use serde_json::json;
use std::{collections::BTreeMap, io::Cursor};

const TEMPLATE: &[u8] =
    include_bytes!("../../../Resources/ExcelTemplates/invoice-import-template.xlsx");
fn check() -> Result<()> {
    Ok(())
}

#[test]
fn booking_uses_the_existing_layout_and_round_trips_exact_invoice_amounts() {
    let draft = InvoiceDraft::demo("2026-09-16", "XL-NATIVE-001");
    let invoice = draft.build().unwrap();
    let bytes = booking_from_invoice(TEMPLATE, &invoice, &check).unwrap();
    let original = archive::Package::open(TEMPLATE, &check).unwrap();
    let exported = archive::Package::open(&bytes, &check).unwrap();
    assert_eq!(
        original.get("xl/styles.xml").unwrap(),
        exported.get("xl/styles.xml").unwrap()
    );
    let sheet = xml::Node::parse(exported.get("xl/worksheets/sheet1.xml").unwrap()).unwrap();
    for index in [8, 9, 11, 12, 14] {
        assert!(
            sheet
                .child("cols")
                .unwrap()
                .nodes()
                .any(|col| col.attr("min") == Some(index.to_string().as_str())
                    && col.attr("hidden") == Some("1"))
        );
    }
    let preview = preview(&bytes, "托单.xlsx", None, "2026-09-16", &check).unwrap();
    assert!(preview.success, "{preview:#?}");
    let imported = preview.invoice.as_ref().unwrap();
    assert_eq!(imported.invoice_no, invoice.invoice_no);
    assert_eq!(imported.items.len(), invoice.items.len());
    assert_eq!(imported.total_amount, invoice.total_amount);
    assert_eq!(imported.items[0].hs_code, invoice.items[0].hs_code);
    let response = serde_json::to_value(preview).unwrap();
    export_doc_contracts::validation::response("PreviewUploadedExcelImport", &response).unwrap();
}

#[test]
fn reordered_columns_and_line_amount_driven_prices_are_preserved() {
    let data=table(&[("amount","金额"),("name","英文品名"),("quantity","数量"),("style","款号"),("price","单价"),("hs","HS 编码")],&[json!({"amount":5.000000000000001,"name":"COTTON & SILK SHIRT","quantity":3,"style":"00123","price":1.6600000000000001,"hs":"6109100000"})],&check).unwrap();
    let result = preview(&data, "导入.xlsx", None, "2026-09-16", &check).unwrap();
    assert!(result.success, "{result:#?}");
    let invoice = result.invoice.unwrap();
    assert_eq!(invoice.items[0].style_no, "00123");
    assert_eq!(invoice.items[0].style_name, "COTTON & SILK SHIRT");
    assert_eq!(invoice.items[0].total_price.to_string(), "5");
    assert_eq!(invoice.items[0].price_calculation_mode, "LineAmountDriven");
    assert_eq!(invoice.items[0].unit_price.to_string(), "1.66667");
}

#[test]
fn explicit_percentage_point_columns_keep_fractional_rates_and_reject_mixed_text() {
    let mut mapping =
        export_doc_contracts::contracts::contract()["configuration"]["defaults"]["excelImport"]
            .clone();
    for (key, value) in mapping.as_object_mut().unwrap() {
        if key.ends_with("Col") {
            *value = json!(0);
        }
        if key.ends_with("Cell") {
            *value = json!("");
        }
    }
    mapping["sheetName"] = json!("导出数据");
    mapping["itemsStartRow"] = json!(2);
    mapping["styleNoCol"] = json!(1);
    mapping["styleNameCol"] = json!(2);
    mapping["quantityCol"] = json!(3);
    mapping["taxRebateRateCol"] = json!(4);
    let columns = [
        ("a", "款号"),
        ("b", "品名"),
        ("c", "数量"),
        ("d", "退税率（%）"),
    ];
    for (rate, expected) in [(json!(0.5), "0.5"), (json!("13%"), "13")] {
        let bytes = table(
            &columns,
            &[json!({"a":"00123","b":"SHIRT","c":1,"d":rate})],
            &check,
        )
        .unwrap();
        let result = preview(&bytes, "tax.xlsx", Some(&mapping), "2026-12-31", &check).unwrap();
        assert!(result.success, "{:?}", result.errors);
        assert_eq!(
            result.invoice.unwrap().items[0].tax_rebate_rate.to_string(),
            expected
        );
    }
    let bytes = table(
        &columns,
        &[json!({"a":"00123","b":"SHIRT","c":1,"d":"13% 或 9%"})],
        &check,
    )
    .unwrap();
    assert!(
        preview(&bytes, "tax.xlsx", Some(&mapping), "2026-12-31", &check)
            .unwrap_err()
            .contains("退税率")
    );
}

#[test]
fn explicit_manual_mapping_imports_unrecognized_headers_without_changing_auto_detection() {
    let bytes = table(
        &[("a", "甲"), ("b", "乙"), ("c", "丙")],
        &[json!({"a":"00123","b":"SHIRT","c":12})],
        &check,
    )
    .unwrap();
    assert!(
        !preview(&bytes, "manual.xlsx", None, "2026-11-10", &check)
            .unwrap()
            .success
    );
    let mut mapping =
        export_doc_contracts::contracts::contract()["configuration"]["defaults"]["excelImport"]
            .clone();
    for (key, value) in mapping.as_object_mut().unwrap() {
        if key.ends_with("Col") {
            *value = json!(0);
        }
        if key.ends_with("Cell") {
            *value = json!("");
        }
    }
    for (key, value) in [
        ("sheetName", json!("导出数据")),
        ("itemsStartRow", json!(2)),
        ("styleNoCol", json!(1)),
        ("styleNameCol", json!(2)),
        ("quantityCol", json!(3)),
    ] {
        mapping[key] = value;
    }
    let result = preview(&bytes, "manual.xlsx", Some(&mapping), "2026-11-10", &check).unwrap();
    assert!(result.success, "{:?}", result.errors);
    let invoice = result.invoice.unwrap();
    assert_eq!(invoice.items.len(), 1);
    assert_eq!(invoice.items[0].style_no, "00123");
    assert_eq!(invoice.items[0].quantity.to_string(), "12");
    let scoped = table(
        &[("a", "甲"), ("b", "乙"), ("c", "丙"), ("d", ""), ("e", ""), ("f", ""), ("g", ""), ("h", ""), ("i", "")],
        &[
            json!({"a":"00123","b":"SHIRT","c":12}),
            json!({"a":"NAME/COMPO","d":"成分及英文名","e":"报关中文名","f":"提单HS编码","g":"品牌","h":"报关HS编码","i":"单位"}),
            json!({"c":"00123","g":"OUTSIDE-MANUAL-RANGE"}),
        ], &check,
    ).unwrap();
    mapping["itemsEndRow"] = json!(2);
    let result = preview(&scoped, "manual.xlsx", Some(&mapping), "2026-11-10", &check).unwrap();
    assert!(result.success, "{:?}", result.errors);
    assert!(
        result.invoice.unwrap().items[0].brand.is_empty(),
        "manual disabled columns must not be filled by automatic supplements"
    );
    mapping["quantityCol"] = json!(129);
    assert!(preview(&bytes, "manual.xlsx", Some(&mapping), "2026-11-10", &check).is_err());
}

#[test]
fn supplemental_tables_join_by_po_and_style_and_ignore_empty_formula_tails() {
    let columns = [
        ("a", "PO number"),
        ("b", "款号"),
        ("c", "英文品名"),
        ("d", "数量"),
        ("e", "单价"),
        ("f", "总价"),
        ("g", "中文品名"),
        ("h", ""),
        ("i", ""),
    ];
    let mut rows = vec![
        json!({"a":"P1","b":"SAME","c":"SHIRT A","d":0,"e":0,"f":0}),
        json!({"a":"P2","b":"SAME","c":"SHIRT B","d":2,"e":3,"f":6,"g":"原有中文"}),
        json!({"a":"P3","b":"OTHER","c":"SHIRT C","d":1,"e":1,"f":1}),
    ];
    rows.resize(148, json!({}));
    rows[5] = json!({"a":"NOTIFY PARTY","b":"REVIEW WAREHOUSE"});
    rows[8] = json!({"a":"日期","b":46178});
    rows.extend([
        json!({"a":"NAME/COMPO","d":"成分及英文名","e":"报关中文名","f":"提单HS编码","g":"品牌","h":"报关HS编码","i":"单位"}),
        json!({"a":"P2","b":"2","c":"SAME","d":"100% COTTON SHIRT","e":"补充中文二","f":"999999","g":"BETA","h":"222222","i":"件"}),
        json!({"a":"P1","b":"1","c":"SAME","d":"80% COTTON SHIRT","e":"补充中文一","f":"888888","g":"ALPHA","h":"111111","i":"条"}),
        json!({"a":"P3","b":"3","c":"OTHER","d":"SILK","e":"补充中文三","g":"CONFLICT-A"}),
        json!({"a":"P3","b":"3","c":"OTHER","d":"SILK","e":"补充中文三","g":"CONFLICT-B"}),
    ]);
    let bytes = table(&columns, &rows, &check).unwrap();
    let mut package = archive::Package::open(&bytes, &check).unwrap();
    let sheet = String::from_utf8(package.get("xl/worksheets/sheet1.xml").unwrap().to_vec())
        .unwrap()
        .replace(
            "</sheetData>",
            "<row r=\"65536\"><c r=\"J65536\"><f>D65536*E65536</f><v>0</v></c></row></sheetData>",
        );
    package
        .0
        .insert("xl/worksheets/sheet1.xml".into(), sheet.into_bytes());
    let bytes = package.finish(&check).unwrap();
    let result = preview(&bytes, "anonymous.xlsx", None, "2026-10-09", &check).unwrap();
    assert!(result.success, "{:?}", result.errors);
    let invoice = result.invoice.unwrap();
    assert_eq!(invoice.items.len(), 3);
    assert_eq!(invoice.invoice_date, "2026-06-05");
    assert_eq!(invoice.notify_party_mode, "Separate");
    assert_eq!(invoice.total_amount.to_string(), "7");
    assert_eq!(invoice.items[0].style_name_cn, "补充中文一");
    assert_eq!(invoice.items[0].brand, "ALPHA");
    assert_eq!(invoice.items[0].hs_code, "111111");
    assert_eq!(invoice.items[0].unit_cn, "条");
    assert_eq!(invoice.items[0].quantity, rust_decimal::Decimal::ZERO);
    assert_eq!(invoice.items[1].style_name_cn, "原有中文");
    assert_eq!(invoice.items[1].brand, "BETA");
    assert_eq!(invoice.items[1].hs_code, "222222");
    assert_eq!(invoice.items[2].brand, "");
    assert_eq!(result.analysis_report.unwrap().issues.len(), 1);
    let mut package = archive::Package::open(&bytes, &check).unwrap();
    let workbook = String::from_utf8(package.get("xl/workbook.xml").unwrap().to_vec())
        .unwrap()
        .replace("<sheets>", "<workbookPr date1904=\"1\"/><sheets>");
    package
        .0
        .insert("xl/workbook.xml".into(), workbook.into_bytes());
    let result = preview(
        &package.finish(&check).unwrap(),
        "epoch.xlsx",
        None,
        "2026-10-09",
        &check,
    )
    .unwrap();
    assert_eq!(result.invoice.unwrap().invoice_date, "2030-06-06");
}

#[test]
fn extending_the_detail_area_preserves_subtotals_and_footer() {
    let mut invoice = InvoiceDraft::demo("2026-09-16", "XL-LONG").build().unwrap();
    let item = invoice.items[0].clone();
    invoice.items = (0..70)
        .map(|index| {
            let mut item = item.clone();
            item.style_no = format!("LONG-{index:03}");
            item
        })
        .collect();
    let bytes = booking_from_invoice(TEMPLATE, &invoice, &check).unwrap();
    let mut workbook = open_workbook_auto_from_rs(Cursor::new(&bytes)).unwrap();
    let range = workbook.worksheet_range_at(0).unwrap().unwrap();
    assert_eq!(range.get_value((89, 9)).unwrap().to_string(), "70000");
    let imported = preview(&bytes, "长托单.xlsx", None, "2026-09-16", &check).unwrap();
    assert!(imported.success, "{:?}", imported.errors);
    assert_eq!(imported.invoice.unwrap().items.len(), 70);
}

#[test]
fn spreadsheet_text_cannot_become_a_formula_and_unsafe_archives_are_rejected() {
    let payload = "=HYPERLINK(\"https://example.invalid\",\"text\")";
    let bytes = table(&[("value", "文本")], &[json!({"value":payload})], &check).unwrap();
    let mut workbook = open_workbook_auto_from_rs(Cursor::new(bytes)).unwrap();
    let range = workbook.worksheet_range_at(0).unwrap().unwrap();
    assert_eq!(range.get_value((1, 0)).unwrap().to_string(), payload);
    assert!(workbook.worksheet_formula("导出数据").unwrap().is_empty());
    let package = archive::Package(BTreeMap::from([("../escape.xml".into(), b"bad".to_vec())]))
        .finish(&check)
        .unwrap();
    assert!(archive::Package::open(&package, &check).is_err());
    assert!(
        xml::Node::parse(b"<!DOCTYPE x [<!ENTITY data SYSTEM 'file:///secret'>]><x>&data;</x>")
            .is_err()
    );
}

#[test]
fn audit_sized_workbooks_reopen_with_all_rows_and_support_cancellation() {
    let rows: Vec<_> = (0..50_000)
        .map(|index| json!({"id":index,"value":format!("审计 & 第 {index} 条")}))
        .collect();
    let bytes = table(&[("id", "编号"), ("value", "内容")], &rows, &check).unwrap();
    let mut workbook = open_workbook_auto_from_rs(Cursor::new(bytes)).unwrap();
    let range = workbook.worksheet_range_at(0).unwrap().unwrap();
    assert_eq!(range.height(), 50_001);
    assert_eq!(
        range.get_value((50_000, 1)).unwrap().to_string(),
        "审计 & 第 49999 条"
    );
    assert!(table(&[("id", "编号")], &rows, &|| Err("已取消".into())).is_err());
}

#[test]
fn import_ignores_empty_tail_records_but_rejects_real_out_of_bounds_content() {
    let fixture = include_bytes!("../tests/fixtures/last-row-formulas.xls");
    let mut workbook = open_workbook_auto_from_rs(Cursor::new(fixture)).unwrap();
    let formulas = workbook.worksheet_formula("Notes").unwrap();
    assert_eq!(formulas.get_value((65535, 9)).unwrap(), "H65536*I65536");
    assert!(formulas.get_value((65535, 10)).unwrap().ends_with("65536"));
    let imported = preview(fixture, "last-row-formulas.xls", None, "2026-09-29", &check).unwrap();
    assert!(imported.success, "{:?}", imported.errors);
    assert_eq!(imported.invoice.unwrap().items.len(), 3);
    let report = imported.analysis_report.unwrap();
    assert_eq!(report.selected_worksheet_name, "Items");
    assert_eq!(report.sheets[0].used_row_count, 11);
    assert_eq!(
        report.sheets[1].used_row_count, 1,
        "zero-only formula tails are outside the effective range"
    );
    let bytes = table(
        &[
            ("name", "英文品名"),
            ("style", "款号"),
            ("quantity", "数量"),
        ],
        &[json!({"name":"SHIRT", "style":"A-1", "quantity":3})],
        &check,
    )
    .unwrap();
    for (tail, succeeds) in [("   ", true), ("unexpected data", false)] {
        let mut package = archive::Package::open(&bytes, &check).unwrap();
        let sheet =
            String::from_utf8(package.get("xl/worksheets/sheet1.xml").unwrap().to_vec()).unwrap();
        let sheet = sheet.replace("</sheetData>", &format!("<row r=\"65536\"><c r=\"J65536\" t=\"inlineStr\"><is><t>{tail}</t></is></c></row></sheetData>"));
        package
            .0
            .insert("xl/worksheets/sheet1.xml".into(), sheet.into_bytes());
        let bytes = package.finish(&check).unwrap();
        let result = preview(&bytes, "empty-tail.xlsx", None, "2026-09-29", &check);
        if succeeds {
            let result = result.unwrap();
            assert!(result.success, "{:?}", result.errors);
            assert_eq!(result.invoice.unwrap().items.len(), 1);
            assert_eq!(result.analysis_report.unwrap().sheets[0].used_row_count, 2);
        } else {
            assert!(result.unwrap_err().contains("有效内容超出"));
        }
    }
}
