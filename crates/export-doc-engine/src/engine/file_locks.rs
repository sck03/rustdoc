//! Managed lock files stay open for the lifetime of the protected operation.
use super::error::{Result, file_lock, unavailable};
use std::{
    fs::File,
    path::Path,
    time::{Duration, Instant},
};

pub(super) fn exclusive(path: &Path, object: &str, busy: &'static str) -> Result<File> {
    acquire(path, object, busy, false, Duration::ZERO)
}

pub(super) fn acquire(
    path: &Path,
    object: &str,
    busy: &'static str,
    shared: bool,
    wait: Duration,
) -> Result<File> {
    crate::paths::ensure_safe_absolute(path).map_err(unavailable)?;
    let file = File::options()
        .create(true)
        .truncate(false)
        .read(true)
        .write(true)
        .open(path)
        .map_err(|_| {
            unavailable(format!(
                "无法打开{object}锁文件，请检查目录读写权限和存储连接。"
            ))
        })?;
    let started = Instant::now();
    loop {
        crate::operation::check()?;
        let result = if shared {
            file.try_lock_shared()
        } else {
            file.try_lock()
        };
        match result {
            Ok(()) => return Ok(file),
            Err(std::fs::TryLockError::WouldBlock) if started.elapsed() < wait => {
                std::thread::sleep(Duration::from_millis(10));
            }
            Err(e) => return Err(file_lock(e, busy, object)),
        }
    }
}
