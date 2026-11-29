use super::*;

pub fn download(
    service: &NativeService,
    actor: &Actor,
    operation: Operation,
    parameters: &[(&str, String)],
) -> Result<FileOutput> {
    if operation == DOWNLOAD_REPORT_TEMPLATE_FILE {
        let _access = storage_lock(&service.paths)?;
        let kind = report_templates::report_type(&parameter(parameters, "reportType"))?;
        demand_type(actor, kind)?;
        auth::authorize(actor, PERMISSION, "export")?;
        let resolved =
            resolve_editable(service, kind, &parameter(parameters, "templatePath"), true)?;
        let file_name = resolved
            .path
            .file_name()
            .and_then(|value| value.to_str())
            .unwrap_or("");
        return Ok(FileOutput {
            file_name: if file_name.is_empty() {
                "template.dtpl".into()
            } else {
                file_name.into()
            },
            media_type: "application/vnd.exportdoc.dtpl".into(),
            content: media::read_local(&resolved.path, MAX_TEMPLATE_BYTES)?,
        });
    }
    auth::authorize(actor, PERMISSION, "export")?;
    let (bytes, _) = package_bytes(service, actor)?;
    Ok(FileOutput {
        file_name: format!(
            "templates_{}{}.edtpl",
            jiff::Timestamp::now().strftime("%Y%m%d%H%M%S"),
            &paths::nonce().map_err(unavailable)?[..8]
        ),
        media_type: "application/octet-stream".into(),
        content: bytes,
    })
}

fn upload_template_name(file_name: &str) -> Result<String> {
    let name = Path::new(file_name.trim())
        .file_name()
        .and_then(|name| name.to_str())
        .filter(|name| !name.is_empty())
        .ok_or_else(|| invalid("模板文件名不能为空。"))?;
    let name: String = name.nfc().collect();
    if !paths::valid_file_name(&name)
        || !matches!(
            Path::new(&name)
                .extension()
                .and_then(|value| value.to_str()),
            Some(REPORT_TEMPLATE_EXTENSION_NAME)
        )
    {
        return Err(invalid("报表模板文件只支持小写 .dtpl 扩展名。"));
    }
    Ok(name)
}

fn validate_package_name(file_name: &str) -> Result<()> {
    let name = Path::new(file_name.trim())
        .file_name()
        .and_then(|name| name.to_str())
        .map(|name| name.trim());
    let name: String = match name {
        Some(name) if !name.is_empty() => name.nfc().collect(),
        _ => return Ok(()),
    };
    let extension = Path::new(&name)
        .extension()
        .and_then(|value| value.to_str());
    if extension.is_some_and(|value| {
        !value.eq_ignore_ascii_case("edtpl") && !value.eq_ignore_ascii_case("zip")
    }) {
        return Err(invalid("模板包文件只支持 .edtpl 或 .zip。"));
    }
    if !paths::valid_file_name(&name) {
        return Err(invalid("模板包文件名不符合跨平台规则。"));
    }
    Ok(())
}

pub fn upload(
    service: &NativeService,
    actor: &Actor,
    operation: Operation,
    parameters: &[(&str, String)],
    metadata: &Value,
    file_name: &str,
    content: &[u8],
) -> Result<Value> {
    auth::authorize(actor, "system.settings", "manage")?;
    if operation == UPLOAD_REPORT_TEMPLATE_PACKAGE {
        auth::authorize(actor, PERMISSION, "import")?;
        validate_package_name(file_name)?;
        return import_template_package(
            service,
            actor,
            content,
            &upload_value(parameters, metadata, "strategy"),
        );
    }
    upload_template_name(file_name)?;
    let kind = report_templates::report_type(&upload_value(parameters, metadata, "reportType"))?;
    demand_type(actor, kind)?;
    auth::authorize(actor, PERMISSION, "import")?;
    if content.is_empty() {
        return Err(invalid("模板文件不能为空。"));
    }
    let content = report_templates::editable_content(kind, content)?;
    replace_template_content(
        service,
        actor,
        kind,
        &upload_value(parameters, metadata, "templatePath"),
        &upload_value(parameters, metadata, "expectedRevision"),
        &content,
    )
}
