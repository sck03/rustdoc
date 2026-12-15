use super::*;

#[test]
fn lock_failure_is_not_contention() {
    use std::fs::TryLockError;
    let classify = |e| crate::engine::error::file_lock(e, "busy", "storage").status;
    assert_eq!(classify(TryLockError::WouldBlock), Some(429));
    assert_eq!(
        classify(TryLockError::Error(std::io::Error::other("disk"))),
        Some(503)
    );
}

#[test]
fn managed_reads_reject_oversized_templates_and_catalogs_before_decoding() {
    let workspace = Workspace::new();
    let service = open(&workspace);
    let root = user_root(&service.paths);
    fs::create_dir_all(root.join("Export")).unwrap();
    let path = root.join("Export/oversized.dtpl");
    fs::File::create(&path)
        .unwrap()
        .set_len((MAX_TEMPLATE_BYTES + 1) as u64)
        .unwrap();
    assert!(
        load_template_content(
            &service,
            &admin(),
            "ExportDocument",
            "user:Export/oversized.dtpl"
        )
        .is_err()
    );
    assert!(
        load_resolved_template(
            &service.paths,
            "ExportDocument",
            "user:Export/oversized.dtpl"
        )
        .is_err()
    );
    assert!(validate_revision(&path, "oversized", "").is_err());
    assert!(template_files(&service.paths).is_err());
    fs::File::create(root.join(CATALOG_FILE))
        .unwrap()
        .set_len((MAX_TEMPLATE_BYTES + 1) as u64)
        .unwrap();
    assert!(catalog_rows(&service.paths).is_err());
    assert_eq!(
        fs::metadata(path).unwrap().len(),
        (MAX_TEMPLATE_BYTES + 1) as u64
    );
}

#[test]
fn image_readers_share_the_file_lock_and_exclude_writers() {
    let workspace = Workspace::new();
    let paths = workspace.paths();
    let first = storage_read_lock(&paths).unwrap();
    let second = storage_read_lock(&paths).unwrap();
    let writer = fs::OpenOptions::new()
        .read(true)
        .write(true)
        .open(paths.data_root.join("Locks/report-template-storage.lock"))
        .unwrap();
    assert!(matches!(
        writer.try_lock(),
        Err(std::fs::TryLockError::WouldBlock)
    ));
    drop(first);
    assert!(matches!(
        writer.try_lock(),
        Err(std::fs::TryLockError::WouldBlock)
    ));
    drop(second);
    writer.try_lock().unwrap();
}

#[test]
fn cancelled_file_write_still_restores_the_bounded_snapshot() {
    let workspace = Workspace::new();
    let paths = workspace.paths();
    let target = user_root(&paths).join("Export/cancelled.dtpl");
    fs::create_dir_all(target.parent().unwrap()).unwrap();
    fs::write(&target, b"original").unwrap();
    let scope = crate::operation::OperationScope::new(std::time::Duration::from_secs(5));
    let result = scope.run(|| {
        let mut transaction = FileTransaction::new(&paths)?;
        transaction.execute(|files| {
            files.capture(&target)?;
            fs::write(&target, b"partial")?;
            scope.cancel();
            crate::operation::check()
        })
    });
    assert!(result.is_err());
    assert_eq!(fs::read(target).unwrap(), b"original");
    assert!(FileTransaction::new(&paths).is_ok());
}

#[test]
fn package_rejects_ambiguous_paths_and_capacity_before_import() {
    fn zip(entries: &[(&str, &[u8])]) -> Vec<u8> {
        let mut writer = ZipWriter::new(Cursor::new(Vec::new()));
        for (name, bytes) in entries {
            writer
                .start_file(
                    *name,
                    SimpleFileOptions::default()
                        .compression_method(zip::CompressionMethod::Deflated),
                )
                .unwrap();
            writer.write_all(bytes).unwrap();
        }
        writer.finish().unwrap().into_inner()
    }
    for entries in [
        vec![
            ("config.json", b"{}".as_slice()),
            ("Templates/Export/a.dtpl", b"a"),
            ("Templates/Export/A.dtpl", b"b"),
        ],
        vec![("Templates/../a.dtpl", b"a".as_slice())],
        vec![("Templates/Export/./a.dtpl", b"a".as_slice())],
        vec![("ignored.txt", b"a".as_slice())],
    ] {
        assert_eq!(
            extract_package(&zip(&entries)).unwrap_err().status,
            Some(400)
        );
    }
    let large = vec![b'x'; MAX_TEMPLATE_BYTES + 1];
    assert!(extract_package(&zip(&[("config.json", &large)])).is_err());
    let entries: Vec<_> = ["a", "b", "c", "d", "e", "f"]
        .iter()
        .map(|s| {
            (
                format!("Templates/Export/{s}.dtpl"),
                &large[..MAX_TEMPLATE_BYTES],
            )
        })
        .collect();
    assert!(
        extract_package(&zip(&entries
            .iter()
            .map(|(n, b)| (n.as_str(), *b))
            .collect::<Vec<_>>()))
        .is_err()
    );
    let mut truncated = zip(&[("config.json", b"{}")]);
    let central = truncated
        .windows(4)
        .position(|s| s == b"PK\x01\x02")
        .unwrap();
    truncated[central + 24..central + 28].copy_from_slice(&1u32.to_le_bytes());
    assert!(extract_package(&truncated).is_err());
}

#[test]
fn catalog_failures_are_not_empty_successes() {
    let workspace = Workspace::new();
    let paths = workspace.paths();
    assert!(catalog_rows(&paths).unwrap().is_empty());
    assert!(template_files(&paths).unwrap().is_empty());
    assert!(
        catalog_entries(&paths, "ExportDocument")
            .unwrap()
            .is_empty()
    );
    let root = user_root(&paths);
    fs::create_dir_all(&root).unwrap();
    let path = root.join(CATALOG_FILE);
    fs::write(&path, br#"{"reports":[]}"#).unwrap();
    let scope = crate::operation::OperationScope::new(std::time::Duration::from_secs(5));
    scope.cancel();
    assert_eq!(
        scope.run(|| catalog_rows(&paths)).unwrap_err().status,
        Some(504)
    );
    for bytes in [
        b"{}".as_slice(),
        b"null",
        b"{\"reports\":null}",
        b"{\"reports\":{}}",
        b"{bad json",
    ] {
        fs::write(&path, bytes).unwrap();
        assert_eq!(catalog_rows(&paths).unwrap_err().status, Some(503));
        assert!(
            upsert_catalog_row(
                &paths,
                "ExportDocument",
                "user:Export/new.dtpl",
                "new",
                None
            )
            .is_err()
        );
        assert_eq!(fs::read(&path).unwrap(), bytes);
    }
    // Independent fixtures avoid Windows delete-pending handles when changing
    // a file into a directory (or vice versa) under the same path.
    let directory_workspace = Workspace::new();
    let paths = directory_workspace.paths();
    let path = user_root(&paths).join(CATALOG_FILE);
    fs::create_dir_all(path.parent().unwrap()).unwrap();
    fs::create_dir(&path).unwrap();
    assert_eq!(catalog_rows(&paths).unwrap_err().status, Some(503));
    let file_workspace = Workspace::new();
    let paths = file_workspace.paths();
    let root = user_root(&paths);
    fs::create_dir_all(root.parent().unwrap()).unwrap();
    fs::write(&root, b"not a directory").unwrap();
    assert_eq!(
        resource_access(&paths, &admin()).unwrap_err().status,
        Some(503)
    );
    assert_eq!(
        catalog_entries(&paths, "ExportDocument")
            .unwrap_err()
            .status,
        Some(503)
    );
}

#[test]
fn same_named_builtin_and_user_templates_keep_separate_metadata() {
    let workspace = Workspace::new();
    let service = open(&workspace);
    let created = handle(&service, &admin(), CREATE_REPORT_TEMPLATE, &[], &[],
        &json!({"reportType":"ExportDocument","templatePath":"user:Export/same.dtpl","displayName":"公共自定义名称"})).unwrap();
    let builtin = builtin_root(&service.paths).join("Export/same.dtpl");
    fs::create_dir_all(builtin.parent().unwrap()).unwrap();
    fs::write(
        &builtin,
        report_templates::stored_content("ExportDocument", created["content"].as_str().unwrap())
            .unwrap(),
    )
    .unwrap();
    let selected =
        resolve_editable(&service, "ExportDocument", "builtin:Export/same.dtpl", true).unwrap();
    let rendered =
        resolve_template(&service.paths, "ExportDocument", "builtin:Export/same.dtpl").unwrap();
    assert_eq!(selected.display, rendered.display);
    assert_ne!(selected.display, "公共自定义名称");
    assert_eq!(
        resolve_editable(&service, "ExportDocument", "user:Export/same.dtpl", true)
            .unwrap()
            .display,
        "公共自定义名称"
    );
}

fn create(service: &NativeService, name: &str) -> Value {
    handle(
        service,
        &admin(),
        CREATE_REPORT_TEMPLATE,
        &[],
        &[],
        &json!({"reportType":"ExportDocument","displayName":name}),
    )
    .unwrap()
}

#[test]
fn rename_updates_global_references_and_delete_requires_unlinking() {
    let workspace = Workspace::new();
    let service = open(&workspace);
    let created = create(&service, "被引用模板");
    service
        .store
        .transaction(|tx| {
            update_settings(tx, |settings| {
                settings["reportTemplateDefaults"]["exportDocumentTemplatePath"] =
                    created["templatePath"].clone();
                settings["batchExport"]["items"] =
                    json!([{"templatePath":created["templatePath"]}]);
            })
        })
        .unwrap();
    let renamed = handle(&service, &admin(), RENAME_REPORT_TEMPLATE, &[], &[], &json!({"reportType":"ExportDocument","templatePath":created["templatePath"],"newTemplatePath":"user:Export/renamed.dtpl","expectedRevision":created["revision"]})).unwrap();
    let settings = settings_of(&service.store).unwrap();
    assert_eq!(
        settings["reportTemplateDefaults"]["exportDocumentTemplatePath"],
        renamed["templatePath"]
    );
    assert_eq!(
        settings["batchExport"]["items"][0]["templatePath"],
        renamed["templatePath"]
    );
    let query = [
        ("reportType", "ExportDocument".into()),
        (
            "templatePath",
            renamed["templatePath"].as_str().unwrap().into(),
        ),
        (
            "expectedRevision",
            renamed["revision"].as_str().unwrap().into(),
        ),
    ];
    assert_eq!(
        handle(
            &service,
            &admin(),
            DELETE_REPORT_TEMPLATE,
            &[],
            &query,
            &json!({})
        )
        .unwrap_err()
        .status,
        Some(409)
    );
    assert!(
        to_absolute(&service.paths, renamed["templatePath"].as_str().unwrap())
            .unwrap()
            .is_file()
    );
    service
        .store
        .transaction(|tx| {
            update_settings(tx, |settings| {
                settings["reportTemplateDefaults"]["exportDocumentTemplatePath"] = json!("");
                settings["batchExport"]["items"] = json!([]);
            })
        })
        .unwrap();
    handle(
        &service,
        &admin(),
        DELETE_REPORT_TEMPLATE,
        &[],
        &query,
        &json!({}),
    )
    .unwrap();
}

#[test]
fn concurrent_display_changes_have_one_winner_and_keep_other_catalog_rows() {
    let workspace = Workspace::new();
    let service = open(&workspace);
    let created = create(&service, "并发源");
    let other = create(&service, "另一模板");
    let barrier = Arc::new(std::sync::Barrier::new(2));
    let results = std::thread::scope(|scope| {
        let handles: Vec<_> = ["名称甲", "名称乙"]
            .into_iter()
            .map(|name| {
                let service = &service;
                let barrier = &barrier;
                let created = &created;
                scope.spawn(move || {
                barrier.wait();
                handle(service, &admin(), UPDATE_REPORT_TEMPLATE_DISPLAY_NAME, &[], &[],
                    &json!({"reportType":"ExportDocument","templatePath":created["templatePath"],
                        "expectedRevision":created["revision"],"displayName":name}))
            })
            })
            .collect();
        handles
            .into_iter()
            .map(|handle| handle.join().unwrap())
            .collect::<Vec<_>>()
    });
    assert_eq!(results.iter().filter(|result| result.is_ok()).count(), 1);
    assert_eq!(
        results.into_iter().find_map(Result::err).unwrap().status,
        Some(409)
    );
    let rows = catalog_rows(&service.paths).unwrap();
    assert_eq!(rows.len(), 2);
    assert!(
        rows.iter()
            .any(|row| row["fileName"] == other["templatePath"] && row["name"] == "另一模板")
    );
}

#[test]
fn package_roundtrip_restores_the_exported_default_in_another_data_root() {
    let source = Workspace::new();
    let source_service = open(&source);
    let created = create(&source_service, "默认模板");
    handle(
        &source_service,
        &admin(),
        SET_DEFAULT_REPORT_TEMPLATE,
        &[],
        &[],
        &json!({"reportType":"ExportDocument","templatePath":created["templatePath"]}),
    )
    .unwrap();
    let (bytes, _) = package_bytes(&source_service, &admin()).unwrap();
    let entries = extract_package(&bytes).unwrap();
    let manifest: Value = serde_json::from_slice(&entries["config.json"]).unwrap();
    assert_eq!(
        manifest["TemplateDefaults"]["ExportDocumentTemplatePath"],
        created["templatePath"]
    );
    let target = Workspace::new();
    let target_service = open(&target);
    import_template_package(&target_service, &admin(), &bytes, "Overwrite").unwrap();
    let settings = settings_of(&target_service.store).unwrap();
    assert_eq!(
        settings["reportTemplateDefaults"]["exportDocumentTemplatePath"],
        created["templatePath"]
    );
}

#[test]
fn failed_rollback_keeps_the_only_recovery_copy() {
    let workspace = Workspace::new();
    let paths = workspace.paths();
    let target = user_root(&paths).join("Export/recover.dtpl");
    fs::create_dir_all(target.parent().unwrap()).unwrap();
    fs::write(&target, b"original").unwrap();
    let mut transaction = FileTransaction::new(&paths).unwrap();
    let result = transaction.execute(|files| {
        files.capture(&target)?;
        fs::remove_file(&target)?;
        fs::create_dir(&target)?;
        Err::<(), _>(unavailable("injected failure"))
    });
    assert!(result.unwrap_err().message.contains("恢复快照保留"));
    let directory = fs::read_dir(paths.cache_root.join("TemplateTransactions"))
        .unwrap()
        .next()
        .unwrap()
        .unwrap()
        .path();
    assert_eq!(fs::read(directory.join("0.bak")).unwrap(), b"original");
    let manifest: Value =
        serde_json::from_slice(&fs::read(directory.join("manifest.json")).unwrap()).unwrap();
    assert_eq!(manifest["files"][0]["target"], "Export/recover.dtpl");
    drop(transaction);
    assert!(FileTransaction::new(&paths).is_err());
}

#[test]
fn resource_listing_ignores_email_template_history() {
    let workspace = Workspace::new();
    let service = open(&workspace);
    service.store.transaction(|tx| {
        store::save(tx, "template-versions", 0,
            json!({"templateKind":"email-templates","content":{"contentHtml":"<p>邮件正文</p>"}}),
            None, &admin(), "version")
    }).unwrap();
    let result = report_assets::handle(
        &service,
        &admin(),
        QUERY_REPORT_TEMPLATE_V3_IMAGE_RESOURCES,
        &[],
        &[],
        &json!({}),
    )
    .unwrap();
    assert_eq!(result["totalCount"], 0);
}
