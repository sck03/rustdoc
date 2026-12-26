//! Public-page decoding and dates remain independent of HTTP and storage.
use super::*;
use encoding_rs::Encoding;

pub(super) fn decode(bytes: &[u8], configured: &str, header: &str) -> Result<String> {
    let declared = if configured != "auto" && !configured.is_empty() {
        Some(configured.to_owned())
    } else {
        charset(header)
            .or_else(|| charset(&String::from_utf8_lossy(&bytes[..bytes.len().min(4096)])))
    };
    let encoding = if let Some((encoding, _)) = Encoding::for_bom(bytes) {
        encoding
    } else if let Some(label) = declared {
        Encoding::for_label(label.as_bytes())
            .ok_or_else(|| unavailable("网页声明的编码不支持，请在来源中选择正确编码。"))?
    } else if std::str::from_utf8(bytes).is_ok() {
        encoding_rs::UTF_8
    } else {
        return Err(unavailable(
            "网页未声明可识别的编码，请在来源中选择 GB18030、Big5 或其它实际编码。",
        ));
    };
    let (content, _, errors) = encoding.decode(bytes);
    if errors {
        return Err(unavailable(
            "网页内容无法按所选编码完整解码，请核对来源编码。",
        ));
    }
    Ok(content.into_owned())
}
fn charset(value: &str) -> Option<String> {
    let lowered = value.to_ascii_lowercase();
    let (_, tail) = lowered.split_once("charset")?;
    let tail = tail
        .trim_start()
        .strip_prefix('=')?
        .trim_start()
        .trim_start_matches(['\'', '"']);
    let label: String = tail
        .chars()
        .take_while(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .collect();
    (!label.is_empty()).then_some(label)
}
pub(super) fn publication(raw: &str, zone: &jiff::tz::TimeZone) -> Result<String> {
    let value = raw.trim();
    if value.is_empty() {
        return Ok(String::new());
    }
    if let Ok(at) = export_doc_contracts::timestamp::parse(value) {
        return Ok(format!("{at:.9}"));
    }
    let normalized = value.replace(['年', '月', '/', '.'], "-").replace('日', "");
    for format in ["%Y-%m-%d", "%d %b %Y", "%b %d, %Y"] {
        if let Ok(day) = jiff::civil::Date::strptime(format, &normalized) {
            return Ok(day.to_string());
        }
    }
    for format in ["%Y-%m-%d %H:%M:%S", "%Y-%m-%d %H:%M", "%Y-%m-%dT%H:%M:%S"] {
        if let Ok(local) = jiff::civil::DateTime::strptime(format, &normalized) {
            let at = zone
                .to_ambiguous_timestamp(local)
                .unambiguous()
                .map_err(|_| unavailable("网页日期位于时区跳时或重复时段，请核对来源时区。"))?;
            return Ok(format!("{at:.9}"));
        }
    }
    for format in ["%a, %d %b %Y %H:%M:%S %z", "%d %b %Y %H:%M:%S %z"] {
        if let Ok(at) = jiff::Timestamp::strptime(format, value) {
            return Ok(format!("{at:.9}"));
        }
    }
    Err(unavailable(
        "网页日期格式无法识别，请核对日期选择器或来源时区。",
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn declared_encoding_and_civil_dates_are_explicit() {
        let zone = jiff::tz::TimeZone::get("Asia/Shanghai").unwrap();
        for date in ["2026年12月26日", "2026/12/26", "2026.12.26"] {
            assert_eq!(publication(date, &zone).unwrap(), "2026-12-26");
        }
        assert_eq!(
            publication("2026-12-26 10:20", &zone).unwrap(),
            "2026-12-26T02:20:00.000000000Z"
        );
        assert!(publication("2026/02/30", &zone).is_err());
        let (bytes, _, _) = encoding_rs::GBK.encode("贸易政策");
        assert_eq!(
            decode(&bytes, "auto", "text/html; charset=gbk").unwrap(),
            "贸易政策"
        );
        assert!(decode(&[0xff], "utf-8", "").is_err());
    }
}
