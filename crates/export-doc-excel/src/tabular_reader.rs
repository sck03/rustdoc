//! Bounded CSV, binary Excel and OOXML reading for business directories. No paths or database writes.
use crate::{Check, MAX_INPUT, Result};
use calamine::{Data, Reader};
use std::path::Path;

pub fn read_table(
    bytes: &[u8],
    name: &str,
    maximum_rows: usize,
    check: Check<'_>,
) -> Result<Vec<Vec<String>>> {
    Ok(read_table_data(bytes, name, maximum_rows, check)?.rows)
}
#[derive(Debug)]
pub struct TableData {
    pub sheet_name: String,
    pub first_row: usize,
    pub first_column: usize,
    pub rows: Vec<Vec<String>>,
}
pub fn read_table_data(
    bytes: &[u8],
    name: &str,
    maximum_rows: usize,
    check: Check<'_>,
) -> Result<TableData> {
    match format(bytes, name, check)? {
        Format::Excel => read_sheet_data(bytes, "", maximum_rows, check),
        Format::Csv => Ok(TableData {
            sheet_name: "CSV".into(),
            first_row: 1,
            first_column: 1,
            rows: csv(&decode(bytes)?, maximum_rows, check)?,
        }),
    }
}

enum Format {
    Csv,
    Excel,
}

fn format(bytes: &[u8], name: &str, check: Check<'_>) -> Result<Format> {
    check()?;
    if bytes.is_empty() || bytes.len() > MAX_INPUT {
        return Err("导入文件为空或超过 25 MiB。".into());
    }
    match Path::new(name)
        .extension()
        .and_then(|ext| ext.to_str())
        .unwrap_or("")
        .to_ascii_lowercase()
        .as_str()
    {
        "csv" => Ok(Format::Csv),
        "xls" | "xlsx" | "xlsm" => Ok(Format::Excel),
        _ => Err("只支持 .csv、.xls、.xlsx 或 .xlsm 文件。".into()),
    }
}

pub fn sheet_names(bytes: &[u8], name: &str, check: Check<'_>) -> Result<Vec<String>> {
    match format(bytes, name, check)? {
        Format::Csv => Ok(vec!["CSV".into()]),
        Format::Excel => Ok(crate::reader::open(bytes, check)?.sheet_names().to_vec()),
    }
}

pub fn read_sheet_data(
    bytes: &[u8],
    sheet_name: &str,
    maximum_rows: usize,
    check: Check<'_>,
) -> Result<TableData> {
    check()?;
    if bytes.is_empty() || bytes.len() > MAX_INPUT {
        return Err("导入文件为空或超过 25 MiB。".into());
    }
    let mut workbook = crate::reader::open(bytes, check)?;
    let names = workbook.sheet_names();
    if names.is_empty() {
        return Err("Excel 没有可读取的工作表。".into());
    }
    let sheet = if sheet_name.is_empty() {
        names.first().cloned().unwrap_or_default()
    } else {
        names
            .iter()
            .find(|item| item.trim() == sheet_name.trim())
            .cloned()
            .ok_or_else(|| "指定的工作表不存在。".to_string())?
    };
    // Store only the text we actually need. Rows may start in different
    // columns, so align them once the leftmost occupied column is known.
    let mut first_row = None;
    let mut left = u32::MAX;
    let mut right = 0;
    let mut rows: Vec<(u32, Vec<String>)> = Vec::new();
    let mut push = |(row, col): (u32, u32), cell: Data| -> Result<()> {
        let index = row
            .checked_sub(*first_row.get_or_insert(row))
            .ok_or("工作表行号顺序无效，请重新保存文件。")? as usize;
        left = left.min(col);
        right = right.max(col);
        if index > maximum_rows || right - left >= 128 {
            return Err(format!("导入超过 {maximum_rows} 行或 128 列上限。"));
        }
        let location = || format!("工作表“{sheet}”第 {} 行第 {} 列", row + 1, col + 1);
        let value = match cell {
            Data::Error(error) => {
                return Err(format!(
                    "{}含错误单元格 {error}，请先修正工作簿。",
                    location()
                ));
            }
            Data::String(value) => value,
            other => other.to_string(),
        };
        if value.len() > 1_000_000 && value.chars().count() > 1_000_000 {
            return Err(format!("{}内容超过 100 万字。", location()));
        }
        if index >= rows.len() {
            rows.resize_with(index + 1, Default::default);
        }
        let (start, values) = &mut rows[index];
        if values.is_empty() {
            *start = col;
        }
        let offset = col
            .checked_sub(*start)
            .ok_or("工作表列号顺序无效，请重新保存文件。")? as usize;
        if offset < values.len() {
            return Err(format!(
                "{}列号重复或顺序无效，请重新保存文件。",
                location()
            ));
        }
        values.resize_with(offset, String::new);
        values.push(if value.trim().len() == value.len() {
            value
        } else {
            value.trim().into()
        });
        Ok(())
    };
    if let calamine::Sheets::Xlsx(book) = &mut workbook {
        exportdoc_excel_analyzer::worksheet::visit_xlsx(book, &sheet, check, &mut push)?;
    } else {
        let range = workbook
            .worksheet_range(&sheet)
            .map_err(|e| e.to_string())?;
        let (top, left) = range.start().unwrap_or_default();
        for (row, cells) in range.into_rows().enumerate() {
            check()?;
            for (col, cell) in cells.into_iter().enumerate() {
                if cell != Data::Empty {
                    push((top + row as u32, left + col as u32), cell)?;
                }
            }
        }
    }
    let left = if rows.is_empty() { 0 } else { left };
    let width = (right - left + 1) as usize;
    let rows = rows
        .into_iter()
        .map(|(start, mut row)| {
            row.resize_with(width, String::new);
            row.rotate_right(start.saturating_sub(left) as usize);
            row
        })
        .collect();
    Ok(TableData {
        sheet_name: sheet,
        first_row: first_row.unwrap_or_default() as usize + 1,
        first_column: left as usize + 1,
        rows,
    })
}
fn decode(bytes: &[u8]) -> Result<String> {
    if bytes.starts_with(&[0xff, 0xfe, 0, 0]) || bytes.starts_with(&[0, 0, 0xfe, 0xff]) {
        let little = bytes[0] == 0xff;
        if (bytes.len() - 4) % 4 != 0 {
            return Err("CSV UTF-32 编码不完整。".into());
        }
        return bytes[4..]
            .chunks_exact(4)
            .map(|chunk| {
                let value = if little {
                    u32::from_le_bytes(chunk.try_into().unwrap())
                } else {
                    u32::from_be_bytes(chunk.try_into().unwrap())
                };
                char::from_u32(value).ok_or_else(|| "CSV 包含无效 Unicode 字符。".into())
            })
            .collect();
    }
    if bytes.starts_with(&[0xff, 0xfe]) || bytes.starts_with(&[0xfe, 0xff]) {
        let little = bytes[0] == 0xff;
        if (bytes.len() - 2) % 2 != 0 {
            return Err("CSV UTF-16 编码不完整。".into());
        }
        let units: Vec<_> = bytes[2..]
            .chunks_exact(2)
            .map(|chunk| {
                if little {
                    u16::from_le_bytes([chunk[0], chunk[1]])
                } else {
                    u16::from_be_bytes([chunk[0], chunk[1]])
                }
            })
            .collect();
        return String::from_utf16(&units).map_err(|_| "CSV 包含无效 Unicode 字符。".into());
    }
    let bytes = bytes.strip_prefix(&[0xef, 0xbb, 0xbf]).unwrap_or(bytes);
    std::str::from_utf8(bytes)
        .map(str::to_owned)
        .map_err(|_| "CSV 必须使用 UTF-8 或带 BOM 的 Unicode 编码。".into())
}
fn csv(input: &str, maximum_rows: usize, check: Check<'_>) -> Result<Vec<Vec<String>>> {
    let input = input.replace("\r\n", "\n").replace('\r', "\n");
    let mut rows = vec![];
    let mut fields = vec![];
    let mut value = String::new();
    let mut quoted = false;
    let mut closed = false;
    let mut started = false;
    let mut field_length = 0;
    for line in input.split_terminator('\n') {
        check()?;
        let mut chars = line.chars().peekable();
        while let Some(ch) = chars.next() {
            if quoted {
                if ch == '"' {
                    if chars.peek() == Some(&'"') {
                        chars.next();
                        value.push('"');
                        field_length += 1;
                    } else {
                        quoted = false;
                        closed = true;
                    }
                } else {
                    value.push(ch);
                    field_length += 1;
                }
            } else if ch == ',' {
                if fields.len() >= 127 {
                    return Err("CSV 列数超过 128 列。".into());
                }
                fields.push(value.trim().to_owned());
                value.clear();
                closed = false;
                started = false;
                field_length = 0;
            } else if ch == '"' {
                if started || closed || !value.is_empty() {
                    return Err("CSV 包含未按 RFC 4180 转义的引号。".into());
                }
                quoted = true;
                started = true;
            } else {
                if closed {
                    return Err("CSV 引号后只能是逗号或记录结束符。".into());
                }
                value.push(ch);
                field_length += 1;
                started = true;
            }
            if field_length > 1_000_000 {
                return Err("CSV 字段内容超过上限。".into());
            }
        }
        if quoted {
            value.push('\n');
            field_length += 1;
            continue;
        }
        fields.push(value.trim().to_owned());
        value.clear();
        rows.push(std::mem::take(&mut fields));
        closed = false;
        started = false;
        field_length = 0;
        if rows.len() > maximum_rows.saturating_add(1) {
            return Err(format!("导入超过 {maximum_rows} 行上限，请拆分文件。"));
        }
    }
    if quoted {
        return Err("CSV 包含未闭合的引号。".into());
    }
    Ok(rows)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn workbook(cells: &str) -> Vec<u8> {
        use std::io::{Cursor, Read, Write};
        let source = crate::table(&[("name", "名称")], &[], &|| Ok(())).unwrap();
        let mut archive = zip::ZipArchive::new(Cursor::new(source)).unwrap();
        let mut output = zip::ZipWriter::new(Cursor::new(Vec::new()));
        let options = zip::write::SimpleFileOptions::default();
        for index in 0..archive.len() {
            let mut file = archive.by_index(index).unwrap();
            let name = file.name().unwrap().into_owned();
            output.start_file(name.as_str(), options).unwrap();
            if name == "xl/worksheets/sheet1.xml" {
                write!(output, "<worksheet xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\"><sheetData>{cells}</sheetData></worksheet>").unwrap();
            } else {
                let mut content = Vec::new();
                file.read_to_end(&mut content).unwrap();
                output.write_all(&content).unwrap();
            }
        }
        output.start_file("xl/styles.xml", options).unwrap();
        output.write_all(br#"<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="00000"/></numFmts><cellXfs count="3"><xf numFmtId="0"/><xf numFmtId="9"/><xf numFmtId="164"/></cellXfs></styleSheet>"#).unwrap();
        output.finish().unwrap().into_inner()
    }

    #[test]
    fn sparse_workbooks_keep_coordinates_formats_and_cached_values() {
        let bytes = workbook(
            r#"<row r="5"><c r="C5" t="inlineStr"><is><t>退税率</t></is></c><c r="E5" t="inlineStr"><is><t>款号</t></is></c></row><row r="7"><c r="C7" s="1"><v>0.13</v></c><c r="D7"><f>1+1</f><v>2</v></c><c r="E7" s="2"><v>123</v></c></row>"#,
        );
        let table = read_table_data(&bytes, "偏移.xlsx", 2, &|| Ok(())).unwrap();
        assert_eq!((table.first_row, table.first_column), (5, 3));
        assert_eq!(table.rows[0], ["退税率", "", "款号"]);
        assert_eq!(table.rows[1], ["", "", ""]);
        assert_eq!(table.rows[2], ["13%", "2", "00123"]);
        assert!(read_table_data(&bytes, "偏移.xlsx", 1, &|| Ok(())).is_err());
        assert!(
            read_table_data(&bytes, "偏移.xlsx", 2, &|| Err("已取消".into()))
                .unwrap_err()
                .contains("已取消")
        );
    }

    #[test]
    fn empty_error_and_out_of_order_workbooks_are_explicit() {
        let table = read_table_data(&workbook(""), "空.xlsx", 2, &|| Ok(())).unwrap();
        assert!(table.rows.is_empty());
        assert_eq!((table.first_row, table.first_column), (1, 1));
        for cells in [
            r#"<row r="5"><c r="C5" t="e"><v>#DIV/0!</v></c></row>"#,
            r#"<row r="5"><c r="D5"><v>1</v></c><c r="C5"><v>2</v></c></row>"#,
            r#"<row r="5"><c r="C5"><v>1</v></c><c r="C5"><v>2</v></c></row>"#,
        ] {
            let error = read_table_data(&workbook(cells), "错误.xlsx", 2, &|| Ok(())).unwrap_err();
            assert!(
                error.contains("第 5 行") && error.contains("第 3 列"),
                "{error}"
            );
        }
    }
    #[test]
    fn csv_quotes_unicode_and_limits_match_the_directory_import_contract() {
        let rows = read_table(
            "客户名称,备注\r\n\"Cafe\u{301}, Ltd\",\"第一行\n第二行 \"\"报价\"\"\"".as_bytes(),
            "客户.csv",
            2,
            &|| Ok(()),
        )
        .unwrap();
        assert_eq!(rows[1], ["Cafe\u{301}, Ltd", "第一行\n第二行 \"报价\""]);
        for input in ["name\nx\ny", "name\n\"x", "name\nx\"y", "name\n\"x\" y"] {
            assert!(read_table(input.as_bytes(), "x.csv", 1, &|| Ok(())).is_err());
        }
        let bytes: Vec<_> = [0xff, 0xfe]
            .into_iter()
            .chain("名称\n客户".encode_utf16().flat_map(u16::to_le_bytes))
            .collect();
        assert_eq!(
            read_table(&bytes, "客户.csv", 1, &|| Ok(())).unwrap()[1][0],
            "客户"
        );
        let workbook = crate::table(
            &[("name", "客户名称")],
            &[serde_json::json!({"name":"=1+1"})],
            &|| Ok(()),
        )
        .unwrap();
        assert_eq!(
            read_table(&workbook, "客户.xlsx", 1, &|| Ok(())).unwrap()[1][0],
            "=1+1"
        );
    }
}
