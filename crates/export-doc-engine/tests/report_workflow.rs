#[cfg(test)]
#[path = "../../../tests/ReportTemplateFixtures/designer_fixture.rs"]
mod fixture;

#[path = "support/native_fixture.rs"]
mod native_fixture;
use base64::{Engine, engine::general_purpose::STANDARD};
use export_doc_engine::{
    contracts,
    designer::{Design, field_catalog},
    generated_api::*,
    invoice::InvoiceDraft,
    paths::{RuntimePaths, nonce},
    template,
};
use export_doc_report::Builtin;
use native_fixture::ApiClient;
#[path = "support/jobs.rs"]
pub mod jobs;
use serde_json::{Value, json};
use std::{
    fs,
    io::{Cursor, Read},
    path::PathBuf,
    sync::atomic::AtomicBool,
};
#[path = "support/invoice_preview_contract.rs"]
mod invoice_preview_contract;
#[path = "support/private_template_output.rs"]
mod private_template_output;
#[path = "support/report_resource_contract.rs"]
mod resource_contract;

// Independent business fixtures share the process-wide renderer. Exercise its
// contention separately in the HTTP capacity regression, not between scenarios.
fn report_scenario() -> std::sync::MutexGuard<'static, ()> {
    static SCENARIO: std::sync::Mutex<()> = std::sync::Mutex::new(());
    SCENARIO
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
}

#[test]
fn template_metadata_pages_and_history_keep_content_in_detail_only() {
    let _scenario = report_scenario();
    let fixture = Fixture::new();
    let mut ids = vec![];
    for name in ["C-目录", "A-目录", "B-目录"] {
        let created = fixture.create(
            CREATE_USER_REPORT_TEMPLATE,
            json!({"reportType":"ExportDocument","name":name,"contentHtml":""}),
        );
        ids.push(created["id"].to_string());
    }
    let values = [
        ("reportType", "ExportDocument".into()),
        ("pageSize", "1".into()),
        ("pageNumber", "2".into()),
        ("keyword", "目录".into()),
    ];
    let page = fixture.request(LIST_USER_REPORT_TEMPLATES, &[], &values, None);
    assert_eq!(page["totalCount"], 3);
    assert_eq!(page["items"][0]["name"], "B-目录");
    assert!(page["items"][0].get("contentHtml").is_none());
    let parameters = [("id", ids[2].clone())];
    let detail = fixture.request(GET_USER_REPORT_TEMPLATE, &parameters, &[], None);
    assert!(!detail["contentHtml"].as_str().unwrap().is_empty());
    fixture.request(
        PUBLISH_USER_REPORT_TEMPLATE,
        &parameters,
        &[],
        Some(json!({"expectedVersion":detail["versionNumber"]})),
    );
    let history = fixture.request(
        LIST_USER_REPORT_TEMPLATE_VERSIONS,
        &parameters,
        &[("pageSize", "1".into()), ("pageNumber", "2".into())],
        None,
    );
    assert_eq!(history["totalCount"], 2);
    assert_eq!(history["items"][0]["versionNumber"], 1);
    assert!(history["items"][0].get("contentHtml").is_none());
    assert!(history["items"][0].get("content").is_none());
    assert_eq!(history["items"][0]["canRestore"], true);
}

#[test]
fn original_react_empty_template_requests_create_server_drafts_and_keep_empty_updates_invalid() {
    let _scenario = report_scenario();
    let fixture = Fixture::new();
    for kind in ["ExportDocument", "PaymentVoucher"] {
        let created = fixture.create(
            CREATE_USER_REPORT_TEMPLATE,
            json!({"reportType":kind,"name":format!("空白模板-{kind}"),"contentHtml":""}),
        );
        let content = created["contentHtml"].as_str().unwrap();
        let mut design = Design::from_source(content).unwrap();
        assert_eq!(design.report_type, kind);
        assert_eq!(created["status"], "Draft");
        assert_eq!(created["shareScope"], "Private");
        let id = created["id"].as_i64().unwrap();
        let parameters = [("id", id.to_string())];
        let invalid = fixture.client().json::<Value>(SAVE_USER_REPORT_TEMPLATE_DRAFT, &parameters, &[],
            Some(json!({"reportType":kind,"name":"不能清空","contentHtml":"  ","expectedVersion":created["versionNumber"]})));
        assert_eq!(invalid.unwrap_err().status, Some(400));
        let unchanged = fixture.request(GET_USER_REPORT_TEMPLATE, &parameters, &[], None);
        assert_eq!(unchanged["contentHtml"], created["contentHtml"]);
        let fields: ApiReportTemplateFieldCatalogResponse =
            serde_json::from_value(fixture.request(
                GET_REPORT_TEMPLATE_FIELD_CATALOG,
                &[],
                &[("reportType", kind.into())],
                None,
            ))
            .unwrap();
        design.layers[0].elements[0].kind = export_doc_engine::designer::Kind::Text {
            text: "可视化编辑回读".into(),
        };
        template::validate(&design, &field_catalog(&fields)).unwrap();
        let edited = serde_json::to_string(&design).unwrap();
        let saved = fixture.request(SAVE_USER_REPORT_TEMPLATE_DRAFT, &parameters, &[],
            Some(json!({"reportType":kind,"name":created["name"],"contentHtml":edited,"expectedVersion":created["versionNumber"]})));
        assert!(
            saved["versionNumber"].as_i64().unwrap() > created["versionNumber"].as_i64().unwrap()
        );
        let cloned = fixture.create(CLONE_USER_REPORT_TEMPLATE,
            json!({"reportType":kind,"name":format!("模板副本-{kind}"),"sourceTemplatePath":format!("user-template:{id}")}));
        assert_eq!(cloned["contentHtml"], saved["contentHtml"]);
        fixture.request(
            PUBLISH_USER_REPORT_TEMPLATE,
            &parameters,
            &[],
            Some(json!({"expectedVersion":saved["versionNumber"]})),
        );
    }
}

struct Fixture {
    root: PathBuf,
    client: Option<ApiClient>,
}
impl Fixture {
    fn new() -> Self {
        let workspace = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .unwrap()
            .parent()
            .unwrap()
            .to_path_buf();
        let root = workspace
            .join(".codex-runtime/report-workflow-tests")
            .join(nonce().unwrap());
        fs::create_dir_all(&root).unwrap();
        let paths = RuntimePaths::server(&workspace, &root.join("Data")).unwrap();
        let client = ApiClient::native(paths)
            .unwrap()
            .login("admin".into(), "".into())
            .unwrap()
            .0;
        Self {
            root,
            client: Some(client),
        }
    }
    fn client(&self) -> &ApiClient {
        self.client.as_ref().unwrap()
    }
    fn request(
        &self,
        op: Operation,
        parameters: &[(&str, String)],
        query: &[(&str, String)],
        body: Option<Value>,
    ) -> Value {
        let value = self
            .client()
            .json(op, parameters, query, body)
            .unwrap_or_else(|error| panic!("{}: {error}", op.id));
        export_doc_contracts::validation::response(op.id, &value)
            .unwrap_or_else(|error| panic!("{}: {error}", op.id));
        value
    }
    fn create(&self, op: Operation, body: Value) -> Value {
        self.request(
            op,
            &[],
            &[],
            Some(contracts::overlay(contracts::object(op.id, true), &body)),
        )
    }
    fn fields(&self) -> ApiReportTemplateFieldCatalogResponse {
        serde_json::from_value(self.request(
            GET_REPORT_TEMPLATE_FIELD_CATALOG,
            &[],
            &[("reportType", "ExportDocument".into())],
            None,
        ))
        .unwrap()
    }
    fn png() -> Vec<u8> {
        let image = image::RgbaImage::from_pixel(32, 20, image::Rgba([180, 30, 50, 255]));
        let mut bytes = Cursor::new(vec![]);
        image.write_to(&mut bytes, image::ImageFormat::Png).unwrap();
        bytes.into_inner()
    }
    fn user(&self, name: &str) -> ApiClient {
        self.user_with_recycle(name, true)
    }
    fn user_with_recycle(&self, name: &str, recycle: bool) -> ApiClient {
        let mut definition = json!({"code":format!("ROLE-{name}"),"name":name,"isActive":true,"grants":[
            {"resourceKey":"document.report-templates","action":"view","dataScope":"company"},
            {"resourceKey":"document.report-templates","action":"design","dataScope":"own"},
            {"resourceKey":"document.report-templates","action":"clone","dataScope":"own"},
            {"resourceKey":"document.report-resources","action":"view","dataScope":"own"},
            {"resourceKey":"document.report-resources","action":"upload","dataScope":"own"},
            {"resourceKey":"document.report-resources","action":"recycle","dataScope":"own"},
            {"resourceKey":"document.invoices","action":"view","dataScope":"own"},
            {"resourceKey":"document.invoice-output","action":"preview","dataScope":"own"},
            {"resourceKey":"document.invoice-output","action":"export-pdf","dataScope":"own"},
            {"resourceKey":"document.jobs","action":"view","dataScope":"own"},
            {"resourceKey":"document.jobs","action":"operate","dataScope":"own"},
            {"resourceKey":"document.jobs","action":"manage","dataScope":"own"},
            {"resourceKey":"document.invoices","action":"operate","dataScope":"own"}
        ]});
        if !recycle {
            definition["grants"]
                .as_array_mut()
                .unwrap()
                .retain(|grant| grant["action"] != "recycle");
        }
        let permissions = self.create(CREATE_PERMISSION_TEMPLATE, definition);
        let permissions = self.client().publish_scheme(permissions);
        self.create(CREATE_USER_ACCOUNT, json!({"username":name,"fullName":name,"role":"User","permissionTemplateId":permissions["id"],"permissionSchemeVersion":permissions["publishedVersion"],"departmentId":"GENERAL","companyScope":"DEFAULT","isActive":true,"resetPassword":"Report-Test-2026"}));
        self.client()
            .login(name.into(), "Report-Test-2026".into())
            .unwrap()
            .0
    }
}
impl Drop for Fixture {
    fn drop(&mut self) {
        self.client.take();
        if self
            .root
            .parent()
            .and_then(|p| p.file_name())
            .is_some_and(|n| n == "report-workflow-tests")
            && self
                .root
                .file_name()
                .is_some_and(|n| n.to_string_lossy().len() == 32)
        {
            let _ = fs::remove_dir_all(&self.root);
        }
    }
}

#[test]
fn builtins_images_pdf_jobs_and_backup_restore_share_the_business_store() {
    let _scenario = report_scenario();
    let mut fixture = Fixture::new();
    let exporter = fixture.create(
        CREATE_EXPORTER,
        json!({"exporterNameEN":"REPORT TEST EXPORTER","exporterNameCN":"报表验证出口单位"}),
    );
    let exporter_id = exporter["id"].as_i64().unwrap();
    for kind in ["document", "customs"] {
        let uploaded = fixture
            .client()
            .upload(
                UPLOAD_EXPORTER_SEAL,
                &[("id", exporter_id.to_string()), ("sealType", kind.into())],
                json!({}),
                "验证印章.png",
                &Fixture::png(),
            )
            .unwrap();
        export_doc_contracts::validation::response(UPLOAD_EXPORTER_SEAL.id, &uploaded).unwrap();
    }
    let shipping = fixture.request(SAVE_SHIPPING_MARK_IMAGE, &[], &[], Some(json!({"imageDataUrl":format!("data:image/png;base64,{}",STANDARD.encode(Fixture::png()))})));
    let mut draft = InvoiceDraft::demo("2026-09-16", "REPORT-JOB-001");
    draft.header.exporter_id = exporter_id;
    draft.header.shipping_marks_type = "Image".into();
    draft.header.shipping_marks_image = shipping["imagePath"].as_str().unwrap().into();
    let invoice = fixture
        .client()
        .save_invoice(&draft.build().unwrap())
        .unwrap();
    let invoice_parameters = [("invoiceId", invoice.id.to_string())];
    let catalog = fixture.request(
        LIST_REPORT_TEMPLATES,
        &[],
        &[("reportType", "ExportDocument".into())],
        None,
    );
    assert_eq!(catalog.as_array().unwrap().len(), 4);
    let preview = fixture.request(
        PREVIEW_INVOICE_REPORT_HTML,
        &invoice_parameters,
        &[],
        Some(json!({"templatePath":Builtin::Invoice.path(),"withSeal":true})),
    );
    assert_eq!(
        preview["html"]
            .as_str()
            .unwrap()
            .matches("data:image/png;base64,")
            .count(),
        2
    );
    let pdf = jobs::render_report_pdf(
        fixture.client(),
        START_INVOICE_REPORT_PDF_DOWNLOAD_JOB,
        &invoice_parameters,
        json!({"rowVersion":invoice.row_version,"templatePath":Builtin::CustomsDeclaration.path(),"withSeal":true}),
        &AtomicBool::new(false),
        &mut |_| {},
    )
    .unwrap();
    assert!(pdf.starts_with(b"%PDF-"));
    let payment = fixture.create(CREATE_PAYMENT, json!({"voucherNo":"PAY-REPORT-001","payeeName":"测试收款单位","paymentDate":"2026-09-16","shipmentDate":"2026-09-16","cnyAmount":"1234.56","travelExpense":"1234.56","paymentMethod":"电汇","notes":"报销验证"}));
    let payment = &payment["payment"];
    for template in [Builtin::PaymentVoucher, Builtin::ExpenseReimbursement] {
        let pdf = jobs::render_report_pdf(
            fixture.client(),
            START_PAYMENT_VOUCHER_PDF_DOWNLOAD_JOB,
            &[("paymentId", payment["id"].to_string())],
            json!({"rowVersion":payment["rowVersion"],"templatePath":template.path()}),
            &AtomicBool::new(false),
            &mut |_| {},
        )
        .unwrap();
        assert!(pdf.starts_with(b"%PDF-"));
    }
    let second = fixture
        .client()
        .save_invoice(
            &InvoiceDraft::demo("2026-09-16", "REPORT-JOB-002")
                .build()
                .unwrap(),
        )
        .unwrap();
    let job: BackgroundJobSnapshot = serde_json::from_value(fixture.request(START_INVOICE_REPORT_PDF_ZIP_DOWNLOAD_JOB, &[], &[], Some(json!({"sources":[{"id":invoice.id,"rowVersion":invoice.row_version},{"id":second.id,"rowVersion":second.row_version}],"templatePaths":[Builtin::Invoice.path(), Builtin::PackingList.path(), Builtin::CustomsDeclaration.path()],"withSeal":true})))).unwrap();
    let finished =
        jobs::wait_for_completion(fixture.client(), job, &AtomicBool::new(false)).unwrap();
    let parameters = [("jobId", finished.job_id)];
    let archive = fixture
        .client()
        .bytes(DOWNLOAD_JOB_RESULT, &parameters, &[], None, jobs::PDF_LIMIT)
        .unwrap();
    assert!(archive.starts_with(b"PK"));
    let mut entries = zip::ZipArchive::new(Cursor::new(&archive)).unwrap();
    assert_eq!(entries.len(), 6, "two invoices times three templates");
    let mut names = std::collections::BTreeSet::new();
    for index in 0..entries.len() {
        let mut entry = entries.by_index(index).unwrap();
        assert!(
            names.insert(entry.name().unwrap().into_owned()),
            "all report names must be unique"
        );
        let mut signature = [0; 5];
        entry.read_exact(&mut signature).unwrap();
        assert_eq!(&signature, b"%PDF-");
    }
    for number in ["REPORT-JOB-001", "REPORT-JOB-002"] {
        assert_eq!(names.iter().filter(|name| name.contains(number)).count(), 3);
    }
    let backup = fixture.request(CREATE_DATABASE_BACKUP, &[], &[], None);
    let backup = serde_json::from_value(backup).unwrap();
    jobs::wait_for_completion(fixture.client(), backup, &AtomicBool::new(false)).unwrap();
    let backups = fixture.request(LIST_DATABASE_BACKUPS, &[], &[], None);
    let name = backups["backups"][0]["fileName"].as_str().unwrap();
    fixture.request(DELETE_JOB, &parameters, &[], None);
    let restore = fixture.request(
        RESTORE_DATABASE_BACKUP,
        &[],
        &[],
        Some(contracts::overlay(
            contracts::object(RESTORE_DATABASE_BACKUP.id, true),
            &json!({"backupFileName":name,"confirmationText":"RESTORE"}),
        )),
    );
    let restore = serde_json::from_value(restore).unwrap();
    jobs::wait_for_completion(fixture.client(), restore, &AtomicBool::new(false)).unwrap();
    fixture.client = Some(fixture.client.take().unwrap().restart("Full").unwrap());
    let restored = fixture.client().login("admin".into(), "".into()).unwrap().0;
    assert_eq!(
        restored
            .bytes(DOWNLOAD_JOB_RESULT, &parameters, &[], None, jobs::PDF_LIMIT)
            .unwrap(),
        archive
    );
    let image: Value = restored
        .json(
            PREVIEW_SHIPPING_MARK_IMAGE,
            &[],
            &[],
            Some(json!({"imagePath":shipping["imagePath"]})),
        )
        .unwrap();
    assert!(
        image["dataUrl"]
            .as_str()
            .unwrap()
            .starts_with("data:image/png;base64,")
    );
}

#[test]
fn template_publication_sharing_history_and_concurrency_are_not_generic_record_updates() {
    let _scenario = report_scenario();
    let fixture = Fixture::new();
    let content = serde_json::to_string(&fixture::invoice()).unwrap();
    let template = fixture.create(
        CREATE_USER_REPORT_TEMPLATE,
        json!({"reportType":"ExportDocument","name":"共享模板","contentHtml":content}),
    );
    assert_eq!(template["status"], "Draft");
    assert_eq!(template["canEdit"], true);
    assert_eq!(template["canPublish"], true);
    let parameters = [("id", template["id"].to_string())];
    assert_eq!(
        fixture
            .client()
            .json::<Value>(
                SHARE_USER_REPORT_TEMPLATE,
                &parameters,
                &[],
                Some(json!({"expectedVersion":1,"shareScope":"Company"}))
            )
            .unwrap_err()
            .status,
        Some(409)
    );
    let published = fixture.request(
        PUBLISH_USER_REPORT_TEMPLATE,
        &parameters,
        &[],
        Some(json!({"expectedVersion":1})),
    );
    let shared = fixture.request(
        SHARE_USER_REPORT_TEMPLATE,
        &parameters,
        &[],
        Some(json!({"expectedVersion":published["versionNumber"],"shareScope":"Company"})),
    );
    assert_eq!(shared["status"], "Published");
    assert_eq!(shared["shareScope"], "Company");
    let versions = fixture.request(LIST_USER_REPORT_TEMPLATE_VERSIONS, &parameters, &[], None);
    assert_eq!(versions["totalCount"], 3);
    assert_eq!(versions["items"][0]["versionNumber"], 3);
    let reader = fixture.user("report-reader");
    let visible: Value = reader
        .json(
            LIST_USER_REPORT_TEMPLATES,
            &[],
            &[("reportType", "ExportDocument".into())],
            None,
        )
        .unwrap();
    assert_eq!(visible["totalCount"], 1);
    assert_eq!(visible["items"][0]["canEdit"], false);
    assert_eq!(reader.json::<Value>(SAVE_USER_REPORT_TEMPLATE_DRAFT, &parameters, &[], Some(json!({"reportType":"ExportDocument","name":"夺取草稿","contentHtml":content,"expectedVersion":3}))).unwrap_err().status, Some(403));
    assert_eq!(fixture.client().json::<Value>(SAVE_USER_REPORT_TEMPLATE_DRAFT, &parameters, &[], Some(json!({"reportType":"ExportDocument","name":"不能隐式撤回共享","contentHtml":content,"expectedVersion":3}))).unwrap_err().status, Some(409));
    let private = fixture.request(
        SHARE_USER_REPORT_TEMPLATE,
        &parameters,
        &[],
        Some(json!({"expectedVersion":3,"shareScope":"Private"})),
    );
    let restored = fixture.request(
        RESTORE_USER_REPORT_TEMPLATE_VERSION,
        &[
            ("id", template["id"].to_string()),
            ("versionNumber", "1".into()),
        ],
        &[],
        Some(json!({"expectedVersion":private["versionNumber"]})),
    );
    assert_eq!(restored["versionNumber"], 5);
    assert_eq!(restored["status"], "Draft");
    assert_eq!(restored["shareScope"], "Private");
    let hidden: Value = reader
        .json(
            LIST_USER_REPORT_TEMPLATES,
            &[],
            &[("reportType", "ExportDocument".into())],
            None,
        )
        .unwrap();
    assert_eq!(hidden["totalCount"], 0);
    assert_eq!(
        fixture
            .client()
            .json::<Value>(
                PUBLISH_USER_REPORT_TEMPLATE,
                &parameters,
                &[],
                Some(json!({"expectedVersion":3}))
            )
            .unwrap_err()
            .status,
        Some(409)
    );
    let archived = fixture.request(
        ARCHIVE_USER_REPORT_TEMPLATE,
        &parameters,
        &[("expectedVersion", restored["versionNumber"].to_string())],
        None,
    );
    assert_eq!(archived["status"], "Archived");
    let restored = fixture.request(
        RESTORE_USER_REPORT_TEMPLATE,
        &parameters,
        &[],
        Some(json!({"expectedVersion":archived["versionNumber"]})),
    );
    assert_eq!(restored["status"], "Draft");
    let fields = fixture.request(
        GET_REPORT_TEMPLATE_FIELD_CATALOG,
        &[],
        &[("reportType", "PaymentVoucher".into())],
        None,
    );
    assert_eq!(fields["reportType"], "PaymentVoucher");
    assert!(fields["fields"].as_array().unwrap().iter().any(|field| {
        field["value"]
            .as_str()
            .unwrap()
            .contains("Payment.CNYAmount")
    }));
}

#[test]
fn report_images_enforce_upload_ownership_and_references() {
    let _scenario = report_scenario();
    let fixture = Fixture::new();
    let uploader = fixture.user("image-owner");
    let stranger = fixture.user("image-reader");
    let image = uploader
        .upload(
            UPLOAD_REPORT_TEMPLATE_V3_IMAGE_RESOURCE,
            &[],
            json!({}),
            "图片.png",
            &Fixture::png(),
        )
        .unwrap();
    let parameters = [("resourceId", image["id"].as_str().unwrap().into())];
    assert_eq!(
        stranger
            .bytes(
                DOWNLOAD_REPORT_TEMPLATE_V3_IMAGE_RESOURCE,
                &parameters,
                &[],
                None,
                jobs::PDF_LIMIT
            )
            .unwrap_err()
            .status,
        Some(403)
    );
    assert_eq!(
        uploader
            .upload(
                UPLOAD_REPORT_TEMPLATE_V3_IMAGE_RESOURCE,
                &[],
                json!({}),
                "图片.png",
                b"invalid image"
            )
            .unwrap_err()
            .status,
        Some(400)
    );
    let mut design = fixture::invoice();
    design.resources.push(serde_json::from_value(json!({"id":image["id"],"mediaType":image["mediaType"],"byteLength":image["byteLength"],"sha256":image["sha256"],"altText":"验证图片"})).unwrap());
    template::validate(&design, &field_catalog(&fixture.fields())).unwrap();
    let content = serde_json::to_string(&design).unwrap();
    let saved: Value = uploader
        .json(
            CREATE_USER_REPORT_TEMPLATE,
            &[],
            &[],
            Some(
                json!({"reportType":"ExportDocument","name":"图片归属验证","contentHtml":content}),
            ),
        )
        .unwrap();
    let recycle = uploader
        .json::<Value>(
            RECYCLE_REPORT_TEMPLATE_V3_IMAGE_RESOURCE,
            &parameters,
            &[],
            None,
        )
        .unwrap_err();
    assert_eq!(recycle.status, Some(409));
    let entries: Value = uploader
        .json(QUERY_REPORT_TEMPLATE_V3_IMAGE_RESOURCES, &[], &[], None)
        .unwrap();
    assert_eq!(entries["items"][0]["isReferenced"], true);
    assert_eq!(entries["items"][0]["canRecycle"], false);
    assert!(saved["id"].as_i64().unwrap() > 0);
}

#[test]
fn payment_drafts_preview_without_persistence_and_save_with_a_real_identity() {
    let _scenario = report_scenario();
    let fixture = Fixture::new();
    let mut draft = export_doc_domain::payment::new("2026-09-16").unwrap();
    draft.voucher_no = "PAY-DRAFT-001".into();
    draft.notes = "当前未保存草稿".into();
    draft.spare7 = "保留备用字段".into();
    draft.payment_date = None;
    draft.cny_amount = "0.3000001".parse().unwrap();
    let preview_body = json!({"templatePath":Builtin::PaymentVoucher.path(),"payment":draft});
    let html = fixture.request(
        PREVIEW_PAYMENT_VOUCHER_DRAFT_HTML,
        &[],
        &[],
        Some(preview_body.clone()),
    );
    assert!(html["html"].as_str().unwrap().contains("当前未保存草稿"));
    assert_eq!(html["paymentId"], 0);
    assert_eq!(
        fixture.request(LIST_PAYMENTS, &[], &[], None)["totalCount"],
        0
    );
    let saved = fixture.request(CREATE_PAYMENT, &[], &[], Some(json!(draft)));
    assert_eq!(saved["id"], saved["payment"]["id"]);
    assert!(saved["id"].as_i64().unwrap() > 0);
    assert_eq!(saved["payment"]["spare7"], draft.spare7);
    assert!(saved["payment"]["paymentDate"].is_null());
    assert!(saved["payment"].get("versionNumber").is_none());
    let mut updated = saved["payment"].clone();
    updated["notes"] = json!("更新后的付款备注");
    let parameters = [("id", saved["id"].to_string())];
    let persisted = fixture.request(UPDATE_PAYMENT, &parameters, &[], Some(updated.clone()));
    assert_ne!(
        persisted["payment"]["rowVersion"],
        saved["payment"]["rowVersion"]
    );
    fixture
        .client()
        .assert_rejected(UPDATE_PAYMENT, &parameters, Some(updated), 409);
    let current = fixture.request(GET_PAYMENT, &parameters, &[], None);
    assert_eq!(current["notes"], "更新后的付款备注");
    let precise: ApiPaymentDto = serde_json::from_value(current.clone()).unwrap();
    assert_eq!(precise.cny_amount, draft.cny_amount);
    for (key, invalid) in [
        ("otherExpense", json!(-1)),
        ("receiptDate", json!("2101-01-01")),
        ("notes", json!("备".repeat(2001))),
        ("payeeId", json!(-1)),
    ] {
        let mut invalid_body = current.clone();
        invalid_body[key] = invalid;
        fixture
            .client()
            .assert_rejected(UPDATE_PAYMENT, &parameters, Some(invalid_body), 400);
    }
    let reader = fixture.user("invoice-only-reader");
    reader.assert_rejected(
        PREVIEW_PAYMENT_VOUCHER_DRAFT_HTML,
        &[],
        Some(preview_body),
        403,
    );
}

#[test]
fn custom_payment_methods_are_typed_deduplicated_and_persistent() {
    let _scenario = report_scenario();
    let fixture = Fixture::new();
    let parameters = [("optionType", "PaymentMethod".into())];
    let initial = fixture.request(LIST_CUSTOM_OPTIONS, &parameters, &[], None);
    assert_eq!(
        initial["predefinedOptions"],
        json!(["支票", "电汇", "预付"])
    );
    fixture.request(
        SAVE_CUSTOM_OPTION,
        &parameters,
        &[],
        Some(json!({"value":"  SEPA  "})),
    );
    let duplicate = fixture.request(
        SAVE_CUSTOM_OPTION,
        &parameters,
        &[],
        Some(json!({"value":"sepa"})),
    );
    assert_eq!(duplicate["customOptions"], json!(["SEPA"]));
    assert_eq!(
        fixture.request(LIST_CUSTOM_OPTIONS, &parameters, &[], None)["options"],
        json!(["支票", "电汇", "预付", "SEPA"])
    );
    assert_eq!(
        fixture.request(
            LIST_CUSTOM_OPTIONS,
            &[("optionType", "PaymentPayerName".into())],
            &[],
            None
        )["options"],
        json!([])
    );
    assert_eq!(
        fixture
            .client()
            .json::<Value>(
                SAVE_CUSTOM_OPTION,
                &[("optionType", "Type".into())],
                &[],
                Some(json!({"value":"自定义"}))
            )
            .unwrap_err()
            .status,
        Some(400)
    );
    assert_eq!(
        fixture
            .client()
            .json::<Value>(
                LIST_CUSTOM_OPTIONS,
                &[("optionType", "Unknown".into())],
                &[],
                None
            )
            .unwrap_err()
            .status,
        Some(400)
    );
}
