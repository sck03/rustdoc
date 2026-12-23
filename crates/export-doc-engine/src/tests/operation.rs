use super::*;

#[test]
fn committed_finalization_survives_cancel_and_preserves_partial_outcome() {
    let scope = OperationScope::new(Duration::from_secs(30));
    let result = scope.run_result(|| {
        scope.cancel();
        assert!(check().is_err());
        finish_committed("已提交", check).unwrap();
        let failure = finish_committed::<()>("文件库已切换，请继续收尾", || {
            Err(std::io::Error::from(std::io::ErrorKind::PermissionDenied).into())
        })
        .unwrap_err();
        assert!(failure.partially_committed);
        assert_eq!(failure.public_body("test")["outcome"], "PartiallyCommitted");
        assert!(failure.message.contains("文件库已切换"));
        assert!(check().is_err());
        Err::<(), _>(failure)
    });
    assert!(result.unwrap_err().partially_committed);
}

#[test]
fn parent_cancel_reaches_external_flags_and_does_not_cancel_compensation() {
    let parent = OperationScope::new(Duration::from_secs(1));
    let child = OperationScope::new(Duration::from_secs(1));
    parent.run(|| {
        child.run(|| {
            let worker_flag = cancellation_flag();
            parent.cancel();
            assert!(worker_flag.load(Ordering::Acquire));
            OperationScope::detached(Duration::from_secs(1)).run(|| {
                assert!(!cancellation_flag().load(Ordering::Acquire));
            });
        })
    });
}

#[test]
fn nested_work_observes_parent_cancel_and_deadline_but_compensation_can_finish() {
    let parent = OperationScope::new(Duration::from_secs(30));
    let child = OperationScope::new(Duration::from_secs(60));
    parent.run(|| {
        child.run(|| {
            parent.cancel();
            assert_eq!(check().unwrap_err().status, Some(504));
        });
        OperationScope::detached(Duration::from_secs(1))
            .run_result(|| Ok(()))
            .unwrap();
        assert_eq!(check().unwrap_err().status, Some(504));
    });
    OperationScope::new(Duration::ZERO).run(|| {
        assert_eq!(child.run_result(|| Ok(())).unwrap_err().status, Some(504));
    });
    check().unwrap();
}

#[test]
fn result_boundary_preserves_cancellation_after_an_adapter_erases_the_error() {
    let scope = OperationScope::new(Duration::from_secs(30));
    let result: Result<(), ApiError> = scope.run_result(|| {
        scope.cancel();
        Err(ApiError {
            status: Some(400),
            message: "stringified cancellation".into(),
            code: None,
            diagnostic: None,
            ..Default::default()
        })
    });
    let error = result.unwrap_err();
    assert_eq!(error.status, Some(504));
    assert_eq!(error.public_body("cancel")["code"], "OPERATION_CANCELLED");
    check().unwrap(); // The caller's scope is restored on error too.
}

#[test]
fn expired_work_does_not_start_and_genuine_validation_errors_keep_their_category() {
    let mut started = false;
    let result = OperationScope::new(Duration::ZERO).run_result(|| {
        started = true;
        Ok(())
    });
    assert!(!started);
    let error = result.unwrap_err();
    assert_eq!(error.status, Some(504));
    let body = error.public_body("timeout");
    assert_eq!(body["code"], "OPERATION_TIMEOUT");
    assert!(body["message"].as_str().unwrap().contains("执行超时"));
    assert_eq!(body["outcome"], "Unknown");
    assert_eq!(body["retryability"], "CheckReceipt");
    assert_eq!(body["actions"][0], "QueryReceipt");
    let result: Result<(), ApiError> =
        OperationScope::new(Duration::from_secs(30)).run_result(|| {
            Err(ApiError {
                status: Some(400),
                message: "invalid format".into(),
                code: None,
                diagnostic: None,
                ..Default::default()
            })
        });
    assert_eq!(result.unwrap_err().status, Some(400));
}
