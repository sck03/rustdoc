use export_doc_contracts::timestamp::*;
#[test]
fn strict_wire_instants_preserve_offsets_and_nanoseconds() {
    let a = parse("2026-11-07T08:00:00.123456789+08:00").unwrap();
    let b = parse("2026-11-07T00:00:00.123456789Z").unwrap();
    assert_eq!(a, b);
    assert_eq!(a.as_nanosecond() % 1_000_000_000, 123456789);
    assert_eq!(
        a.strftime("%Y-%m-%dT%H:%M:%S.%9fZ").to_string(),
        "2026-11-07T00:00:00.123456789Z"
    );
    let before_epoch = parse("1969-12-31T23:59:59.999999999Z").unwrap();
    assert_eq!(before_epoch.as_nanosecond(), -1);
    for text in [
        "2026-11-07",
        "2026-11-07T00:00:00",
        "2026-11-07T00:00Z",
        "2026-11-07T00:00:00Z[UTC]",
        "2026-11-07T00:00:00.1234567890Z",
        "2026-11-07T00:00:60Z",
        "2026-11-07T00:00:00+25:00",
    ] {
        assert!(parse(text).is_err(), "{text}");
    }
    assert_eq!(
        with_offset("2024-02-29T23:30:00+08:00")
            .unwrap()
            .date()
            .to_string(),
        "2024-02-29"
    );
}
