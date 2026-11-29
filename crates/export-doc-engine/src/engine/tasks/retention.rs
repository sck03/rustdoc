//! Bounded history policy, injected by the host; only terminal jobs are pruned.
use super::persistence::{owner, remove};
use crate::engine::{
    error::{Result, invalid},
    store::Store,
};
use export_doc_contracts::timestamp::format_utc;
use jiff::{SignedDuration, Timestamp};

#[derive(Clone, Copy, Debug)]
pub struct Retention {
    pub days: u32,
    pub global_limit: usize,
    pub per_user_limit: usize,
    pub global_output_bytes: u64,
    pub per_user_output_bytes: u64,
}
impl Default for Retention {
    fn default() -> Self {
        Self {
            days: 30,
            global_limit: 2000,
            per_user_limit: 200,
            global_output_bytes: 512 * 1024 * 1024,
            per_user_output_bytes: 128 * 1024 * 1024,
        }
    }
}
impl Retention {
    pub fn from_lookup(mut lookup: impl FnMut(&str) -> Option<String>) -> Result<Self> {
        let mut read = |key: &str, default: usize, min: usize, max: usize| match lookup(key)
            .filter(|value| !value.trim().is_empty())
        {
            None => Ok(default),
            Some(value) => value
                .trim()
                .parse::<usize>()
                .ok()
                .filter(|value| (min..=max).contains(value))
                .ok_or_else(|| invalid(format!("{key} 必须为 {min}–{max} 之间的整数。"))),
        };
        Self {
            days: read("EXPORTDOCMANAGER_JOB_HISTORY_DAYS", 30, 1, 3650)? as u32,
            global_limit: read("EXPORTDOCMANAGER_JOB_HISTORY_LIMIT", 2000, 100, 100_000)?,
            per_user_limit: read("EXPORTDOCMANAGER_JOB_USER_HISTORY_LIMIT", 200, 20, 10_000)?,
            global_output_bytes: read("EXPORTDOCMANAGER_JOB_OUTPUT_MIB", 512, 64, 1_048_576)?
                as u64
                * 1024
                * 1024,
            per_user_output_bytes: read("EXPORTDOCMANAGER_JOB_USER_OUTPUT_MIB", 128, 64, 1_048_576)?
                as u64
                * 1024
                * 1024,
        }
        .validate()
    }
    pub(super) fn validate(self) -> Result<Self> {
        if self.days == 0
            || self.days > 3650
            || self.global_limit == 0
            || self.global_limit > 100_000
            || self.per_user_limit == 0
            || self.per_user_limit > 10_000
            || self.global_output_bytes == 0
            || self.global_output_bytes > 1024 * 1024 * 1024 * 1024
            || self.per_user_output_bytes == 0
            || self.per_user_output_bytes > self.global_output_bytes
        {
            return Err(invalid("文件任务保留策略超出有效范围。"));
        }
        Ok(self)
    }
}

pub(super) fn prune(store: &Store, policy: Retention, now: Timestamp) -> Result<usize> {
    let cutoff = format_utc(now - SignedDuration::from_hours((i64::from(policy.days)) * 24));
    let fields = super::queries::metadata_fields();
    let mut removed = 0;
    loop {
        crate::operation::check()?;
        let count = store.transaction(|tx| {
            let mut query = super::queries::batch(None, false, &fields);
            query.retention = Some(export_doc_storage::JobRetention {
                cutoff: &cutoff,
                per_user: policy.per_user_limit,
                global: policy.global_limit,
            });
            let (_, jobs) = tx.query_jobs(&query)?;
            let count = jobs.len();
            for job in jobs {
                crate::operation::check()?;
                remove(tx, &owner(&job)?, job)?;
            }
            Ok(count)
        })?;
        removed += count;
        if count == 0 {
            break;
        }
    }
    let outputs = export_doc_storage::JobOutputRetention {
        global_bytes: policy.global_output_bytes,
        per_user_bytes: policy.per_user_output_bytes,
    };
    for input in [false, true] {
        loop {
            crate::operation::check()?;
            let count = store.transaction(|tx| {
                let rows = if input {
                    tx.expired_job_inputs(&outputs)?
                } else {
                    tx.expired_job_outputs(&outputs)?
                };
                let count = rows.len();
                for row in rows {
                    crate::operation::check()?;
                    let id = row["id"]
                        .as_i64()
                        .ok_or_else(|| super::super::error::unavailable("任务编号无效。"))?;
                    if input {
                        super::persistence::expire_input(tx, id)?;
                    } else {
                        super::persistence::expire_output(tx, id)?;
                    }
                }
                Ok(count)
            })?;
            if count == 0 {
                break;
            }
        }
    }
    Ok(removed)
}
