use export_doc_domain::hs::Matcher;
#[test]
fn scoring_preserves_exact_containment_and_related_terms() {
    for (query, candidate, expected) in [
        ("", "abc", 0),
        ("abc", "abc", 90),
        ("ab", "abc", 72),
        ("abc", "ab", 62),
        ("针织", "钩编", 12),
    ] {
        assert_eq!(Matcher::new(query).score(candidate), expected);
    }
    let query = Matcher::new("男式棉针织T恤");
    let conflict = query.attributes("女式涤纶梭织长裤");
    assert_eq!(conflict.penalty, 90);
    assert_eq!(conflict.warnings.len(), 4);
    assert_eq!(query.attributes("男式棉针织T恤").penalty, 0);
    assert_eq!(Matcher::new("人棉").attributes("粘胶").penalty, 0);
    assert_eq!(Matcher::new("棉涤纶").attributes("涤纶").penalty, 0);
    assert_eq!(
        Matcher::new("男式").attributes("商品").reasons,
        ["性别：查询为男式，候选未明确限定"]
    );
}
