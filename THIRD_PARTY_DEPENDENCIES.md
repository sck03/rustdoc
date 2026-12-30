# ExportDocManager third-party dependency inventory

Generated from committed npm/Cargo lock files, Cargo metadata and signed native-resource archive manifests. Managed .NET projects are retired; verify-dependency-policy.mjs enforces the Rust-only source and delivery boundary. The exact application build version is recorded in the accompanying machine-readable SBOM files.

Runtime image boundary: PostgreSQL client tools and their native library closure ship in web/server packages under Tools/PostgreSQL with license texts. The database server remains a separate OS/container input. Rust containers do not include .NET or a browser rendering service.
The rust-workspace scope covers the complete locked desktop/server/build/test graph across supported platforms. It is not a desktop runtime inventory; the desktop feature closure is checked separately by verify-native-desktop.mjs.

## npm (244)

| Package | Version | Redistribution license | Used by |
|---|---:|---|---|
| @dimforge/rapier3d-compat | 0.21.0 | Apache-2.0 | web |
| @esbuild/aix-ppc64 | 0.28.2 | MIT | web |
| @esbuild/android-arm | 0.28.2 | MIT | web |
| @esbuild/android-arm64 | 0.28.2 | MIT | web |
| @esbuild/android-x64 | 0.28.2 | MIT | web |
| @esbuild/darwin-arm64 | 0.28.2 | MIT | web |
| @esbuild/darwin-x64 | 0.28.2 | MIT | web |
| @esbuild/freebsd-arm64 | 0.28.2 | MIT | web |
| @esbuild/freebsd-x64 | 0.28.2 | MIT | web |
| @esbuild/linux-arm | 0.28.2 | MIT | web |
| @esbuild/linux-arm64 | 0.28.2 | MIT | web |
| @esbuild/linux-ia32 | 0.28.2 | MIT | web |
| @esbuild/linux-loong64 | 0.28.2 | MIT | web |
| @esbuild/linux-mips64el | 0.28.2 | MIT | web |
| @esbuild/linux-ppc64 | 0.28.2 | MIT | web |
| @esbuild/linux-riscv64 | 0.28.2 | MIT | web |
| @esbuild/linux-s390x | 0.28.2 | MIT | web |
| @esbuild/linux-x64 | 0.28.2 | MIT | web |
| @esbuild/netbsd-arm64 | 0.28.2 | MIT | web |
| @esbuild/netbsd-x64 | 0.28.2 | MIT | web |
| @esbuild/openbsd-arm64 | 0.28.2 | MIT | web |
| @esbuild/openbsd-x64 | 0.28.2 | MIT | web |
| @esbuild/openharmony-arm64 | 0.28.2 | MIT | web |
| @esbuild/sunos-x64 | 0.28.2 | MIT | web |
| @esbuild/win32-arm64 | 0.28.2 | MIT | web |
| @esbuild/win32-ia32 | 0.28.2 | MIT | web |
| @esbuild/win32-x64 | 0.28.2 | MIT | web |
| @full-ui/headless-calendar | 7.2.0 | MIT | web |
| @fullcalendar/core | 7.2.0 | MIT | web |
| @fullcalendar/react | 7.2.0 | MIT | web |
| @oxc-project/types | 0.164.0 | MIT | web |
| @remix-run/route-pattern | 0.22.1 | MIT | web |
| @rolldown/binding-android-arm-eabi | 1.6.0 | MIT | web |
| @rolldown/binding-android-arm64 | 1.6.0 | MIT | web |
| @rolldown/binding-darwin-arm64 | 1.6.0 | MIT | web |
| @rolldown/binding-darwin-x64 | 1.6.0 | MIT | web |
| @rolldown/binding-freebsd-x64 | 1.6.0 | MIT | web |
| @rolldown/binding-linux-arm-gnueabihf | 1.6.0 | MIT | web |
| @rolldown/binding-linux-arm64-gnu | 1.6.0 | MIT | web |
| @rolldown/binding-linux-arm64-musl | 1.6.0 | MIT | web |
| @rolldown/binding-linux-ppc64-gnu | 1.6.0 | MIT | web |
| @rolldown/binding-linux-s390x-gnu | 1.6.0 | MIT | web |
| @rolldown/binding-linux-x64-gnu | 1.6.0 | MIT | web |
| @rolldown/binding-linux-x64-musl | 1.6.0 | MIT | web |
| @rolldown/binding-openharmony-arm64 | 1.6.0 | MIT | web |
| @rolldown/binding-wasm32-wasi | 1.6.0 | MIT | web |
| @rolldown/binding-win32-arm64-msvc | 1.6.0 | MIT | web |
| @rolldown/binding-win32-x64-msvc | 1.6.0 | MIT | web |
| @rolldown/pluginutils | 1.1.2 | MIT | web |
| @tanstack/query-core | 5.109.0 | MIT | web |
| @tanstack/react-query | 5.109.0 | MIT | web |
| @tauri-apps/api | 2.13.0 | Apache-2.0 OR MIT | web |
| @tauri-apps/cli | 2.13.1 | Apache-2.0 OR MIT | tauri-build |
| @tauri-apps/cli-darwin-arm64 | 2.13.1 | Apache-2.0 OR MIT | tauri-build |
| @tauri-apps/cli-darwin-x64 | 2.13.1 | Apache-2.0 OR MIT | tauri-build |
| @tauri-apps/cli-linux-arm-gnueabihf | 2.13.1 | Apache-2.0 OR MIT | tauri-build |
| @tauri-apps/cli-linux-arm64-gnu | 2.13.1 | Apache-2.0 OR MIT | tauri-build |
| @tauri-apps/cli-linux-arm64-musl | 2.13.1 | Apache-2.0 OR MIT | tauri-build |
| @tauri-apps/cli-linux-riscv64-gnu | 2.13.1 | Apache-2.0 OR MIT | tauri-build |
| @tauri-apps/cli-linux-x64-gnu | 2.13.1 | Apache-2.0 OR MIT | tauri-build |
| @tauri-apps/cli-linux-x64-musl | 2.13.1 | Apache-2.0 OR MIT | tauri-build |
| @tauri-apps/cli-win32-arm64-msvc | 2.13.1 | Apache-2.0 OR MIT | tauri-build |
| @tauri-apps/cli-win32-ia32-msvc | 2.13.1 | Apache-2.0 OR MIT | tauri-build |
| @tauri-apps/cli-win32-x64-msvc | 2.13.1 | Apache-2.0 OR MIT | tauri-build |
| @tweenjs/tween.js | 23.1.3 | MIT | web |
| @types/debug | 4.1.13 | MIT | web |
| @types/estree | 1.0.11 | MIT | web |
| @types/estree-jsx | 1.0.5 | MIT | web |
| @types/hast | 3.0.5 | MIT | web |
| @types/mdast | 4.0.4 | MIT | web |
| @types/ms | 2.1.0 | MIT | web |
| @types/node | 26.6.12 | MIT | web |
| @types/pngjs | 6.0.5 | MIT | web |
| @types/react | 19.3.4 | MIT | web |
| @types/react-dom | 19.3.0 | MIT | web |
| @types/stats.js | 0.17.4 | MIT | web |
| @types/three | 0.188.0 | MIT | web |
| @types/unist | 2.0.11 | MIT | web |
| @types/unist | 3.0.3 | MIT | web |
| @types/webxr | 0.5.24 | MIT | web |
| @typescript/typescript-aix-ppc64 | 7.1.2 | Apache-2.0 | web |
| @typescript/typescript-android-arm64 | 7.1.2 | Apache-2.0 | web |
| @typescript/typescript-darwin-arm64 | 7.1.2 | Apache-2.0 | web |
| @typescript/typescript-darwin-x64 | 7.1.2 | Apache-2.0 | web |
| @typescript/typescript-freebsd-arm64 | 7.1.2 | Apache-2.0 | web |
| @typescript/typescript-freebsd-x64 | 7.1.2 | Apache-2.0 | web |
| @typescript/typescript-linux-arm | 7.1.2 | Apache-2.0 | web |
| @typescript/typescript-linux-arm64 | 7.1.2 | Apache-2.0 | web |
| @typescript/typescript-linux-loong64 | 7.1.2 | Apache-2.0 | web |
| @typescript/typescript-linux-mips64el | 7.1.2 | Apache-2.0 | web |
| @typescript/typescript-linux-ppc64 | 7.1.2 | Apache-2.0 | web |
| @typescript/typescript-linux-riscv64 | 7.1.2 | Apache-2.0 | web |
| @typescript/typescript-linux-s390x | 7.1.2 | Apache-2.0 | web |
| @typescript/typescript-linux-x64 | 7.1.2 | Apache-2.0 | web |
| @typescript/typescript-netbsd-arm64 | 7.1.2 | Apache-2.0 | web |
| @typescript/typescript-netbsd-x64 | 7.1.2 | Apache-2.0 | web |
| @typescript/typescript-openbsd-arm64 | 7.1.2 | Apache-2.0 | web |
| @typescript/typescript-openbsd-x64 | 7.1.2 | Apache-2.0 | web |
| @typescript/typescript-sunos-x64 | 7.1.2 | Apache-2.0 | web |
| @typescript/typescript-win32-arm64 | 7.1.2 | Apache-2.0 | web |
| @typescript/typescript-win32-x64 | 7.1.2 | Apache-2.0 | web |
| @ungap/structured-clone | 1.4.1 | ISC | web |
| @vitejs/plugin-react | 6.4.0 | MIT | web |
| argparse | 2.0.1 | Python-2.0 | web |
| axe-core | 4.14.1 | MPL-2.0 | web |
| bail | 2.0.2 | MIT | web |
| ccount | 2.0.1 | MIT | web |
| character-entities | 2.0.2 | MIT | web |
| character-entities-html4 | 2.1.0 | MIT | web |
| character-entities-legacy | 3.0.0 | MIT | web |
| character-reference-invalid | 2.0.1 | MIT | web |
| comma-separated-tokens | 2.0.3 | MIT | web |
| cookie-es | 3.1.1 | MIT | web |
| csstype | 3.2.4 | MIT | web |
| debug | 4.4.3 | MIT | web |
| decode-named-character-reference | 1.3.0 | MIT | web |
| dequal | 2.0.3 | MIT | web |
| detect-libc | 2.1.2 | Apache-2.0 | web |
| devlop | 1.1.0 | MIT | web |
| esbuild | 0.28.2 | MIT | web |
| escape-string-regexp | 5.0.0 | MIT | web |
| estree-util-is-identifier-name | 3.0.0 | MIT | web |
| extend | 3.0.2 | MIT | web |
| fdir | 6.5.0 | MIT | web |
| fflate | 0.8.4 | MIT | web |
| fsevents | 2.3.3 | MIT | web |
| hast-util-to-jsx-runtime | 2.3.7 | MIT | web |
| hast-util-whitespace | 3.0.0 | MIT | web |
| html-url-attributes | 3.0.1 | MIT | web |
| inline-style-parser | 0.2.11 | MIT | web |
| is-alphabetical | 2.0.1 | MIT | web |
| is-alphanumerical | 2.0.1 | MIT | web |
| is-decimal | 2.0.1 | MIT | web |
| is-hexadecimal | 2.0.1 | MIT | web |
| is-plain-obj | 4.1.0 | MIT | web |
| lightningcss | 1.33.0 | MPL-2.0 | web |
| lightningcss-android-arm64 | 1.33.0 | MPL-2.0 | web |
| lightningcss-darwin-arm64 | 1.33.0 | MPL-2.0 | web |
| lightningcss-darwin-x64 | 1.33.0 | MPL-2.0 | web |
| lightningcss-freebsd-x64 | 1.33.0 | MPL-2.0 | web |
| lightningcss-linux-arm-gnueabihf | 1.33.0 | MPL-2.0 | web |
| lightningcss-linux-arm64-gnu | 1.33.0 | MPL-2.0 | web |
| lightningcss-linux-arm64-musl | 1.33.0 | MPL-2.0 | web |
| lightningcss-linux-x64-gnu | 1.33.0 | MPL-2.0 | web |
| lightningcss-linux-x64-musl | 1.33.0 | MPL-2.0 | web |
| lightningcss-win32-arm64-msvc | 1.33.0 | MPL-2.0 | web |
| lightningcss-win32-x64-msvc | 1.33.0 | MPL-2.0 | web |
| longest-streak | 3.1.0 | MIT | web |
| lucide-react | 1.97.0 | ISC | web |
| markdown-table | 3.1.0 | MIT | web |
| mdast-util-find-and-replace | 3.0.5 | MIT | web |
| mdast-util-from-markdown | 2.1.0 | MIT | web |
| mdast-util-gfm | 3.1.0 | MIT | web |
| mdast-util-gfm-autolink-literal | 2.1.2 | MIT | web |
| mdast-util-gfm-footnote | 2.1.0 | MIT | web |
| mdast-util-gfm-strikethrough | 2.0.1 | MIT | web |
| mdast-util-gfm-table | 2.0.1 | MIT | web |
| mdast-util-gfm-task-list-item | 2.0.1 | MIT | web |
| mdast-util-mdx-expression | 2.0.1 | MIT | web |
| mdast-util-mdx-jsx | 3.2.2 | MIT | web |
| mdast-util-mdxjs-esm | 2.0.1 | MIT | web |
| mdast-util-phrasing | 4.1.0 | MIT | web |
| mdast-util-to-hast | 13.2.2 | MIT | web |
| mdast-util-to-markdown | 2.2.6 | MIT | web |
| mdast-util-to-string | 4.0.0 | MIT | web |
| meshoptimizer | 1.1.1 | MIT | web |
| micromark | 4.0.3 | MIT | web |
| micromark-core-commonmark | 2.0.4 | MIT | web |
| micromark-extension-gfm | 3.0.0 | MIT | web |
| micromark-extension-gfm-autolink-literal | 2.1.0 | MIT | web |
| micromark-extension-gfm-footnote | 2.1.0 | MIT | web |
| micromark-extension-gfm-strikethrough | 2.1.0 | MIT | web |
| micromark-extension-gfm-table | 2.1.2 | MIT | web |
| micromark-extension-gfm-tagfilter | 2.0.0 | MIT | web |
| micromark-extension-gfm-task-list-item | 2.1.0 | MIT | web |
| micromark-factory-destination | 2.0.1 | MIT | web |
| micromark-factory-label | 2.0.1 | MIT | web |
| micromark-factory-space | 2.1.0 | MIT | web |
| micromark-factory-title | 2.0.1 | MIT | web |
| micromark-factory-whitespace | 2.0.1 | MIT | web |
| micromark-util-character | 2.1.1 | MIT | web |
| micromark-util-chunked | 2.0.1 | MIT | web |
| micromark-util-classify-character | 2.0.1 | MIT | web |
| micromark-util-combine-extensions | 2.0.1 | MIT | web |
| micromark-util-decode-numeric-character-reference | 2.0.2 | MIT | web |
| micromark-util-decode-string | 2.0.1 | MIT | web |
| micromark-util-edit-map | 1.0.0 | MIT | web |
| micromark-util-encode | 2.0.1 | MIT | web |
| micromark-util-html-tag-name | 2.0.1 | MIT | web |
| micromark-util-normalize-identifier | 2.0.1 | MIT | web |
| micromark-util-resolve-all | 2.0.1 | MIT | web |
| micromark-util-sanitize-uri | 2.0.1 | MIT | web |
| micromark-util-subtokenize | 2.1.0 | MIT | web |
| micromark-util-symbol | 2.0.1 | MIT | web |
| micromark-util-types | 2.0.3 | MIT | web |
| ms | 2.1.3 | MIT | web |
| nanoid | 3.3.20 | MIT | web |
| napi-windows-process-start-time | 0.1.0 | MIT | web |
| parse-entities | 4.0.2 | MIT | web |
| picocolors | 1.1.1 | ISC | web |
| picomatch | 4.0.7 | MIT | web |
| pixelmatch | 8.0.0 | ISC | web |
| playwright | 1.66.1 | Apache-2.0 | web |
| playwright-core | 1.66.1 | Apache-2.0 | web |
| pngjs | 7.0.0 | MIT | web |
| postcss | 8.5.35 | MIT | web |
| property-information | 7.2.0 | MIT | web |
| react | 19.3.1 | MIT | web |
| react-dom | 19.3.1 | MIT | web |
| react-markdown | 10.1.0 | MIT | web |
| react-router | 8.5.5 | MIT | web |
| remark-gfm | 4.0.1 | MIT | web |
| remark-parse | 11.0.0 | MIT | web |
| remark-rehype | 11.1.2 | MIT | web |
| remark-stringify | 11.0.0 | MIT | web |
| rolldown | 1.6.0 | MIT | web |
| scheduler | 0.28.0 | MIT | web |
| source-map-js | 1.3.0 | BSD-3-Clause | web |
| space-separated-tokens | 2.0.2 | MIT | web |
| spdx-exceptions | 2.5.0 | CC-BY-3.0 | web |
| spdx-expression-parse | 5.0.0 | MIT | web |
| spdx-license-ids | 3.0.24 | CC0-1.0 | web |
| stringify-entities | 4.0.5 | MIT | web |
| style-to-object | 2.0.4 | MIT | web |
| temporal-polyfill | 1.0.9 | MIT | web |
| temporal-spec | 1.0.1 | Apache-2.0 | web |
| temporal-utils | 1.0.5 | MIT | web |
| three | 0.188.0 | MIT | web |
| tinyglobby | 0.2.17 | MIT | web |
| trim-lines | 3.0.1 | MIT | web |
| trough | 2.2.0 | MIT | web |
| typescript | 7.1.2 | Apache-2.0 | web |
| undici-types | 8.9.0 | MIT | web |
| unified | 11.0.5 | MIT | web |
| unist-util-is | 6.0.1 | MIT | web |
| unist-util-position | 5.0.0 | MIT | web |
| unist-util-stringify-position | 4.0.0 | MIT | web |
| unist-util-visit | 5.2.0 | MIT | web |
| unist-util-visit-parents | 6.1.0 | MIT | web |
| vfile | 6.0.3 | MIT | web |
| vfile-message | 4.0.4 | MIT | web |
| vite | 8.4.6 | MIT | web |
| wawoff2 | 2.0.1 | MIT | web |
| zwitch | 2.0.4 | MIT | web |

## cargo (662)

| Package | Version | Redistribution license | Used by |
|---|---:|---|---|
| adler2 | 2.0.1 | 0BSD OR MIT OR Apache-2.0 | ocr, rust-workspace |
| adler32furious | 0.1.2 | MIT OR Apache-2.0 | ocr, rust-workspace |
| aead | 0.6.1 | MIT OR Apache-2.0 | rust-workspace |
| aes | 0.9.4 | MIT OR Apache-2.0 | rust-workspace |
| aes-gcm | 0.11.1 | Apache-2.0 OR MIT | rust-workspace |
| aho-corasick | 1.1.5 | Unlicense OR MIT | rust-workspace |
| alloc-no-stdlib | 3.0.0 | BSD-3-Clause | rust-workspace |
| alloc-stdlib | 0.3.0 | BSD-3-Clause | rust-workspace |
| android_system_properties | 0.1.7 | MIT OR Apache-2.0 | rust-workspace |
| anyhow | 1.0.105 | MIT OR Apache-2.0 | ocr, rust-workspace |
| arrayref | 0.3.9 | BSD-2-Clause | rust-workspace |
| arrayvec | 0.7.9 | MIT OR Apache-2.0 | rust-workspace |
| async-channel | 2.5.0 | Apache-2.0 OR MIT | rust-workspace |
| async-trait | 0.1.95 | MIT OR Apache-2.0 | rust-workspace |
| atk | 0.19.0 | MIT | rust-workspace |
| atk-sys | 0.19.0 | MIT | rust-workspace |
| atoi_simd | 0.18.1 | MIT OR Apache-2.0 | excel-analyzer, rust-workspace |
| atomic-waker | 1.1.2 | Apache-2.0 OR MIT | rust-workspace |
| autocfg | 1.5.2 | Apache-2.0 OR MIT | ocr, rust-workspace |
| aws-credential-types | 1.4.0 | Apache-2.0 | rust-workspace |
| aws-sigv4 | 1.8.0 | Apache-2.0 | rust-workspace |
| aws-smithy-async | 1.3.1 | Apache-2.0 | rust-workspace |
| aws-smithy-http | 0.64.4 | Apache-2.0 | rust-workspace |
| aws-smithy-runtime-api | 1.23.1 | Apache-2.0 | rust-workspace |
| aws-smithy-runtime-api-macros | 1.2.0 | Apache-2.0 | rust-workspace |
| aws-smithy-types | 1.10.1 | Apache-2.0 | rust-workspace |
| axum | 0.8.9 | MIT | rust-workspace |
| axum-core | 0.5.6 | MIT | rust-workspace |
| base64 | 0.21.7 | MIT OR Apache-2.0 | rust-workspace |
| base64 | 0.22.1 | MIT OR Apache-2.0 | rust-workspace |
| base64 | 0.23.1 | MIT OR Apache-2.0 | rust-workspace |
| base64-simd | 0.8.0 | MIT | rust-workspace |
| base64ct | 1.8.3 | Apache-2.0 OR MIT | rust-workspace |
| bit-set | 0.11.1 | Apache-2.0 OR MIT | rust-workspace |
| bit-vec | 0.10.2 | Apache-2.0 OR MIT | rust-workspace |
| bitflags | 2.13.3 | MIT OR Apache-2.0 | excel-analyzer, ocr, rust-workspace |
| block-buffer | 0.12.3 | MIT OR Apache-2.0 | rust-workspace |
| block2 | 0.6.2 | MIT | rust-workspace |
| borsh | 1.9.0 | MIT OR Apache-2.0 | rust-workspace |
| borsh-derive | 1.9.0 | Apache-2.0 | rust-workspace |
| brotli | 9.1.6 | BSD-3-Clause AND MIT | rust-workspace |
| brotli-decompressor | 6.4.2 | BSD-3-Clause OR MIT | rust-workspace |
| bumpalo | 3.20.4 | MIT OR Apache-2.0 | excel-analyzer, rust-workspace |
| bytemuck | 1.25.2 | Zlib OR Apache-2.0 OR MIT | ocr, rust-workspace |
| bytemuck_derive | 1.12.1 | Zlib OR Apache-2.0 OR MIT | rust-workspace |
| byteorder | 1.5.1 | Unlicense OR MIT | excel-analyzer, rust-workspace |
| byteorder-lite | 0.1.0 | Unlicense OR MIT | ocr, rust-workspace |
| bytes | 1.12.2 | MIT | rust-workspace |
| bytes-utils | 0.1.4 | Apache-2.0 OR MIT | rust-workspace |
| cairo-rs | 0.22.11 | MIT | rust-workspace |
| cairo-sys-rs | 0.22.9 | MIT | rust-workspace |
| calamine | 0.41.0 | MIT | excel-analyzer, rust-workspace |
| camino | 1.2.6 | MIT OR Apache-2.0 | rust-workspace |
| cargo_metadata | 0.23.1 | MIT | rust-workspace |
| cargo_toml | 1.0.1 | Apache-2.0 OR MIT | rust-workspace |
| cargo-platform | 0.3.5 | MIT OR Apache-2.0 | rust-workspace |
| cc | 1.16.0 | MIT OR Apache-2.0 | rust-workspace |
| cesu8 | 1.1.0 | Apache-2.0 OR MIT | rust-workspace |
| cfb | 0.14.0 | MIT | rust-workspace |
| cfb | 0.17.0 | MIT | excel-analyzer, rust-workspace |
| cfg_aliases | 0.2.2 | MIT | excel-analyzer, rust-workspace |
| cfg-expr | 0.20.11 | MIT OR Apache-2.0 | rust-workspace |
| cfg-if | 1.0.5 | MIT OR Apache-2.0 | excel-analyzer, ocr, rust-workspace |
| chacha20 | 0.10.2 | MIT OR Apache-2.0 | rust-workspace |
| cipher | 0.5.3 | MIT OR Apache-2.0 | rust-workspace |
| cmov | 0.5.4 | Apache-2.0 OR MIT | rust-workspace |
| codepage | 0.1.3 | Apache-2.0 OR MIT | excel-analyzer, rust-workspace |
| color_quant | 1.1.0 | MIT | rust-workspace |
| combine | 4.6.10 | MIT | rust-workspace |
| concurrent-queue | 2.5.0 | Apache-2.0 OR MIT | rust-workspace |
| console_error_panic_hook | 0.1.7 | Apache-2.0 OR MIT | rust-workspace |
| console_log | 1.1.0 | MIT OR Apache-2.0 | rust-workspace |
| const-oid | 0.10.3 | Apache-2.0 OR MIT | rust-workspace |
| constant_time_eq | 0.6.2 | CC0-1.0 OR MIT-0 OR Apache-2.0 | excel-analyzer, rust-workspace |
| cookie | 0.18.4 | MIT OR Apache-2.0 | rust-workspace |
| cookie_store | 0.22.1 | MIT OR Apache-2.0 | rust-workspace |
| core_detect | 1.0.0 | MIT OR Apache-2.0 | excel-analyzer, rust-workspace |
| core-foundation | 0.10.1 | MIT OR Apache-2.0 | rust-workspace |
| core-foundation-sys | 0.8.7 | MIT OR Apache-2.0 | rust-workspace |
| core-graphics | 0.25.0 | MIT OR Apache-2.0 | rust-workspace |
| core-graphics-types | 0.2.0 | MIT OR Apache-2.0 | rust-workspace |
| cpubits | 0.1.1 | MIT OR Apache-2.0 | rust-workspace |
| cpufeatures | 0.3.2 | MIT OR Apache-2.0 | rust-workspace |
| crc32fast | 1.5.6 | MIT OR Apache-2.0 | excel-analyzer, ocr, rust-workspace |
| crossbeam-channel | 0.5.17 | MIT OR Apache-2.0 | rust-workspace |
| crossbeam-utils | 0.8.23 | MIT OR Apache-2.0 | rust-workspace |
| crunchy | 0.2.4 | MIT | ocr |
| crypto-common | 0.2.2 | MIT OR Apache-2.0 | rust-workspace |
| cssparser | 0.38.0 | MPL-2.0 | rust-workspace |
| cssparser-macros | 0.7.1 | MPL-2.0 | rust-workspace |
| ctor | 1.0.15 | Apache-2.0 OR MIT | rust-workspace |
| ctr | 0.10.1 | MIT OR Apache-2.0 | rust-workspace |
| ctutils | 0.4.9 | Apache-2.0 OR MIT | rust-workspace |
| darling | 0.24.1 | MIT | rust-workspace |
| darling_core | 0.24.1 | MIT | rust-workspace |
| darling_macro | 0.24.1 | MIT | rust-workspace |
| data-url | 0.3.2 | MIT OR Apache-2.0 | rust-workspace |
| dbus | 0.9.12 | Apache-2.0 OR MIT | rust-workspace |
| debug_unsafe | 0.1.4 | MIT OR Apache-2.0 | excel-analyzer, rust-workspace |
| der | 0.8.3 | Apache-2.0 OR MIT | rust-workspace |
| deranged | 0.5.9 | MIT OR Apache-2.0 | rust-workspace |
| derive_more | 2.1.1 | MIT | rust-workspace |
| derive_more-impl | 2.1.1 | MIT | rust-workspace |
| digest | 0.11.3 | MIT OR Apache-2.0 | rust-workspace |
| dirs | 7.0.0 | MIT OR Apache-2.0 | rust-workspace |
| dirs-sys | 0.5.0 | MIT OR Apache-2.0 | rust-workspace |
| dispatch2 | 0.3.1 | Zlib OR Apache-2.0 OR MIT | rust-workspace |
| displaydoc | 0.2.7 | MIT OR Apache-2.0 | rust-workspace |
| dlopen2 | 0.8.2 | MIT | rust-workspace |
| dlopen2_derive | 0.4.3 | MIT | rust-workspace |
| document-features | 0.2.12 | MIT OR Apache-2.0 | rust-workspace |
| dom_query | 0.30.1 | MIT | rust-workspace |
| dpi | 0.1.2 | Apache-2.0 AND MIT | rust-workspace |
| dtoa | 1.0.11 | MIT OR Apache-2.0 | rust-workspace |
| dtoa-short | 0.3.5 | MPL-2.0 | rust-workspace |
| dunce | 1.0.5 | CC0-1.0 OR MIT-0 OR Apache-2.0 | rust-workspace |
| dyn-clone | 1.0.20 | MIT OR Apache-2.0 | rust-workspace |
| ego-tree | 0.11.1 | ISC | rust-workspace |
| either | 1.19.0 | MIT OR Apache-2.0 | rust-workspace |
| email_address | 0.3.1 | MIT OR Apache-2.0 | rust-workspace |
| email-encoding | 0.4.4 | MIT OR Apache-2.0 | rust-workspace |
| embed_plist | 1.2.2 | MIT OR Apache-2.0 | rust-workspace |
| embed-resource | 3.0.12 | MIT | rust-workspace |
| encoding_rs | 0.8.44 | (Apache-2.0 OR MIT) AND BSD-3-Clause | excel-analyzer, rust-workspace |
| endi | 1.1.1 | MIT | rust-workspace |
| equivalent | 1.0.3 | Apache-2.0 OR MIT | excel-analyzer, rust-workspace |
| erased-serde | 0.4.12 | MIT OR Apache-2.0 | rust-workspace |
| errno | 0.3.15 | MIT OR Apache-2.0 | rust-workspace |
| euclid | 0.22.14 | MIT OR Apache-2.0 | rust-workspace |
| event-listener | 5.4.2 | Apache-2.0 OR MIT | rust-workspace |
| event-listener-strategy | 0.5.4 | Apache-2.0 OR MIT | rust-workspace |
| fallible-iterator | 0.2.0 | MIT OR Apache-2.0 | rust-workspace |
| fallible-iterator | 0.3.0 | MIT OR Apache-2.0 | rust-workspace |
| fallible-streaming-iterator | 0.1.9 | MIT OR Apache-2.0 | rust-workspace |
| fast-float2 | 0.2.4 | MIT OR Apache-2.0 | excel-analyzer, rust-workspace |
| fastrand | 2.5.0 | Apache-2.0 OR MIT | rust-workspace |
| fax | 0.2.7 | MIT | ocr |
| fdeflate | 0.3.7 | MIT OR Apache-2.0 | ocr, rust-workspace |
| fearless_simd | 1.4.0 | Apache-2.0 OR MIT | rust-workspace |
| feed-rs | 3.1.1 | MIT | rust-workspace |
| field-offset | 0.3.8 | MIT OR Apache-2.0 | rust-workspace |
| filetime | 0.2.30 | MIT OR Apache-2.0 | rust-workspace |
| filtra | 0.1.1 | Apache-2.0 OR MIT | rust-workspace |
| filtra_core | 0.1.1 | Apache-2.0 OR MIT | rust-workspace |
| filtra_kernels | 0.1.1 | Apache-2.0 OR MIT | rust-workspace |
| filtra_types | 0.1.1 | Apache-2.0 OR MIT | rust-workspace |
| find-msvc-tools | 0.1.18 | MIT OR Apache-2.0 | rust-workspace |
| flate2 | 1.2.0 | MIT OR Apache-2.0 | excel-analyzer, ocr, rust-workspace |
| float-cmp | 0.9.0 | MIT | rust-workspace |
| fnv | 1.0.7 | Apache-2.0 OR MIT | excel-analyzer, rust-workspace |
| foldhash | 0.2.0 | Zlib | rust-workspace |
| font-types | 0.11.3 | MIT OR Apache-2.0 | rust-workspace |
| font-types | 0.12.7 | MIT OR Apache-2.0 | rust-workspace |
| fontdb | 0.24.0 | MIT | rust-workspace |
| foreign-types | 0.3.2 | MIT OR Apache-2.0 | rust-workspace |
| foreign-types | 0.5.0 | MIT OR Apache-2.0 | rust-workspace |
| foreign-types-macros | 0.2.4 | MIT OR Apache-2.0 | rust-workspace |
| foreign-types-shared | 0.1.1 | MIT OR Apache-2.0 | rust-workspace |
| foreign-types-shared | 0.3.1 | MIT OR Apache-2.0 | rust-workspace |
| form_urlencoded | 1.2.3 | MIT OR Apache-2.0 | rust-workspace |
| fs4 | 1.1.1 | MIT OR Apache-2.0 | rust-workspace |
| futures-channel | 0.3.34 | MIT OR Apache-2.0 | rust-workspace |
| futures-core | 0.3.34 | MIT OR Apache-2.0 | excel-analyzer, rust-workspace |
| futures-executor | 0.3.34 | MIT OR Apache-2.0 | rust-workspace |
| futures-io | 0.3.34 | MIT OR Apache-2.0 | rust-workspace |
| futures-macro | 0.3.34 | MIT OR Apache-2.0 | rust-workspace |
| futures-sink | 0.3.34 | MIT OR Apache-2.0 | rust-workspace |
| futures-task | 0.3.34 | MIT OR Apache-2.0 | excel-analyzer, rust-workspace |
| futures-util | 0.3.34 | MIT OR Apache-2.0 | excel-analyzer, rust-workspace |
| gdk | 0.19.0 | MIT | rust-workspace |
| gdk-pixbuf | 0.22.11 | MIT | rust-workspace |
| gdk-pixbuf-sys | 0.22.9 | MIT | rust-workspace |
| gdk-sys | 0.19.0 | MIT | rust-workspace |
| gdkwayland-sys | 0.19.0 | MIT | rust-workspace |
| gdkx11 | 0.19.0 | MIT | rust-workspace |
| gdkx11-sys | 0.19.0 | MIT | rust-workspace |
| getrandom | 0.2.17 | MIT OR Apache-2.0 | rust-workspace |
| getrandom | 0.3.4 | MIT OR Apache-2.0 | rust-workspace |
| getrandom | 0.4.4 | MIT OR Apache-2.0 | excel-analyzer, rust-workspace |
| ghash | 0.6.0 | Apache-2.0 OR MIT | rust-workspace |
| gif | 0.14.2 | MIT OR Apache-2.0 | rust-workspace |
| gio | 0.22.11 | MIT | rust-workspace |
| gio-sys | 0.22.11 | MIT | rust-workspace |
| glib | 0.22.11 | MIT | rust-workspace |
| glib-macros | 0.22.11 | MIT | rust-workspace |
| glib-sys | 0.22.11 | MIT | rust-workspace |
| glob | 0.3.4 | MIT OR Apache-2.0 | rust-workspace |
| gobject-sys | 0.22.9 | MIT | rust-workspace |
| gtk | 0.19.0 | MIT | rust-workspace |
| gtk-sys | 0.19.0 | MIT | rust-workspace |
| gtk3-macros | 0.19.0 | MIT | rust-workspace |
| half | 2.7.1 | MIT OR Apache-2.0 | ocr |
| harfrust | 0.16.2 | MIT | rust-workspace |
| hashbrown | 0.12.3 | MIT OR Apache-2.0 | rust-workspace |
| hashbrown | 0.17.2 | MIT OR Apache-2.0 | excel-analyzer, rust-workspace |
| hashlink | 0.12.3 | MIT OR Apache-2.0 | rust-workspace |
| heck | 0.5.0 | MIT OR Apache-2.0 | rust-workspace |
| hex | 0.4.3 | MIT OR Apache-2.0 | rust-workspace |
| hmac | 0.13.0 | MIT OR Apache-2.0 | rust-workspace |
| html5ever | 0.40.1 | MIT OR Apache-2.0 | rust-workspace |
| http | 1.6.0 | MIT OR Apache-2.0 | rust-workspace |
| http-body | 1.1.0 | MIT | rust-workspace |
| http-body-util | 0.1.5 | MIT | rust-workspace |
| http-range-header | 0.4.2 | MIT | rust-workspace |
| httparse | 1.10.1 | MIT OR Apache-2.0 | rust-workspace |
| httpdate | 1.0.4 | MIT OR Apache-2.0 | rust-workspace |
| hybrid-array | 0.4.16 | MIT OR Apache-2.0 | rust-workspace |
| hyper | 1.13.1 | MIT | rust-workspace |
| hyper-rustls | 0.27.11 | Apache-2.0 OR ISC OR MIT | rust-workspace |
| hyper-util | 0.1.23 | MIT | rust-workspace |
| ico | 0.6.0 | MIT | rust-workspace |
| icu_collections | 2.4.0 | Unicode-3.0 | rust-workspace |
| icu_locale_core | 2.4.0 | Unicode-3.0 | rust-workspace |
| icu_normalizer | 2.4.0 | Unicode-3.0 | rust-workspace |
| icu_normalizer_data | 2.4.0 | Unicode-3.0 | rust-workspace |
| icu_properties | 2.4.0 | Unicode-3.0 | rust-workspace |
| icu_properties_data | 2.4.0 | Unicode-3.0 | rust-workspace |
| icu_provider | 2.4.0 | Unicode-3.0 | rust-workspace |
| ident_case | 1.0.1 | MIT OR Apache-2.0 | rust-workspace |
| idna | 1.1.0 | MIT OR Apache-2.0 | rust-workspace |
| idna_adapter | 1.2.2 | Apache-2.0 OR MIT | rust-workspace |
| image | 0.25.10 | MIT OR Apache-2.0 | ocr, rust-workspace |
| image-webp | 0.2.5 | MIT OR Apache-2.0 | ocr, rust-workspace |
| imagesize | 0.14.0 | MIT | rust-workspace |
| imagesize | 0.15.0 | MIT | rust-workspace |
| indexmap | 1.9.3 | Apache-2.0 OR MIT | rust-workspace |
| indexmap | 2.15.0 | Apache-2.0 OR MIT | excel-analyzer, rust-workspace |
| infer | 0.22.0 | MIT | rust-workspace |
| inout | 0.2.6 | MIT OR Apache-2.0 | rust-workspace |
| ipnet | 2.12.3 | MIT OR Apache-2.0 | rust-workspace |
| itertools | 0.16.0 | MIT OR Apache-2.0 | rust-workspace |
| itoa | 1.0.19 | MIT OR Apache-2.0 | excel-analyzer, ocr, rust-workspace |
| javascriptcore-rs | 2.1.0 | MIT | rust-workspace |
| javascriptcore-rs-sys | 2.1.0 | MIT | rust-workspace |
| jiff | 1.1.1 | Unlicense OR MIT | rust-workspace |
| jiff-core | 1.1.1 | Unlicense OR MIT | rust-workspace |
| jiff-static | 1.1.1 | Unlicense OR MIT | rust-workspace |
| jiff-tzdb | 1.0.0 | Unlicense OR MIT | rust-workspace |
| jiff-tzdb-platform | 1.0.0 | Unlicense OR MIT | rust-workspace |
| jni | 0.21.1 | MIT OR Apache-2.0 | rust-workspace |
| jni | 0.22.5 | MIT OR Apache-2.0 | rust-workspace |
| jni-macros | 0.22.5 | MIT OR Apache-2.0 | rust-workspace |
| jni-sys | 0.3.1 | MIT OR Apache-2.0 | rust-workspace |
| jni-sys | 0.4.1 | MIT OR Apache-2.0 | rust-workspace |
| jni-sys-macros | 0.4.1 | MIT OR Apache-2.0 | rust-workspace |
| js-sys | 0.3.108 | MIT OR Apache-2.0 | excel-analyzer, rust-workspace |
| json-patch | 5.0.0 | MIT OR Apache-2.0 | rust-workspace |
| jsonptr | 0.8.2 | MIT OR Apache-2.0 | rust-workspace |
| keyboard-types | 0.8.3 | MIT OR Apache-2.0 | rust-workspace |
| krilla | 0.8.2 | MIT OR Apache-2.0 | rust-workspace |
| krilla-svg | 0.8.1+git.f0c59ec0 | MIT OR Apache-2.0 | rust-workspace |
| kurbo | 0.13.2 | Apache-2.0 OR MIT | rust-workspace |
| lettre | 0.11.27 | MIT | rust-workspace |
| libappindicator | 0.10.0 | Apache-2.0 OR MIT | rust-workspace |
| libappindicator-sys | 0.10.0 | Apache-2.0 OR MIT | rust-workspace |
| libc | 0.2.192 | MIT OR Apache-2.0 | excel-analyzer, rust-workspace |
| libdbus-sys | 0.2.7 | Apache-2.0 OR MIT | rust-workspace |
| libloading | 0.9.1 | ISC | ocr, rust-workspace |
| libredox | 0.1.25 | MIT | rust-workspace |
| libsqlite3-sys | 0.41.0 | MIT | rust-workspace |
| link-section | 0.19.5 | Apache-2.0 OR MIT | rust-workspace |
| linux-raw-sys | 0.12.1 | Apache-2.0 WITH LLVM-exception OR Apache-2.0 OR MIT | rust-workspace |
| litemap | 0.8.3 | Unicode-3.0 | rust-workspace |
| litrs | 1.1.0 | MIT OR Apache-2.0 | rust-workspace |
| lock_api | 0.4.14 | MIT OR Apache-2.0 | rust-workspace |
| log | 0.4.35 | MIT OR Apache-2.0 | excel-analyzer, rust-workspace |
| markup5ever | 0.40.0 | MIT OR Apache-2.0 | rust-workspace |
| matchit | 0.8.4 | MIT AND BSD-3-Clause | rust-workspace |
| matrixmultiply | 0.3.11 | MIT OR Apache-2.0 | ocr |
| maybe-owned | 0.3.4 | MIT OR Apache-2.0 | rust-workspace |
| md-5 | 0.11.0 | MIT OR Apache-2.0 | rust-workspace |
| mediatype | 0.23.0 | MIT | rust-workspace |
| memchr | 2.8.4 | Unlicense OR MIT | excel-analyzer, ocr, rust-workspace |
| memoffset | 0.9.1 | MIT | rust-workspace |
| mime | 0.3.18 | MIT OR Apache-2.0 | rust-workspace |
| mime_guess | 2.0.5 | MIT | rust-workspace |
| minisign-verify | 0.3.2 | MIT | rust-workspace |
| miniz_oxide | 0.8.9 | MIT OR Zlib OR Apache-2.0 | ocr, rust-workspace |
| miniz_oxide | 0.9.1 | MIT OR Zlib OR Apache-2.0 | ocr, rust-workspace |
| mio | 1.2.6 | MIT | rust-workspace |
| moxcms | 0.8.2 | BSD-3-Clause OR Apache-2.0 | ocr, rust-workspace |
| muda | 0.22.3 | Apache-2.0 OR MIT | rust-workspace |
| multer | 3.1.0 | MIT | rust-workspace |
| multiversion_no_op | 1.0.0 | Apache-2.0 OR MIT | excel-analyzer, rust-workspace |
| native-tls | 0.2.18 | MIT OR Apache-2.0 | rust-workspace |
| ndarray | 0.17.2 | MIT OR Apache-2.0 | ocr |
| ndk | 0.9.0 | MIT OR Apache-2.0 | rust-workspace |
| ndk-context | 0.1.1 | MIT OR Apache-2.0 | rust-workspace |
| ndk-sys | 0.6.0+11769913 | MIT OR Apache-2.0 | rust-workspace |
| new_debug_unreachable | 1.0.6 | MIT | rust-workspace |
| nix | 0.32.0 | MIT | excel-analyzer, rust-workspace |
| nom | 8.0.0 | MIT | rust-workspace |
| num_enum | 0.7.7 | BSD-3-Clause OR MIT OR Apache-2.0 | rust-workspace |
| num_enum_derive | 0.7.7 | BSD-3-Clause OR MIT OR Apache-2.0 | rust-workspace |
| num-complex | 0.4.6 | MIT OR Apache-2.0 | ocr |
| num-conv | 0.2.2 | MIT OR Apache-2.0 | rust-workspace |
| num-integer | 0.1.47 | MIT OR Apache-2.0 | ocr |
| num-traits | 0.2.19 | MIT OR Apache-2.0 | ocr, rust-workspace |
| objc2 | 0.6.5 | MIT | rust-workspace |
| objc2-app-kit | 0.3.2 | Zlib OR Apache-2.0 OR MIT | rust-workspace |
| objc2-cloud-kit | 0.3.2 | Zlib OR Apache-2.0 OR MIT | rust-workspace |
| objc2-core-data | 0.3.2 | Zlib OR Apache-2.0 OR MIT | rust-workspace |
| objc2-core-foundation | 0.3.2 | Zlib OR Apache-2.0 OR MIT | rust-workspace |
| objc2-core-graphics | 0.3.2 | Zlib OR Apache-2.0 OR MIT | rust-workspace |
| objc2-core-image | 0.3.2 | Zlib OR Apache-2.0 OR MIT | rust-workspace |
| objc2-core-location | 0.3.2 | Zlib OR Apache-2.0 OR MIT | rust-workspace |
| objc2-core-text | 0.3.2 | Zlib OR Apache-2.0 OR MIT | rust-workspace |
| objc2-encode | 4.1.0 | MIT | rust-workspace |
| objc2-exception-helper | 0.1.1 | Zlib OR Apache-2.0 OR MIT | rust-workspace |
| objc2-foundation | 0.3.2 | MIT | rust-workspace |
| objc2-io-surface | 0.3.2 | Zlib OR Apache-2.0 OR MIT | rust-workspace |
| objc2-osa-kit | 0.3.2 | Zlib OR Apache-2.0 OR MIT | rust-workspace |
| objc2-quartz-core | 0.3.2 | Zlib OR Apache-2.0 OR MIT | rust-workspace |
| objc2-system-configuration | 0.3.2 | Zlib OR Apache-2.0 OR MIT | rust-workspace |
| objc2-ui-kit | 0.3.2 | Zlib OR Apache-2.0 OR MIT | rust-workspace |
| objc2-uniform-type-identifiers | 0.3.2 | Zlib OR Apache-2.0 OR MIT | rust-workspace |
| objc2-user-notifications | 0.3.2 | Zlib OR Apache-2.0 OR MIT | rust-workspace |
| objc2-web-kit | 0.3.2 | Zlib OR Apache-2.0 OR MIT | rust-workspace |
| once_cell | 1.21.4 | MIT OR Apache-2.0 | rust-workspace |
| openssl | 0.10.83 | Apache-2.0 | rust-workspace |
| openssl-macros | 0.1.2 | MIT OR Apache-2.0 | rust-workspace |
| openssl-probe | 0.2.2 | MIT OR Apache-2.0 | rust-workspace |
| openssl-sys | 0.9.119 | MIT | rust-workspace |
| option-ext | 0.2.0 | MPL-2.0 | rust-workspace |
| ordered-stream | 0.2.1 | MIT OR Apache-2.0 | rust-workspace |
| ort | 2.0.0-rc.15 | MIT OR Apache-2.0 | ocr |
| ort-sys | 2.0.0-rc.15 | MIT OR Apache-2.0 | ocr |
| osakit | 0.3.1 | MIT OR Apache-2.0 | rust-workspace |
| outref | 0.5.2 | MIT | rust-workspace |
| pango | 0.22.9 | MIT | rust-workspace |
| pango-sys | 0.22.11 | MIT | rust-workspace |
| parking | 2.2.1 | Apache-2.0 OR MIT | rust-workspace |
| parking_lot | 0.12.5 | MIT OR Apache-2.0 | rust-workspace |
| parking_lot_core | 0.9.12 | MIT OR Apache-2.0 | rust-workspace |
| pbkdf2 | 0.13.0 | MIT OR Apache-2.0 | rust-workspace |
| pdf-writer | 0.15.0 | MIT OR Apache-2.0 | rust-workspace |
| pdfium-render | 0.9.8 | MIT OR Apache-2.0 | rust-workspace |
| pem-rfc7468 | 1.0.0 | Apache-2.0 OR MIT | rust-workspace |
| percent-encoding | 2.3.2 | MIT OR Apache-2.0 | rust-workspace |
| phf | 0.13.1 | MIT | rust-workspace |
| phf | 0.14.0 | MIT | rust-workspace |
| phf_codegen | 0.14.0 | MIT | rust-workspace |
| phf_generator | 0.14.0 | MIT | rust-workspace |
| phf_macros | 0.14.0 | MIT | rust-workspace |
| phf_shared | 0.13.1 | MIT | rust-workspace |
| phf_shared | 0.14.0 | MIT | rust-workspace |
| pico-args | 0.5.0 | MIT | rust-workspace |
| pin-project-lite | 0.2.19 | Apache-2.0 OR MIT | excel-analyzer, ocr, rust-workspace |
| piston-float | 1.0.1 | MIT | rust-workspace |
| pkg-config | 0.3.34 | MIT OR Apache-2.0 | rust-workspace |
| plist | 1.11.1 | MIT | rust-workspace |
| png | 0.18.1 | MIT OR Apache-2.0 | ocr, rust-workspace |
| pollster | 1.0.3 | MIT OR Apache-2.0 | rust-workspace |
| polycool | 0.4.0 | MIT OR Apache-2.0 | rust-workspace |
| polyval | 0.7.3 | Apache-2.0 OR MIT | rust-workspace |
| portable-atomic | 1.15.0 | Apache-2.0 OR MIT | ocr, rust-workspace |
| portable-atomic-util | 0.2.8 | Apache-2.0 OR MIT | ocr, rust-workspace |
| postgres | 0.19.15 | MIT OR Apache-2.0 | rust-workspace |
| postgres-native-tls | 0.5.3 | MIT OR Apache-2.0 | rust-workspace |
| postgres-protocol | 0.6.13 | MIT OR Apache-2.0 | rust-workspace |
| postgres-types | 0.2.15 | MIT OR Apache-2.0 | rust-workspace |
| potential_utf | 0.1.6 | Unicode-3.0 | rust-workspace |
| powerfmt | 0.2.1 | MIT OR Apache-2.0 | rust-workspace |
| ppv-lite86 | 0.2.21 | MIT OR Apache-2.0 | rust-workspace |
| precomputed-hash | 0.1.1 | MIT | rust-workspace |
| proc-macro-crate | 3.5.0 | MIT OR Apache-2.0 | rust-workspace |
| proc-macro2 | 1.0.113 | MIT OR Apache-2.0 | excel-analyzer, ocr, rust-workspace |
| pxfm | 0.2.5 | BSD-3-Clause OR Apache-2.0 | ocr, rust-workspace |
| quick-error | 2.0.1 | MIT OR Apache-2.0 | ocr, rust-workspace |
| quick-xml | 0.42.0 | MIT | excel-analyzer, rust-workspace |
| quick-xml | 0.43.0 | MIT | rust-workspace |
| quote | 1.0.47 | MIT OR Apache-2.0 | excel-analyzer, ocr, rust-workspace |
| quoted_printable | 0.5.2 | 0BSD | rust-workspace |
| r-efi | 5.3.0 | MIT OR Apache-2.0 OR LGPL-2.1-or-later | rust-workspace |
| r-efi | 7.2.0 | MIT OR Apache-2.0 OR LGPL-2.1-or-later | excel-analyzer, rust-workspace |
| rand | 0.10.5 | MIT OR Apache-2.0 | rust-workspace |
| rand | 0.8.8 | MIT OR Apache-2.0 | rust-workspace |
| rand | 0.9.5 | MIT OR Apache-2.0 | rust-workspace |
| rand_chacha | 0.3.1 | MIT OR Apache-2.0 | rust-workspace |
| rand_chacha | 0.9.0 | MIT OR Apache-2.0 | rust-workspace |
| rand_core | 0.10.1 | MIT OR Apache-2.0 | rust-workspace |
| rand_core | 0.6.4 | MIT OR Apache-2.0 | rust-workspace |
| rand_core | 0.9.5 | MIT OR Apache-2.0 | rust-workspace |
| raw-window-handle | 0.6.2 | MIT OR Apache-2.0 OR Zlib | rust-workspace |
| rawpointer | 0.2.1 | MIT OR Apache-2.0 | ocr |
| read-fonts | 0.39.2 | MIT OR Apache-2.0 | rust-workspace |
| read-fonts | 0.47.0 | MIT OR Apache-2.0 | rust-workspace |
| redox_syscall | 0.5.18 | MIT | rust-workspace |
| redox_users | 0.5.3 | MIT | rust-workspace |
| regex | 1.13.2 | MIT OR Apache-2.0 | rust-workspace |
| regex-automata | 0.4.19 | MIT OR Apache-2.0 | rust-workspace |
| regex-syntax | 0.8.12 | MIT OR Apache-2.0 | rust-workspace |
| reqwest | 0.13.6 | MIT OR Apache-2.0 | rust-workspace |
| resvg | 0.51.0 | Apache-2.0 OR MIT | rust-workspace |
| rfd | 0.18.0 | MIT | rust-workspace |
| rgb | 0.8.53 | MIT | rust-workspace |
| ring | 0.17.14 | Apache-2.0 AND ISC | rust-workspace |
| roxmltree | 0.21.3 | MIT OR Apache-2.0 | rust-workspace |
| rusqlite | 0.44.0 | MIT | rust-workspace |
| rust_decimal | 1.43.0 | MIT | rust-workspace |
| rustc_version | 0.4.1 | MIT OR Apache-2.0 | rust-workspace |
| rustc-hash | 2.1.5 | Apache-2.0 OR MIT | rust-workspace |
| rustix | 1.1.7 | Apache-2.0 WITH LLVM-exception OR Apache-2.0 OR MIT | rust-workspace |
| rustls | 0.23.49 | Apache-2.0 OR ISC OR MIT | rust-workspace |
| rustls-native-certs | 0.8.5 | Apache-2.0 OR ISC OR MIT | rust-workspace |
| rustls-pki-types | 1.16.0 | MIT OR Apache-2.0 | rust-workspace |
| rustls-platform-verifier | 0.7.1 | MIT OR Apache-2.0 | rust-workspace |
| rustls-platform-verifier-android | 0.2.0 | MIT OR Apache-2.0 | rust-workspace |
| rustls-webpki | 0.103.17 | ISC | rust-workspace |
| rustversion | 1.0.23 | MIT OR Apache-2.0 | excel-analyzer, rust-workspace |
| ryu | 1.0.23 | Apache-2.0 OR BSL-1.0 | rust-workspace |
| same-file | 1.0.6 | Unlicense OR MIT | rust-workspace |
| schannel | 0.1.31 | MIT | rust-workspace |
| schemars | 0.8.22 | MIT | rust-workspace |
| schemars_derive | 0.8.22 | MIT | rust-workspace |
| scopeguard | 1.2.0 | MIT OR Apache-2.0 | excel-analyzer, rust-workspace |
| scraper | 0.29.0 | ISC | rust-workspace |
| security-framework | 3.7.0 | MIT OR Apache-2.0 | rust-workspace |
| security-framework-sys | 2.17.0 | MIT OR Apache-2.0 | rust-workspace |
| selectors | 0.41.0 | MPL-2.0 | rust-workspace |
| semver | 1.0.28 | MIT OR Apache-2.0 | rust-workspace |
| serde | 1.0.230 | MIT OR Apache-2.0 | excel-analyzer, ocr, rust-workspace |
| serde_core | 1.0.230 | MIT OR Apache-2.0 | excel-analyzer, ocr, rust-workspace |
| serde_derive | 1.0.230 | MIT OR Apache-2.0 | excel-analyzer, ocr, rust-workspace |
| serde_derive_internals | 0.29.1 | MIT OR Apache-2.0 | rust-workspace |
| serde_json | 1.0.157 | MIT OR Apache-2.0 | excel-analyzer, ocr, rust-workspace |
| serde_path_to_error | 0.1.20 | MIT OR Apache-2.0 | rust-workspace |
| serde_repr | 0.1.21 | MIT OR Apache-2.0 | rust-workspace |
| serde_spanned | 1.1.3 | MIT OR Apache-2.0 | rust-workspace |
| serde_with | 3.25.0 | MIT OR Apache-2.0 | rust-workspace |
| serde_with_macros | 3.25.0 | MIT OR Apache-2.0 | rust-workspace |
| serde-untagged | 0.1.9 | MIT OR Apache-2.0 | rust-workspace |
| serialize-to-javascript | 0.1.2 | MIT OR Apache-2.0 | rust-workspace |
| serialize-to-javascript-impl | 0.1.2 | MIT OR Apache-2.0 | rust-workspace |
| servo_arc | 0.5.0 | MIT OR Apache-2.0 | rust-workspace |
| sha2 | 0.11.3 | MIT OR Apache-2.0 | rust-workspace |
| shlex | 2.0.1 | MIT OR Apache-2.0 | rust-workspace |
| signal-hook-registry | 1.4.9 | MIT OR Apache-2.0 | rust-workspace |
| simd_cesu8 | 1.2.1 | Apache-2.0 OR MIT | rust-workspace |
| simd-adler32 | 0.3.10 | MIT | excel-analyzer, ocr, rust-workspace |
| simdutf8 | 0.1.5 | MIT OR Apache-2.0 | excel-analyzer, rust-workspace |
| simplecss | 0.2.2 | Apache-2.0 OR MIT | rust-workspace |
| siphasher | 1.0.6 | MIT OR Apache-2.0 | rust-workspace |
| sirocco | 0.4.3 | MIT OR Apache-2.0 | ocr, rust-workspace |
| skrifa | 0.42.1 | MIT OR Apache-2.0 | rust-workspace |
| skrifa | 0.50.0 | MIT OR Apache-2.0 | rust-workspace |
| slab | 0.4.12 | MIT | excel-analyzer, rust-workspace |
| slotmap | 1.1.1 | Zlib | rust-workspace |
| smallvec | 1.16.7 | MIT OR Apache-2.0 | ocr, rust-workspace |
| socket2 | 0.6.7 | MIT OR Apache-2.0 | rust-workspace |
| soup3 | 0.9.0 | MIT | rust-workspace |
| soup3-sys | 0.9.0 | MIT | rust-workspace |
| spin | 0.9.9 | MIT | rust-workspace |
| stable_deref_trait | 1.2.1 | MIT OR Apache-2.0 | rust-workspace |
| static_vcruntime | 3.0.0 | MIT OR Apache-2.0 OR Zlib | rust-workspace |
| strict-num | 0.1.1 | MIT | rust-workspace |
| string_cache | 0.11.0 | MIT OR Apache-2.0 | rust-workspace |
| string_cache_codegen | 0.11.2 | MIT OR Apache-2.0 | rust-workspace |
| stringprep | 0.1.5 | MIT OR Apache-2.0 | rust-workspace |
| strsim | 0.11.1 | MIT | rust-workspace |
| subsetter | 0.2.6 | MIT OR Apache-2.0 | rust-workspace |
| subtle | 2.6.1 | BSD-3-Clause | rust-workspace |
| svgtypes | 0.16.2 | Apache-2.0 OR MIT | rust-workspace |
| swift-rs | 1.0.9 | MIT OR Apache-2.0 | rust-workspace |
| syn | 2.0.119 | MIT OR Apache-2.0 | excel-analyzer, ocr, rust-workspace |
| syn | 3.0.12 | MIT OR Apache-2.0 | excel-analyzer, ocr, rust-workspace |
| sync_wrapper | 1.0.3 | Apache-2.0 | rust-workspace |
| synstructure | 0.14.0 | MIT | rust-workspace |
| system-configuration | 0.8.0 | MIT OR Apache-2.0 | rust-workspace |
| system-configuration-sys | 0.6.0 | MIT OR Apache-2.0 | rust-workspace |
| system-deps | 7.0.8 | MIT OR Apache-2.0 | rust-workspace |
| system-deps | 9.0.1 | MIT OR Apache-2.0 | rust-workspace |
| tao | 0.38.0 | Apache-2.0 | rust-workspace |
| tao-macros | 0.1.4 | MIT OR Apache-2.0 | rust-workspace |
| tar | 0.4.47 | MIT OR Apache-2.0 | rust-workspace |
| target-lexicon | 0.13.5 | Apache-2.0 WITH LLVM-exception | rust-workspace |
| tauri | 2.13.1 | Apache-2.0 OR MIT | rust-workspace |
| tauri-build | 2.8.1 | Apache-2.0 OR MIT | rust-workspace |
| tauri-codegen | 2.8.1 | Apache-2.0 OR MIT | rust-workspace |
| tauri-macros | 2.8.1 | Apache-2.0 OR MIT | rust-workspace |
| tauri-plugin | 2.8.1 | Apache-2.0 OR MIT | rust-workspace |
| tauri-plugin-single-instance | 2.5.5 | Apache-2.0 OR MIT | rust-workspace |
| tauri-plugin-updater | 2.14.1 | Apache-2.0 OR MIT | rust-workspace |
| tauri-runtime | 2.13.1 | Apache-2.0 OR MIT | rust-workspace |
| tauri-runtime-wry | 2.14.0 | Apache-2.0 OR MIT | rust-workspace |
| tauri-utils | 2.11.1 | Apache-2.0 OR MIT | rust-workspace |
| tauri-winres | 0.3.7 | MIT | rust-workspace |
| tempfile | 3.27.0 | MIT OR Apache-2.0 | rust-workspace |
| tendril | 0.5.1 | MIT OR Apache-2.0 | rust-workspace |
| thiserror | 1.0.69 | MIT OR Apache-2.0 | rust-workspace |
| thiserror | 2.0.27 | MIT OR Apache-2.0 | rust-workspace |
| thiserror-impl | 1.0.69 | MIT OR Apache-2.0 | rust-workspace |
| thiserror-impl | 2.0.27 | MIT OR Apache-2.0 | rust-workspace |
| tiff | 0.11.3 | MIT | ocr |
| time | 0.3.55 | MIT OR Apache-2.0 | rust-workspace |
| time-core | 0.1.9 | MIT OR Apache-2.0 | rust-workspace |
| time-macros | 0.2.32 | MIT OR Apache-2.0 | rust-workspace |
| tiny-skia | 0.12.0 | BSD-3-Clause | rust-workspace |
| tiny-skia-path | 0.12.0 | BSD-3-Clause | rust-workspace |
| tinystr | 0.8.5 | Unicode-3.0 | rust-workspace |
| tinyvec | 1.13.3 | Zlib OR Apache-2.0 OR MIT | rust-workspace |
| tokio | 1.55.1 | MIT | excel-analyzer, rust-workspace |
| tokio-macros | 2.7.2 | MIT | rust-workspace |
| tokio-native-tls | 0.3.1 | MIT | rust-workspace |
| tokio-postgres | 0.7.19 | MIT OR Apache-2.0 | rust-workspace |
| tokio-rustls | 0.26.6 | MIT OR Apache-2.0 | rust-workspace |
| tokio-util | 0.7.20 | MIT | rust-workspace |
| toml | 1.2.3+spec-1.1.0 | MIT OR Apache-2.0 | rust-workspace |
| toml_datetime | 1.1.3+spec-1.1.0 | MIT OR Apache-2.0 | rust-workspace |
| toml_edit | 0.25.22+spec-1.1.0 | MIT OR Apache-2.0 | rust-workspace |
| toml_parser | 1.1.7+spec-1.1.0 | MIT OR Apache-2.0 | rust-workspace |
| toml_writer | 1.2.0+spec-1.1.0 | MIT OR Apache-2.0 | rust-workspace |
| tower | 0.5.3 | MIT | rust-workspace |
| tower-http | 0.7.1 | MIT | rust-workspace |
| tower-layer | 0.3.3 | MIT | rust-workspace |
| tower-service | 0.3.3 | MIT | rust-workspace |
| tracing | 0.1.45 | MIT | ocr, rust-workspace |
| tracing-attributes | 0.1.32 | MIT | rust-workspace |
| tracing-core | 0.1.37 | MIT | ocr, rust-workspace |
| tray-icon | 0.27.0 | MIT OR Apache-2.0 | rust-workspace |
| try-lock | 0.2.5 | MIT | rust-workspace |
| typed-path | 0.13.0 | MIT OR Apache-2.0 | excel-analyzer, rust-workspace |
| typeid | 1.0.3 | MIT OR Apache-2.0 | rust-workspace |
| typenum | 1.20.1 | MIT OR Apache-2.0 | rust-workspace |
| uds_windows | 1.2.1 | MIT | rust-workspace |
| unicase | 2.10.0 | MIT OR Apache-2.0 | rust-workspace |
| unicode-bidi | 0.3.18 | MIT OR Apache-2.0 | rust-workspace |
| unicode-ident | 1.0.27 | (MIT OR Apache-2.0) AND Unicode-3.0 | excel-analyzer, ocr, rust-workspace |
| unicode-normalization | 0.1.26 | (MIT OR Apache-2.0) AND Unicode-3.0 | rust-workspace |
| unicode-properties | 0.1.5 | (MIT OR Apache-2.0) AND Unicode-3.0 | rust-workspace |
| unicode-script | 0.5.9 | MIT OR Apache-2.0 | rust-workspace |
| unicode-segmentation | 1.14.0 | MIT OR Apache-2.0 | rust-workspace |
| unicode-vo | 0.1.0 | MIT OR Apache-2.0 | rust-workspace |
| universal-hash | 0.6.1 | MIT OR Apache-2.0 | rust-workspace |
| untrusted | 0.9.0 | ISC | rust-workspace |
| ureq | 3.6.1 | MIT OR Apache-2.0 | rust-workspace |
| ureq-proto | 0.7.3 | MIT OR Apache-2.0 | rust-workspace |
| url | 2.5.9 | MIT OR Apache-2.0 | rust-workspace |
| urlpattern | 0.6.0 | MIT | rust-workspace |
| usvg | 0.51.0 | Apache-2.0 OR MIT | rust-workspace |
| utf_types | 1.0.0 | Apache-2.0 OR MIT | rust-workspace |
| utf16string | 0.2.0 | MIT OR Apache-2.0 | rust-workspace |
| utf8_iter | 1.1.0 | Apache-2.0 OR MIT | rust-workspace |
| utf8-zero | 0.8.1 | MIT OR Apache-2.0 | rust-workspace |
| uuid | 1.30.0 | Apache-2.0 OR MIT | excel-analyzer, rust-workspace |
| vcpkg | 0.2.15 | MIT OR Apache-2.0 | rust-workspace |
| vecmath | 1.0.0 | MIT | rust-workspace |
| version_check | 0.9.5 | MIT OR Apache-2.0 | rust-workspace |
| version-compare | 0.2.2 | MIT | rust-workspace |
| vsimd | 0.8.0 | MIT | rust-workspace |
| vswhom | 0.1.0 | MIT | rust-workspace |
| vswhom-sys | 0.1.3 | MIT | rust-workspace |
| walkdir | 2.5.1 | Unlicense OR MIT | rust-workspace |
| want | 0.3.2 | MIT | rust-workspace |
| wasi | 0.11.1+wasi-snapshot-preview1 | Apache-2.0 WITH LLVM-exception OR Apache-2.0 OR MIT | rust-workspace |
| wasi | 0.14.7+wasi-0.2.4 | Apache-2.0 WITH LLVM-exception OR Apache-2.0 OR MIT | rust-workspace |
| wasip2 | 1.0.4+wasi-0.2.12 | Apache-2.0 WITH LLVM-exception OR Apache-2.0 OR MIT | rust-workspace |
| wasite | 1.0.2 | Apache-2.0 OR BSL-1.0 OR MIT | rust-workspace |
| wasm-bindgen | 0.2.131 | MIT OR Apache-2.0 | excel-analyzer, rust-workspace |
| wasm-bindgen-futures | 0.4.81 | MIT OR Apache-2.0 | rust-workspace |
| wasm-bindgen-macro | 0.2.131 | MIT OR Apache-2.0 | excel-analyzer, rust-workspace |
| wasm-bindgen-macro-support | 0.2.131 | MIT OR Apache-2.0 | excel-analyzer, rust-workspace |
| wasm-bindgen-shared | 0.2.131 | MIT OR Apache-2.0 | excel-analyzer, rust-workspace |
| wasm-streams | 0.5.0 | MIT OR Apache-2.0 | rust-workspace |
| web_atoms | 0.3.0 | MIT OR Apache-2.0 | rust-workspace |
| web-sys | 0.3.108 | MIT OR Apache-2.0 | rust-workspace |
| web-time | 1.1.0 | MIT OR Apache-2.0 | excel-analyzer, rust-workspace |
| webkit2gtk | 3.1.0 | MIT | rust-workspace |
| webkit2gtk-sys | 3.1.0 | MIT | rust-workspace |
| webpki-root-certs | 1.0.12 | CDLA-Permissive-2.0 | rust-workspace |
| webview2-com | 0.39.1 | MIT | rust-workspace |
| webview2-com-macros | 0.8.1 | MIT | rust-workspace |
| webview2-com-sys | 0.39.1 | MIT | rust-workspace |
| weezl | 0.1.12 | MIT OR Apache-2.0 | ocr, rust-workspace |
| whoami | 2.1.3 | Apache-2.0 OR BSL-1.0 OR MIT | rust-workspace |
| winapi | 0.3.9 | MIT OR Apache-2.0 | rust-workspace |
| winapi-i686-pc-windows-gnu | 0.4.0 | MIT OR Apache-2.0 | rust-workspace |
| winapi-util | 0.1.11 | Unlicense OR MIT | rust-workspace |
| winapi-x86_64-pc-windows-gnu | 0.4.0 | MIT OR Apache-2.0 | rust-workspace |
| window-vibrancy | 0.8.1 | Apache-2.0 OR MIT | rust-workspace |
| windows | 0.101.0 | MIT OR Apache-2.0 | rust-workspace |
| windows | 0.62.2 | MIT OR Apache-2.0 | rust-workspace |
| windows_aarch64_gnullvm | 0.42.2 | MIT OR Apache-2.0 | rust-workspace |
| windows_aarch64_gnullvm | 0.52.6 | MIT OR Apache-2.0 | rust-workspace |
| windows_aarch64_msvc | 0.42.2 | MIT OR Apache-2.0 | rust-workspace |
| windows_aarch64_msvc | 0.52.6 | MIT OR Apache-2.0 | rust-workspace |
| windows_i686_gnu | 0.42.2 | MIT OR Apache-2.0 | rust-workspace |
| windows_i686_gnu | 0.52.6 | MIT OR Apache-2.0 | rust-workspace |
| windows_i686_gnullvm | 0.52.6 | MIT OR Apache-2.0 | rust-workspace |
| windows_i686_msvc | 0.42.2 | MIT OR Apache-2.0 | rust-workspace |
| windows_i686_msvc | 0.52.6 | MIT OR Apache-2.0 | rust-workspace |
| windows_x86_64_gnu | 0.42.2 | MIT OR Apache-2.0 | rust-workspace |
| windows_x86_64_gnu | 0.52.6 | MIT OR Apache-2.0 | rust-workspace |
| windows_x86_64_gnullvm | 0.42.2 | MIT OR Apache-2.0 | rust-workspace |
| windows_x86_64_gnullvm | 0.52.6 | MIT OR Apache-2.0 | rust-workspace |
| windows_x86_64_msvc | 0.42.2 | MIT OR Apache-2.0 | rust-workspace |
| windows_x86_64_msvc | 0.52.6 | MIT OR Apache-2.0 | rust-workspace |
| windows-collections | 0.101.0 | MIT OR Apache-2.0 | rust-workspace |
| windows-collections | 0.3.2 | MIT OR Apache-2.0 | rust-workspace |
| windows-core | 0.101.0 | MIT OR Apache-2.0 | rust-workspace |
| windows-core | 0.62.2 | MIT OR Apache-2.0 | rust-workspace |
| windows-future | 0.101.0 | MIT OR Apache-2.0 | rust-workspace |
| windows-future | 0.3.2 | MIT OR Apache-2.0 | rust-workspace |
| windows-implement | 0.101.0 | MIT OR Apache-2.0 | rust-workspace |
| windows-implement | 0.60.2 | MIT OR Apache-2.0 | rust-workspace |
| windows-interface | 0.101.0 | MIT OR Apache-2.0 | rust-workspace |
| windows-interface | 0.59.3 | MIT OR Apache-2.0 | rust-workspace |
| windows-link | 0.100.0 | MIT OR Apache-2.0 | rust-workspace |
| windows-link | 0.101.0 | MIT OR Apache-2.0 | excel-analyzer, rust-workspace |
| windows-link | 0.2.1 | MIT OR Apache-2.0 | ocr, rust-workspace |
| windows-numerics | 0.101.0 | MIT OR Apache-2.0 | rust-workspace |
| windows-numerics | 0.3.1 | MIT OR Apache-2.0 | rust-workspace |
| windows-reference | 0.101.0 | MIT OR Apache-2.0 | rust-workspace |
| windows-registry | 0.101.0 | MIT OR Apache-2.0 | rust-workspace |
| windows-result | 0.101.0 | MIT OR Apache-2.0 | rust-workspace |
| windows-result | 0.4.1 | MIT OR Apache-2.0 | rust-workspace |
| windows-strings | 0.101.0 | MIT OR Apache-2.0 | rust-workspace |
| windows-strings | 0.5.1 | MIT OR Apache-2.0 | rust-workspace |
| windows-sys | 0.101.0 | MIT OR Apache-2.0 | excel-analyzer, rust-workspace |
| windows-sys | 0.45.0 | MIT OR Apache-2.0 | rust-workspace |
| windows-sys | 0.52.0 | MIT OR Apache-2.0 | rust-workspace |
| windows-sys | 0.61.2 | MIT OR Apache-2.0 | rust-workspace |
| windows-targets | 0.42.2 | MIT OR Apache-2.0 | rust-workspace |
| windows-targets | 0.52.6 | MIT OR Apache-2.0 | rust-workspace |
| windows-threading | 0.101.0 | MIT OR Apache-2.0 | rust-workspace |
| windows-threading | 0.2.1 | MIT OR Apache-2.0 | rust-workspace |
| windows-time | 0.101.0 | MIT OR Apache-2.0 | rust-workspace |
| windows-version | 0.1.7 | MIT OR Apache-2.0 | rust-workspace |
| winnow | 1.0.5 | MIT | rust-workspace |
| winreg | 0.56.0 | MIT | rust-workspace |
| wit-bindgen | 0.57.1 | Apache-2.0 WITH LLVM-exception OR Apache-2.0 OR MIT | rust-workspace |
| write-fonts | 0.48.1 | MIT OR Apache-2.0 | rust-workspace |
| writeable | 0.6.4 | Unicode-3.0 | rust-workspace |
| wry | 0.58.2 | Apache-2.0 OR MIT | rust-workspace |
| x11 | 2.21.0 | MIT | rust-workspace |
| x11-dl | 2.21.0 | MIT | rust-workspace |
| xattr | 1.7.0 | MIT OR Apache-2.0 | rust-workspace |
| xmlwriter | 0.1.0 | MIT | rust-workspace |
| xmp-writer | 0.3.4 | MIT OR Apache-2.0 | rust-workspace |
| yoke | 0.8.4 | Unicode-3.0 | rust-workspace |
| yoke-derive | 0.8.4 | Unicode-3.0 | rust-workspace |
| zbus | 6.11.0 | MIT | rust-workspace |
| zbus_macros | 6.11.0 | MIT | rust-workspace |
| zbus_utils | 6.2.1 | MIT | rust-workspace |
| zcheapstr | 1.4.0 | MIT | rust-workspace |
| zerocopy | 0.8.66 | BSD-2-Clause OR Apache-2.0 OR MIT | ocr, rust-workspace |
| zerocopy-derive | 0.8.66 | BSD-2-Clause OR Apache-2.0 OR MIT | ocr, rust-workspace |
| zerofrom | 0.1.8 | Unicode-3.0 | rust-workspace |
| zerofrom-derive | 0.1.8 | Unicode-3.0 | rust-workspace |
| zeroize | 1.9.2 | Apache-2.0 OR MIT | excel-analyzer, rust-workspace |
| zeroize_derive | 1.5.0 | Apache-2.0 OR MIT | excel-analyzer, rust-workspace |
| zerotrie | 0.2.5 | Unicode-3.0 | rust-workspace |
| zerovec | 0.11.9 | Unicode-3.0 | rust-workspace |
| zerovec-derive | 0.11.7 | Unicode-3.0 | rust-workspace |
| zip | 9.10.1 | MIT | excel-analyzer, rust-workspace |
| zlib-rs | 0.6.10 | Zlib | excel-analyzer, ocr, rust-workspace |
| zmij | 1.0.23 | MIT | excel-analyzer, ocr, rust-workspace |
| zocket | 0.3.0 | MIT | rust-workspace |
| zopfli | 0.8.4 | Apache-2.0 | excel-analyzer, rust-workspace |
| zruntime | 0.3.1 | MIT | rust-workspace |
| zune-core | 0.5.6 | MIT OR Apache-2.0 OR Zlib | ocr, rust-workspace |
| zune-jpeg | 0.5.19 | MIT OR Apache-2.0 OR Zlib | ocr, rust-workspace |

## native-resource (5)

| Package | Version | Redistribution license | Used by |
|---|---:|---|---|
| bblanchon.pdfium.linux | 162.0.8244 | MIT AND BSD-3-Clause AND Apache-2.0 AND LicenseRef-PDFium-162-Third-Party-Notices | Rust native library only; managed assemblies excluded |
| bblanchon.pdfium.macos | 162.0.8244 | MIT AND BSD-3-Clause AND Apache-2.0 AND LicenseRef-PDFium-162-Third-Party-Notices | Rust native library only; managed assemblies excluded |
| bblanchon.pdfium.win32 | 162.0.8244 | MIT AND BSD-3-Clause AND Apache-2.0 AND LicenseRef-PDFium-162-Third-Party-Notices | Rust native library only; managed assemblies excluded |
| microsoft.ml.onnxruntime | 1.32.0 | MIT | Rust native library only; managed assemblies excluded |
| postgresql-client | 18.7 | PostgreSQL | Rust web/server backup and migration clients; excluded from desktop |

## Windows OCR app-local CRT assets

Microsoft Visual C++ 14.51.36247.0; Microsoft redistribution terms apply. Full installer excluded from customer packages.

| Architecture | File | Bytes | SHA-256 |
|---|---|---:|---|
| x64 | vcruntime140.dll | 178616 | d1f4225df2cd877dbf130d5668a021dce3f94118455ff5ec952061c30afc9ce7 |
| x64 | vcruntime140_1.dll | 50112 | a7146c08f89fe5b04541ab507cdb59ff7b44534d4ba3c668a426c6450a03434e |
| x64 | msvcp140.dll | 643512 | 7c26614e1d733892c2deac7e245ce115504b1d80592dd0a01b08e3e5a55f89ca |
| x64 | msvcp140_1.dll | 35768 | 206c931bf90fdad8816de3b5e2ef80b2bcaa9406c89ecc05fe6fddffe251e982 |
| arm64 | vcruntime140.dll | 246112 | 3c56f4167e2b3d8e6338497731e6aae8cd7ec46bd6789f9423a8d9cf9a630310 |
| arm64 | msvcp140.dll | 1588064 | 167ceac85c2d726c4cd9e39b8881fafdc6de1520c0e67c4f6b271235f9d2a6c5 |
| arm64 | msvcp140_1.dll | 50528 | c7713c2061b29d24de4874923522ada0815cfca80d09265c181e81d16c7c42d6 |

Source and redistribution notice: `VisualCppRuntime/visual-cpp-runtime.json` and `VisualCppRuntime/README.md`.
