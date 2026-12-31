# Reviewed source dependencies

## PDFium 162.0.8244 binary redistribution notices

- Native libraries remain sourced from the three SHA-512-pinned NuGet packages in `eng/native-runtime-packages.json`. `pdfium-162.0.8244/` contains only upstream license texts and provenance; no binary or second implementation is vendored.
- The five supported native libraries are identical to their corresponding `chromium/8244` GitHub release libraries. `provenance.json` records each release archive's official SHA-256, native library SHA-256, the pinned source commit, and hashes of all 21 notice files.
- NuGet declares Apache-2.0. The binary distribution also carries the MIT packaging license, the PDFium BSD-3-Clause and Apache-2.0 texts, and third-party terms. `generate-dependency-governance.mjs` records the NuGet declaration separately from concluded redistribution obligations and includes the full notice set once in `THIRD_PARTY_NOTICES.md` and the SPDX extracted license reference.
- Upstream license text is retained as UTF-8 with LF line endings; the FreeType copyright symbol is transcoded from Windows-1252 without changing the text. Windows and Linux terms agree; macOS differs only in PDFium comment prefixes and a libjpeg relative-link filename. The full Rust standard library copyright collection is retained as supplied; it also lists build dependencies and does not prove that each listed component is linked into PDFium.

## krilla-svg (0.8.1 + upstream f0c59ec0)

- Source: https://codeload.github.com/LaurenzV/krilla/tar.gz/f0c59ec0c48d33629cb548abde0ac824d83aaa37 (SHA-256 `410f276556776c7eed55d53f76ab6df55f3c7d8b29ecb6966bcddd4f9b67cf16`). MIT or Apache-2.0; both license texts retained.
- Keep only `crates/krilla-svg/src` and the licenses. The standalone manifest uses registry dependencies and stable Krilla 0.8.2 without its optional legacy shaper. Omit the upstream palette save/reset/restore calls: this core has no palette state. No PDF renderer fork or runtime download. Replace with a registry release once it supports the same HarfRust/usvg chain; recheck selectable text, paths, images, pagination, preview and PDF reopening.

## tauri-plugin-single-instance 2.5.5

- Source: https://crates.io/api/v1/crates/tauri-plugin-single-instance/2.5.5/download (SHA-256 `726b6da0dd5bd1344f84f4108a622c07d01923baacb5c803a605189672c5352f`). MIT or Apache-2.0; both license texts retained.
- Keep library, tests, manifest, README and licenses. Linux uses zbus 6.11.1 on Tauri's Tokio runtime with bounded registration, forwarding and name release. macOS is unchanged.
- Windows: [upstream #3890](https://github.com/tauri-apps/plugins-workspace/pull/3890), [windows.rs at 9d551919](https://raw.githubusercontent.com/tauri-apps/plugins-workspace/9d55191909bf4cc4f7ccd255feb3c4c055981c9e/plugins/single-instance/src/platform_impl/windows.rs) (SHA-256 `161f0b024e189e988d6c6587eb279c050ec81671b816dfedadb2dd24dbdc1458`, same license). Use the upstream message-only receiver for both creation and lookup; it must not appear as a top-level application window. The digest refers to the upstream bytes, before checkout line-ending conversion.
- Tests run from the application workspace with its lockfile. Replace the patch when a stable Tauri 2 plugin supports the maintained zbus chain and the Windows message-only receiver, and passes window lifetime and multi-process forwarding/release tests including Linux `dbus-run-session`.

## calamine 0.41.0

- Source: https://crates.io/api/v1/crates/calamine/0.41.0/download
- Upstream: https://github.com/tafia/calamine
- Published archive SHA-256: `a863fe11fe52c6219fa87ebd17ed30b212fd8a2d5275ab20762595417a94bfc6`
- License: MIT; original text in `calamine-0.41.0/LICENSE-MIT.md`.
- Local changes: workbook readers check sparse/dense allocation sizes before constructing ranges, cap each allocation at 64 MiB and retained BIFF ranges at 128 MiB, bound declared shared-string counts and actual formula-table entries, and avoid allocating a sparse cell vector from an unchecked BIFF dimension. Allocation failures return the reader's existing I/O error instead of aborting the application. The public in-memory `Range::from_sparse` API retains upstream's cell limit and return type for caller-owned data. Upstream now widens BIFF8 row references before one-based conversion and stores shared formulas in a map; the former row-index and sparse formula-index patches are removed. Large shared-formula IDs no longer require index-sized allocation.
- Retain only upstream library source, Cargo manifest, README, included changelog and license. Omitted examples, benchmarks and their development dependencies are removed from the vendored manifest; production dependencies and features are unchanged.
- Both the application workspace and the standalone Excel analyzer pin 0.41.0 and patch crates.io to this same source. Remove the patch when a reviewed stable upstream release includes equivalent recoverable allocation protections.
- Regression: the anonymous `crates/export-doc-excel/tests/fixtures/last-row-formulas.xls` workbook exercises local and cross-sheet references to row 65536, cached zero values on an auxiliary sheet, and three product rows. No customer workbook is committed.
- `crates/export-doc-excel/src/limits_tests.rs` additionally covers a tiny OOXML file with extreme sparse coordinates, forged allocation metadata, large sparse shared-formula IDs, CDATA values/formulas, cancellation inside a ZIP entry and numeric shipment dates under both workbook epochs. Normal BIFF8 tail and 50,000-row export regressions remain in the same suite.

- 2026-12-30: rebased onto upstream 0.41.0, preserving the allocation policy across the new XLS/XLSB shared-formula readers. Upstream's 100-million-cell limit does not replace the byte limits or recoverable allocation failures. The release also fixes CDATA handling and ZIP timestamp differences for normal workbooks.
