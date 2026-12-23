//! A request's deadline and cancellation follow synchronous application work.
//! Transactions check the scope before commit, including after a disconnected
//! HTTP request has dropped its waiter.
use crate::api::{ApiError, ErrorCode};
use std::{
    cell::RefCell,
    sync::{
        Arc, Mutex, Weak,
        atomic::{AtomicBool, Ordering},
    },
    time::{Duration, Instant},
};

#[derive(Clone)]
pub struct OperationScope {
    cancelled: Arc<Cancellation>,
    deadline: Instant,
    parents: Vec<Arc<Cancellation>>,
    detached: bool,
    source: Option<std::net::IpAddr>,
}

#[derive(Default)]
struct Cancellation {
    flag: Arc<AtomicBool>,
    children: Mutex<Vec<Weak<AtomicBool>>>,
}
impl Cancellation {
    fn link(&self, child: &Arc<AtomicBool>) {
        let mut children = self
            .children
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        children.retain(|child| child.strong_count() > 0);
        let child_ref = Arc::downgrade(child);
        if !children.iter().any(|entry| entry.ptr_eq(&child_ref)) {
            children.push(child_ref);
        }
        if self.flag.load(Ordering::Acquire) {
            child.store(true, Ordering::Release);
        }
    }
    fn cancel(&self) {
        self.flag.store(true, Ordering::Release);
        // Optional libraries and pipe threads receive only an atomic flag. Fan out
        // synchronously so they observe cancellation without calling `check`.
        for child in self
            .children
            .lock()
            .unwrap_or_else(|error| error.into_inner())
            .iter()
            .filter_map(Weak::upgrade)
        {
            child.store(true, Ordering::Release);
        }
    }
}

thread_local! { static CURRENT: RefCell<Option<OperationScope>> = const { RefCell::new(None) }; }

impl OperationScope {
    /// Carry the same cancellation and deadline into bounded scoped workers.
    pub(crate) fn current() -> Option<Self> {
        CURRENT.with(|current| current.borrow().clone())
    }

    pub fn new(timeout: Duration) -> Self {
        Self {
            cancelled: Arc::new(Cancellation::default()),
            deadline: Instant::now() + timeout,
            parents: Vec::new(),
            detached: false,
            source: None,
        }
    }
    /// Compensation and durable post-commit cleanup have their own bounded
    /// lifetime. Ordinary nested work must use `new` instead.
    pub fn detached(timeout: Duration) -> Self {
        Self {
            detached: true,
            ..Self::new(timeout)
        }
    }
    pub fn with_source(mut self, source: std::net::IpAddr) -> Self {
        self.source = Some(source);
        self
    }
    pub fn cancel(&self) {
        self.cancelled.cancel();
    }
    pub fn cancellation_flag(&self) -> Arc<AtomicBool> {
        Arc::clone(&self.cancelled.flag)
    }
    pub fn run<T>(&self, operation: impl FnOnce() -> T) -> T {
        struct Restore(Option<OperationScope>);
        impl Drop for Restore {
            fn drop(&mut self) {
                CURRENT.with(|current| *current.borrow_mut() = self.0.take());
            }
        }
        let mut scope = self.clone();
        if !scope.detached {
            CURRENT.with(|current| {
                if let Some(parent) = current.borrow().as_ref() {
                    scope.source = scope.source.or(parent.source);
                    scope.deadline = scope.deadline.min(parent.deadline);
                    scope.parents.extend(parent.parents.iter().cloned());
                    if !Arc::ptr_eq(&scope.cancelled, &parent.cancelled) {
                        scope.parents.push(parent.cancelled.clone());
                    }
                    for ancestor in &scope.parents {
                        ancestor.link(&scope.cancelled.flag);
                    }
                }
            });
        }
        let restore = Restore(CURRENT.with(|current| current.replace(Some(scope.clone()))));
        let result = if scope.detached {
            export_doc_storage::operation::run_detached(
                scope.cancelled.flag.clone(),
                scope.deadline,
                operation,
            )
        } else {
            export_doc_storage::operation::run(
                scope.cancelled.flag.clone(),
                scope.deadline,
                operation,
            )
        };
        drop(restore);
        result
    }

    /// Preserve the execution boundary even when an optional capability erases
    /// the structured cancellation error while converting its own result.
    pub fn run_result<T>(
        &self,
        operation: impl FnOnce() -> Result<T, ApiError>,
    ) -> Result<T, ApiError> {
        self.run(|| {
            check()?;
            let result = operation();
            // A known partial commit is more informative than a late cancellation.
            if !result
                .as_ref()
                .is_err_and(|error| error.partially_committed)
            {
                check()?;
            }
            result
        })
    }
}

pub fn check() -> Result<(), ApiError> {
    CURRENT.with(|current| {
        let current = current.borrow();
        let Some(scope) = current.as_ref() else {
            return Ok(());
        };
        let (code, reason, diagnostic) = if Instant::now() >= scope.deadline {
            (ErrorCode::Timeout, "操作执行超时", "operation-timeout")
        } else if scope.cancelled.flag.load(Ordering::Acquire)
            || scope
                .parents
                .iter()
                .any(|signal| signal.flag.load(Ordering::Acquire))
        {
            (ErrorCode::Cancelled, "操作已取消", "operation-cancelled")
        } else {
            return Ok(());
        };
        Err(ApiError {
            status: Some(504),
            message: format!("{reason}。如涉及写入，请先核对处理回执或当前数据，避免重复提交。"),
            code: Some(code),
            diagnostic: Some(diagnostic),
            ..Default::default()
        })
    })
}

/// Run only bounded post-commit bookkeeping here, never the cancellable work.
pub(crate) fn finish_committed<T>(
    completed: &str,
    operation: impl FnOnce() -> Result<T, ApiError>,
) -> Result<T, ApiError> {
    OperationScope::detached(Duration::from_secs(30))
        .run(operation)
        .map_err(|cause| crate::engine::error::after_commit(cause, completed))
}

pub fn cancellation_flag() -> Arc<AtomicBool> {
    CURRENT.with(|current| {
        current
            .borrow()
            .as_ref()
            .map(OperationScope::cancellation_flag)
            .unwrap_or_else(|| Arc::new(AtomicBool::new(false)))
    })
}
pub(crate) fn deadline() -> Option<Instant> {
    CURRENT.with(|current| current.borrow().as_ref().map(|scope| scope.deadline))
}
/// Actual transport peer supplied by the HTTP host, never a forwarded header.
pub fn source() -> Option<std::net::IpAddr> {
    CURRENT.with(|current| current.borrow().as_ref().and_then(|scope| scope.source))
}

#[cfg(test)]
#[path = "tests/operation.rs"]
mod tests;
