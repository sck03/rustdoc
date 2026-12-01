use super::*;

#[tokio::test]
async fn office_tickets_authorize_sources_stream_ranges_and_revoke_sessions() {
    use export_doc_engine::generated_api::*;
    let workspace = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .unwrap()
        .parent()
        .unwrap()
        .to_path_buf();
    let root = workspace
        .join(".codex-runtime/http-file-tests")
        .join(nonce().unwrap());
    std::fs::create_dir_all(&root).unwrap();
    let service =
        NativeService::open(RuntimePaths::server(&workspace, &root.join("Data")).unwrap()).unwrap();
    let app = router(service.clone(), None);
    let (_, _, admin) = json_response(
        &app,
        "POST",
        LOGIN.path,
        "",
        json!({"username":"admin","password":""}),
    )
    .await;
    let admin_token = admin["accessToken"].as_str().unwrap();
    let (status,_,person)=json_response(&app,"POST",CREATE_PERSONNEL.path,admin_token,json!({"requestKey":nonce().unwrap(),"employeeNumber":"TICKET-01","departmentId":"GENERAL","jobTitle":"办公人员","employmentType":"FullTime","hireDate":"2026-09-01","onProbation":false,"profile":{"fullName":"下载回归"}})).await;
    assert_eq!(status, StatusCode::OK, "{person}");
    let (status,_,account)=json_response(&app,"POST",CREATE_USER_ACCOUNT.path,admin_token,json!({"username":"office-download","fullName":"下载回归","role":"OfficeEmployee","companyScope":"DEFAULT","departmentId":"GENERAL","isActive":true,"resetPassword":"Office-Ticket-2026"})).await;
    assert_eq!(status, StatusCode::OK, "{account}");
    let link = LINK_PERSONNEL_ACCOUNT
        .path
        .replace("{id}", &person["employee"]["id"].to_string());
    let (status,_,result)=json_response(&app,"POST",&link,admin_token,json!({"expectedVersion":person["versionNumber"],"userId":account["user"]["id"],"expectedAccountVersion":account["user"]["versionNumber"]})).await;
    assert_eq!(status, StatusCode::OK, "{result}");
    let (_, _, login) = json_response(
        &app,
        "POST",
        LOGIN.path,
        "",
        json!({"username":"office-download","password":"Office-Ticket-2026"}),
    )
    .await;
    let token = login["accessToken"].as_str().unwrap();
    let (status,_,row)=json_response(&app,"POST",CREATE_GENERAL_REQUEST.path,token,json!({"requestKey":nonce().unwrap(),"title":"附件下载","reason":"验证票据权限","category":"Other"})).await;
    assert_eq!(status, StatusCode::OK, "{row}");
    let mut content = vec![b'x'; 2 * 1024 * 1024 + 17];
    content[..8].copy_from_slice(b"%PDF-1.7");
    let end = content.len();
    content[end - 5..].copy_from_slice(b"%%EOF");
    let uploaded = service
        .upload(
            UPLOAD_ATTACHMENT_TO_GENERAL_REQUEST,
            &[("id", row["id"].to_string())],
            json!({"expectedVersion":row["versionNumber"]}),
            "original.pdf",
            &content,
            token,
        )
        .unwrap();
    let input = json!({"operationId":DOWNLOAD_ATTACHMENT_OF_GENERAL_REQUEST.id,"id":row["id"],"attachmentId":uploaded["attachments"][0]["id"]});
    let (status, _, reader) = json_response(&app, "POST", CREATE_USER_ACCOUNT.path, admin_token,
        json!({"username":"non-office-reader","fullName":"权限验证","role":"User","companyScope":"DEFAULT","departmentId":"GENERAL","isActive":true,"resetPassword":"Office-Ticket-2026","permissionGrants":[{"resourceKey":"document.invoices","action":"view","dataScope":"all"}]})).await;
    assert_eq!(status, StatusCode::OK, "{reader}");
    let (_, _, reader) = json_response(
        &app,
        "POST",
        LOGIN.path,
        "",
        json!({"username":"non-office-reader","password":"Office-Ticket-2026"}),
    )
    .await;
    assert_eq!(
        json_response(
            &app,
            "POST",
            CREATE_OFFICE_DOWNLOAD_TICKET.path,
            reader["accessToken"].as_str().unwrap(),
            input.clone()
        )
        .await
        .0,
        StatusCode::FORBIDDEN
    );
    assert_eq!(
        json_response(
            &app,
            "POST",
            CREATE_OFFICE_DOWNLOAD_TICKET.path,
            "",
            input.clone()
        )
        .await
        .0,
        StatusCode::UNAUTHORIZED
    );
    let invalid = json!({"operationId":GET_CURRENT_USER.id,"id":row["id"]});
    assert_eq!(
        json_response(
            &app,
            "POST",
            CREATE_OFFICE_DOWNLOAD_TICKET.path,
            token,
            invalid
        )
        .await
        .0,
        StatusCode::BAD_REQUEST
    );
    let (status, headers, ticket) = json_response(
        &app,
        "POST",
        CREATE_OFFICE_DOWNLOAD_TICKET.path,
        token,
        input.clone(),
    )
    .await;
    assert_eq!(status, StatusCode::OK, "{ticket}");
    let cookie = headers["set-cookie"]
        .to_str()
        .unwrap()
        .split(';')
        .next()
        .unwrap();
    let url = ticket["downloadUrl"].as_str().unwrap();
    for (binding, range, expected) in [
        ("", None, StatusCode::NOT_FOUND),
        (cookie, None, StatusCode::OK),
        (cookie, Some("bytes=1000-1999"), StatusCode::PARTIAL_CONTENT),
    ] {
        let mut request = Request::builder().uri(url).header("cookie", binding);
        if let Some(range) = range {
            request = request.header("range", range);
        }
        let response = app
            .clone()
            .oneshot(request.body(Body::empty()).unwrap())
            .await
            .unwrap();
        assert_eq!(response.status(), expected);
        if expected.is_success() {
            let mut body = response.into_body();
            let mut total = 0;
            while let Some(frame) =
                std::future::poll_fn(|cx| std::pin::Pin::new(&mut body).poll_frame(cx)).await
            {
                if let Ok(bytes) = frame.unwrap().into_data() {
                    assert!(bytes.len() <= 64 * 1024);
                    let start = total + if range.is_some() { 1000 } else { 0 };
                    assert_eq!(bytes.as_ref(), &content[start..start + bytes.len()]);
                    total += bytes.len();
                }
            }
            assert_eq!(total, if range.is_some() { 1000 } else { content.len() });
        }
    }
    let destination = root.join("saved.pdf");
    let save = json!({"source":input,"destinationPath":destination});
    assert_eq!(
        json_response(
            &app,
            "POST",
            SAVE_OFFICE_FILE_TO_PATH.path,
            token,
            save.clone()
        )
        .await
        .0,
        StatusCode::FORBIDDEN,
    );
    assert!(
        !destination.exists(),
        "the network host cannot write a desktop destination"
    );
    service.save_office_file(&save, token).unwrap();
    assert_eq!(std::fs::read(&destination).unwrap(), content);
    let invalid = json!({"source":input,"destinationPath":root.join("wrong.txt")});
    assert!(service.save_office_file(&invalid, token).is_err());
    assert!(!root.join("wrong.txt").exists());
    assert_eq!(
        json_response(&app, "POST", LOGOUT.path, token, json!({}))
            .await
            .0,
        StatusCode::OK
    );
    let response = app
        .clone()
        .oneshot(
            Request::builder()
                .uri(url)
                .header("cookie", cookie)
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert!(!response.status().is_success());
    // Personnel digest IDs and announcement numeric IDs share this same ticket,
    // streaming and desktop publication path, without a buffered download branch.
    let person_id = person["employee"]["id"].to_string();
    let person = service
        .upload(
            UPLOAD_PERSONNEL_ATTACHMENT,
            &[("id", person_id.clone())],
            json!({"expectedVersion":result["versionNumber"]}),
            "person.pdf",
            &content,
            admin_token,
        )
        .unwrap();
    let (status, _, attachments) = json_response(
        &app,
        "GET",
        &LIST_PERSONNEL_ATTACHMENTS.path.replace("{id}", &person_id),
        admin_token,
        Value::Null,
    )
    .await;
    assert_eq!(status, StatusCode::OK, "{attachments}");
    let now = jiff::Timestamp::now();
    let (status, _, announcement) = json_response(&app, "POST", CREATE_ANNOUNCEMENT.path, admin_token,
        json!({"requestKey":nonce().unwrap(),"title":"下载测试","body":"附件","audienceDepartment":"GENERAL","isPinned":false,
            "startsAt":export_doc_contracts::timestamp::format_utc(now),
            "expiresAt":export_doc_contracts::timestamp::format_utc(now + jiff::SignedDuration::from_hours(24))})).await;
    assert_eq!(status, StatusCode::OK, "{announcement}");
    let announcement = service
        .upload(
            UPLOAD_ANNOUNCEMENT_ATTACHMENT,
            &[("id", announcement["id"].to_string())],
            json!({"expectedVersion":announcement["versionNumber"]}),
            "announcement.pdf",
            &content,
            admin_token,
        )
        .unwrap();
    let mut tickets = Vec::new();
    for source in [
        json!({"operationId":DOWNLOAD_PERSONNEL_ATTACHMENT.id,"id":person["employee"]["id"],"attachmentId":attachments["items"][0]["id"]}),
        json!({"operationId":DOWNLOAD_ANNOUNCEMENT_ATTACHMENT.id,"id":announcement["id"],"attachmentId":announcement["attachments"][0]["id"]}),
    ] {
        let (status, _, _) = json_response(
            &app,
            "POST",
            CREATE_OFFICE_DOWNLOAD_TICKET.path,
            reader["accessToken"].as_str().unwrap(),
            source.clone(),
        )
        .await;
        assert_eq!(status, StatusCode::FORBIDDEN);
        let (status, headers, ticket) = json_response(
            &app,
            "POST",
            CREATE_OFFICE_DOWNLOAD_TICKET.path,
            admin_token,
            source.clone(),
        )
        .await;
        assert_eq!(status, StatusCode::OK, "{ticket}");
        let cookie = headers["set-cookie"]
            .to_str()
            .unwrap()
            .split(';')
            .next()
            .unwrap()
            .to_owned();
        let url = ticket["downloadUrl"].as_str().unwrap().to_owned();
        let response = app
            .clone()
            .oneshot(
                Request::builder()
                    .uri(&url)
                    .header("cookie", &cookie)
                    .header("range", "bytes=1000-1999")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(response.status(), StatusCode::PARTIAL_CONTENT);
        assert_eq!(
            to_bytes(response.into_body(), 1000).await.unwrap().as_ref(),
            &content[1000..2000]
        );
        let destination = root.join(format!("{}.pdf", source["operationId"].as_str().unwrap()));
        service
            .save_office_file(
                &json!({"source":source,"destinationPath":destination}),
                admin_token,
            )
            .unwrap();
        assert_eq!(std::fs::read(&destination).unwrap(), content);
        tickets.push((url, cookie));
    }
    assert_eq!(
        json_response(&app, "POST", LOGOUT.path, admin_token, json!({}))
            .await
            .0,
        StatusCode::OK
    );
    for (url, cookie) in tickets {
        let response = app
            .clone()
            .oneshot(
                Request::builder()
                    .uri(url)
                    .header("cookie", cookie)
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert!(!response.status().is_success());
    }
    service.close().unwrap();
    drop(app);
    drop(service);
    std::fs::remove_dir_all(root).unwrap();
}
