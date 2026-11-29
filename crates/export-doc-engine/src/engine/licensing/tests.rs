#![allow(unused_imports, dead_code)]

use super::p256::*;
use super::*;
#[cfg(test)]
use crate::engine::test_support::{
    ScratchDirectory as Workspace, TestService, administrator as admin,
};
use crate::paths::{RuntimePaths, nonce};
use jiff::SignedDuration;
use std::{fs, sync::Arc};

const TEST_MACHINE: &str = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const TEST_PUBLIC_KEY: &str = "MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAExmev74ezFtXdBMnhoFcZomuei6hvAkfOTiiQ/NkGo3VVMTizAky8BlPlJKi/GGG7jDQKhGCW3rPpmOJcmMuLeQ==";
const EXPIRING_KEY: &str = "EDM2-eyJ2IjoyLCJtaWQiOiJhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhIiwiZXhwIjoxOTAwMDAwMDAwfQ.MEUCIQDrRocmME_GTmL7YWYgexFWJAY69hx3Qj7ip0lEJkb-9QIgcRl9Baf4KJww7M9tdoIGvpDub7C7X5zo5b5o4lFhfJs";
const LIFETIME_KEY: &str = "EDM2-eyJ2IjoyLCJtaWQiOiJhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhIiwiZXhwIjotMX0.MEUCIH4T0GLIyWQFDCXfkHLYyBHaBt6IVRe01Qckr0EaIhvaAiEAtzKoD_FPeRgnt3Nfrdgd4qXOvaOB8Zp1-X2bva-3h3w";

#[cfg(test)]
fn open(workspace: &Workspace) -> TestService {
    TestService::open(workspace.paths())
}
struct TestVerifier;
impl SignatureVerifier for TestVerifier {
    fn validate(
        &self,
        _machine_id: &str,
        license_key: &str,
    ) -> std::result::Result<Option<i64>, String> {
        let key = normalize_license_key(license_key);
        let rest = key.strip_prefix("TEST-").ok_or("注册码无效。")?;
        if rest == "LIFETIME" {
            return Ok(None);
        }
        let date = Date::strptime("%Y-%m-%d", rest).map_err(|_| "注册码有效期无效。")?;
        Ok(Some(
            jiff::tz::Offset::UTC
                .to_timestamp(date.at(12, 0, 0, 0))
                .unwrap()
                .as_second(),
        ))
    }
}

#[test]
fn generator_is_on_curve_and_the_group_order_reaches_infinity() {
    assert!(on_curve(&GENERATOR));
    let tripled = jac_to_affine(scalar_mult(THREE, &GENERATOR)).unwrap();
    let summed = jac_to_affine(jac_add_mixed(
        jac_double(Jacobian::from_affine(GENERATOR)),
        &GENERATOR,
    ))
    .unwrap();
    assert_eq!((summed.x, summed.y), (tripled.x, tripled.y));
    assert!(jac_to_affine(scalar_mult(N, &GENERATOR)).is_none());
}
#[test]
fn signed_license_keys_validate_only_for_the_bound_machine() {
    let verifier = EcdsaVerifier::new(TEST_PUBLIC_KEY).unwrap();
    assert_eq!(
        verifier.validate(TEST_MACHINE, EXPIRING_KEY).unwrap(),
        Some(1_900_000_000)
    );
    assert!(
        verifier
            .validate(TEST_MACHINE, LIFETIME_KEY)
            .unwrap()
            .is_none()
    );
    assert!(EcdsaVerifier::new(VENDOR_PUBLIC_KEY).is_ok());
    assert!(verifier.validate(&"b".repeat(64), EXPIRING_KEY).is_err());
    assert!(
        verifier
            .validate(TEST_MACHINE, &format!("{EXPIRING_KEY}x"))
            .is_err()
    );
    assert!(verifier.validate(TEST_MACHINE, "EDM2-bad.bad").is_err());
    assert!(verifier.validate(TEST_MACHINE, "not-a-key").is_err());
}
#[test]
fn fresh_installation_reports_an_active_trial() {
    let workspace = Workspace::new();
    let service = open(&workspace);
    let status = handle(&service, &admin(), GET_LICENSE_STATUS, &[], &[], &json!({})).unwrap();
    assert_eq!(status["isRegistered"], false);
    assert_eq!(status["trialDays"], TRIAL_DAYS);
    assert!(status["daysRemaining"].as_i64().unwrap() > 0);
    assert_eq!(status["machineId"].as_str().unwrap().len(), 64);
    assert!(status["message"].as_str().unwrap().contains("试用期"));
}
#[test]
fn expired_trial_blocks_business_but_keeps_license_management_available() {
    let workspace = Workspace::new();
    let service = open(&workspace);
    let today = service.clock.now().unwrap().today;
    let mut anchor = ensure_anchor(&service.store, &service.protector, today).unwrap();
    anchor.install_date = (today - SignedDuration::from_hours((TRIAL_DAYS) * 24)).to_string();
    write_anchor(&service.store, &service.protector, &anchor).unwrap();
    assert!(check_operation(&service, GET_LICENSE_STATUS).is_ok());
    assert!(
        matches!(check_operation(&service, LIST_INVOICES), Err(cause) if cause.status == Some(403))
    );
    // Invalid stored licenses remain invalid on subsequent reads instead of reverting to trial.
    anchor.install_date = today.to_string();
    anchor.license_key = "invalid-signature".into();
    write_anchor(&service.store, &service.protector, &anchor).unwrap();
    for _ in 0..2 {
        assert!(check_operation(&service, LIST_INVOICES).is_err());
    }
}

#[test]
fn license_status_reports_explicit_validity_without_numeric_sentinels() {
    let workspace = Workspace::new();
    let service = open(&workspace);
    let registered = register(
        &service.store,
        &service.protector,
        &service.clock,
        &TestVerifier,
        &admin(),
        "TEST-LIFETIME",
    )
    .unwrap();
    assert_eq!(registered["status"]["licenseState"], "Lifetime");
    assert!(registered["status"]["expireDate"].is_null());
    let today = service.clock.now().unwrap().today;
    let one_year = today.checked_add(jiff::Span::new().months(12)).unwrap();
    let three_years = today.checked_add(jiff::Span::new().months(36)).unwrap();
    let yesterday = today - SignedDuration::from_hours(24);
    let cases = [
        ("TEST-LIFETIME".to_owned(), "Lifetime", true, None, None),
        (
            format!("TEST-{one_year}"),
            "FixedTerm",
            true,
            Some(one_year),
            Some(i64::from((one_year - today).get_days()) + 1),
        ),
        (
            format!("TEST-{three_years}"),
            "FixedTerm",
            true,
            Some(three_years),
            Some(i64::from((three_years - today).get_days()) + 1),
        ),
        (
            format!("TEST-{today}"),
            "FixedTerm",
            true,
            Some(today),
            Some(1),
        ),
        (
            format!("TEST-{yesterday}"),
            "Expired",
            false,
            Some(yesterday),
            Some(0),
        ),
        ("invalid-signature".to_owned(), "Invalid", false, None, None),
    ];
    for (key, state, registered, expire, remaining) in cases {
        let mut anchor = ensure_anchor(&service.store, &service.protector, today).unwrap();
        anchor.license_key = key;
        // A failed or expired registration must never restart the trial.
        anchor.install_date = (today - SignedDuration::from_hours(720)).to_string();
        write_anchor(&service.store, &service.protector, &anchor).unwrap();
        let status = super::status(
            &service.store,
            &service.protector,
            &service.clock,
            &TestVerifier,
        )
        .unwrap();
        assert_eq!(status["licenseState"], state);
        assert_eq!(status["isRegistered"], registered);
        assert_eq!(status["isTrialExpired"], !registered);
        assert_eq!(
            status["expireDate"],
            json!(expire.map(|date| date.to_string()))
        );
        assert_eq!(status["daysRemaining"], json!(remaining));
        // Exercise the generated wire type as well as JSON: i64::MAX could not fit int32.
        serde_json::from_value::<ApiLicenseStatusResponse>(status).unwrap();
    }
}

#[test]
fn trial_status_uses_inclusive_expiry_and_non_negative_days() {
    let workspace = Workspace::new();
    let service = open(&workspace);
    let today = service.clock.now().unwrap().today;
    for used in [0, TRIAL_DAYS - 1, TRIAL_DAYS, TRIAL_DAYS + 30] {
        let install = today - SignedDuration::from_hours((used) * 24);
        let mut anchor = ensure_anchor(&service.store, &service.protector, today).unwrap();
        anchor.install_date = install.to_string();
        write_anchor(&service.store, &service.protector, &anchor).unwrap();
        let status = super::status(
            &service.store,
            &service.protector,
            &service.clock,
            &TestVerifier,
        )
        .unwrap();
        assert_eq!(
            status["licenseState"],
            if used >= TRIAL_DAYS {
                "TrialExpired"
            } else {
                "Trial"
            }
        );
        assert_eq!(status["isRegistered"], false);
        assert_eq!(status["isTrialExpired"], used >= TRIAL_DAYS);
        assert_eq!(status["daysRemaining"], (TRIAL_DAYS - used).max(0));
        assert_eq!(
            status["expireDate"],
            (install + SignedDuration::from_hours((TRIAL_DAYS - 1) * 24)).to_string()
        );
    }
}
#[test]
fn registration_rejects_expired_keys_without_resetting_the_trial_clock() {
    let workspace = Workspace::new();
    let service = open(&workspace);
    assert!(
        register(
            &service.store,
            &service.protector,
            &service.clock,
            &TestVerifier,
            &admin(),
            "TEST-2000-01-01"
        )
        .is_err()
    );
    let today = service.clock.now().unwrap().today;
    let anchor = ensure_anchor(&service.store, &service.protector, today).unwrap();
    assert!(anchor.license_key.is_empty());
    let first = machine_identity(&anchor, "PostgreSQL");
    let second = machine_identity(&anchor, "PostgreSQL");
    assert_eq!(first.machine_id, second.machine_id);
}
#[test]
fn registration_persists_and_survives_reopening_the_data_root() {
    let workspace = Workspace::new();
    let paths = workspace.paths();
    let service = open(&workspace);
    let response = register(
        &service.store,
        &service.protector,
        &service.clock,
        &TestVerifier,
        &admin(),
        "TEST-2099-12-31",
    )
    .unwrap();
    assert_eq!(response["success"], true);
    // handle() 固定使用生产 ECDSA 验证器；注册结果以同一测试验证器读取为准。
    let status = super::status(
        &service.store,
        &service.protector,
        &service.clock,
        &TestVerifier,
    )
    .unwrap();
    assert_eq!(status["isRegistered"], true);
    assert_eq!(status["expireDate"], "2099-12-31");
    // the anchor is sealed: neither the key nor the plaintext anchor may appear on disk
    let database = fs::read(paths.sqlite_database_path()).unwrap();
    assert!(!String::from_utf8_lossy(&database).contains("TEST-2099-12-31"));
    assert!(!String::from_utf8_lossy(&database).contains("local_binding_secret"));
    drop(service);
    // handle() 固定使用生产 ECDSA 验证器；注册码持久化以同一测试验证器重开读取为准。
    let reopened = open(&workspace);
    let again = super::status(
        &reopened.store,
        &reopened.protector,
        &reopened.clock,
        &TestVerifier,
    )
    .unwrap();
    assert_eq!(again["isRegistered"], true);
    assert_eq!(again["expireDate"], "2099-12-31");
}
#[test]
fn invalid_license_keys_are_rejected_and_the_trial_stays_active() {
    let workspace = Workspace::new();
    let service = open(&workspace);
    for key in ["garbage", "", "TEST-not-a-date"] {
        assert_eq!(
            register(
                &service.store,
                &service.protector,
                &service.clock,
                &TestVerifier,
                &admin(),
                key
            )
            .unwrap_err()
            .status,
            Some(400)
        );
    }
    let status = handle(&service, &admin(), GET_LICENSE_STATUS, &[], &[], &json!({})).unwrap();
    assert_eq!(status["isRegistered"], false);
}
#[test]
fn license_registration_requires_an_administrator() {
    let workspace = Workspace::new();
    let service = open(&workspace);
    let user = Actor {
        scope_rules: vec![],
        context: String::new(),
        edition: Default::default(),
        id: 2,
        name: "用户".into(),
        company: "DEFAULT".into(),
        department: "GENERAL".into(),
        admin: false,
        grants: vec![],
        departments: vec![],
        oa_assigned_only: false,
    };
    assert_eq!(
        handle(
            &service,
            &user,
            REGISTER_LICENSE,
            &[],
            &[],
            &json!({"licenseKey":"TEST-2099-12-31"})
        )
        .unwrap_err()
        .status,
        Some(403)
    );
}
