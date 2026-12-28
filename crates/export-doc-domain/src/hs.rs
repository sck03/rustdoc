//! HS normalization, evidence validity and attribute-aware matching.
use crate::generated_api::ApiHsCodeDto;
use export_doc_contracts::timestamp;
use jiff::Timestamp;
use sha2::{Digest, Sha256};
use unicode_normalization::UnicodeNormalization;

pub fn code(value: &str) -> Result<String, String> {
    let code: String = value
        .nfkc()
        .filter(|ch| ch.is_alphanumeric())
        .flat_map(char::to_uppercase)
        .collect();
    if code.is_empty() || code.len() > 20 || !code.bytes().all(|ch| ch.is_ascii_digit()) {
        return Err("HS 编码须为 1 至 20 位数字。".into());
    }
    Ok(code)
}

#[cfg(test)]
mod lifecycle_tests {
    use super::*;
    use jiff::SignedDuration;
    #[test]
    fn annual_evidence_and_full_year_retention_are_independent() {
        let mut row = ApiHsCodeDto {
            code: "6109100000".into(),
            name: "棉制针织T恤衫".into(),
            status: "Active".into(),
            source_name: "年度税则".into(),
            effective_year: Some(2025),
            last_verified_at: Some("2025-01-01T00:00:00+08:00".into()),
            update_time: Some("2024-02-29T23:30:00+08:00".into()),
            ..Default::default()
        };
        assert!(current(&row, 2025));
        assert!(!current(&row, 2026));
        let anniversary = timestamp::parse("2025-02-28T23:30:00+08:00").unwrap();
        let before = anniversary - SignedDuration::from_secs(1);
        for status in ["Active", "ReferenceOnly", "SuspectedObsolete"] {
            row.status = status.into();
            assert!(!cleanup_eligible(&row, anniversary));
        }
        row.status = "Obsolete".into();
        assert!(!cleanup_eligible(&row, before));
        assert!(cleanup_eligible(&row, anniversary));
        row.update_time = Some("unknown".into());
        assert!(!cleanup_eligible(&row, anniversary));
        row.update_time = None;
        assert!(!cleanup_eligible(&row, anniversary));
    }
}
/// Read model for matching; it cannot be mistaken for a complete writable API DTO.
#[derive(Clone, Debug, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Standard {
    pub code: String,
    pub name: String,
    pub description: String,
    pub elements: String,
    pub status: String,
    pub source_name: String,
    pub effective_year: Option<i64>,
    pub last_verified_at: Option<String>,
}
impl Standard {
    pub fn trusted(&self) -> bool {
        trusted_evidence(
            &self.status,
            &self.source_name,
            self.effective_year,
            self.last_verified_at.as_deref(),
        )
    }
    pub fn current(&self, year: i32) -> bool {
        self.trusted() && self.effective_year == Some(i64::from(year))
    }
}
pub const YEARS: std::ops::RangeInclusive<i64> = 2000..=2200;

fn trusted_evidence(status: &str, source: &str, year: Option<i64>, verified: Option<&str>) -> bool {
    status.eq_ignore_ascii_case("Active")
        && !source.trim().is_empty()
        && year.is_some_and(|year| YEARS.contains(&year))
        && verified.is_some_and(|date| !date.is_empty())
}
pub fn trusted(row: &ApiHsCodeDto) -> bool {
    trusted_evidence(
        &row.status,
        &row.source_name,
        row.effective_year,
        row.last_verified_at.as_deref(),
    )
}
pub fn current(row: &ApiHsCodeDto, year: i32) -> bool {
    trusted(row) && row.effective_year == Some(i64::from(year))
}

/// Only confirmed obsolete records are eligible. A full calendar year after
/// their last change is a conservative transition period; unknown dates stay.
pub fn cleanup_eligible(row: &ApiHsCodeDto, now: Timestamp) -> bool {
    cleanup_eligible_state(&row.status, row.update_time.as_deref(), now)
}
pub fn cleanup_eligible_state(status: &str, update_time: Option<&str>, now: Timestamp) -> bool {
    status == "Obsolete"
        && update_time
            .and_then(|value| timestamp::with_offset(value).ok())
            .and_then(|date| date.checked_add(jiff::Span::new().months(12)).ok())
            .is_some_and(|anniversary| anniversary.timestamp() <= now)
}
pub fn normalize(row: &mut ApiHsCodeDto) -> Result<(), String> {
    row.code = code(&row.code)?;
    row.normalized_code = row.code.clone();
    for (value, label, maximum, required) in [
        (&mut row.name, "商品名称", 200, true),
        (&mut row.unit, "单位", 50, false),
        (&mut row.description, "描述", 500, false),
        (&mut row.elements, "申报要素", 500, false),
        (&mut row.source_name, "来源", 200, false),
        (&mut row.notes, "备注", 1000, false),
        (&mut row.rebate_rate, "退税率", 100, false),
        (&mut row.replaced_by_codes, "替代编码", 500, false),
        (&mut row.supervision_conditions, "监管条件", 500, false),
        (&mut row.inspection_category, "检验检疫类别", 500, false),
    ] {
        *value = crate::crm::text(value, label, maximum, required)?;
    }
    row.status = match row.status.to_lowercase().as_str() {
        "active" => "Active",
        "obsolete" => "Obsolete",
        "suspectedobsolete" => "SuspectedObsolete",
        "" | "referenceonly" => "ReferenceOnly",
        _ => return Err("HS 有效状态无效。".into()),
    }
    .into();
    if row
        .effective_year
        .is_some_and(|year| !YEARS.contains(&year))
    {
        return Err("适用年度须为 2000 至 2200。".into());
    }
    if row
        .annual_reference_year
        .is_some_and(|year| !YEARS.contains(&year))
        || row.annual_reference_year.is_some()
            != row.annual_reference.as_ref().is_some_and(|s| !s.is_empty())
    {
        return Err("年度参考须同时包含 2000 至 2200 年的年份和参考内容。".into());
    }
    if row.status == "Active" && !trusted(row) {
        return Err("当前有效编码须包含可信来源、适用年度和验证时间。".into());
    }
    row.extra.clear();
    Ok(())
}
pub fn fingerprint(values: &[&str]) -> String {
    let value = values
        .iter()
        .map(|s| s.trim().to_uppercase())
        .collect::<Vec<_>>()
        .join("|");
    Sha256::digest(value.as_bytes())
        .iter()
        .map(|byte| format!("{byte:02X}"))
        .collect()
}
pub fn text(value: &str) -> String {
    const SYNONYMS: &[(&str, &str)] = &[
        ("T-SHIRT", "T恤衫"),
        ("WOMEN'S", "女式"),
        ("KNITTED", "针织"),
        ("TSHIRT", "T恤衫"),
        ("WOMENS", "女式"),
        ("COTTON", "棉"),
        ("MEN'S", "男式"),
        ("MENS", "男式"),
        ("针织物", "针织"),
        ("T恤", "T恤衫"),
        ("男士", "男式"),
        ("男款", "男式"),
        ("女士", "女式"),
        ("女款", "女式"),
        ("全棉", "100%棉"),
        ("纯棉", "100%棉"),
    ];
    let normalized = value.nfkc().collect::<String>().trim().to_uppercase();
    let mut source = normalized.as_str();
    let mut output = String::new();
    while !source.is_empty() {
        if let Some((from, to)) = SYNONYMS.iter().find(|(from, to)| {
            source.starts_with(from) && !(to.starts_with(from) && source.starts_with(to))
        }) {
            output.push_str(to);
            source = &source[from.len()..];
        } else {
            let ch = source.chars().next().expect("nonempty");
            if ch.is_alphanumeric() || ch == '%' {
                output.push(ch);
            }
            source = &source[ch.len_utf8()..];
        }
    }
    output
}
mod matching;
pub use matching::Matcher;
