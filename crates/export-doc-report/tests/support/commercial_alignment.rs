use super::*;

fn attribute(node: &str, name: &str) -> f32 {
    node.split(&format!("{name}=\""))
        .nth(1)
        .unwrap()
        .split('"')
        .next()
        .unwrap()
        .parse()
        .unwrap()
}

// The last-page totals are positioned with a following-footer group transform.
fn nodes<'a>(svg: &'a str, tag: &str) -> Vec<(&'a str, f32)> {
    let mut stack = vec![0.];
    let mut result = Vec::new();
    for node in svg.split('<').skip(1) {
        if node.starts_with("g ") {
            let offset = node
                .split("transform=\"translate(0 ")
                .nth(1)
                .and_then(|v| v.split(')').next())
                .and_then(|v| v.parse::<f32>().ok())
                .unwrap_or(0.);
            stack.push(stack.last().unwrap() + offset);
        } else if node.starts_with("/g>") {
            stack.pop();
        } else if node.starts_with(&format!("{tag} ")) {
            result.push((node, *stack.last().unwrap()));
        }
    }
    result
}

fn text_y(svg: &str, text: &str) -> f32 {
    nodes(svg, "text")
        .into_iter()
        .filter(|(node, _)| node.ends_with(&format!(">{text}")))
        .map(|(node, offset)| attribute(node, "y") + offset)
        .min_by(f32::total_cmp)
        .unwrap_or_else(|| panic!("Missing text: {text}"))
}

fn horizontal_between(svg: &str, start: f32, end: f32) -> bool {
    nodes(svg, "line").into_iter().any(|(node, offset)| {
        let y = attribute(node, "y1") + offset;
        (y - attribute(node, "y2") - offset).abs() < 0.001 && y > start && y < end
    })
}

fn invoice_column_bounds(id: &str) -> (f32, f32) {
    let design = Builtin::Invoice.design().unwrap();
    let (element, table) = design
        .layers
        .iter()
        .flat_map(|layer| &layer.elements)
        .find_map(|element| match &element.kind {
            Kind::Flow {
                block: ReportBlock::DetailTable(table),
                ..
            } => Some((element, table)),
            _ => None,
        })
        .unwrap();
    let side = table.side_band.as_ref().map_or(0., |band| band.width_mm);
    let available = element.width_hundredth_mm as f32 / 100. - side;
    let total: f32 = table.columns.iter().map(|column| column.width_mm).sum();
    let mut left = element.x_hundredth_mm as f32 / 100. + side;
    for column in &table.columns {
        let right = left + available * column.width_mm / total;
        if column.id == id {
            return (left, right);
        }
        left = right;
    }
    panic!("Missing invoice column: {id}");
}

#[test]
fn customer_name_and_three_address_lines_share_one_print_size() {
    let mut data = invoice(1);
    let name = "NORTHSHORE TRADING LTD.";
    let address = [
        "Warehouse 16, Riverside Business Park",
        "28 River Street, London",
        "United Kingdom",
    ];
    data.root["Customer"] = json!({"CustomerNameEN": name, "AddressEN": address.join("\n")});
    for (template, next_section) in [
        (Builtin::Invoice, 65.),
        (Builtin::PackingList, 65.),
        (Builtin::Contract, 60.),
    ] {
        let document = render_builtin(template, &data, &AtomicBool::new(false)).unwrap();
        let texts = nodes(&document.pages[0].svg, "text");
        let mut previous = 0.;
        for line in std::iter::once(name).chain(address) {
            let suffix = format!(">{line}");
            let (node, offset) = texts
                .iter()
                .find(|(node, _)| node.ends_with(&suffix))
                .unwrap_or_else(|| panic!("{template:?}: missing {line}"));
            let y = attribute(node, "y") + offset;
            assert!((attribute(node, "font-size") - 8. * 25.4 / 72.).abs() < 0.001);
            assert!(y - previous > 3.5, "{template:?}: overlapping {line}");
            previous = y;
        }
        assert!(
            previous + 1. < next_section,
            "{template:?}: address overflow"
        );
    }
}

#[test]
fn packing_stamp_follows_totals_and_contract_stamp_meets_seller_signature() {
    for rows in [1, 36] {
        let mut data = invoice(rows);
        data.images.insert(
            "doc_seal_path".into(),
            export_doc_report::RasterImage {
                media_type: "image/png".into(),
                bytes: include_bytes!("../../../../tests/ReportTemplateFixtures/sample-seal.png")
                    .to_vec(),
            },
        );
        for template in [Builtin::PackingList, Builtin::Contract] {
            let document = render_builtin(template, &data, &AtomicBool::new(false)).unwrap();
            assert!(
                document
                    .pages
                    .iter()
                    .take(document.pages.len() - 1)
                    .all(|page| nodes(&page.svg, "image").is_empty())
            );
            let last = &document.pages.last().unwrap().svg;
            let (image, offset) = nodes(last, "image")[0];
            let top = attribute(image, "y") + offset;
            assert_eq!(attribute(image, "height"), 35.);
            assert!(
                top + attribute(image, "height") <= 280.,
                "stamp must leave room for fixed page numbering"
            );
            if template == Builtin::PackingList {
                let gap = top - text_y(last, "TOTAL:");
                assert!(
                    gap > 0. && gap < 15.,
                    "stamp must follow rows, not blank table fill: {gap}"
                );
            } else {
                let gap = text_y(last, "卖方签字：") - top - attribute(image, "height");
                assert!(
                    (-4. ..=4.).contains(&gap),
                    "stamp must meet the seller signature line: {gap}"
                );
            }
        }
    }
}

#[test]
fn invoice_special_terms_follow_totals_only_on_the_last_page_when_nonblank() {
    for rows in [1, 36] {
        let mut data = invoice(rows);
        for blank in [json!(null), json!(""), json!(" \t\n　")] {
            data.root["Invoice"]["specialTerms"] = blank;
            let document =
                render_builtin(Builtin::Invoice, &data, &AtomicBool::new(false)).unwrap();
            assert!(
                document
                    .pages
                    .iter()
                    .all(|page| !page.svg.contains("Special Terms"))
            );
        }
        data.root["Invoice"]["specialTerms"] = json!("DELIVERY BY APPOINTMENT\nKEEP DRY");
        let document = render_builtin(Builtin::Invoice, &data, &AtomicBool::new(false)).unwrap();
        let last = &document.pages.last().unwrap().svg;
        assert!(
            document
                .pages
                .iter()
                .take(document.pages.len() - 1)
                .all(|page| !page.svg.contains("Special Terms"))
        );
        assert!(text_y(last, "Special Terms: DELIVERY BY APPOINTMENT") > text_y(last, "TOTAL:"));
        assert!(text_y(last, "KEEP DRY") > text_y(last, "Special Terms: DELIVERY BY APPOINTMENT"));
        assert!(text_y(last, "KEEP DRY") < 280.);
    }
}

#[test]
fn commercial_headers_and_packing_frame_survive_paging_and_roundtrip() {
    for template in [Builtin::Invoice, Builtin::PackingList] {
        let source = serde_json::to_string(&template.design().unwrap()).unwrap();
        let design = export_doc_domain::designer::Design::from_source(&source).unwrap();
        for count in [1, 36] {
            let data = invoice(count);
            let document =
                export_doc_report::render_design(&data, &design, &AtomicBool::new(false)).unwrap();
            for (page_index, page) in document.pages.iter().enumerate() {
                for label in ["Invoice No.:", "Contract No.:", "Date:"] {
                    let node = nodes(&page.svg, "text")
                        .into_iter()
                        .find(|(n, _)| n.ends_with(&format!(">{label}")))
                        .unwrap()
                        .0;
                    assert!((attribute(node, "x") - 161.7).abs() < 0.02);
                    assert!(node.contains("text-anchor=\"end\""));
                }
                if template == Builtin::PackingList {
                    let frame_bottom = nodes(&page.svg, "line")
                        .iter()
                        .filter(|(node, _)| {
                            (attribute(node, "x1") - 15.).abs() < 0.01
                                && (attribute(node, "x2") - 15.).abs() < 0.01
                        })
                        .map(|(node, _)| attribute(node, "y2"))
                        .fold(0., f32::max);
                    let footer_top = if page_index + 1 == document.pages.len() {
                        245.
                    } else {
                        280.
                    };
                    assert!(
                        frame_bottom >= 220. && frame_bottom <= footer_top,
                        "packing frame must fill its design height and leave room for the footer"
                    );
                    for x in [15., 47., 195.] {
                        assert!(
                            nodes(&page.svg, "line")
                                .into_iter()
                                .any(|(n, _)| (attribute(n, "x1") - x).abs() < 0.01
                                    && (attribute(n, "x2") - x).abs() < 0.01
                                    && (attribute(n, "y2") - frame_bottom).abs() < 0.01
                                    && attribute(n, "y1") < 80.),
                            "packing column {x} must reach the frame bottom"
                        );
                    }
                    assert!(
                        !nodes(&page.svg, "line").into_iter().any(|(n, _)| {
                            let x = attribute(n, "x1");
                            x > 47.01
                                && x < 194.99
                                && (x - attribute(n, "x2")).abs() < 0.01
                                && (attribute(n, "y1") - attribute(n, "y2")).abs() > 0.01
                        }),
                        "packing must not draw internal goods-column separators"
                    );
                }
            }
            let last = &document.pages.last().unwrap().svg;
            if template == Builtin::PackingList {
                for (field, unit) in [
                    ("Invoice.TotalGrossWeight", "KGS"),
                    ("Invoice.TotalNetWeight", "KGS"),
                    ("Invoice.TotalVolume", "CBM"),
                ] {
                    let text = format!(">{}{unit}", data.text(field));
                    assert!(
                        nodes(last, "text")
                            .iter()
                            .any(|(n, _)| n.ends_with(&text) && n.contains("font-weight=\"700\"")),
                        "packing total must include its unit: {text}"
                    );
                }
            }
            let total = text_y(last, "TOTAL:");
            assert!(nodes(last, "line").into_iter().any(|(n, offset)| {
                n.contains("stroke-dasharray=\"1.1 0.7\"")
                    && (attribute(n, "x1") - 47.).abs() < 0.01
                    && (attribute(n, "x2") - 195.).abs() < 0.01
                    && total - attribute(n, "y1") - offset > 0.
                    && total - attribute(n, "y1") - offset < 10.
            }));
        }
    }
}

#[test]
fn commercial_rows_have_no_dividers_and_values_share_the_lower_baseline() {
    for template in [Builtin::Invoice, Builtin::PackingList] {
        let mut data = invoice(2);
        data.root["items"][0]["styleNo"] = json!("LOWER-1");
        data.root["items"][1]["styleNo"] = json!("LOWER-2");
        let document = render_builtin(template, &data, &AtomicBool::new(false)).unwrap();
        let svg = &document.pages[0].svg;
        assert!(
            !svg.contains("#f2f2f2"),
            "commercial headers must have a white background"
        );
        let marks = nodes(svg, "text")
            .into_iter()
            .find(|(node, _)| node.ends_with(">唛头 / Marks"))
            .unwrap()
            .0;
        assert!(marks.contains("font-weight=\"700\""));
        if template == Builtin::PackingList {
            assert!(
                (text_y(svg, "唛头 / Marks") - text_y(svg, "货品名称 / Description")).abs() < 0.02
            );
            let header_bottom = nodes(svg, "line").into_iter().find(|(node, offset)| {
                let y = attribute(node, "y1") + offset;
                attribute(node, "x1") == 15.
                    && attribute(node, "x2") == 47.
                    && y > text_y(svg, "唛头 / Marks")
                    && y < text_y(svg, "LOWER-1")
            });
            assert!(
                header_bottom.is_some(),
                "marks header needs its own bottom rule"
            );
        }
        let baseline = text_y(svg, "LOWER-1");
        for value in if template == Builtin::Invoice {
            vec!["20CTNS", "1000PCS", "USD4.50", "USD4500.00"]
        } else {
            vec!["20CTNS", "1000PCS", "250KGS", "230KGS", "1.2CBM"]
        } {
            assert!(
                (baseline - text_y(svg, value)).abs() < 0.02,
                "{}: {value}, expected y={baseline}, actual y={}",
                template.label(),
                text_y(svg, value)
            );
        }
        let next = text_y(svg, "LOWER-2");
        let total_y = text_y(svg, "TOTAL:");
        let total_border = nodes(svg, "line")
            .into_iter()
            .filter_map(|(node, offset)| {
                let y = attribute(node, "y1") + offset;
                ((y - attribute(node, "y2") - offset).abs() < 0.001 && y < total_y).then_some(y)
            })
            .fold(0.0_f32, f32::max);
        assert!(
            total_y - total_border >= 4.9,
            "TOTAL must retain its increased top padding"
        );
        assert!(
            !horizontal_between(svg, baseline, next),
            "{}",
            template.label()
        );
        let mut design = template.design().unwrap();
        if let Kind::Flow {
            block: ReportBlock::DetailTable(table),
            ..
        } = &mut design.layers[1].elements[0].kind
        {
            table.row_separators = Some(true);
        }
        let bordered =
            export_doc_report::render_design(&data, &design, &AtomicBool::new(false)).unwrap();
        if template == Builtin::PackingList {
            assert!(horizontal_between(&bordered.pages[0].svg, baseline, next));
        }
    }
}

#[test]
fn invoice_amount_header_rule_is_not_covered_by_document_fields() {
    let (left, right) = invoice_column_bounds("amount");
    for count in [1, 36] {
        let mut data = invoice(count);
        data.root["Invoice"]["tradeTerms"] = json!("FOB");
        let document = render_builtin(Builtin::Invoice, &data, &AtomicBool::new(false)).unwrap();
        for page in &document.pages {
            let svg = &page.svg;
            let header_bottom = text_y(svg, "Amount");
            let first_amount = text_y(svg, "USD4500.00");
            let (rule, offset) = nodes(svg, "line")
                .into_iter()
                .find(|(node, offset)| {
                    (attribute(node, "x1") - left).abs() < 0.01
                        && (attribute(node, "x2") - right).abs() < 0.01
                        && (attribute(node, "y1") - attribute(node, "y2")).abs() < 0.01
                        && attribute(node, "y1") + offset > header_bottom
                        && attribute(node, "y1") + offset < first_amount
                })
                .expect("amount header must have a complete bottom rule");
            // Header and first row can redraw the same shared edge. Check its final paint.
            let rule_position = svg.rfind(rule).unwrap();
            let rule_y = attribute(rule, "y1") + offset;
            for (rect, offset) in nodes(svg, "rect") {
                if svg.find(rect).unwrap() < rule_position {
                    continue;
                }
                let x = attribute(rect, "x");
                let y = attribute(rect, "y") + offset;
                let covers = x < right
                    && x + attribute(rect, "width") > left
                    && y < rule_y + 0.1
                    && y + attribute(rect, "height") > rule_y - 0.1;
                assert!(
                    !covers,
                    "a later field background obscures the amount header rule at {rule_y}: {rect} (offset {offset})"
                );
            }
        }
    }
}

#[test]
fn invoice_amount_stays_with_price_when_po_is_empty_or_style_wraps() {
    for (po, style) in [
        ("", "STYLE".to_owned()),
        ("PO-ALIGN", "VERY-LONG-STYLE-".repeat(12)),
    ] {
        let mut data = invoice(1);
        data.root["Invoice"]["totalAmount"] = json!(9000);
        data.root["items"][0]["poNumber"] = json!(po);
        data.root["items"][0]["styleNo"] = json!(style);
        let document = render_builtin(Builtin::Invoice, &data, &AtomicBool::new(false)).unwrap();
        let svg = &document.pages[0].svg;
        assert!((text_y(svg, "USD4.50") - text_y(svg, "USD4500.00")).abs() < 0.02);
    }
}

#[test]
fn commercial_total_labels_keep_the_first_column_alignment() {
    for (template, left) in [
        (Builtin::Invoice, 48.5),
        (Builtin::PackingList, 48.5),
        (Builtin::Contract, 16.5),
    ] {
        let document = render_builtin(template, &invoice(2), &AtomicBool::new(false)).unwrap();
        let label = nodes(&document.pages.last().unwrap().svg, "text")
            .into_iter()
            .find(|(node, _)| node.ends_with(">TOTAL:"))
            .unwrap()
            .0;
        assert!((attribute(label, "x") - left).abs() < 0.01, "{template:?}");
    }
}

#[test]
fn invoice_detail_component_and_totals_share_columns_and_baseline() {
    let data = invoice(2);
    let document = render_builtin(Builtin::Invoice, &data, &AtomicBool::new(false)).unwrap();
    let svg = &document.pages[0].svg;
    let x = |value: &str| {
        attribute(
            nodes(svg, "text")
                .into_iter()
                .find(|(node, _)| node.ends_with(&format!(">{value}")))
                .unwrap()
                .0,
            "x",
        )
    };
    for (detail, total, column) in [
        ("20CTNS", "40CTNS", "cartons"),
        ("1000PCS", "2000PCS", "quantity"),
    ] {
        let anchor = invoice_column_bounds(column).1 - 1.5;
        assert!((x(total) - anchor).abs() < 0.01);
        assert!((x(total) - x(detail)).abs() < 0.01);
        assert!((text_y(svg, "TOTAL:") - text_y(svg, total)).abs() < 0.01);
    }
    assert!((x("USD4500.00") - x("USD9000.00")).abs() < 0.01);
    assert!((text_y(svg, "TOTAL:") - text_y(svg, "USD9000.00")).abs() < 0.01);
    let design = Builtin::Invoice.design().unwrap();
    assert_eq!(
        design
            .layers
            .iter()
            .flat_map(|layer| &layer.elements)
            .filter(|element| matches!(
                &element.kind,
                Kind::Flow {
                    block: ReportBlock::DetailTable(_),
                    ..
                }
            ))
            .count(),
        1
    );
    assert!(
        !design
            .layers
            .iter()
            .flat_map(|layer| &layer.elements)
            .any(|element| element.is_product())
    );
}

#[test]
fn invoice_grouped_totals_keep_each_number_and_unit_on_the_same_line() {
    let mut draft = InvoiceDraft::demo("2026-09-16", "UNIT-TOTALS")
        .build()
        .unwrap();
    draft.items[1].ctn_unit_en = "BOXES".into();
    draft.items[1].unit_en = "SETS".into();
    let data = ReportData::invoice(&draft, json!({}), json!({}), false).unwrap();
    assert_eq!(data.text("total_by_ctn_unit.Value"), "12\n28");
    assert_eq!(data.text("total_by_ctn_unit.Key"), "BOXES\nCTNS");
    assert_eq!(data.text("total_by_qty_unit.Value"), "1400\n600");
    assert_eq!(data.text("total_by_qty_unit.Key"), "PCS\nSETS");
    let rendered = render_builtin(Builtin::Invoice, &data, &AtomicBool::new(false)).unwrap();
    let svg = &rendered.pages.last().unwrap().svg;
    let totals: Vec<_> = nodes(svg, "text")
        .into_iter()
        .filter(|(node, _)| node.contains("font-weight=\"700\""))
        .collect();
    for (value, column) in [
        ("12BOXES", "cartons"),
        ("28CTNS", "cartons"),
        ("1400PCS", "quantity"),
        ("600SETS", "quantity"),
    ] {
        let anchor = invoice_column_bounds(column).1 - 1.5;
        let (node, _) = totals
            .iter()
            .find(|(node, _)| node.ends_with(&format!(">{value}")))
            .unwrap();
        assert!((attribute(node, "x") - anchor).abs() < 0.01);
    }
}
