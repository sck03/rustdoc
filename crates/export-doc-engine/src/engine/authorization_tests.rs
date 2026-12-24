use super::*;
use crate::engine::test_support::ScratchDirectory;
use crate::engine::test_support::TestService;

#[test]
fn migration_fences_block_store_open_before_database_initialization() {
    let directory = ScratchDirectory::new();
    let root = &directory.0;
    for (index, marker) in [
        export_doc_storage::maintenance::DATA_ROOT_MIGRATION_PENDING_FILE,
        export_doc_storage::maintenance::DATA_ROOT_MIGRATION_REDIRECT_FILE,
    ]
    .into_iter()
    .enumerate()
    {
        let paths = RuntimePaths::server(&root, &root.join(format!("Data{index}"))).unwrap();
        std::fs::write(
            paths.data_root.join(marker),
            b"damaged marker must also block opening",
        )
        .unwrap();
        assert_eq!(store::Store::open(&paths).err().unwrap().status, Some(503));
        assert!(!paths.sqlite_database_path().exists());
    }
}

fn fixture() -> (ScratchDirectory, TestService, store::Actor) {
    let root = ScratchDirectory::new();
    let service = root.service();
    let admin = auth::current_actor(&service.store, 1).unwrap();
    (root, service, admin)
}

#[test]
fn worklist_refreshes_a_revoked_actor_inside_its_read_snapshot() {
    let (_root, service, admin) = fixture();
    let mut account=accounts::save(&service.store,&admin,0,json!({"username":"worklist-reader","fullName":"待办阅览员","role":"User","companyScope":"DEFAULT","departmentId":"GENERAL","isActive":true,"resetPassword":"Worklist-Snapshot-2026","permissionGrants":[{"resourceKey":"document.invoices","action":"view","dataScope":"company"},{"resourceKey":"document.invoices","action":"operate","dataScope":"company"}]})).unwrap()["user"].clone();
    let stale = auth::current_actor(&service.store, account["id"].as_i64().unwrap()).unwrap();
    assert!(worklist::query(&service.store, &stale, &Default::default(), &[]).is_ok());
    account["expectedVersion"] = account["versionNumber"].clone();
    account["isActive"] = json!(false);
    accounts::save(&service.store, &admin, stale.id, account).unwrap();
    assert!(worklist::query(&service.store, &stale, &Default::default(), &[]).is_err());
}

#[test]
fn supplier_overview_refreshes_scope_and_revocation_inside_the_read_snapshot() {
    let (_root, service, admin) = fixture();
    service
        .store
        .transaction(|tx| {
            let mut supplier = contracts::initial(contracts::schema("ApiSupplierCompanyDto"));
            supplier["name"] = json!("隔离供应商");
            store::save(tx, "suppliers", 0, supplier, None, &admin, "create")?;
            Ok(())
        })
        .unwrap();
    let mut account = accounts::save(&service.store, &admin, 0, json!({"username":"supplier-reader","fullName":"评价阅览员","role":"OfficeEmployee","companyScope":"DEFAULT","departmentId":"GENERAL","isActive":true,"resetPassword":"Supplier-Snapshot-2026","permissionGrants":[{"resourceKey":"sales.supplier-assessments","action":"view","dataScope":"company"}]})).unwrap()["user"].clone();
    let stale = auth::current_actor(&service.store, account["id"].as_i64().unwrap()).unwrap();
    assert_eq!(
        supplier_overview::query(&service.store, &stale, &[]).unwrap()["totalSuppliers"],
        1
    );
    account["expectedVersion"] = account["versionNumber"].clone();
    account["permissionGrants"][0]["dataScope"] = json!("own");
    account = accounts::save(&service.store, &admin, stale.id, account).unwrap()["user"].clone();
    assert_eq!(
        supplier_overview::query(&service.store, &stale, &[]).unwrap()["totalSuppliers"],
        0
    );
    account["expectedVersion"] = account["versionNumber"].clone();
    account["permissionGrants"] = json!([]);
    accounts::save(&service.store, &admin, stale.id, account).unwrap();
    assert_eq!(
        supplier_overview::query(&service.store, &stale, &[])
            .unwrap_err()
            .status,
        Some(403)
    );
}

#[test]
fn exact_product_lookup_is_independent_of_fuzzy_pages_and_keeps_visibility() {
    let (_root, service, admin) = fixture();
    service
        .store
        .transaction(|tx| {
            for code in
                std::iter::once("ÉX-1".to_owned()).chain((0..51).map(|n| format!("A{n:02}-ÉX-1")))
            {
                let mut row = contracts::initial(contracts::schema("ApiProductDto"));
                row["productCode"] = json!(code);
                row["nameCN"] = json!("商品");
                store::save(
                    tx,
                    "products",
                    0,
                    row,
                    Some(store::normalize(&code)),
                    &admin,
                    "create",
                )?;
            }
            Ok(())
        })
        .unwrap();
    let resource = catalog::RESOURCES
        .iter()
        .find(|resource| resource.key == "products")
        .unwrap();
    let query = [
        ("productCode", " e\u{301}x-1 ".into()),
        ("pageSize", "1".into()),
    ];
    let exact =
        records::list(&service.store, &admin, resource, LIST_PRODUCTS, &query, &[]).unwrap();
    assert_eq!(exact["totalCount"], 1);
    assert_eq!(exact["items"][0]["productCode"], "ÉX-1");
    let account = accounts::save(
        &service.store,
        &admin,
        0,
        json!({
            "username":"product-reader", "fullName":"商品阅览员", "role":"User",
            "companyScope":"DEFAULT", "departmentId":"GENERAL", "isActive":true,
            "resetPassword":"Product-Test-2026", "permissionGrants":[
                {"resourceKey":"document.master-data","action":"view","dataScope":"own"}
            ]
        }),
    )
    .unwrap()["user"]
        .clone();
    let own_reader = auth::current_actor(&service.store, account["id"].as_i64().unwrap()).unwrap();
    assert!(
        own_reader
            .grants
            .iter()
            .any(|grant| grant.resource_key == "common.product-reference"
                && grant.action == "view"
                && grant.data_scope == "own")
    );
    let hidden = records::list(
        &service.store,
        &own_reader,
        resource,
        LIST_PRODUCTS,
        &query,
        &[],
    )
    .unwrap();
    assert_eq!(hidden["totalCount"], 0);
    assert_eq!(hidden["items"], json!([]));
    let mut revoked = account;
    revoked["expectedVersion"] = revoked["versionNumber"].clone();
    revoked["permissionGrants"] = json!([]);
    accounts::save(&service.store, &admin, own_reader.id, revoked).unwrap();
    assert_eq!(
        records::list(
            &service.store,
            &own_reader,
            resource,
            LIST_PRODUCTS,
            &query,
            &[]
        )
        .unwrap_err()
        .status,
        Some(403)
    );
}

#[test]
fn queued_writes_refresh_permissions_before_the_transaction() {
    let (_root, service, admin) = fixture();
    let saved = accounts::save(&service.store, &admin, 0, json!({"username":"revoked","fullName":"待停用账号","role":"Admin","companyScope":"DEFAULT","departmentId":"GENERAL","isActive":true,"resetPassword":"Revocation-Test-2026"})).unwrap();
    let mut account = saved["user"].clone();
    let id = account["id"].as_i64().unwrap();
    let stale = auth::current_actor(&service.store, id).unwrap();
    account["expectedVersion"] = account["versionNumber"].clone();
    account["role"] = json!("OfficeEmployee");
    account = accounts::save(&service.store, &admin, id, account).unwrap()["user"].clone();
    #[cfg(feature = "invoice-transfer")]
    for operation in [
        DOWNLOAD_INVOICE_TRANSFER_PACKAGE,
        SAVE_INVOICE_TRANSFER_PACKAGE_TO_PATH,
    ] {
        assert_eq!(
            invoice_transfer::handle(
                &service,
                &stale,
                operation,
                &[("id", "9999999".into())],
                &json!({})
            )
            .unwrap_err()
            .status,
            Some(403)
        );
    }
    for operation in [
        QUERY_CRM_CONTACTS,
        QUERY_SUPPLIER_PRODUCT_LINKS,
        LIST_SUPPLIER_ASSESSMENTS,
    ] {
        let parameters = if operation == QUERY_CRM_CONTACTS {
            vec![("customerId", "9999999".into())]
        } else {
            vec![("supplierId", "9999999".into())]
        };
        assert_eq!(
            related_records::handle(
                &service.store,
                &stale,
                &service.clock,
                operation,
                &parameters,
                &[],
                &json!({})
            )
            .unwrap_err()
            .status,
            Some(403)
        );
    }
    for operation in [CREATE_HS_CODE, COMMIT_HS_CODE_CLEANUP] {
        assert_eq!(
            hs::handle(&service, &stale, operation, &[], &[], &json!({}))
                .unwrap_err()
                .status,
            Some(403)
        );
    }
    #[cfg(feature = "excel")]
    {
        for operation in [
            IMPORT_CRM_CUSTOMERS,
            IMPORT_SUPPLIERS,
            EXPORT_CRM_CUSTOMERS,
            EXPORT_SUPPLIERS,
        ] {
            assert_eq!(
                party_files::handle(&service, &stale, operation, &[], &json!({}))
                    .unwrap_err()
                    .status,
                Some(403)
            );
        }
        for operation in [PREVIEW_CRM_CUSTOMER_IMPORT, PREVIEW_SUPPLIER_IMPORT] {
            assert_eq!(
                party_files::upload(
                    &service,
                    &stale,
                    operation,
                    "party.csv",
                    "客户名称,供应商名称\n客户,供应商".as_bytes()
                )
                .unwrap_err()
                .status,
                Some(403)
            );
        }
    }
    assert_eq!(
        packing::handle(
            &service,
            &stale,
            SAVE_CONTAINER_PACKING_CONTAINER_TYPE,
            &[],
            &[],
            &json!({})
        )
        .unwrap_err()
        .status,
        Some(403)
    );
    #[cfg(feature = "single-window")]
    assert_eq!(
        single_window::handle(
            &service,
            &stale,
            SAVE_CUSTOMS_COO_DOCUMENT,
            &[("invoiceId", "1".into())],
            &[],
            &json!({})
        )
        .unwrap_err()
        .status,
        Some(403)
    );
    #[cfg(feature = "mail")]
    assert_eq!(email_templates::handle(&service,&stale,CREATE_EMAIL_TEMPLATE,&[],&[],&json!({"name":"撤权模板","subject":"不应保存","bodyHtml":"<p>正文</p>","expectedVersion":0})).unwrap_err().status,Some(403));
    let attempted = json!({"username":"unauthorized","fullName":"不应创建","role":"Admin","companyScope":"DEFAULT","departmentId":"GENERAL","isActive":true,"resetPassword":"Revocation-Test-2026"});
    assert_eq!(
        accounts::save(&service.store, &stale, 0, attempted)
            .unwrap_err()
            .status,
        Some(403)
    );
    let called = std::cell::Cell::new(false);
    for operation in [CREATE_REPORT_TEMPLATE, CREATE_USER_REPORT_TEMPLATE] {
        let body = json!({"reportType":"ExportDocument","name":"撤权后不得新建","displayName":"撤权后不得新建","contentHtml":""});
        let result = if operation == CREATE_REPORT_TEMPLATE {
            report_template_files::handle(&service, &stale, operation, &[], &[], &body)
        } else {
            report_templates::handle(&service, &stale, operation, &[], &[], &body)
        };
        assert_eq!(result.unwrap_err().status, Some(403));
    }
    account["expectedVersion"] = account["versionNumber"].clone();
    account["isActive"] = json!(false);
    accounts::save(&service.store, &admin, id, account).unwrap();
    assert_eq!(
        service
            .store
            .transaction_as(&stale, |_, _| {
                called.set(true);
                Ok(())
            })
            .unwrap_err()
            .status,
        Some(403)
    );
    assert!(!called.get());
    assert_eq!(
        custom_options::handle(
            &service.store,
            &stale,
            SAVE_CUSTOM_OPTION,
            &[("optionType", "PaymentMethod".into())],
            &json!({"value":"撤权后不得写入"})
        )
        .unwrap_err()
        .status,
        Some(403)
    );
}

#[test]
fn opportunity_details_reject_dangling_products_while_dashboard_uses_only_summary_fields() {
    let (_root, service, admin) = fixture();
    service
        .store
        .transaction(|tx| {
            let customer = store::save(
                tx,
                "crm-customers",
                0,
                json!({"name":"遗留关联客户"}),
                None,
                &admin,
                "create",
            )?;
            let mut row = contracts::initial(contracts::schema("ApiSalesOpportunityDto"));
            row["crmCustomerId"] = customer["id"].clone();
            row["productId"] = json!(i64::MAX);
            row["stage"] = json!("线索");
            row["estimatedAmount"] = json!("0");
            row["expectedCloseDate"] = json!(service.clock.now().unwrap().today);
            store::save(tx, "opportunities", 0, row, None, &admin, "create")?;
            Ok(())
        })
        .unwrap();
    assert_eq!(
        sales::handle(
            &service.store,
            &admin,
            QUERY_SALES_OPPORTUNITIES,
            &[],
            &[],
            &json!({})
        )
        .unwrap_err()
        .status,
        Some(404)
    );
    let summary = crm_dashboard::query(&service.store, &admin, &service.clock).unwrap();
    assert_eq!(
        summary["upcomingOpportunityClosings"]
            .as_array()
            .unwrap()
            .len(),
        1
    );
    assert!(
        summary["upcomingOpportunityClosings"][0]
            .get("productId")
            .is_none()
    );
    assert!(
        summary["upcomingOpportunityClosings"][0]
            .get("productName")
            .is_none()
    );
}
