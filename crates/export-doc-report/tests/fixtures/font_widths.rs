#[test]
fn cache_rollover_keeps_one_previous_generation() {
    let mut widths = super::Widths::default();
    let limit = 8192 / (2 * super::FONT_FILES.len());
    for i in 0..=limit {
        widths.insert(&i.to_string(), i as f32);
    }
    assert_eq!(widths.get("0"), Some(0.));
    for i in limit + 1..=limit * 2 {
        widths.insert(&i.to_string(), i as f32);
    }
    assert_eq!(widths.get("0"), None);
    assert_eq!(widths.get(&limit.to_string()), Some(limit as f32));
}
