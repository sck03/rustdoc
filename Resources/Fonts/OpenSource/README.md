# ExportDocManager report font policy

Formal PDF and print output uses the open-source Noto CJK fonts declared in
`font-manifest.json`. Run `node scripts/provision-report-fonts.mjs` before a
desktop or browser-server release build. The provisioner downloads the pinned
upstream files into this program-root directory and verifies every SHA-256.

The `.otf` files are deliberately not committed to Git. They are release
dependencies staged beside the program under `Resources/Fonts/OpenSource`;
they are never installed into Windows, macOS or Linux system font folders.

The report palette consists of three files, representing two font families:

| File | Use |
| --- | --- |
| `NotoSansCJKsc-Regular.otf` | Sans body text and tables, weight 400 |
| `NotoSansCJKsc-Bold.otf` | Bold headings, table headers and emphasized amounts, weight 700 |
| `NotoSerifCJKsc-Regular.otf` | Serif body text in customs, payment and expense forms, weight 400 |

The manifest also provisions `NotoSansCJKsc-Medium.otf` (weight
500) as a build input. React registers real Sans 400/500/700 faces and Serif
400 on demand. The provisioner converts all four pinned OTF files to WOFF2
using locked `wawoff2@2.0.1`; each generated file has a manifest SHA-256 and
its decompressed font tables are checked by `scripts/test_web_fonts.mjs`.
The browser uses WOFF2; Rust PDF output retains OTF. No glyphs are removed.
The four web resources total 51,958,224 bytes versus 74,506,324 OTF bytes
(30.26% less); this is not a measurement of the complete application package.

Since 2026-12-31, each Sans weight also has a committed `ExportDocUISans-*.woff2`
subset covering the reviewed UI character snapshot in `ui-font-ranges.json`.
The three subsets total 962,528 bytes; the three complete Sans files total
35,246,304 bytes. Disjoint `unicode-range` descriptors load the complete file
only for characters outside that snapshot. All original characters remain
available offline, and PDF output continues to use the unchanged OTF files.
This reduces cold UI font transfer, rather than the complete package size.

Ordinary `--web` provisioning verifies the committed subset hashes and requires
no Python. For an intentional resource update, use Python with fontTools 4.63.0
and Brotli 1.2.0 already installed, then run
`python scripts/regenerate-ui-fonts.py --refresh-characters`. Without that flag,
the same script regenerates from the frozen character snapshot. Review the
binary hashes and range changes, then run `node scripts/test_web_fonts.mjs`.
Derived fonts use the internal name `ExportDoc UI Sans`; original copyright and
OFL records are retained. The browser's public family and layout metrics remain
the same, including iframe and report canvas font sharing.

Default templates and new V3 drafts use these families. Bold text in default
serif forms uses Sans Bold; there is no bundled Serif Bold face. Reference PDFs
may use other fonts, but migration preserves their layout using this palette.
Report output must not depend on system-font fallbacks. No unlisted font binary
may be copied into a package. `scripts/verify-font-license-policy.mjs` and package
payload checks verify the approved binaries and hashes.

Noto CJK is distributed under the SIL Open Font License 1.1. The complete
license is included as `OFL-Noto-CJK.txt`. It permits commercial use, bundling
with software and embedding in generated PDFs; retain the license notice.
