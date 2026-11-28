//! Explicit inventory and deletion of local portable copies, separate from point retention.
use super::model::*;
pub(super) fn schemas() -> Vec<(&'static str, Schema)> {
    vec![
        (
            "ApiPortableRecoveryExport",
            o(vec![
                ("id", s()),
                ("revision", s()),
                ("fileName", s()),
                ("createdAt", s().format("date-time")),
                ("sizeBytes", i().format("int64")),
            ])
            .required(vec!["id", "revision", "fileName", "createdAt", "sizeBytes"])
            .additional(Additional::Allowed(false)),
        ),
        (
            "ApiPortableRecoveryExportList",
            o(vec![
                ("items", a(r("ApiPortableRecoveryExport"))),
                ("page", i()),
                ("pageSize", i()),
                ("totalCount", i()),
                ("totalBytes", i().format("int64")),
            ])
            .required(vec![
                "items",
                "page",
                "pageSize",
                "totalCount",
                "totalBytes",
            ])
            .additional(Additional::Allowed(false)),
        ),
        (
            "ApiPortableRecoveryCleanup",
            o(vec![(
                "entries",
                a(o(vec![
                    ("id", s().min_length(1).max_length(100)),
                    ("revision", s().pattern("^[a-f0-9]{64}$")),
                ])
                .required(vec!["id", "revision"])
                .additional(Additional::Allowed(false)))
                .min_items(1)
                .max_items(100),
            )])
            .required(vec!["entries"])
            .additional(Additional::Allowed(false)),
        ),
        (
            "ApiPortableRecoveryCleanupResult",
            o(vec![("count", i()), ("bytes", i().format("int64"))])
                .required(vec!["count", "bytes"])
                .additional(Additional::Allowed(false)),
        ),
    ]
}
pub(super) fn endpoints() -> Vec<Endpoint> {
    let policy = || {
        super::policies::rule(
            (true, true, false),
            super::policies::access(
                "All",
                &[
                    ("system.backup", &["manage"], true),
                    ("system.disaster-recovery", &["manage"], true),
                ],
            ),
        )
    };
    vec![
        route(
            "get",
            "/api/disaster-recovery/portable-exports",
            "ListPortableRecoveryExports",
            super::responses::json(
                r("ApiPortableRecoveryExportList"),
                &[],
                &["400", "401", "403", "429", "503"],
            ),
            policy(),
            Some(vec![
                p(
                    "page",
                    "query",
                    None,
                    i().minimum(num("1")).maximum(num("1000000")),
                ),
                p(
                    "pageSize",
                    "query",
                    None,
                    i().minimum(num("1")).maximum(num("100")),
                ),
            ]),
            None,
        ),
        route(
            "post",
            "/api/disaster-recovery/portable-exports/cleanup",
            "CleanupPortableRecoveryExports",
            super::responses::json(
                r("ApiPortableRecoveryCleanupResult"),
                &[],
                &["400", "401", "403", "409", "429", "503"],
            ),
            policy(),
            None,
            Some(r("ApiPortableRecoveryCleanup")),
        ),
    ]
}
