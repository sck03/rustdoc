import { createHash, randomUUID } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isApprovedLicenseExpression as approveExpression } from "./lib/dependency-audit.mjs";
import { cargoEnvironment } from "./lib/cargo-paths.mjs";

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const argumentsList = process.argv.slice(2);
const outputArgument = argumentsList.find((argument) => !argument.startsWith("--"));
const outputRoot = path.resolve(repositoryRoot, outputArgument || "artifacts/dependency-governance");
const releaseMode = argumentsList.includes("--release");
const writeRepository = argumentsList.includes("--write-repository");
const verifyRepository = argumentsList.includes("--verify-repository");
mkdirSync(outputRoot, { recursive: true });

const approvedLicenseIdentifiers = new Set([
  "0BSD",
  "Apache-2.0",
  "BlueOak-1.0.0",
  "BSD-2-Clause",
  "BSD-3-Clause",
  "BSL-1.0",
  // spdx-exceptions contains the SPDX identifier dataset, not application code.
  // CC BY 3.0 permits commercial redistribution with attribution (see notices).
  "CC-BY-3.0",
  "CC-BY-4.0",
  "CC0-1.0",
  "CDLA-Permissive-2.0",
  "EPL-2.0",
  "ISC",
  "LGPL-2.1-or-later",
  "LGPL-3.0-only",
  "LicenseRef-SQLite-Public-Domain",
  // Exact upstream binary notices, including embedded PDFium third-party terms.
  "LicenseRef-PDFium-162-Third-Party-Notices",
  "MIT",
  "MIT-0",
  "MPL-2.0",
  "MS-PL",
  "NCSA",
  "OpenSSL",
  "PostgreSQL",
  // argparse (build-only wawoff2 CLI dependency): permissive PSF/BeOpen/CNRI/CWI
  // terms reviewed in docs/2026-11-06重构实施与验收记录.md; retain notices.
  "Python-2.0",
  "Unicode-3.0",
  "Unicode-DFS-2016",
  "Unlicense",
  "Zlib",
]);
const extractedLicensingInfo = new Map([
  [
    "LicenseRef-SQLite-Public-Domain",
    {
      name: "SQLite Public Domain Dedication",
      extractedText: "SQLite is Public Domain\n\nhttps://sqlite.org/copyright.html",
      seeAlsos: ["https://sqlite.org/copyright.html"],
    },
  ],
]);
const components = new Map();
collectNpmLock("web", "apps/export-doc-web/package-lock.json");
collectNpmLock("tauri-build", "apps/export-doc-tauri/package-lock.json");
collectCargoMetadata("ocr", "apps/exportdoc-ocr-rs/Cargo.toml");
collectCargoMetadata("excel-analyzer", "tools/excel-analyzer-rs/Cargo.toml");
collectCargoMetadata("rust-workspace", "Cargo.toml");
collectNativeResources();

const ordered = [...components.values()].sort((left, right) =>
  left.ecosystem.localeCompare(right.ecosystem)
  || left.name.localeCompare(right.name)
  || left.version.localeCompare(right.version));
const generatedAt = new Date().toISOString();
const notices = buildNotices(ordered);
const inventory = buildInventory(ordered);

writeFileSync(
  path.join(outputRoot, "exportdocmanager.spdx.json"),
  `${JSON.stringify(buildSpdx(ordered, generatedAt), null, 2)}\n`,
  "utf8",
);
writeFileSync(
  path.join(outputRoot, "exportdocmanager.cyclonedx.json"),
  `${JSON.stringify(buildCycloneDx(ordered, generatedAt), null, 2)}\n`,
  "utf8",
);
writeFileSync(path.join(outputRoot, "THIRD_PARTY_NOTICES.md"), notices, "utf8");
writeFileSync(path.join(outputRoot, "THIRD_PARTY_DEPENDENCIES.md"), inventory, "utf8");

const unresolved = ordered.filter((item) => item.license === "NOASSERTION");
const disallowed = ordered.filter((item) => !isApprovedLicenseExpression(item.license));
if (releaseMode && (unresolved.length > 0 || disallowed.length > 0)) {
  const details = [
    ...unresolved.map((item) => `${item.ecosystem}:${item.name}@${item.version}=NOASSERTION`),
    ...disallowed
      .filter((item) => item.license !== "NOASSERTION")
      .map((item) => `${item.ecosystem}:${item.name}@${item.version}=${item.license}`),
  ];
  throw new Error(
    `Release dependency license policy failed for ${details.length} component(s):\n${details.join("\n")}`,
  );
}

if (writeRepository) {
  writeFileSync(path.join(repositoryRoot, "THIRD_PARTY_NOTICES.md"), notices, "utf8");
  writeFileSync(path.join(repositoryRoot, "THIRD_PARTY_DEPENDENCIES.md"), inventory, "utf8");
}
if (verifyRepository) {
  verifyGeneratedFile("THIRD_PARTY_NOTICES.md", notices);
  verifyGeneratedFile("THIRD_PARTY_DEPENDENCIES.md", inventory);
}

process.stdout.write(
  `Dependency governance artifacts generated: ${ordered.length} components, ` +
  `unresolved=${unresolved.length}, disallowed=${disallowed.length}, release=${releaseMode}, root=${outputRoot}\n`,
);

function collectNpmLock(scope, relativePath) {
  const lockPath = path.join(repositoryRoot, relativePath);
  const lock = JSON.parse(readFileSync(lockPath, "utf8"));
  for (const [packagePath, entry] of Object.entries(lock.packages || {})) {
    if (!packagePath || !entry.version) continue;
    const name = npmPackageName(packagePath);
    if (!name) continue;
    const installedPackageJson = path.join(path.dirname(lockPath), packagePath, "package.json");
    let installedLicense = "";
    if (existsSync(installedPackageJson)) {
      const installed = JSON.parse(readFileSync(installedPackageJson, "utf8"));
      if (installed.version !== entry.version) throw new Error(`Installed ${name}@${installed.version} differs from lock ${entry.version}; run npm ci before license verification.`);
      installedLicense = installed.license;
    }
    addComponent({
      ecosystem: "npm",
      scope,
      name,
      version: String(entry.version),
      license: normalizeLicense(installedLicense || entry.license),
      downloadLocation: entry.resolved || `https://registry.npmjs.org/${name}/-/${name.split("/").at(-1)}-${entry.version}.tgz`,
      purl: npmPurl(name, entry.version),
    });
  }
}

function collectCargoMetadata(scope, relativeManifestPath) {
  const result = spawnSync(
    "cargo",
    ["metadata", "--locked", "--format-version", "1", "--manifest-path", relativeManifestPath],
    { cwd: repositoryRoot, env: cargoEnvironment(repositoryRoot), encoding: "utf8", windowsHide: true, timeout: 120_000, maxBuffer: 64 * 1024 * 1024 },
  );
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`cargo metadata failed for ${relativeManifestPath}:\n${result.stdout || ""}\n${result.stderr || ""}`);
  }
  const metadata = JSON.parse(result.stdout);
  for (const item of metadata.packages || []) {
    const vendored = path.relative(repositoryRoot, item.manifest_path).replaceAll("\\", "/").startsWith("third_party/");
    if (!item.source && !vendored) continue;
    addComponent({
      ecosystem: "cargo",
      scope,
      name: item.name,
      version: String(item.version),
      license: selectedCargoLicense(item),
      downloadLocation: item.repository || item.homepage || item.source,
      purl: `pkg:cargo/${encodeURIComponent(item.name)}@${encodeURIComponent(item.version)}`,
    });
  }
}

function selectedCargoLicense(item) { return normalizeLicense(item.license); }

function collectNativeResources() {
  const manifest = JSON.parse(readRequiredText("eng/native-runtime-packages.json"));
  if (manifest.schemaVersion !== 1) throw new Error("Invalid native resource manifest.");
  const client = manifest.postgresqlClient;
  if (!client || !/^18\.\d+$/.test(client.version) || client.license !== "PostgreSQL" || !/^[0-9a-f]{64}$/.test(client.windowsSha256)) throw new Error("Invalid PostgreSQL client manifest.");
  addComponent({ecosystem:"native-resource",scope:"Rust web/server backup and migration clients; excluded from desktop",name:"postgresql-client",version:client.version,license:client.license,downloadLocation:client.source,purl:`pkg:generic/postgresql-client@${client.version}`});
  for (const [name, item] of Object.entries(manifest.packages)) {
    if (!/^[a-z0-9.]+$/u.test(name) || !/^\d+(?:\.\d+){2,3}$/u.test(item.version) || Buffer.from(item.sha512,"base64").length !== 64) throw new Error(`Invalid native package ${name}`);
    const source = `https://api.nuget.org/v3-flatcontainer/${name}/${item.version}/${name}.${item.version}.nupkg`;
    if (item.source !== source) throw new Error(`Unexpected native package source: ${name}`);
    const declaredLicense = normalizeLicense(item.license);
    const license = item.redistributionNotices ? collectNativeRedistributionNotices(name, item) : declaredLicense;
    addComponent({ecosystem:"native-resource",scope:"Rust native library only; managed assemblies excluded",name,version:item.version,license,declaredLicense,downloadLocation:source,purl:`pkg:nuget/${name}@${item.version}`});
  }
}

function collectNativeRedistributionNotices(name, item) {
  const expectedPath = `third_party/pdfium-${item.version}/provenance.json`;
  if (!name.startsWith("bblanchon.pdfium.") || item.redistributionNotices !== expectedPath) throw new Error(`Unexpected native redistribution notices: ${name}`);
  const provenance = JSON.parse(readRequiredText(expectedPath));
  if (provenance.schemaVersion !== 1 || provenance.name !== "bblanchon.pdfium" || provenance.version !== item.version
      || provenance.nugetLicenseDeclared !== item.license || provenance.fileHashFormat !== "sha256-utf8-lf" || !approvedLicenseIdentifiers.has(provenance.licenseRef)
      || !provenance.license.includes(provenance.licenseRef) || !Array.isArray(provenance.files) || provenance.files.length === 0) {
    throw new Error(`Invalid native redistribution provenance: ${name}`);
  }
  if (!extractedLicensingInfo.has(provenance.licenseRef)) {
    const notices = [provenance.licenseScope, "", provenance.preservation, "", `Source: ${provenance.release}`];
    for (const file of provenance.files) {
      if (!/^(?:LICENSE|licenses\/[a-zA-Z0-9._-]+)$/u.test(file.path) || !/^[a-f0-9]{64}$/u.test(file.sha256)) throw new Error(`Invalid native notice file: ${name}`);
      const content = readFileSync(path.join(repositoryRoot, path.dirname(expectedPath), file.path));
      if (createHash("sha256").update(content).digest("hex") !== file.sha256) throw new Error(`Native redistribution notice checksum differs: ${file.path}`);
      notices.push("", `#### ${file.path}`, "", "~~~~", content.toString("utf8").trim(), "~~~~");
    }
    extractedLicensingInfo.set(provenance.licenseRef, {
      name: `PDFium ${item.version} complete upstream redistribution notices`,
      extractedText: notices.join("\n"),
      seeAlsos: [provenance.release],
    });
  }
  return normalizeLicense(provenance.license);
}

function addComponent(component) {
  const key = `${component.ecosystem}:${component.name.toLowerCase()}:${component.version}`;
  const existing = components.get(key);
  if (existing) {
    existing.scopes = [...new Set([...existing.scopes, component.scope])].sort();
    if (existing.license === "NOASSERTION" && component.license !== "NOASSERTION") existing.license = component.license;
    return;
  }
  components.set(key, { ...component, scopes: [component.scope] });
}

function buildSpdx(items, generatedAt) {
  const packages = items.map((item) => ({
    SPDXID: spdxId(item),
    name: item.name,
    versionInfo: item.version,
    downloadLocation: item.downloadLocation || "NOASSERTION",
    filesAnalyzed: false,
    licenseConcluded: item.license,
    licenseDeclared: item.declaredLicense || item.license,
    supplier: "NOASSERTION",
    externalRefs: [{
      referenceCategory: "PACKAGE-MANAGER",
      referenceType: "purl",
      referenceLocator: item.purl,
    }],
    comment: `Used by: ${item.scopes.join(", ")}`,
  }));
  const usedExtractedLicenses = resolveUsedExtractedLicenses(items);
  return {
    spdxVersion: "SPDX-2.3",
    dataLicense: "CC0-1.0",
    SPDXID: "SPDXRef-DOCUMENT",
    name: "ExportDocManager dependency SBOM",
    documentNamespace: `https://github.com/sck03/rustdoc/sbom/${randomUUID()}`,
    creationInfo: { created: generatedAt, creators: ["Tool: ExportDocManager dependency governance script"] },
    packages,
    ...(usedExtractedLicenses.length > 0 ? { hasExtractedLicensingInfos: usedExtractedLicenses } : {}),
    relationships: packages.map((item) => ({
      spdxElementId: "SPDXRef-DOCUMENT",
      relationshipType: "DESCRIBES",
      relatedSpdxElement: item.SPDXID,
    })),
  };
}

function buildCycloneDx(items, generatedAt) {
  return {
    bomFormat: "CycloneDX",
    specVersion: "1.6",
    serialNumber: `urn:uuid:${randomUUID()}`,
    version: 1,
    metadata: {
      timestamp: generatedAt,
      tools: [{ vendor: "ExportDocManager", name: "dependency-governance", version: "2" }],
      component: { type: "application", name: "ExportDocManager", version: readProjectVersion() },
    },
    components: items.map((item) => ({
      type: "library",
      "bom-ref": item.purl,
      group: item.ecosystem,
      name: item.name,
      version: item.version,
      purl: item.purl,
      licenses: item.license === "NOASSERTION" ? undefined : [{ expression: item.license }],
      properties: [
        { name: "exportdocmanager:used-by", value: item.scopes.join(", ") },
        ...(item.declaredLicense && item.declaredLicense !== item.license
          ? [{ name: "exportdocmanager:package-license-declared", value: item.declaredLicense }] : []),
      ],
    })),
  };
}

function buildNotices(items) {
  const lines = [
    "# ExportDocManager third-party notices",
    "",
    "This file is the unified redistribution notice for package-manager dependencies and bundled runtime assets. " +
      "The machine-readable SPDX and CycloneDX documents shipped beside it contain the same dependency inventory " +
      "and record the exact application build version.",
    "",
    "## Package dependencies",
    "",
    "| Ecosystem | Package | Version | Redistribution license | Used by |",
    "|---|---|---:|---|---|",
  ];
  for (const item of items) {
    lines.push(
      `| ${escapeMarkdown(item.ecosystem)} | ${escapeMarkdown(item.name)} | ${escapeMarkdown(item.version)} | ` +
      `${escapeMarkdown(item.license)} | ${escapeMarkdown(item.scopes.join(", "))} |`,
    );
  }

  lines.push("", "## SPDX identifier dataset attribution", "",
    "spdx-exceptions copies SPDX exception identifiers from the SPDX specification. Copyright © 2010–2015 Linux Foundation and its Contributors. Licensed under Creative Commons Attribution 3.0 Unported: https://creativecommons.org/licenses/by/3.0/ . The identifier data is used without modification by the build-time license parser. SPDX is a trademark of the Linux Foundation.",
    "", "## Reviewed source patches", "",
    "krilla-svg (upstream f0c59ec0) connects usvg 0.51 to Krilla 0.8.2. The stable PDF core has no font palette state. The Tauri single-instance 2.5.5 Linux adapter uses zbus 6 on the host runtime. See third_party/README.md for provenance and modifications.",
    "", readRequiredText("third_party/krilla-svg/LICENSE_MIT"),
    "", readRequiredText("third_party/tauri-plugin-single-instance-2.5.5/LICENSE_MIT"), "",
    "calamine 0.41.0 includes upstream XLSX CDATA and BIFF8 row-index fixes with managed recoverable allocation bounds. The application and standalone analyzer use the same source; archive checksum and patch provenance are recorded in third_party/README.md.",
    "", readRequiredText("third_party/calamine-0.41.0/LICENSE-MIT.md"));
  const usedExtractedLicenses = resolveUsedExtractedLicenses(items);
  if (usedExtractedLicenses.length > 0) {
    lines.push("", "## Extracted package license references", "");
    for (const license of usedExtractedLicenses) {
      lines.push(
        `### ${license.name} (${license.licenseId})`,
        "",
        license.extractedText,
        "",
      );
    }
  }

  lines.push(
    "",
    "## Bundled runtime assets",
    "",
    "- Noto CJK report fonts are redistributed under the SIL Open Font License. The complete text is included below and is also shipped at `Resources/Fonts/OpenSource/OFL-Noto-CJK.txt`.",
    "- PaddleOCR/PP-OCRv6 model provenance and notices are shipped at `OcrModels/PaddleOCR/V6/THIRD_PARTY_NOTICES.md`.",
    "- The Rust Excel analyzer notice is included in the Excel analyzer notice section below; its source is `tools/excel-analyzer-rs/THIRD_PARTY_NOTICES.md`.",
    "- PDFium binary redistribution includes the complete upstream license set in the extracted license reference above. NuGet's Apache-2.0 package declaration is retained separately from the MIT, BSD and bundled third-party obligations in the SBOM and `third_party/pdfium-162.0.8244/provenance.json`.",
    "- Web/server packages include PostgreSQL 18 pg_dump, pg_restore and psql under Tools/PostgreSQL. The PostgreSQL license and upstream native library notices are preserved in that directory; these tools are excluded from desktop SQLite packages. Windows uses the checksum-pinned EnterpriseDB archive, Linux uses the official PostgreSQL image, and macOS uses the version-checked Homebrew formula and its dylib closure.",
    "- Windows OCR packages carry the matching app-local CRT libraries (four for x64, three for ARM64) beside ONNX Runtime, with `sidecar/ocr/msvc-runtime.json` and `sidecar/ocr/MSVC_RUNTIME_NOTICES.md`. These Microsoft redistribution terms are separate from the open-source package licenses; the full installer is a build-time source and is not shipped.",
    "- The Rust desktop uses the system WebView (WebView2 on Windows, WebKitGTK on Linux, WKWebView on macOS). Windows x64 portable packages carry the pinned Microsoft WebView2 installer and its notice under `WebView2Runtime/`. Rust PDF generation does not ship Chromium. Retained C# browser/NuGet dependencies are excluded from this Rust delivery inventory.",
    "",
    "### Noto CJK font license",
    "",
    readRequiredText("Resources/Fonts/OpenSource/OFL-Noto-CJK.txt"),
    "",
    "### PP-OCRv6 notice",
    "",
    readRequiredText("OcrModels/PaddleOCR/V6/THIRD_PARTY_NOTICES.md"),
    "",
    "### Excel analyzer notice",
    "",
    readRequiredText("tools/excel-analyzer-rs/THIRD_PARTY_NOTICES.md"),
    "",
    "### WebView2 redistribution notice",
    "",
    readRequiredText("WebView2Runtime/README.md"),
    "",
    "### Microsoft app-local CRT notice",
    "",
    readRequiredText("VisualCppRuntime/README.md"),
    "",
  );
  return `${lines.join("\n").replace(/[ \t]+$/gmu, "").trimEnd()}\n`;
}

function resolveUsedExtractedLicenses(items) {
  return [...new Set(items.flatMap((item) => item.license.match(/LicenseRef-[A-Za-z0-9.-]+/gu) || []))]
    .map((licenseId) => [licenseId, extractedLicensingInfo.get(licenseId)])
    .filter((entry) => entry[1])
    .map(([licenseId, license]) => ({
      licenseId,
      name: license.name,
      extractedText: license.extractedText,
      seeAlsos: license.seeAlsos,
    }));
}

function buildInventory(items) {
  const lines = [
    "# ExportDocManager third-party dependency inventory",
    "",
    "Generated from committed npm/Cargo lock files, Cargo metadata and signed native-resource archive manifests. Managed .NET projects are retired; verify-dependency-policy.mjs enforces the Rust-only source and delivery boundary. " +
      "The exact application build version is recorded in the accompanying machine-readable SBOM files.",
    "",
    "Runtime image boundary: PostgreSQL client tools and their native library closure ship in web/server packages under Tools/PostgreSQL with license texts. The database server remains a separate OS/container input. Rust containers do not include .NET or a browser rendering service.",
    "The rust-workspace scope covers the complete locked desktop/server/build/test graph across supported platforms. It is not a desktop runtime inventory; the desktop feature closure is checked separately by verify-native-desktop.mjs.",
    "",
  ];
  for (const ecosystem of ["npm", "cargo", "native-resource"]) {
    const group = items.filter((item) => item.ecosystem === ecosystem);
    lines.push(`## ${ecosystem} (${group.length})`, "", "| Package | Version | Redistribution license | Used by |", "|---|---:|---|---|");
    for (const item of group) {
      lines.push(`| ${escapeMarkdown(item.name)} | ${escapeMarkdown(item.version)} | ${escapeMarkdown(item.license)} | ${escapeMarkdown(item.scopes.join(", "))} |`);
    }
    lines.push("");
  }
  const crt = JSON.parse(readRequiredText("VisualCppRuntime/visual-cpp-runtime.json"));
  lines.push("## Windows OCR app-local CRT assets", "",
    `Microsoft Visual C++ ${crt.fileVersion}; Microsoft redistribution terms apply. Full installer excluded from customer packages.`, "",
    "| Architecture | File | Bytes | SHA-256 |", "|---|---|---:|---|");
  for (const [architecture, runtime] of Object.entries(crt.runtimes)) {
    for (const file of runtime.files) lines.push(`| ${architecture} | ${file.name} | ${file.bytes} | ${file.sha256} |`);
  }
  lines.push("", "Source and redistribution notice: `VisualCppRuntime/visual-cpp-runtime.json` and `VisualCppRuntime/README.md`.", "");
  return `${lines.join("\n").trimEnd()}\n`;
}

function npmPackageName(packagePath) {
  const marker = "node_modules/";
  const index = packagePath.lastIndexOf(marker);
  if (index < 0) return "";
  const remaining = packagePath.slice(index + marker.length);
  const segments = remaining.split("/");
  return remaining.startsWith("@") ? segments.slice(0, 2).join("/") : segments[0];
}

function normalizeLicense(value) {
  if (Array.isArray(value) && value.length) return value.map(normalizeLicense).join(" AND ");
  if (typeof value !== "string" || !value.trim()) return "NOASSERTION";
  let normalized = value.replaceAll(/\s+/gu, " ").trim();
  if (/SEE LICENSE/iu.test(normalized)) return "NOASSERTION";
  normalized = normalized
    .replaceAll("Apache 2.0", "Apache-2.0")
    .replaceAll(/\bBSD-3\b(?!-Clause)/gu, "BSD-3-Clause")
    .replaceAll(/\bBSD-2\b(?!-Clause)/gu, "BSD-2-Clause")
    .replaceAll(/\s*\/\s*/gu, " OR ");
  return normalized || "NOASSERTION";
}

function isApprovedLicenseExpression(expression) {
  return approveExpression(expression, approvedLicenseIdentifiers);
}

function npmPurl(name, version) {
  if (name.startsWith("@") && name.includes("/")) {
    const [scope, packageName] = name.slice(1).split("/", 2);
    return `pkg:npm/%40${encodeURIComponent(scope)}/${encodeURIComponent(packageName)}@${encodeURIComponent(version)}`;
  }
  return `pkg:npm/${encodeURIComponent(name)}@${encodeURIComponent(version)}`;
}

function spdxId(item) {
  const digest = createHash("sha256").update(item.purl).digest("hex").slice(0, 16);
  return `SPDXRef-Package-${digest}`;
}

function readProjectVersion() {
  const version = JSON.parse(readFileSync(path.join(repositoryRoot, "version.json"), "utf8"));
  return version.version || version.productVersion || "unknown";
}

function readRequiredText(relativePath) {
  const absolutePath = path.join(repositoryRoot, relativePath);
  if (!existsSync(absolutePath)) throw new Error(`Required third-party notice is missing: ${relativePath}`);
  return readFileSync(absolutePath, "utf8").trim();
}

function verifyGeneratedFile(relativePath, expected) {
  const absolutePath = path.join(repositoryRoot, relativePath);
  if (!existsSync(absolutePath)) {
    throw new Error(`${relativePath} is missing. Run generate-dependency-governance.mjs with --write-repository.`);
  }
  const actual = readFileSync(absolutePath, "utf8");
  if (actual !== expected) {
    const difference = describeFirstDifference(actual, expected);
    throw new Error(
      `${relativePath} is stale${difference}. ` +
      "Run generate-dependency-governance.mjs with --write-repository.",
    );
  }
}

function describeFirstDifference(actual, expected) {
  const actualLines = actual.split(/\r?\n/u);
  const expectedLines = expected.split(/\r?\n/u);
  const count = Math.max(actualLines.length, expectedLines.length);
  for (let index = 0; index < count; index += 1) {
    if (actualLines[index] === expectedLines[index]) continue;
    return ` at line ${index + 1}: repository=${JSON.stringify(actualLines[index] ?? "<missing>")}, ` +
      `generated=${JSON.stringify(expectedLines[index] ?? "<missing>")}`;
  }
  return "";
}

function escapeMarkdown(value) {
  return String(value).replaceAll("|", "\\|").replaceAll("\n", " ");
}
