//! Transaction-local resolution data for a bounded set of observed HS codes.
use super::{
    error::{Result, unavailable},
    hs, hs_search,
    records::text,
    store::Connection,
};
use export_doc_domain::hs as rules;
use serde_json::Value;
use std::collections::{BTreeMap, BTreeSet};

#[derive(Default)]
pub(super) struct ResolutionLookup {
    codes: BTreeMap<String, rules::Standard>,
    relations: BTreeMap<String, Vec<Value>>,
}

impl ResolutionLookup {
    pub fn load(
        tx: &Connection,
        raw_codes: impl IntoIterator<Item = String>,
        year: i32,
    ) -> Result<Self> {
        let mut required = raw_codes.into_iter().collect::<BTreeSet<_>>();
        let mut snapshot = Self::default();
        if required.is_empty() {
            return Ok(snapshot);
        }
        for row in tx.records_by_field_values(
            hs::REPLACEMENTS,
            "oldCode",
            &required.iter().cloned().collect::<Vec<_>>(),
            &[
                ("oldCode", "oldCode"),
                ("newCode", "newCode"),
                ("isManuallyVerified", "isManuallyVerified"),
            ],
        )? {
            required.insert(text(&row, "newCode"));
            snapshot
                .relations
                .entry(text(&row, "oldCode"))
                .or_default()
                .push(row);
        }
        let fields = [
            "code",
            "name",
            "status",
            "sourceName",
            "effectiveYear",
            "lastVerifiedAt",
            "elements",
            "description",
        ]
        .map(|field| (field, field));
        for row in tx.records_by_identities(
            hs::CODES,
            &required.into_iter().collect::<Vec<_>>(),
            &fields,
        )? {
            let mut code: rules::Standard = serde_json::from_value(row)?;
            code.code = rules::code(&code.code).map_err(|_| unavailable("HS 标准编码损坏。"))?;
            if code.current(year) {
                snapshot.codes.insert(code.code.clone(), code);
            }
        }
        Ok(snapshot)
    }

    pub fn resolve(&self, raw: &str) -> hs_search::Resolution {
        hs_search::resolve(
            raw,
            "",
            false,
            &self.codes,
            self.relations
                .get(raw)
                .map(Vec::as_slice)
                .unwrap_or_default(),
        )
    }
}
