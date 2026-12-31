//! Resolve synonymous headers without making the result depend on column order.
use std::collections::BTreeMap;

pub type Columns = BTreeMap<&'static str, Vec<usize>>;

pub fn identify(row: &[String], field: impl Fn(&str) -> Option<&'static str>) -> Columns {
    let mut columns = Columns::new();
    for (index, label) in row.iter().enumerate() {
        if let Some(key) = field(label) {
            columns.entry(key).or_default().push(index);
        }
    }
    columns
}

/// Column numbers in messages are absolute, one-based workbook coordinates.
/// A blank alias never erases the only value supplied by a different column.
pub fn resolve<T: AsRef<str> + Default>(
    columns: &[usize],
    first_column: usize,
    mut read: impl FnMut(usize) -> T,
) -> Result<T, String> {
    let mut selected: Option<(usize, T)> = None;
    for &column in columns {
        let cell = read(column);
        let value = cell.as_ref().trim();
        if value.is_empty() {
            continue;
        }
        if let Some((other, previous)) = &selected {
            let previous = previous.as_ref().trim();
            if value != previous {
                let sample = |s: &str| s.chars().take(40).collect::<String>();
                return Err(format!(
                    "第 {} 列“{}”与第 {} 列“{}”内容冲突，请确认并只保留正确列。",
                    first_column + other,
                    sample(previous),
                    first_column + column,
                    sample(value)
                ));
            }
        } else {
            selected = Some((column, cell));
        }
    }
    Ok(selected.map(|(_, value)| value).unwrap_or_default())
}

pub fn value<'a>(
    row: &'a [String],
    columns: &[usize],
    first_column: usize,
) -> Result<&'a str, String> {
    resolve(columns, first_column, |column| {
        row.get(column)
            .map(String::as_str)
            .unwrap_or_default()
            .trim()
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn blank_and_equal_aliases_are_safe_but_distinct_values_need_review() {
        let row = ["", " 010 ", "010", "10"].map(str::to_owned);
        assert_eq!(value(&row, &[0, 1, 2], 3).unwrap(), "010");
        assert_eq!(value(&row, &[3, 0], 3).unwrap(), "10");
        let error = value(&row, &[1, 3], 3).unwrap_err();
        assert!(error.contains("第 4 列") && error.contains("第 6 列"));
    }
}
