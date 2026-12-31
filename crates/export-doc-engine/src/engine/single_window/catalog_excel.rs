//! Bounded reference catalog preview with explicit or unambiguous header mappings.
//! Nothing is persisted until the reviewed catalog is saved.
use super::*;
use crate::{operation, paths::valid_file_name};
use export_doc_excel::{read_sheet_data, sheet_names};

pub const UPLOADS: &[Operation] = &[PREVIEW_SINGLE_WINDOW_REFERENCE_CATALOG_EXCEL_IMPORT];
const POLICY: &str = "预览不写入数据库；确认后通过申报词典保存写入当前业务数据库。";
const MAX_ROWS: usize = 5_000;

struct Field {
    key: &'static str,
    label: &'static str,
    required: bool,
    headers: &'static [&'static str],
}
struct Page {
    key: &'static str,
    fields: &'static [Field],
}
const fn field(
    key: &'static str,
    label: &'static str,
    required: bool,
    headers: &'static [&'static str],
) -> Field {
    Field {
        key,
        label,
        required,
        headers,
    }
}
const CODE: Field = field("code", "代码", true, &["编码"]);
const ENGLISH_NAME: Field = field("englishName", "英文名", true, &["英文名称"]);
const ALIASES: Field = field("aliases", "别名", false, &["AliasesText", "别称"]);
const PAGES: &[Page] = &[
    Page {
        key: "countries",
        fields: &[
            CODE,
            ENGLISH_NAME,
            field("chineseName", "中文名", true, &["中文名称"]),
            ALIASES,
        ],
    },
    Page {
        key: "acdCountries",
        fields: &[
            CODE,
            field("chineseName", "中文简称", true, &["中文名", "中文名称"]),
            ENGLISH_NAME,
            ALIASES,
        ],
    },
    Page {
        key: "currencies",
        fields: &[
            field("code", "标准数字代码", true, &["数字代码", "币制代码"]),
            field(
                "acdCode",
                "ACD海关币制码",
                false,
                &["海关币制码", "ACD币制码"],
            ),
            field("alphaCode", "字母代码", true, &["ISO代码", "币制字母代码"]),
            ALIASES,
        ],
    },
    Page {
        key: "acdTradeModes",
        fields: &[
            CODE,
            field("name", "简称", true, &["名称"]),
            field("description", "说明", false, &["描述", "备注"]),
            ALIASES,
        ],
    },
    Page {
        key: "transportModes",
        fields: &[
            field("value", "标准值", true, &["运输方式", "运输方式标准值"]),
            ALIASES,
        ],
    },
    Page {
        key: "ports",
        fields: &[
            field("value", "标准值", true, &["港口", "港口标准值"]),
            ALIASES,
        ],
    },
];

fn page(catalog_key: &str) -> Result<&'static Page> {
    PAGES
        .iter()
        .find(|page| page.key.eq_ignore_ascii_case(catalog_key.trim()))
        .ok_or_else(|| invalid("参考词典分类无效。"))
}
fn number(values: &Value, name: &str) -> i64 {
    values[name]
        .as_i64()
        .filter(|value| *value > 0)
        .unwrap_or(0)
}
use crate::engine::records::text;
fn normalize_header(value: &str) -> String {
    value
        .chars()
        .filter(|character| character.is_alphanumeric())
        .map(|character| character.to_ascii_lowercase())
        .collect()
}
fn check() -> std::result::Result<(), String> {
    operation::check().map_err(|cause| cause.to_string())
}
fn cell(row: &[String], column: usize, first_column: usize) -> String {
    column
        .checked_sub(first_column)
        .and_then(|index| row.get(index))
        .map(|value| value.trim().to_string())
        .unwrap_or_default()
}
fn aliases(value: &str) -> Vec<String> {
    value
        .split([',', '，', ';', '；', '\r', '\n'])
        .map(str::trim)
        .filter(|item| !item.is_empty())
        .map(str::to_string)
        .collect::<std::collections::BTreeSet<_>>()
        .into_iter()
        .collect()
}
fn has_any(values: &[String]) -> bool {
    values.iter().any(|value| !value.is_empty())
}
fn read_cell(
    row: &[String],
    column_map: &std::collections::BTreeMap<String, usize>,
    field: &str,
    first_column: usize,
) -> String {
    column_map
        .get(field)
        .filter(|column| **column > 0)
        .map(|column| cell(row, *column, first_column))
        .unwrap_or_default()
}
fn detect_column_map(
    header: &[String],
    page: &'static Page,
    first_column: usize,
) -> std::collections::BTreeMap<String, Vec<usize>> {
    let header: Vec<_> = header.iter().map(|value| normalize_header(value)).collect();
    page.fields
        .iter()
        .map(|field| {
            let aliases: Vec<_> = [field.key, field.label]
                .into_iter()
                .chain(field.headers.iter().copied())
                .map(|name| normalize_header(name))
                .collect();
            let columns = header
                .iter()
                .enumerate()
                .filter(|(_, value)| !value.is_empty() && aliases.contains(value))
                .map(|(index, _)| index + first_column)
                .collect();
            (field.key.to_owned(), columns)
        })
        .collect()
}
fn import_rows(
    page: &'static Page,
    rows: &[Vec<String>],
    column_map: &std::collections::BTreeMap<String, usize>,
    first_column: usize,
) -> (Value, i64) {
    let read = |row: &[String], field| read_cell(row, column_map, field, first_column);
    let entry = |row: &[String]| -> (Vec<String>, Value) {
        match page.key {
            "countries" => {
                let code = read(row, "code");
                let english = read(row, "englishName");
                let chinese = read(row, "chineseName");
                let names = aliases(&read(row, "aliases"));
                let values = [
                    code.clone(),
                    english.clone(),
                    chinese.clone(),
                    names.join(","),
                ];
                (
                    values.to_vec(),
                    json!({"code":code,"englishName":english,"chineseName":chinese,"aliases":names}),
                )
            }
            "acdCountries" => {
                let code = read(row, "code");
                let chinese = read(row, "chineseName");
                let english = read(row, "englishName");
                let names = aliases(&read(row, "aliases"));
                let values = [
                    code.clone(),
                    chinese.clone(),
                    english.clone(),
                    names.join(","),
                ];
                (
                    values.to_vec(),
                    json!({"code":code,"chineseName":chinese,"englishName":english,"aliases":names}),
                )
            }
            "currencies" => {
                let code = read(row, "code");
                let acd = read(row, "acdCode");
                let alpha = read(row, "alphaCode");
                let names = aliases(&read(row, "aliases"));
                let values = [code.clone(), acd.clone(), alpha.clone(), names.join(",")];
                (
                    values.to_vec(),
                    json!({"code":code,"acdCode":acd,"alphaCode":alpha,"aliases":names}),
                )
            }
            "acdTradeModes" => {
                let code = read(row, "code");
                let name = read(row, "name");
                let description = read(row, "description");
                let names = aliases(&read(row, "aliases"));
                let values = [
                    code.clone(),
                    name.clone(),
                    description.clone(),
                    names.join(","),
                ];
                (
                    values.to_vec(),
                    json!({"code":code,"name":name,"description":description,"aliases":names}),
                )
            }
            _ => {
                let value = read(row, "value");
                let names = aliases(&read(row, "aliases"));
                let values = [value.clone(), names.join(",")];
                (values.to_vec(), json!({"value":value,"aliases":names}))
            }
        }
    };
    let mut items = vec![];
    for row in rows {
        let (values, item) = entry(row);
        if has_any(&values) {
            items.push(item);
        }
    }
    let count = items.len() as i64;
    let catalog = match page.key {
        "countries" => json!({"countries":items}),
        "acdCountries" => json!({"acdCountries":items}),
        "currencies" => json!({"currencies":items}),
        "acdTradeModes" => json!({"acdTradeModes":items}),
        "transportModes" => json!({"transportModes":items}),
        _ => json!({"ports":items}),
    };
    (catalog, count)
}
pub fn preview(
    _service: &NativeService,
    _actor: &Actor,
    _operation: Operation,
    metadata: &Value,
    name: &str,
    bytes: &[u8],
) -> Result<Value> {
    if !valid_file_name(name) {
        return Err(invalid("导入文件名无效。"));
    }
    let extension = std::path::Path::new(name)
        .extension()
        .and_then(|extension| extension.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    if extension != "xlsx" && extension != "xlsm" {
        return Err(invalid("参考词典 Excel 导入只支持 .xlsx 或 .xlsm 文件。"));
    }
    let page = page(&text(metadata, "catalogKey"))?;
    let sheet = text(metadata, "sheetName");
    let data_start = number(metadata, "dataStartRowNumber");
    let data_start = if data_start > 0 { data_start } else { 2 };
    let header_row = number(metadata, "headerRowNumber");
    let header_row = if header_row > 0 {
        header_row
    } else {
        data_start.saturating_sub(1).max(1)
    };
    if data_start <= header_row {
        return Err(invalid("数据起始行必须大于表头行。"));
    }
    let names = sheet_names(bytes, name, &check).map_err(invalid)?;
    let table = read_sheet_data(bytes, &sheet, MAX_ROWS, &check).map_err(invalid)?;
    let first_row = table.first_row.max(1) as i64;
    let header = usize::try_from(header_row - first_row)
        .ok()
        .and_then(|index| table.rows.get(index));
    let first_column = table.first_column.max(1);
    let last_column = table.rows.iter().map(Vec::len).max().unwrap_or(0) + first_column - 1;
    let detected = detect_column_map(
        header.map(Vec::as_slice).unwrap_or_default(),
        page,
        first_column,
    );
    let mut problems = Vec::new();
    let mut used = std::collections::BTreeMap::new();
    let column_map = page
        .fields
        .iter()
        .map(|field| {
            let requested = metadata.get(format!("{}Column", field.key));
            let candidates = detected
                .get(field.key)
                .map(Vec::as_slice)
                .unwrap_or_default();
            let column = if let Some(value) = requested {
                match value.as_u64().and_then(|n| usize::try_from(n).ok()) {
                    Some(column) => column,
                    None => {
                        problems.push(format!("{}列号须为非负整数，0 表示不导入", field.label));
                        0
                    }
                }
            } else if candidates.len() == 1 {
                candidates[0]
            } else {
                if candidates.len() > 1 {
                    problems.push(format!(
                        "{}匹配到第 {} 列，请选择一个来源列",
                        field.label,
                        candidates
                            .iter()
                            .map(usize::to_string)
                            .collect::<Vec<_>>()
                            .join("、")
                    ));
                }
                0
            };
            if column == 0 && field.required {
                problems.push(format!("请指定必填字段“{}”的列号", field.label));
            } else if column > 0 {
                if column < first_column || column > last_column {
                    problems.push(format!(
                        "{}的第 {column} 列不在工作表有效范围内",
                        field.label
                    ));
                }
                if let Some(previous) = used.insert(column, field.label) {
                    problems.push(format!(
                        "第 {column} 列同时用于{previous}和{}，请核对映射",
                        field.label
                    ));
                }
            }
            (field.key.to_owned(), column)
        })
        .collect();
    let start = data_start.saturating_sub(first_row).max(0) as usize;
    let (catalog, row_count) = import_rows(
        page,
        table.rows.get(start..).unwrap_or_default(),
        &column_map,
        first_column,
    );
    let mappings: Vec<Value> = page
        .fields
        .iter()
        .map(|field| {
            json!({
                "fieldKey": field.key,
                "label": field.label,
                "columnNumber": column_map.get(field.key).copied().unwrap_or(0) as i64,
                "required": field.required,
            })
        })
        .collect();
    Ok(json!({
        "success": problems.is_empty(),
        "catalogKey": page.key,
        "sheetName": table.sheet_name,
        "sheetNames": names,
        "headerRowNumber": header_row as i64,
        "dataStartRowNumber": data_start as i64,
        "columnMappings": mappings,
        "catalog": catalog,
        "rowCount": row_count,
        "message": if problems.is_empty() { "预览成功，请确认后再保存到申报词典。".to_owned() } else { problems.join("；") },
        "storagePolicy": POLICY,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn optional_columns_stay_unmapped_and_offsets_remain_absolute() {
        let currency_page = page("currencies").unwrap();
        let header = vec!["标准数字代码".into(), "字母代码".into()];
        let detected = detect_column_map(&header, currency_page, 3);
        assert_eq!(detected["code"], [3]);
        assert_eq!(detected["alphaCode"], [4]);
        assert!(detected["acdCode"].is_empty());
        let columns = [
            ("code".into(), 3),
            ("alphaCode".into(), 4),
            ("acdCode".into(), 0),
        ]
        .into();
        let (catalog, count) = import_rows(
            currency_page,
            &[vec!["044".into(), "BSD".into()]],
            &columns,
            3,
        );
        assert_eq!(count, 1);
        assert_eq!(
            catalog["currencies"][0],
            json!({"code":"044","acdCode":"","alphaCode":"BSD","aliases":[]})
        );
        let duplicate = detect_column_map(
            &["代码".into(), "编码".into()],
            page("acdTradeModes").unwrap(),
            1,
        );
        assert_eq!(duplicate["code"], [1, 2]);
    }
}
