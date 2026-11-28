use super::*;

fn failure(status: u16, body: &str) -> crate::api::ApiError {
    // Classify only known protocol codes. A remote Code/Message may contain secrets.
    let code = xml_value(body, "Code").unwrap_or_default();
    let (reason, suggestion) = match code.as_str() {
        "AccessDenied" => (
            "S3 拒绝当前账号访问。",
            "请检查桶、对象及分段上传的读写授权。",
        ),
        "InvalidAccessKeyId" | "SignatureDoesNotMatch" | "ExpiredToken" | "InvalidToken" => (
            "S3 身份或请求签名验证失败。",
            "请检查访问密钥、区域、临时令牌及服务器时间。",
        ),
        "NoSuchBucket" => (
            "S3 目标桶不存在。",
            "请核对服务地址和桶名称，确认目标桶已创建。",
        ),
        "NoSuchKey" | "NoSuchUpload" => (
            "S3 对象或分段上传会话已不存在。",
            "请核对目标对象及任务回执，再继续迁移或恢复。",
        ),
        "SlowDown" | "Throttling" | "RequestLimitExceeded" => (
            "S3 服务限制了请求速率。",
            "请降低并发或等待服务恢复后查询任务回执。",
        ),
        "InternalError" | "ServiceUnavailable" | "InsufficientStorage" => (
            "S3 存储服务未能完成操作。",
            "请检查存储服务日志、可写数据卷和剩余空间。",
        ),
        _ => (
            "S3 未确认操作成功，响应未提供可识别的原因。",
            "请按追踪编号核对任务回执及存储服务日志。",
        ),
    };
    let mut cause =
        super::super::error::error(503, format!("{reason}（HTTP {status}）{suggestion}"))
            .coded(crate::api::ErrorCode::DependencyUnavailable);
    cause.field = Some("storage");
    cause.suggestion = Some(suggestion);
    cause.outcome_unknown = true;
    cause
}

pub(super) fn response_error(response: Response<ureq::Body>) -> crate::api::ApiError {
    let status = response.status().as_u16();
    response_text(response)
        .err()
        .unwrap_or_else(|| failure(status, ""))
}

pub(super) fn response_text(mut response: Response<ureq::Body>) -> Result<String> {
    let status = response.status().as_u16();
    let mut bytes = Vec::new();
    response
        .body_mut()
        .as_reader()
        .take(RESPONSE_LIMIT + 1)
        .read_to_end(&mut bytes)
        .map_err(|_| unavailable("S3 响应读取失败。"))?;
    if bytes.len() as u64 > RESPONSE_LIMIT {
        return Err(unavailable("S3 控制响应过大。"));
    }
    let text = String::from_utf8(bytes).map_err(|_| unavailable("S3 控制响应编码无效。"))?;
    if !(200..300).contains(&status) || xml_root(&text)? == "Error" {
        return Err(failure(status, &text));
    }
    Ok(text)
}
pub(super) fn xml_root(xml: &str) -> Result<String> {
    let mut reader = quick_xml::Reader::from_str(xml);
    loop {
        match reader
            .read_event()
            .map_err(|_| unavailable("S3 响应 XML 无效。"))?
        {
            quick_xml::events::Event::Start(event) | quick_xml::events::Event::Empty(event) => {
                return Ok(event
                    .name()
                    .as_ref()
                    .rsplit(':')
                    .next()
                    .unwrap_or("")
                    .into());
            }
            quick_xml::events::Event::Eof => return Ok(String::new()),
            _ => {}
        }
    }
}
pub(super) fn xml_value(xml: &str, name: &str) -> Result<String> {
    let mut reader = quick_xml::Reader::from_str(xml);
    loop {
        match reader
            .read_event()
            .map_err(|_| unavailable("S3 响应 XML 无效。"))?
        {
            quick_xml::events::Event::Start(event)
                if event.name().as_ref().rsplit(':').next() == Some(name) =>
            {
                let text = reader
                    .read_text(event.name())
                    .map_err(|_| unavailable("S3 响应字段无效。"))?;
                return quick_xml::escape::unescape(&text)
                    .map(|value| value.into_owned())
                    .map_err(|_| unavailable("S3 响应转义无效。"));
            }
            quick_xml::events::Event::Eof => {
                return Err(unavailable(
                    "S3 响应缺少操作所需字段，请检查存储服务的接口兼容性。",
                ));
            }
            _ => {}
        }
    }
}
