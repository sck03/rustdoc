use export_doc_domain::business_calendar::{BusinessCalendar, WorkInterval};
use jiff::Timestamp;
#[test]
fn work_deadlines_skip_lunch_weekends_and_holidays_and_honor_adjusted_workdays() {
    let mut calendar = BusinessCalendar::default();
    let friday = "2026-10-30T09:00:00Z".parse::<Timestamp>().unwrap(); // Friday 17:00 Shanghai.
    assert_eq!(
        calendar.deadline(friday, 2 * 3600).unwrap(),
        "2026-11-02T02:00:00Z".parse::<Timestamp>().unwrap()
    );
    calendar.holidays.push("2026-11-02".into());
    assert_eq!(
        calendar.deadline(friday, 2 * 3600).unwrap(),
        "2026-11-03T02:00:00Z".parse::<Timestamp>().unwrap()
    );
    calendar.additional_working_days.push("2026-10-31".into());
    assert_eq!(
        calendar.deadline(friday, 2 * 3600).unwrap(),
        "2026-10-31T02:00:00Z".parse::<Timestamp>().unwrap()
    );
    assert_eq!(
        calendar
            .elapsed(friday, calendar.deadline(friday, 8 * 3600).unwrap())
            .unwrap(),
        8 * 3600
    );
}
#[test]
fn calendar_versions_and_dst_are_explicit_and_invalid_days_are_rejected() {
    let mut calendar = BusinessCalendar::default();
    calendar.time_zone = "America/New_York".into();
    calendar.working_weekdays = vec![7];
    calendar.intervals = vec![WorkInterval {
        starts_at: "01:30".into(),
        ends_at: "03:30".into(),
    }];
    let start = "2026-11-01T04:00:00Z".parse::<Timestamp>().unwrap();
    assert!(
        calendar.deadline(start, 3600).is_err(),
        "DST repeated boundary cannot be guessed"
    );
    calendar.holidays = vec!["2026-02-30".into()];
    assert!(calendar.validate().is_err());
    calendar.holidays.clear();
    calendar.time_zone = "not-a-zone".into();
    assert!(calendar.validate().is_err());
}

#[test]
fn fractional_working_seconds_survive_interval_boundaries() {
    let calendar = BusinessCalendar::default();
    let start = "2026-11-02T11:59:59.500000001+08:00".parse().unwrap();
    let end = calendar.deadline(start, 1).unwrap();
    assert_eq!(
        end,
        "2026-11-02T13:00:00.500000001+08:00"
            .parse::<Timestamp>()
            .unwrap()
    );
    assert_eq!(calendar.elapsed(start, end).unwrap(), 1);
}
