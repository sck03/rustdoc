use export_doc_storage::{Connection, PersonnelResourceClearance, RecordWrite};
use serde_json::json;
#[path = "support/workspace.rs"]
mod workspace;

fn exercise(db: &Connection) {
    db.begin().unwrap();
    for (kind, states) in [
        (
            "bookings",
            &["Draft", "Pending", "Suspended", "Approved", "InUse"][..],
        ),
        (
            "supply-requests",
            &["Draft", "Pending", "Suspended", "Approved"][..],
        ),
    ] {
        let mut expected = vec![];
        for index in 0..151 {
            let mut row = json!({"companyScope":"CLEARANCE","versionNumber":1,"departmentId":"D","employeeId":71,"ownerUserId":81,"status":states[index % states.len()],"roomName":"会议室","supplyName":"借用品","quantity":3,"returnedQuantity":0,"isReturnable":true,"note":"x".repeat(10000)});
            if index % 3 == 1 {
                row["ownerUserId"] = json!(82);
            }
            if index % 3 == 2 {
                row["employeeId"] = json!(72);
            }
            let id = db.insert(&RecordWrite::unkeyed(kind, &row)).unwrap();
            row["id"] = json!(id);
            db.set_body(id, &row).unwrap();
            expected.push(id);
        }
        for (company, employee, owner, status, returnable, returned) in [
            ("OTHER", 71, 81, "Pending", true, 0),
            ("CLEARANCE", 72, 82, "Pending", true, 0),
            ("CLEARANCE", 71, 81, "Cancelled", true, 0),
            ("CLEARANCE", 71, 81, "Returned", true, 3),
            ("CLEARANCE", 71, 81, "Issued", true, 3),
            ("CLEARANCE", 71, 81, "Issued", false, 0),
            ("CLEARANCE", 71, 81, "Issued", true, 1),
        ] {
            let mut row = json!({"companyScope":company,"versionNumber":1,"departmentId":"D","employeeId":employee,"ownerUserId":owner,"status":status,"quantity":3,"returnedQuantity":returned,"isReturnable":returnable});
            let id = db.insert(&RecordWrite::unkeyed(kind, &row)).unwrap();
            row["id"] = json!(id);
            db.set_body(id, &row).unwrap();
            if kind == "supply-requests" && status == "Issued" && returnable && returned == 1 {
                expected.push(id);
            }
        }
        let mut query = PersonnelResourceClearance {
            kind,
            company: "CLEARANCE",
            employee: Some(71),
            account: Some(81),
            open_states: states,
        };
        let (count, sample) = db.personnel_resource_clearance(&query).unwrap();
        assert_eq!(
            count,
            expected.len() as i64,
            "OR ownership must deduplicate and count beyond the sample"
        );
        assert_eq!(
            sample
                .iter()
                .map(|r| r["id"].as_i64().unwrap())
                .collect::<Vec<_>>(),
            expected[..20]
        );
        assert!(sample.iter().all(|r| r.get("note").is_none()));
        query.employee = None;
        query.account = None;
        assert_eq!(
            db.personnel_resource_clearance(&query).unwrap(),
            (0, vec![])
        );
    }
    db.rollback().unwrap();
}

#[test]
fn sqlite_personnel_clearance_is_bounded_and_deduplicated() {
    let root = workspace::create("personnel-clearance");
    let db = Connection::sqlite(&root.join("store.db")).unwrap();
    exercise(&db);
    drop(db);
    workspace::remove(&root).unwrap();
}

#[cfg(feature = "postgres")]
#[test]
#[ignore = "requires isolated PostgreSQL 18 with maintenance and application roles"]
fn postgres_personnel_clearance_matches_sqlite() {
    let maintenance = std::env::var("EXPORTDOC_TEST_POSTGRES_MAINTENANCE").unwrap();
    let app = std::env::var("EXPORTDOC_TEST_POSTGRES_APP").unwrap();
    Connection::initialize_postgres(&maintenance, "native_owner").unwrap();
    exercise(&Connection::postgres(&app).unwrap());
}
