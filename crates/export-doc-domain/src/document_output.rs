//! Literal, single-pass substitution shared by document and email output.
pub fn expand(pattern: &str, values: &[(&str, &str)]) -> String {
    let mut result = String::with_capacity(pattern.len());
    let mut remaining = pattern;
    while let Some(start) = remaining.find('{') {
        result.push_str(&remaining[..start]);
        let token = &remaining[start..];
        let Some(end) = token.find('}') else {
            result.push_str(token);
            return result;
        };
        let key = &token[1..end];
        if let Some((_, value)) = values
            .iter()
            .find(|(name, _)| name.eq_ignore_ascii_case(key))
        {
            result.push_str(value);
        } else {
            result.push_str(&token[..=end]);
        }
        remaining = &token[end + 1..];
    }
    result.push_str(remaining);
    result
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn replacements_are_literal_and_never_reexpanded() {
        assert_eq!(
            expand(
                "{invoiceno}-{Customer}-{Date}",
                &[
                    ("InvoiceNo", "INV-$&-{Customer}"),
                    ("Customer", "A/B"),
                    ("Date", "20261201")
                ]
            ),
            "INV-$&-{Customer}-A/B-20261201"
        );
    }
}
