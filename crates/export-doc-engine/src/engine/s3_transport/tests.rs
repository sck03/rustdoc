use super::*;

#[test]
fn addressing_preserves_bucket_hosts_and_encodes_prefixes_once() {
    for (addressing, host, path) in [
        (
            S3Addressing::Path,
            "objects.example.com",
            "/bucket-name/a%20b/%E8%B5%84%E6%96%99/repository/file.txt",
        ),
        (
            S3Addressing::VirtualHost,
            "bucket-name.objects.example.com",
            "/a%20b/%E8%B5%84%E6%96%99/repository/file.txt",
        ),
        (
            S3Addressing::BucketHost,
            "objects.example.com",
            "/a%20b/%E8%B5%84%E6%96%99/repository/file.txt",
        ),
    ] {
        let settings = S3Settings {
            endpoint: "https://objects.example.com".into(),
            bucket: "bucket-name".into(),
            access_key_id: "access".into(),
            prefix: "a b/资料".into(),
            addressing,
            ..Default::default()
        };
        let target = Target::new(settings, "repository", "secret", "token").unwrap();
        let url = target.url("file.txt").unwrap();
        assert_eq!(url.host_str(), Some(host));
        assert_eq!(url.path(), path);
        let request = target.request("GET", &url, (), None, EMPTY_HASH).unwrap();
        assert_eq!(request.headers()["x-amz-security-token"], "token");
    }
}
#[test]
fn incompatible_endpoint_modes_are_rejected_before_network_io() {
    for endpoint in [
        "https://oss-cn-hangzhou.aliyuncs.com",
        "https://cos.ap-guangzhou.myqcloud.com",
        "https://s3.example.com/bucket",
    ] {
        let settings = S3Settings {
            endpoint: endpoint.into(),
            bucket: "bucket-name".into(),
            access_key_id: "access".into(),
            addressing: S3Addressing::Path,
            ..Default::default()
        };
        assert!(validate(&settings).is_err());
    }
}

#[test]
fn dependency_responses_preserve_safe_diagnostics_without_echoing_remote_values() {
    for (status, code, expected) in [
        (403, "AccessDenied", "拒绝当前账号访问"),
        (403, "SignatureDoesNotMatch", "身份或请求签名验证失败"),
        (404, "NoSuchBucket", "目标桶不存在"),
        (503, "SlowDown", "限制了请求速率"),
        (500, "InternalError", "可写数据卷和剩余空间"),
        (200, "NoSuchUpload", "分段上传会话已不存在"),
        (503, "RemoteSecretValue", "未提供可识别的原因"),
    ] {
        let body = format!("<Error><Code>{code}</Code><Message>CredentialSecret</Message></Error>");
        let response = Response::builder()
            .status(status)
            .body(ureq::Body::builder().data(body.as_bytes()))
            .unwrap();
        let cause = response_text(response).unwrap_err();
        assert_eq!(cause.status, Some(503));
        let public = cause.public_body("s3-diagnostic-test");
        assert_eq!(public["code"], "DEPENDENCY_UNAVAILABLE");
        assert!(public["message"].as_str().unwrap().contains(expected));
        assert!(
            public["message"]
                .as_str()
                .unwrap()
                .contains(&format!("HTTP {status}"))
        );
        assert!(!public.to_string().contains("CredentialSecret"));
        assert!(!public.to_string().contains("RemoteSecretValue"));
        assert_eq!(public["requestId"], "s3-diagnostic-test");
        assert_eq!(public["outcome"], "Unknown");
        assert_eq!(public["actions"], serde_json::json!(["QueryReceipt"]));
    }
}
