use super::{reference, text};
use crate::contracts;
use serde_json::{Value, json};
use std::{
    collections::{BTreeMap, BTreeSet},
    sync::OnceLock,
};
use unicode_normalization::UnicodeNormalization;
pub fn defaults() -> &'static Value {
    static DATA: OnceLock<Value> = OnceLock::new();
    DATA.get_or_init(|| {
        serde_json::from_str(include_str!(
            "../../../../Resources/SingleWindow/singlewindow_reference_catalogs.json"
        ))
        .expect("bundled declaration dictionary")
    })
}

#[test]
fn bundled_catalog_is_valid_and_common_descriptions_are_not_aliases() {
    validate(defaults()).unwrap();
    assert!(find(defaults(), "acdTradeModes", "用于区内外非实际进出境货物").is_none());
    for (code, name) in [
        ("5000", "料件进出区"),
        ("5100", "成品进出区"),
        ("5200", "区内边角调出"),
        ("5300", "设备进出区"),
    ] {
        assert_eq!(resolve(defaults(), "acdTradeModes", name, "code"), code);
    }
}

pub fn authorities() -> Value {
    let data: Value = serde_json::from_str(include_str!(
        "../../../../Resources/SingleWindow/customs_coo_issuing_authorities.json"
    ))
    .expect("bundled issuing authorities");
    let overrides: Value = serde_json::from_str(include_str!(
        "../../../../Resources/SingleWindow/customs_coo_issuing_authorities.address_overrides.json"
    ))
    .expect("bundled issuing addresses");
    let options: Vec<_> = data["entries"].as_array().into_iter().flatten().map(|entry| {
        let code = text(entry, "code");
        let address = overrides["entries"].as_array().into_iter().flatten().find(|o| o["code"] == code).map(|o| text(o, "applicationAddress")).filter(|s| !s.is_empty()).unwrap_or_else(|| text(entry, "applicationAddress"));
        json!({"code":code,"label":format!("{code}：{}",text(entry,"name")),"applicationAddress":address})
    }).collect();
    json!({"options":options,"storagePolicy":"内置官方签证机构资料"})
}
pub fn normalized(value: &str) -> String {
    value
        .nfc()
        .flat_map(char::to_uppercase)
        .filter(|c| {
            !c.is_whitespace()
                && !matches!(c, ',' | '，' | '.' | '(' | ')' | '（' | '）' | '-' | '_')
        })
        .collect()
}
pub fn find<'a>(catalog: &'a Value, group: &str, value: &str) -> Option<&'a Value> {
    let value = normalized(value);
    if value.is_empty() {
        return None;
    }
    catalog[group].as_array()?.iter().find(|entry| {
        [
            "code",
            "acdCode",
            "alphaCode",
            "value",
            "name",
            "englishName",
            "chineseName",
        ]
        .iter()
        .any(|key| normalized(text(entry, key)) == value)
            || entry["aliases"].as_array().is_some_and(|a| {
                a.iter()
                    .any(|alias| normalized(alias.as_str().unwrap_or("")) == value)
            })
    })
}
pub fn resolve(catalog: &Value, group: &str, value: &str, field: &str) -> String {
    find(catalog, group, value)
        .map(|entry| text(entry, field))
        .unwrap_or("")
        .into()
}
pub fn validate(value: &Value) -> Result<(), String> {
    export_doc_contracts::validation::structure(
        contracts::schema("SingleWindowReferenceCatalogModel"),
        value,
    )?;
    for group in [
        "countries",
        "acdCountries",
        "currencies",
        "acdTradeModes",
        "transportModes",
        "ports",
    ] {
        let rows = value[group].as_array().ok_or("词典内容必须为列表。")?;
        if rows.len() > 20_000 {
            return Err("每类词典最多 20000 条。".into());
        }
        let mut codes = BTreeSet::new();
        let mut aliases = BTreeMap::new();
        let mut acd_currency_codes = BTreeSet::new();
        for (index, row) in rows.iter().enumerate() {
            let id = if ["ports", "transportModes"].contains(&group) {
                text(row, "value")
            } else {
                text(row, "code")
            };
            if id.is_empty() || id.chars().count() > 100 || !codes.insert(normalized(id)) {
                return Err(format!("{group} 存在空值或重复代码。"));
            }
            let digits = |value: &str, count| {
                value.len() == count && value.bytes().all(|byte| byte.is_ascii_digit())
            };
            if group == "acdTradeModes" && !digits(id, 4) {
                return Err(format!(
                    "ACD贸易方式第 {} 行代码须为 4 位数字，请保留前导零。",
                    index + 1
                ));
            }
            if group == "currencies" {
                let acd = text(row, "acdCode");
                let alpha = text(row, "alphaCode");
                if !digits(id, 3) || !acd.is_empty() && !digits(acd, 3) {
                    return Err(format!(
                        "币制第 {} 行标准数字代码须为 3 位数字，ACD海关币制码须为空或 3 位数字，请核对列映射并保留前导零。",
                        index + 1
                    ));
                }
                if alpha.len() != 3 || !alpha.bytes().all(|byte| byte.is_ascii_uppercase()) {
                    return Err(format!(
                        "币制第 {} 行字母代码须为 3 位大写英文字母。",
                        index + 1
                    ));
                }
                if !acd.is_empty() && !acd_currency_codes.insert(acd) {
                    return Err(format!("ACD海关币制码 {acd} 重复，请核对币制词典。"));
                }
            }
            for input in row.as_object().into_iter().flat_map(|o| o.values()) {
                let texts: Vec<_> = if let Some(array) = input.as_array() {
                    if array.len() > 100 {
                        return Err("每条词典最多 100 个别名。".into());
                    }
                    array.iter().filter_map(Value::as_str).collect()
                } else {
                    input.as_str().into_iter().collect()
                };
                if texts
                    .iter()
                    .any(|s| s.chars().count() > 500 || s.chars().any(char::is_control))
                {
                    return Err("词典文本超限或含控制字符。".into());
                }
            }
            for alias in row["aliases"]
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(Value::as_str)
                .map(normalized)
                .filter(|s| !s.is_empty())
            {
                if aliases
                    .insert(alias, id)
                    .is_some_and(|previous| previous != id)
                {
                    return Err("同一词典别名不能指向不同记录。".into());
                }
            }
        }
    }
    Ok(())
}
pub fn origin_options(cert: &str) -> &'static Value {
    let key = match cert {
        "A" => "AustraliaAgreementOptions",
        "F" => "ChileAgreementOptions",
        "K" => "KoreaAgreementOptions",
        "H" => "TaiwanAgreementOptions",
        "E" => "FormEOptions",
        "G" => "GspReferenceOptions",
        "GE" => "GeorgiaAgreementOptions",
        "RC" => "RcepOptions",
        _ => "EmptyOptions",
    };
    &reference()["origin"][key]
}

#[test]
fn declaration_codes_reject_wrong_columns_and_lost_leading_zeroes() {
    let mut catalog = defaults().clone();
    catalog["currencies"] = json!([{"code":"036","acdCode":"601","alphaCode":"AUD","aliases":[]},{"code":"044","acdCode":"","alphaCode":"BSD","aliases":[]}]);
    catalog["acdTradeModes"] =
        json!([{"code":"0110","name":"一般贸易","description":"","aliases":[]}]);
    validate(&catalog).unwrap();
    catalog["currencies"][0]["acdCode"] = json!("AUD");
    assert!(validate(&catalog).unwrap_err().contains("ACD海关币制码"));
    catalog["currencies"][0]["acdCode"] = json!("601");
    catalog["acdTradeModes"][0]["code"] = json!("110");
    assert!(validate(&catalog).unwrap_err().contains("4 位数字"));
}
pub fn editor_options() -> Value {
    let mut value = reference()["options"].clone();
    value["originCriteriaOptionSets"] = json!(
        ["C", "A", "F", "K", "H", "E", "G", "GE", "RC"]
            .into_iter()
            .map(|cert| json!({"certType":cert,"originCriteria":"","options":origin_options(cert)}))
            .collect::<Vec<_>>()
    );
    value["originCriteriaSubOptionSets"] = json!([{"certType":"E","originCriteria":"PSR","options":reference()["origin"]["FormESubOptions"]}]);
    value["storagePolicy"] = json!("原单一窗口业务选项");
    value
}
