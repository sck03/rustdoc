//! Calendar recurrence advances civil dates. The engine resolves local times in its configured zone.
use jiff::{Span, civil::Date};
pub fn next(
    anchor: Date,
    rule: &str,
    excluded: &[Date],
    preferred_day: i8,
) -> Result<Date, String> {
    let mut date = anchor;
    for _ in 0..=excluded.len() {
        date = date
            .checked_add(match rule {
                "daily" => Span::new().days(1),
                "weekly" => Span::new().days(7),
                "monthly" => Span::new().months(1),
                _ => return Err("重复规则须为每天、每周或每月。".into()),
            })
            .map_err(|_| "下一次重复日期超出范围。")?;
        if rule == "monthly" {
            date = Date::new(
                date.year(),
                date.month(),
                preferred_day.min(date.days_in_month()),
            )
            .map_err(|_| "重复日无效。")?;
        }
        if !excluded.contains(&date) {
            return Ok(date);
        }
    }
    Err("无法确定下一次日期，请检查例外日期。".into())
}
#[cfg(test)]
mod tests {
    use super::*;
    use jiff::civil::date;
    #[test]
    fn short_month_does_not_shift_the_anchor() {
        let jan = date(2028, 1, 31);
        let feb = next(jan, "monthly", &[], 31).unwrap();
        assert_eq!(feb, date(2028, 2, 29));
        assert_eq!(next(feb, "monthly", &[], 31).unwrap(), date(2028, 3, 31));
        assert_eq!(
            next(jan, "weekly", &[date(2028, 2, 7)], 31).unwrap(),
            date(2028, 2, 14)
        );
    }
}
