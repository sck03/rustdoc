# Reviewed source dependencies

## krilla-svg (0.8.1 + upstream f0c59ec0)

- Source: https://codeload.github.com/LaurenzV/krilla/tar.gz/f0c59ec0c48d33629cb548abde0ac824d83aaa37 (SHA-256 `410f276556776c7eed55d53f76ab6df55f3c7d8b29ecb6966bcddd4f9b67cf16`). MIT or Apache-2.0; both license texts retained.
- Keep only `crates/krilla-svg/src` and the licenses. The standalone manifest uses registry dependencies and stable Krilla 0.8.2 without its optional legacy shaper. Omit the upstream palette save/reset/restore calls: this core has no palette state. No PDF renderer fork or runtime download. Replace with a registry release once it supports the same HarfRust/usvg chain; recheck selectable text, paths, images, pagination, preview and PDF reopening.

## tauri-plugin-single-instance 2.5.5

- Source: https://crates.io/api/v1/crates/tauri-plugin-single-instance/2.5.5/download (SHA-256 `726b6da0dd5bd1344f84f4108a622c07d01923baacb5c803a605189672c5352f`). MIT or Apache-2.0; both license texts retained.
- Keep library, tests, manifest, README and licenses. Linux uses zbus 6.10.0 on Tauri's Tokio runtime with bounded registration, forwarding and name release. macOS is unchanged.
- Windows: [upstream #3890](https://github.com/tauri-apps/plugins-workspace/pull/3890), [windows.rs at 9d551919](https://raw.githubusercontent.com/tauri-apps/plugins-workspace/9d55191909bf4cc4f7ccd255feb3c4c055981c9e/plugins/single-instance/src/platform_impl/windows.rs) (SHA-256 `161f0b024e189e988d6c6587eb279c050ec81671b816dfedadb2dd24dbdc1458`, same license). Use the upstream message-only receiver for both creation and lookup; it must not appear as a top-level application window. The digest refers to the upstream bytes, before checkout line-ending conversion.
- Tests run from the application workspace with its lockfile. Replace the patch when a stable Tauri 2 plugin supports the maintained zbus chain and the Windows message-only receiver, and passes window lifetime and multi-process forwarding/release tests including Linux `dbus-run-session`.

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
