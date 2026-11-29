use export_doc_contracts::timestamp::format_utc;
use jiff::{
    Timestamp,
    civil::{Date, DateTime},
    tz::{AmbiguousOffset, TimeZone},
};

#[derive(Clone, Debug)]
pub struct BusinessClock {
    zone: TimeZone,
}

pub struct BusinessTime {
    pub today: Date,
    pub utc_now: Timestamp,
    pub valid_until: Timestamp,
    pub time_zone: String,
}

impl Default for BusinessClock {
    fn default() -> Self {
        Self::new("Asia/Shanghai").expect("bundled business time zone")
    }
}
impl BusinessClock {
    pub fn resolve_local(&self, local: DateTime) -> Result<Timestamp, String> {
        let time = self.zone.to_ambiguous_timestamp(local);
        match time.offset() {
            AmbiguousOffset::Fold { .. } => {
                Err("此时间处于夏令时回拨的重复时段，请选择无歧义的时间。".into())
            }
            AmbiguousOffset::Gap { .. } => {
                Err("此时间处于夏令时跳过的时段，请选择有效的时间。".into())
            }
            AmbiguousOffset::Unambiguous { .. } => time
                .unambiguous()
                .map_err(|_| "时间超出时区支持范围。".into()),
        }
    }
    pub fn day_range(&self, date: &str) -> Result<(String, String), String> {
        let day = export_doc_domain::business_date::parse(date)?;
        let next = day.tomorrow().map_err(|_| "日期超出范围。")?;
        Ok((
            format_utc(self.day_start(day)?),
            format_utc(self.day_start(next)?),
        ))
    }
    // A repeated midnight starts at its earliest instant. A skipped midnight
    // starts at the transition itself; a skipped date consequently has no time.
    fn day_start(&self, day: Date) -> Result<Timestamp, String> {
        self.first_valid_at(day.at(0, 0, 0, 0))
    }
    pub(crate) fn time_zone(&self) -> &TimeZone {
        &self.zone
    }
    pub(crate) fn first_valid_at(&self, local: DateTime) -> Result<Timestamp, String> {
        let midnight = self.zone.to_ambiguous_timestamp(local);
        if matches!(midnight.offset(), AmbiguousOffset::Gap { .. }) {
            let before = midnight
                .earlier()
                .map_err(|_| "业务日期超出时区支持范围。")?;
            self.zone
                .following(before)
                .next()
                .map(|transition| transition.timestamp())
                .ok_or_else(|| "业务日期超出时区支持范围。".into())
        } else {
            midnight
                .earlier()
                .map_err(|_| "业务日期超出时区支持范围。".into())
        }
    }
    pub fn new(zone: &str) -> Result<Self, String> {
        TimeZone::get(zone)
            .map(|zone| Self { zone })
            .map_err(|_| "业务时区必须是有效的 IANA 时区名称。".into())
    }
    pub fn now(&self) -> Result<BusinessTime, String> {
        self.at(Timestamp::now())
    }
    pub fn at(&self, now: Timestamp) -> Result<BusinessTime, String> {
        let today = self.zone.to_datetime(now).date();
        let tomorrow = today.tomorrow().map_err(|_| "业务日期超出范围。")?;
        Ok(BusinessTime {
            today,
            utc_now: now,
            valid_until: self.day_start(tomorrow)?,
            time_zone: self
                .zone
                .iana_name()
                .expect("IANA business time zone")
                .to_owned(),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use export_doc_contracts::timestamp;
    fn parse_local(zone: &BusinessClock, value: &str) -> Result<Timestamp, String> {
        zone.resolve_local(DateTime::strptime("%Y-%m-%d %H:%M", value).unwrap())
    }
    #[test]
    fn calendar_boundaries_handle_skipped_midnights_dates_and_repeated_midnights() {
        let zone = BusinessClock::new("America/Santiago").unwrap();
        let time = zone.at("2026-09-05T16:00:00Z".parse().unwrap()).unwrap();
        assert_eq!(format_utc(time.valid_until), "2026-09-06T04:00:00+00:00");
        let (from, to) = zone.day_range("2026-09-06").unwrap();
        assert_eq!(from, format_utc(time.valid_until));
        assert_eq!(
            (timestamp::parse(&to).unwrap() - timestamp::parse(&from).unwrap()).as_hours(),
            23
        );
        assert!(parse_local(&zone, "2026-09-06 00:00").is_err());

        let zone = BusinessClock::new("Pacific/Apia").unwrap();
        let time = zone.at("2011-12-29T20:00:00Z".parse().unwrap()).unwrap();
        let (from, to) = zone.day_range("2011-12-30").unwrap();
        assert_eq!(from, to);
        assert_eq!(from, format_utc(time.valid_until));
        assert_eq!(
            zone.at(time.valid_until).unwrap().today.to_string(),
            "2011-12-31"
        );

        let zone = BusinessClock::new("America/Havana").unwrap();
        let (from, to) = zone.day_range("2025-11-02").unwrap();
        assert_eq!(
            (timestamp::parse(&to).unwrap() - timestamp::parse(&from).unwrap()).as_hours(),
            25
        );
        assert!(parse_local(&zone, "2025-11-02 00:30").is_err());
        // IANA 2026f: Cuba cancelled the 2026-11-01 fall-back.
        let (from, to) = zone.day_range("2026-11-01").unwrap();
        assert_eq!(
            (timestamp::parse(&to).unwrap() - timestamp::parse(&from).unwrap()).as_hours(),
            24
        );
        assert!(parse_local(&zone, "2026-11-01 00:30").is_ok());
    }
    #[test]
    fn local_appointments_reject_dst_gaps_and_ambiguity() {
        let zone = BusinessClock::new("America/New_York").unwrap();
        assert_eq!(
            format_utc(parse_local(&zone, "2026-09-17 09:30").unwrap()),
            "2026-09-17T13:30:00+00:00"
        );
        assert!(parse_local(&zone, "2026-03-08 02:30").is_err());
        assert!(parse_local(&zone, "2026-11-01 01:30").is_err());
        let (from, to) = zone.day_range("2026-03-08").unwrap();
        assert_eq!(
            (timestamp::parse(&to).unwrap() - timestamp::parse(&from).unwrap()).as_hours(),
            23
        );
    }
    #[test]
    fn date_expiry_is_the_next_local_midnight_including_dst() {
        let utc = "2026-09-16T15:59:00Z".parse().unwrap();
        let time = BusinessClock::default().at(utc).unwrap();
        assert_eq!(time.today.to_string(), "2026-09-16");
        assert_eq!(format_utc(time.valid_until), "2026-09-16T16:00:00+00:00");
        let time = BusinessClock::new("America/New_York")
            .unwrap()
            .at("2026-03-08T05:00:00Z".parse().unwrap())
            .unwrap();
        assert_eq!((time.valid_until - time.utc_now).as_hours(), 23);
        assert!(BusinessClock::new("invalid/timezone").is_err());
    }
}
