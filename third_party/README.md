# Reviewed source dependencies

## calamine 0.38.0

- Source: https://crates.io/api/v1/crates/calamine/0.38.0/download
- Upstream: https://github.com/tafia/calamine
- Published archive SHA-256: `f431b67cba6122a1f7d26b7adafc71bbdf07026095fe811f5efc025d8748e1d8`
- License: MIT; original text in `calamine-0.38.0/LICENSE-MIT.md`.
- Local changes: widen BIFF8 `PtgRef` and `PtgRef3d` row indices to `u32` before converting to one-based row numbers. Row 65536 must neither panic in Debug nor wrap to zero in Release. Workbook readers also check sparse/dense allocation sizes before constructing ranges, cap each allocation at 64 MiB and retained BIFF ranges at 128 MiB, bound declared shared-string/formula indices, and avoid allocating a sparse cell vector from an unchecked BIFF dimension. Allocation failures return the reader's existing I/O error instead of aborting the application. The public in-memory `Range::from_sparse` API remains available for caller-owned data. ZIP 9 support is upstream, so the previous ZIP API patch is removed.
- Retain only upstream library source, Cargo manifest, README, included changelog and license. Omitted examples, benchmarks and their development dependencies are removed from the vendored manifest; production dependencies and features are unchanged.
- Both the application workspace and the standalone Excel analyzer pin 0.38.0 and patch crates.io to this same source. Remove the patch when a reviewed stable upstream release includes equivalent row-index and allocation protections.
- Regression: the anonymous `crates/export-doc-excel/tests/fixtures/last-row-formulas.xls` workbook exercises local and cross-sheet references to row 65536, cached zero values on an auxiliary sheet, and three product rows. No customer workbook is committed.
- `crates/export-doc-excel/src/limits_tests.rs` additionally covers a tiny OOXML file with extreme sparse coordinates, forged allocation metadata, cancellation inside a ZIP entry and numeric shipment dates under both workbook epochs. Normal BIFF8 tail and 50,000-row export regressions remain in the same suite.

- 2026-11-29: rebased the same six-file protection patch onto upstream 0.38.0. Upstream still uses unchecked sparse range construction; the application allocation policy remains necessary.
