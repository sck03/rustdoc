//! Execution budgets shared by the HTTP host and generated browser clients.
pub const DEFAULT_SECONDS: u64 = 60;
pub const BULK_IMPORT_SECONDS: u64 = 10 * 60;
pub const TRANSFER_SECONDS: u64 = 24 * 60 * 60;
pub const MAX_JSON_RESPONSE_BYTES: usize = 64 * 1024 * 1024;

#[derive(Clone, Copy, Debug, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Probe {
    Liveness,
    Readiness,
}

pub fn probe(operation: &str) -> Option<Probe> {
    match crate::contracts::contract()["operations"][operation]["probe"].as_str() {
        Some("liveness") => Some(Probe::Liveness),
        Some("readiness") => Some(Probe::Readiness),
        None => None,
        _ => panic!("invalid generated probe metadata"),
    }
}

/// Capacity is response metadata, not a path or authentication heuristic.
pub fn json_response_bytes(operation: &str) -> usize {
    crate::contracts::contract()["operations"][operation]["maxJsonResponseBytes"]
        .as_u64()
        .filter(|bytes| *bytes > 0 && *bytes <= MAX_JSON_RESPONSE_BYTES as u64)
        .expect("generated JSON response capacity") as usize
}
pub(crate) fn response_schema_bytes(operation: &str, schema: &str) -> usize {
    // These handlers return a newly accepted job with fixed title/status, bounded
    // identity and no result/failure payload. Completed job queries retain their budget.
    if schema == "BackgroundJobSnapshot"
        && matches!(
            operation,
            "StartInvoiceReportPdfDownloadJob"
                | "StartInvoiceReportPdfSaveToPathJob"
                | "StartInvoiceReportPdfZipDownloadJob"
                | "StartInvoiceReportPdfZipSaveToPathJob"
                | "StartPaymentVoucherPdfDownloadJob"
                | "StartPaymentVoucherPdfSaveToPathJob"
        )
    {
        return 64 * 1024;
    }
    match schema {
        "ApiCommandResponse"
        | "ApiSupplierProductLinkDto"
        | "ApiSupplierAssessmentDto"
        | "ApiDownloadTicket"
        | "ApiLogoutResponse"
        | "ApiCrmCustomerBatchStatusResult"
        // Fixed counters and a generated summary; no imported rows are echoed.
        | "ApiHsCodeImportCommitResponse"
        // UUID/hash-derived resource identity, fixed media type and byte count;
        // image bytes and user-provided text are absent from these save receipts.
        | "ApiShippingMarkImageSaveResponse"
        | "ApiInvoiceSealImageSaveResponse"
        // One of two fixed actions, a generated ticket and an RFC 3339 expiry.
        | "ApiSensitiveOperationAuthorizationResponse" => 64 * 1024,
        "PersonalCommandReceipt"
        | "PersonalImageResult"
        | "PersonalOverview"
        | "WorkspaceResult"
        | "SourcePreview" => 64 * 1024,
        "ApiSupplierAssessmentAnalyticsDto" => 1024 * 1024,
        // Text extraction is capped at 500k characters, including JSON escaping.
        "ApiLetterOfCreditImportResponse" => 4 * 1024 * 1024,
        // OCR's bounded worker response is at most 4 MiB; leave projection headroom.
        "ApiOcrRecognizeImageResponse" | "ApiLoginResponse" => 8 * 1024 * 1024,
        _ => MAX_JSON_RESPONSE_BYTES,
    }
}

/// The generated contract includes capability and binary-response overrides.
pub fn execution_seconds(operation: &str) -> u64 {
    crate::contracts::contract()["operations"][operation]["timeoutSeconds"]
        .as_u64()
        .filter(|seconds| *seconds > 0)
        .expect("generated operation execution budget")
}

// Synchronous parsing and transactional writes only. Paging a preview and
// starting a background restore do not perform the import themselves.
pub(crate) const BULK_IMPORT_OPERATIONS: &[&str] = &[
    "PreviewHsCodesImportFromPath",
    "PreviewHsCodesImportUpload",
    "CommitHsCodesImport",
    "ImportHsCodeKnowledge",
    "PreviewCrmCustomerImport",
    "ImportCrmCustomers",
    "PreviewSupplierImport",
    "ImportSuppliers",
    "PreviewSingleWindowReferenceCatalogExcelImport",
    "ImportSingleWindowReferenceCatalogJson",
    "UpdateSingleWindowReferenceCatalog",
    "ResetSingleWindowReferenceCatalog",
    "ImportReportTemplatePackage",
    "UploadReportTemplatePackage",
    "PreviewExcelImport",
    "PreviewUploadedExcelImport",
    "PreviewSingleWindowExcelImport",
    "PreviewInvoiceTransferPackage",
    "PreviewUploadedInvoiceTransferPackage",
    "ImportInvoiceTransferPackage",
    "ImportUploadedInvoiceTransferPackage",
];

pub fn seconds(operation: &str) -> u64 {
    match operation {
        "StageServerMigrationRestore"
        | "UploadAndRestorePostgreSqlPhysicalBackup"
        | "DownloadJobResult"
        | "SaveOfficeFileToPath"
        | "SaveBusinessAttachmentToPath"
        | "SaveAuditLogsToPath"
        | "DownloadJobResultWithTicket"
        | "DownloadBusinessAttachmentWithTicket"
        | "DownloadRetainedFileWithTicket"
        | "DownloadRetainedFile"
        | "DownloadPostgreSqlPhysicalBackupWithTicket"
        | "DownloadRecoveryArchiveWithTicket" => TRANSFER_SECONDS,
        "UploadLetterOfCreditDocument" | "ImportLetterOfCreditDocument" => 600,
        "UpdateFileStorageCredentials" | "GetFileStorage" => 120,
        "ReviewLetterOfCreditCompliance" => 125,
        "UploadOcrImage" | "RecognizeOcrImage" => 95,
        "SendEmail" | "TestEmailConnection" => 65,
        _ if BULK_IMPORT_OPERATIONS.contains(&operation) => BULK_IMPORT_SECONDS,
        _ => DEFAULT_SECONDS,
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn bounded_write_receipts_release_capacity_for_concurrent_requests() {
        for id in [
            "CommitHsCodesImport",
            "SaveShippingMarkImage",
            "SaveInvoiceSealImage",
            "AuthorizeServerMigrationOperation",
        ] {
            assert_eq!(super::json_response_bytes(id), 64 * 1024, "{id}");
        }
        for id in ["CreateInvoice", "UpdateInvoice", "PreviewShippingMarkImage"] {
            assert_eq!(
                super::json_response_bytes(id),
                super::MAX_JSON_RESPONSE_BYTES,
                "unbounded or binary-bearing DTO retains its full budget: {id}"
            );
        }
    }

    #[test]
    fn accepted_pdf_jobs_do_not_reserve_a_full_result_buffer() {
        for id in [
            "StartInvoiceReportPdfDownloadJob",
            "StartInvoiceReportPdfSaveToPathJob",
            "StartInvoiceReportPdfZipDownloadJob",
            "StartInvoiceReportPdfZipSaveToPathJob",
            "StartPaymentVoucherPdfDownloadJob",
            "StartPaymentVoucherPdfSaveToPathJob",
        ] {
            assert_eq!(super::json_response_bytes(id), 64 * 1024, "{id}");
        }
        assert_eq!(
            super::json_response_bytes("GetJob"),
            super::MAX_JSON_RESPONSE_BYTES
        );
    }
    #[test]
    fn long_running_operations_publish_their_execution_budgets() {
        let document = crate::openapi::document();
        assert_eq!(document["x-exportdoc-default-timeout-seconds"], 60);
        for id in super::BULK_IMPORT_OPERATIONS {
            assert_eq!(super::execution_seconds(id), 600, "{id}");
        }
        assert_eq!(
            document["x-exportdoc-json-response-limit-bytes"],
            super::MAX_JSON_RESPONSE_BYTES
        );
        for operation in document["paths"]
            .as_object()
            .unwrap()
            .values()
            .flat_map(|path| path.as_object().unwrap().values())
        {
            let id = operation["operationId"].as_str().unwrap();
            assert_eq!(
                super::execution_seconds(id),
                operation["x-exportdoc-timeout-seconds"].as_u64().unwrap(),
                "{id}"
            );
        }
        for (id, expected) in [
            ("getHealth", 60),
            ("getReadiness", 1),
            ("PreviewUploadedOcrImage", 60),
            ("ListHsCodeImportPreviewItems", 60),
            ("RestorePostgreSqlPhysicalBackup", 60),
            ("CommitHsCodesImport", 600),
            ("ImportCrmCustomers", 600),
            ("ImportSuppliers", 600),
            ("UpdateSingleWindowReferenceCatalog", 600),
            ("UploadLetterOfCreditDocument", 600),
            ("ReviewLetterOfCreditCompliance", 125),
            ("RecognizeOcrImage", 95),
            ("SendEmail", 65),
            ("DownloadJobResult", 86400),
            ("SaveAuditLogsToPath", 86400),
            ("SaveBusinessAttachmentToPath", 86400),
            ("UploadPersonnelAttachment", 86400),
            ("UploadBusinessAttachment", 86400),
            ("DownloadPersonnelAttachment", 86400),
            ("UpdateFileStorageCredentials", 120),
        ] {
            let operation = document["paths"]
                .as_object()
                .unwrap()
                .values()
                .flat_map(|path| path.as_object().unwrap().values())
                .find(|operation| operation["operationId"] == id)
                .unwrap();
            assert_eq!(operation["x-exportdoc-timeout-seconds"], expected, "{id}");
        }
    }
}
