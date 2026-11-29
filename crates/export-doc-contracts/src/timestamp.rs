//! Wire instants require a complete RFC 3339 date, time and explicit offset.
//! Jiff also accepts civil/Temporal shorthand; that is not our API contract.
use jiff::{Timestamp, ZonedDateTime, fmt::temporal::DateTimeParser};

/// UTC wire timestamps retain an explicit offset and millisecond/microsecond/
/// nanosecond precision, without losing significant fractional digits.
pub fn format_utc(time: Timestamp) -> String {
    let nanos = time.subsec_nanosecond();
    let precision = if nanos == 0 {
        0
    } else if nanos % 1_000_000 == 0 {
        3
    } else if nanos % 1000 == 0 {
        6
    } else {
        9
    };
    format!(
        "{:.precision$}",
        time.display_with_offset(jiff::tz::Offset::UTC)
    )
}

fn validate(value: &str) -> Result<(), &'static str> {
    let bytes = value.as_bytes();
    let error = "时间须包含完整日期、时分秒和时区偏移，精度最多为九位小数。";
    if bytes.len() < 20
        || !bytes[..19].iter().enumerate().all(|(i, b)| match i {
            4 | 7 => *b == b'-',
            10 => matches!(b, b'T' | b't'),
            13 | 16 => *b == b':',
            _ => b.is_ascii_digit(),
        })
        || &bytes[17..19] == b"60"
    {
        return Err(error);
    }
    let mut end = 19;
    if bytes.get(end) == Some(&b'.') {
        end += 1;
        let start = end;
        while bytes.get(end).is_some_and(u8::is_ascii_digit) {
            end += 1;
        }
        if !(1..=9).contains(&(end - start)) {
            return Err(error);
        }
    }
    let offset = &bytes[end..];
    if matches!(offset, b"Z" | b"z")
        || (offset.len() == 6
            && matches!(offset[0], b'+' | b'-')
            && offset[3] == b':'
            && [1, 2, 4, 5].iter().all(|&i| offset[i].is_ascii_digit())
            && &offset[1..3] <= b"23"
            && &offset[4..6] <= b"59")
    {
        Ok(())
    } else {
        Err(error)
    }
}

pub fn parse(value: &str) -> Result<Timestamp, String> {
    validate(value)?;
    value
        .parse()
        .map_err(|_| "日期、时间或时区偏移超出有效范围。".into())
}

/// Keep the supplied fixed offset for civil anniversary calculations.
pub fn with_offset(value: &str) -> Result<ZonedDateTime, String> {
    let instant = parse(value)?;
    let pieces = DateTimeParser::new()
        .parse_pieces(value)
        .map_err(|e| e.to_string())?;
    let offset = pieces
        .offset()
        .ok_or("时间缺少时区偏移。")?
        .to_numeric_offset();
    Ok(instant.to_zoned_datetime(offset.to_time_zone()))
}
