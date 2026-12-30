import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = new URL("../", import.meta.url);
const read = name => readFileSync(new URL(name, root), "utf8");
const config = JSON.parse(read("apps/export-doc-tauri/src-tauri/tauri.conf.json"));
const permissions = read("apps/export-doc-tauri/src-tauri/capabilities/main.json");
const build = read("scripts/run-tauri-build.mjs");
const runtime = read("apps/export-doc-tauri/src-tauri/src/tauri_updater_commands.rs");
assert.equal(config.app.security.dangerousDisableAssetCspModification, undefined, "Tauri CSP injection remains enabled");
assert.doesNotMatch(read("apps/export-doc-web/index.html"), /<style\b/iu, "static bootstrap CSS must be external so it does not add a style nonce to dynamic report frames");
for (const policy of [config.app.security.csp, config.app.security.devCsp]) {
  assert.match(policy, /(?:^|;\s*)style-src 'self' 'unsafe-inline'(?:;|$)/u);
  assert.match(policy, /(?:^|;\s*)script-src 'self'(?:;|$)/u);
}
assert.deepEqual(config.plugins.updater.endpoints, []);
assert.equal(config.plugins.updater.pubkey, "");
assert.deepEqual(config.bundle.windows.webviewInstallMode, { type: "downloadBootstrapper", silent: true });
const catalog = JSON.parse(read("scripts/product-editions.json"));
assert.equal(config.identifier, catalog.editions[catalog.defaultEdition].identifier);
assert.equal(config.productName, catalog.editions[catalog.defaultEdition].productName);
assert.equal(JSON.parse(permissions).remote, undefined, "release IPC must not grant external pages a desktop capability");
for (const requirement of ["TAURI_SIGNING_PRIVATE_KEY", "TAURI_SIGNING_PRIVATE_KEY_PASSWORD", "EXPORTDOCMANAGER_UPDATER_PUBLIC_KEY", "createUpdaterArtifacts: true", "EXPORTDOCMANAGER_ALLOW_INSECURE_UPDATER_ENDPOINT", "--locked"]) {
  assert.ok(build.includes(requirement), `missing updater build requirement ${requirement}`);
}
assert.ok(runtime.includes("ensure_updater_install_supported"));
assert.ok(runtime.includes("desktop_runtime::stop"));
assert.ok(!runtime.includes("sidecar::"));
assert.ok(!build.includes("dotnet"));

const runtimeRoot = fileURLToPath(new URL(".codex-runtime/", root));
mkdirSync(runtimeRoot, { recursive: true });
const fixtureRoot = mkdtempSync(join(runtimeRoot, "tauri-updater-contract-"));
try {
  for (const name of ["publish-tauri-updater-manifest.ps1", "product-editions.json", "native-targets.json", "lib/product-editions.ps1", "lib/native-targets.ps1"]) {
    const destination = join(fixtureRoot, "scripts", name);
    mkdirSync(dirname(destination), { recursive: true });
    copyFileSync(new URL(`scripts/${name}`, root), destination);
  }
  const publisher = join(fixtureRoot, "scripts", "publish-tauri-updater-manifest.ps1");
  const publisherFixture = fileURLToPath(new URL("scripts/lib/tauri-updater-publisher-fixture.ps1", root));
  const runPublisher = (args, environment) => {
    const result = spawnSync("pwsh", ["-NoProfile", "-NonInteractive", "-File", publisherFixture, "-Publisher", publisher, ...args], {
      cwd: fixtureRoot,
      encoding: "utf8",
      timeout: 30_000,
      env: { ...process.env, GH_TOKEN: "", GITHUB_TOKEN: "", ...environment },
    });
    assert.ifError(result.error);
    return result;
  };
  const rejected = runPublisher(["-Architecture", "x64", "-Edition", "Unsupported", "-Version", "invalid", "-BundleRoot", "missing"]);
  assert.notEqual(rejected.status, 0, "Intel macOS publication must fail");
  assert.match(rejected.stdout + rejected.stderr, /Unsupported native target: macos\/x64/u, "target validation must run before edition, credentials, bundle access or GitHub");

  const targets = JSON.parse(read("scripts/native-targets.json")).targets;
  const platforms = Object.fromEntries(targets.map(({ updaterKey }) => [updaterKey, { signature: `old-${updaterKey}`, url: `https://example.invalid/${updaterKey}` }]));
  platforms["future-os-arm64"] = { signature: "future-signature", url: "https://example.invalid/future-os-arm64" };
  for (const unsupported of ["darwin-x86_64", "darwin-universal", "darwin-i686"]) platforms[unsupported] = {};
  const oldManifestPath = join(fixtureRoot, "existing-channel.json");
  writeFileSync(oldManifestPath, JSON.stringify({ version: "1.2.3", notes: "old", platforms }));
  const bundleRoot = join(fixtureRoot, "artifacts", "fixture", "release", "bundle", "macos");
  mkdirSync(bundleRoot, { recursive: true });
  writeFileSync(join(bundleRoot, "fixture.app.tar.gz"), "fixture-package");
  writeFileSync(join(bundleRoot, "fixture.app.tar.gz.sig"), "fixture-signature");
  const metadata = catalog.editions.Document;
  const published = runPublisher(["-BundleRoot", bundleRoot, "-OldManifest", oldManifestPath,
    "-ManifestName", metadata.stableManifestAsset, "-Channel", metadata.stableChannelTag], { GH_TOKEN: "fixture-token" });
  assert.equal(published.status, 0, published.stdout + published.stderr);
  assert.equal(JSON.parse(published.stdout).Target, "darwin-aarch64");
  const stagingRoot = join(fixtureRoot, "artifacts", "desktop-release-assets", metadata.slug, "1.2.3", "macos-arm64");
  const channelManifest = JSON.parse(readFileSync(join(stagingRoot, "channel", metadata.stableManifestAsset), "utf8"));
  assert.deepEqual(Object.keys(channelManifest.platforms).sort(), [...targets.map(({ updaterKey }) => updaterKey), "future-os-arm64"].sort(), "same-version channel must remove retired Darwin platforms while retaining other platforms");
  for (const { updaterKey } of targets) {
    if (updaterKey !== "darwin-aarch64") assert.deepEqual(channelManifest.platforms[updaterKey], platforms[updaterKey], `preserve ${updaterKey}`);
  }
  assert.deepEqual(channelManifest.platforms["future-os-arm64"], platforms["future-os-arm64"], "preserve unknown non-Darwin platforms");
  assert.equal(channelManifest.platforms["darwin-aarch64"].signature, "fixture-signature");
  assert.match(channelManifest.platforms["darwin-aarch64"].url, /-macos-arm64\.app\.tar\.gz$/u);
  const versionManifest = JSON.parse(readFileSync(join(stagingRoot, "update-document-1.2.3-macos-arm64.json"), "utf8"));
  assert.deepEqual(Object.keys(versionManifest.platforms), ["darwin-aarch64"]);
} finally {
  rmSync(fixtureRoot, { recursive: true, force: true });
}
console.log("Tauri updater trust, supported-target publication, portable-install boundary and WebView bootstrap contracts passed.");
