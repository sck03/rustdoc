#![cfg(feature = "invoice-transfer")]
#[path = "support/native_fixture.rs"]
mod native_fixture;
use export_doc_engine::{generated_api::*, invoice::InvoiceDraft};
use serde_json::{Value, json};

#[test]
fn invoice_transfer_previews_reject_concurrent_changes_replaced_files_and_reuse() {
    let fixture = native_fixture::Fixture::new();
    let invoice = fixture
        .client()
        .save_invoice(
            &InvoiceDraft::demo("2026-12-01", "PREVIEW-CONFLICT")
                .build()
                .unwrap(),
        )
        .unwrap();
    let export = || {
        fixture
            .client()
            .bytes(
                DOWNLOAD_INVOICE_TRANSFER_PACKAGE,
                &[("id", invoice.id.to_string())],
                &[],
                None,
                25 * 1024 * 1024,
            )
            .unwrap()
    };
    let bytes = export();
    let preview = || {
        fixture
            .client()
            .upload(
                PREVIEW_UPLOADED_INVOICE_TRANSFER_PACKAGE,
                &[],
                json!({}),
                "invoice.edpkg",
                &bytes,
            )
            .unwrap()["previewId"]
            .clone()
    };
    let import = |token: Value, action: &str, input: &[u8]| {
        fixture.client().upload(
            IMPORT_UPLOADED_INVOICE_TRANSFER_PACKAGE,
            &[],
            json!({"previewId":token,"conflictAction":action}),
            "invoice.edpkg",
            input,
        )
    };
    let first = preview();
    let second = preview();
    let path = fixture.root.join("local-preview.edpkg");
    std::fs::write(&path, &bytes).unwrap();
    let local = fixture.request(
        PREVIEW_INVOICE_TRANSFER_PACKAGE,
        None,
        Some(json!({"packagePath":path})),
    );
    let mut row = fixture.request(GET_INVOICE, Some(invoice.id), None);
    row["specialTerms"] = json!("Saved after the preview");
    fixture.request(UPDATE_INVOICE, Some(invoice.id), Some(row));
    for action in ["Overwrite", "AppendItems"] {
        assert_eq!(
            import(first.clone(), action, &bytes).unwrap_err().status,
            Some(409)
        );
    }
    let local_error = fixture.client().json::<Value>(IMPORT_INVOICE_TRANSFER_PACKAGE, &[], &[], Some(json!({"packagePath":path,"previewId":local["previewId"],"conflictAction":"Overwrite"}))).unwrap_err();
    assert_eq!(local_error.status, Some(409));
    assert_eq!(
        fixture.request(GET_INVOICE, Some(invoice.id), None)["specialTerms"],
        "Saved after the preview"
    );
    let current = preview();
    assert_eq!(
        import(current.clone(), "Overwrite", &export())
            .unwrap_err()
            .status,
        Some(409)
    );
    // A rejected transaction leaves its preview usable with the original file.
    import(current.clone(), "AppendItems", &bytes).unwrap();
    assert_eq!(
        import(current, "AppendItems", &bytes).unwrap_err().status,
        Some(409)
    );
    import(second, "NewInvoiceNo", &bytes).unwrap();
    let skipped = import(first, "Skip", &bytes).unwrap();
    assert_eq!(skipped["result"]["invoiceId"], invoice.id);
    assert_eq!(fixture.request(LIST_INVOICES, None, None)["totalCount"], 2);
    let other = native_fixture::Fixture::new();
    assert!(
        other
            .client()
            .upload(
                IMPORT_UPLOADED_INVOICE_TRANSFER_PACKAGE,
                &[],
                json!({"previewId":preview(),"conflictAction":"Skip"}),
                "invoice.edpkg",
                &bytes
            )
            .is_err()
    );
}
