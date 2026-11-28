//! Small display-only catalog. Every request rechecks ownership and the live
//! committed-name set; restore/export always authenticate the full point again.
use super::*;
use crate::engine::operation_lock::OperationLock;
use chrono::{DateTime, FixedOffset};
use serde_json::{Value, json};
use std::time::{Duration, Instant};

#[derive(Default)]
pub(in crate::engine) struct Catalog(OperationLock<Option<Snapshot>>);
struct Snapshot {
    identity: Vec<u8>,
    names: Vec<String>,
    loaded: Instant,
    rows: Vec<(Option<DateTime<FixedOffset>>, Value)>,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(in crate::engine::team_backup) struct DisplayPoint {
    pub id: String,
    pub created_at: Option<String>,
    pub provider: String,
    pub size_bytes: u64,
    pub available: bool,
    pub integrity_message: String,
    #[serde(skip)]
    new_bytes: u64,
}
impl Repository {
    pub(super) fn display_point(&self, name: &str) -> Result<DisplayPoint> {
        let id = name
            .strip_prefix("point-")
            .and_then(|s| s.strip_suffix(".commit"))
            .ok_or_else(|| invalid("恢复点名称无效。"))?;
        crate::operation::check()?;
        self.io.check()?;
        // Transport/permission errors remain global failures. Only authenticated
        // point decoding is isolated, so outages never masquerade as corruption.
        let bytes = self
            .io
            .read(name, sealed::object::MAX_PLAIN + sealed::object::OVERHEAD)?;
        let decoded = (|| {
            valid_id(id)?;
            let bytes = bytes.ok_or_else(|| invalid("恢复点提交记录已不存在，请刷新目录。"))?;
            let plain = sealed::object::open(&self.root, &self.binding(name), &bytes)?;
            self.decode_commit(id, &plain)
        })();
        Ok(match decoded {
            Ok(point) => DisplayPoint {
                id: point.id,
                created_at: Some(point.created_at),
                provider: point.provider,
                size_bytes: point.size_bytes,
                available: true,
                integrity_message: String::new(),
                new_bytes: point.new_bytes,
            },
            Err(cause) => DisplayPoint {
                id: id.into(),
                created_at: None,
                provider: String::new(),
                size_bytes: 0,
                available: false,
                integrity_message: format!(
                    "恢复点 {id} 不可用：{} 请选用其它恢复点并检查该提交记录。",
                    cause.public_body("")["message"]
                        .as_str()
                        .unwrap_or("记录校验失败。")
                ),
                new_bytes: 0,
            },
        })
    }
}
impl Catalog {
    pub(in crate::engine::team_backup) fn page(
        &self,
        repo: &Repository,
        revision: i64,
        number: usize,
        size: usize,
    ) -> Result<Value> {
        let mut snapshot = self.0.write(Duration::from_secs(30))?;
        let mut hash = Sha256::new();
        hash.update(repo.id.as_bytes());
        hash.update(repo.root.as_ref());
        hash.update(revision.to_le_bytes());
        let identity = hash.finalize().to_vec();
        let mut names = Vec::new();
        let mut cursor = String::new();
        loop {
            let page = repo.io.list("point-", &cursor, 1000)?;
            if page.is_empty() {
                break;
            }
            for name in page {
                cursor = name.clone();
                if name.ends_with(".commit") {
                    names.push(name);
                }
                if names.len() > 10_000 {
                    return Err(invalid("恢复点目录超过一万条，请先按保留策略整理仓库。"));
                }
            }
        }
        let reusable = snapshot
            .as_ref()
            .filter(|s| s.identity == identity && s.loaded.elapsed() < Duration::from_secs(60));
        if reusable.is_none_or(|s| s.names != names) {
            // Immutable display summaries may survive additions/removals until
            // the original TTL expires. Never extend trust just by listing.
            let loaded = reusable.map_or_else(Instant::now, |s| s.loaded);
            let previous: std::collections::HashMap<_, _> = reusable
                .into_iter()
                .flat_map(|s| &s.rows)
                .filter_map(|row| row.1["id"].as_str().map(|id| (id, row)))
                .collect();
            let mut rows = Vec::with_capacity(names.len());
            for name in &names {
                let id = name
                    .strip_prefix("point-")
                    .and_then(|s| s.strip_suffix(".commit"))
                    .ok_or_else(|| invalid("恢复点名称无效。"))?;
                if let Some(row) = previous.get(id) {
                    rows.push((*row).clone());
                    continue;
                }
                let point = repo.display_point(name)?;
                let at = point
                    .created_at
                    .as_deref()
                    .and_then(|at| DateTime::parse_from_rfc3339(at).ok());
                rows.push((at, json!({"available":point.available,"integrityMessage":point.integrity_message,"id":point.id,"fileName":format!("{}.edmpoint",point.id),"createdAt":point.created_at,"sizeBytes":point.size_bytes,"replicaStatus":if point.available { "Committed" } else { "Unavailable" },"message":if point.available { format!("新增 {} 字节",point.new_bytes) } else { String::new() }})));
            }
            rows.sort_by(|a, b| {
                b.0.cmp(&a.0)
                    .then_with(|| b.1["id"].as_str().cmp(&a.1["id"].as_str()))
            });
            *snapshot = Some(Snapshot {
                identity,
                names,
                loaded,
                rows,
            });
        }
        repo.io.check()?;
        let rows = &snapshot.as_ref().unwrap().rows;
        let number = number.max(1).min(rows.len().div_ceil(size).max(1));
        let items: Vec<_> = rows
            .iter()
            .skip((number - 1) * size)
            .take(size)
            .map(|(_, row)| row.clone())
            .collect();
        Ok(json!({"items":items,"page":number,"pageSize":size,"totalCount":rows.len()}))
    }
}
