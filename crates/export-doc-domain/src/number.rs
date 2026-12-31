pub use export_doc_contracts::decimal_text::parse as parse_decimal_text;

/// Values in a percentage-point field already have an explicit unit.
pub fn percentage_points(value: &str) -> Result<rust_decimal::Decimal, &'static str> {
    use rust_decimal::Decimal;
    let raw = value.trim();
    let number = parse_decimal_text(raw.strip_suffix(['%', '％']).unwrap_or(raw).trim())
        .ok_or("请填写单一税率，如 13% 或 13，附加条件请写入备注")?;
    if !(Decimal::ZERO..=Decimal::from(100)).contains(&number) || number.scale() > 12 {
        return Err("税率须在 0 到 100 个百分点之间，最多 12 位小数");
    }
    Ok(number)
}

/// Decimal display rounds explicitly before applying a fixed-width format.
pub fn format_decimal(value: rust_decimal::Decimal, precision: u32) -> String {
    format!(
        "{:.*}",
        precision as usize,
        value.round_dp_with_strategy(
            precision,
            rust_decimal::RoundingStrategy::MidpointAwayFromZero
        )
    )
}

const ONES: [&str; 20] = [
    "",
    "ONE",
    "TWO",
    "THREE",
    "FOUR",
    "FIVE",
    "SIX",
    "SEVEN",
    "EIGHT",
    "NINE",
    "TEN",
    "ELEVEN",
    "TWELVE",
    "THIRTEEN",
    "FOURTEEN",
    "FIFTEEN",
    "SIXTEEN",
    "SEVENTEEN",
    "EIGHTEEN",
    "NINETEEN",
];
const TENS: [&str; 10] = [
    "", "", "TWENTY", "THIRTY", "FORTY", "FIFTY", "SIXTY", "SEVENTY", "EIGHTY", "NINETY",
];
pub fn english_integer(value: u64) -> String {
    if value < 20 {
        return ONES[value as usize].into();
    }
    if value < 100 {
        return format!(
            "{}{}",
            TENS[(value / 10) as usize],
            if value % 10 == 0 {
                String::new()
            } else {
                format!("-{}", ONES[(value % 10) as usize])
            }
        );
    }
    for (unit, label, separator) in [
        (1_000_000_000, "BILLION", " "),
        (1_000_000, "MILLION", " "),
        (1000, "THOUSAND", " "),
        (100, "HUNDRED", " AND "),
    ] {
        if value >= unit {
            return format!(
                "{} {label}{}",
                english_integer(value / unit),
                if value % unit == 0 {
                    String::new()
                } else {
                    format!("{separator}{}", english_integer(value % unit))
                }
            );
        }
    }
    unreachable!()
}
