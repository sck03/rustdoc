//! Read OOXML values and their number formats in one pass. Binary formats
//! retain calamine's native interpretation; they do not expose these styles.
use calamine::{Cell, Data, DataRef, Range, Reader, Sheets, Xlsx, XlsxError};
use std::io::{Read, Seek};
use std::mem::size_of;

// Streaming bypasses calamine's internal sparse/dense range allocation checks.
const MAX_BYTES: usize = 64 * 1024 * 1024;
const LIMIT: &str = "workbook allocation limit exceeded";
type Check<'a> = &'a dyn Fn() -> Result<(), String>;

pub fn read_range<R: Read + Seek>(
    book: &mut Sheets<R>,
    sheet: &str,
    check: Check<'_>,
) -> Result<Range<Data>, String> {
    let Sheets::Xlsx(book) = book else {
        return book.worksheet_range(sheet).map_err(|e| e.to_string());
    };
    let mut cells = Vec::new();
    visit_xlsx(book, sheet, check, |pos, value| {
        if cells.len() == cells.capacity() {
            let remaining = MAX_BYTES / size_of::<Cell<Data>>() - cells.len();
            if remaining == 0 {
                return Err(LIMIT.into());
            }
            cells
                .try_reserve_exact(cells.len().max(64).min(remaining))
                .map_err(|_| LIMIT)?;
        }
        cells.push(Cell::new(pos, value));
        Ok(())
    })?;
    Range::from_sparse(cells).map_err(|e| e.to_string())
}

pub fn visit_xlsx<R: Read + Seek>(
    book: &mut Xlsx<R>,
    sheet: &str,
    check: Check<'_>,
    mut visit: impl FnMut((u32, u32), Data) -> Result<(), String>,
) -> Result<(), String> {
    let mut reader = match book.worksheet_cells_reader(sheet) {
        Ok(reader) => reader,
        Err(XlsxError::NotAWorksheet(_)) => return Ok(()),
        Err(error) => return Err(error.to_string()),
    };
    let mut first = (u32::MAX, u32::MAX);
    let mut last = (0, 0);
    let mut previous = None;
    let mut previous_position = None;
    let mut text_left = MAX_BYTES;
    while let Some((cell, style)) = reader
        .next_cell_with_style_id()
        .map_err(|e| e.to_string())?
    {
        let (row, col) = cell.get_position();
        if previous != Some(row) || (col > 0 && col % 1024 == 0) {
            check()?;
            previous = Some(row);
        }
        if matches!(cell.get_value(), DataRef::Empty) {
            continue;
        }
        if previous_position.is_some_and(|position| (row, col) <= position) {
            return Err(format!(
                "工作表“{sheet}”第 {} 行第 {} 列重复或顺序无效，请重新保存文件。",
                row + 1,
                col + 1
            ));
        }
        previous_position = Some((row, col));
        first = (first.0.min(row), first.1.min(col));
        last = (last.0.max(row), last.1.max(col));
        let height = (last.0 - first.0) as usize + 1;
        let width = (last.1 - first.1) as usize + 1;
        if height > MAX_BYTES / size_of::<Data>() / width {
            return Err(LIMIT.into());
        }
        let format = reader
            .styles()
            .get(style)
            .and_then(|style| style.number_format.as_ref())
            .map_or("", |n| n.format_code.trim());
        let value = display_value(Data::from(cell.get_value().clone()), format)
            .map_err(|cause| format!("工作表“{sheet}”第 {} 行第 {} 列，原值 {}，{cause}，请按实际显示值改为文本后导入。", row + 1, col + 1, Data::from(cell.get_value().clone())))?;
        if let Data::String(text) = &value {
            text_left = text_left.checked_sub(text.len()).ok_or(LIMIT)?;
        }
        visit((row, col), value)?;
    }
    check()
}

fn display_value(value: Data, format: &str) -> Result<Data, &'static str> {
    if format.is_empty() || !matches!(value, Data::Float(_) | Data::Int(_)) {
        return Ok(value);
    }
    // A run of mandatory integer digits is the only unambiguous fixed width.
    if format.len() > 1 && format.bytes().all(|b| b == b'0') {
        let raw = value.to_string();
        if format.len() > 64 || raw.len() > 15 || !raw.bytes().all(|b| b.is_ascii_digit()) {
            return Err("定长编码超出 Excel 精度或不是非负整数");
        }
        return Ok(Data::String(format!(
            "{raw:0>width$}",
            width = format.len()
        )));
    }
    if format.contains('%') {
        let (pattern, shift) = if let Some(p) = format
            .strip_suffix(r#""%""#)
            .or_else(|| format.strip_suffix(r"\%"))
        {
            (p, 0)
        } else {
            (format.strip_suffix('%').ok_or("无法判断百分比的单位")?, 2)
        };
        let pattern = pattern.trim();
        if pattern != "0"
            && !pattern
                .strip_prefix("0.")
                .is_some_and(|p| !p.is_empty() && p.bytes().all(|b| matches!(b, b'0' | b'#')))
        {
            return Err("百分比格式包含多个区段或条件");
        }
        let number = match value {
            Data::Float(number) if number.is_finite() => number,
            Data::Int(number) => number as f64,
            _ => return Err("百分比不是有效数值"),
        };
        return Ok(Data::String(percent(number, shift)));
    }
    if format.split('.').next().is_some_and(|p| p.contains("00")) {
        return Err("无法确定自定义编码的补零规则");
    }
    Ok(value)
}

// Move the decimal point in Excel's 15 significant digits. Display precision
// never rounds away the underlying rate, even for a zero-decimal format.
fn percent(number: f64, shift: i32) -> String {
    let scientific = format!("{:.14e}", number.abs());
    let (base, exponent) = scientific
        .split_once('e')
        .expect("finite scientific number");
    let digits = base.replace('.', "");
    let digits = digits.trim_end_matches('0');
    if digits.is_empty() {
        return "0%".into();
    }
    let point = exponent.parse::<i32>().expect("decimal exponent") + 1 + shift;
    let sign = if number < 0.0 { "-" } else { "" };
    if point <= 0 {
        format!("{sign}0.{}{digits}%", "0".repeat((-point) as usize))
    } else if point as usize >= digits.len() {
        format!("{sign}{digits:0<width$}%", width = point as usize)
    } else {
        let (whole, fraction) = digits.split_at(point as usize);
        format!("{sign}{whole}.{fraction}%")
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn formats_preserve_units_without_guessing() {
        for (n, pattern, expected) in [
            (0.13, "0%", "13%"),
            (0.29, "0.00%", "29%"),
            (0.00125, "0%", "0.125%"),
            (0.0, "0%", "0%"),
            (1.0, "0%", "100%"),
            (-0.055, "0.##%", "-5.5%"),
            (0.13, r#"0.00"%""#, "0.13%"),
            (13.0, r"0\%", "13%"),
            (123.0, "00000", "00123"),
            (110.0, "0000", "0110"),
            (0.13, "0.00", "0.13"),
        ] {
            assert_eq!(
                display_value(Data::Float(n), pattern).unwrap().to_string(),
                expected
            );
        }
        assert_eq!(
            display_value(Data::String("013".into()), "0%")
                .unwrap()
                .to_string(),
            "013"
        );
        for pattern in ["0%;[Red]0%", "000-000", "00000"] {
            assert!(display_value(Data::Float(0.125), pattern).is_err());
        }
    }
}
