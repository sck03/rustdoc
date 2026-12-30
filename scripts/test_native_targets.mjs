import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, mkdir, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { nativeTargets, resolveNativeBuildArguments, resolveNativeTarget } from "./lib/native-targets.mjs";

const root = path.resolve(import.meta.dirname, "..");
const execute = promisify(execFile);
const scratch = path.join(root, ".codex-runtime", "native-target-tests");
await mkdir(scratch, { recursive: true });
const fixture = await mkdtemp(path.join(scratch, "run-"));
const retired = ["x86_64-apple-darwin", "universal-apple-darwin", "i686-apple-darwin"];
const host = (platform, architecture, environmentTarget = "") => ({ platform, architecture, environmentTarget });
const unsupported = /Unsupported native (?:Rust )?target:[\s\S]*macOS supports ARM64 only/u;
const absent = file => assert.rejects(stat(file), error => error.code === "ENOENT");
const publicationOnly = process.argv.includes("--publication-only");
try {
  if (!publicationOnly) await testBuildTargets();
  await testRetiredPublication();
} finally {
  assert.equal(path.dirname(fixture), scratch);
  await rm(fixture, { recursive: true, force: true });
}

async function testBuildTargets() {
  assert.deepEqual(nativeTargets.filter(target => target.os === "macos").map(target => target.rustTarget), ["aarch64-apple-darwin"]);
  for (const field of ["rustTarget", "runtimeIdentifier", "updaterKey"]) {
    assert.equal(new Set(nativeTargets.map(target => target[field])).size, nativeTargets.length);
  }
  for (const target of nativeTargets) {
    const resolved = resolveNativeTarget(target.rustTarget, host("linux", "x64"));
    assert.equal(resolved.runtimeIdentifier, target.runtimeIdentifier);
    assert.equal(resolved.updaterKey, target.updaterKey);
    for (const alias of target.rustTargetAliases) assert.equal(resolveNativeTarget(alias).runtimeIdentifier, target.runtimeIdentifier);
  }
  for (const platform of ["win32", "linux"]) {
    for (const architecture of ["x64", "arm64"]) {
      assert.equal(resolveNativeTarget(undefined, host(platform, architecture)).rustTarget, "", "Windows/Linux default artifact paths stay unchanged");
    }
    assert.throws(() => resolveNativeTarget(undefined, host(platform, "x64", retired[0])), unsupported);
    assert.equal(resolveNativeTarget(undefined, host(platform, "x64", "aarch64-unknown-linux-gnu")).rustTarget, "aarch64-unknown-linux-gnu");
  }
  assert.equal(resolveNativeTarget(undefined, host("darwin", "arm64", retired[0])).rustTarget, "aarch64-apple-darwin");
  assert.throws(() => resolveNativeTarget(undefined, host("darwin", "x64")), unsupported, "Rosetta/Intel must request a supported target explicitly");
  assert.deepEqual(resolveNativeBuildArguments(["--bundles", "app", "--", "--locked"], host("darwin", "arm64")),
    ["--bundles", "app", "--target", "aarch64-apple-darwin", "--", "--locked"]);
  assert.deepEqual(resolveNativeBuildArguments([], host("win32", "x64")), []);
  for (const target of retired) {
    assert.throws(() => resolveNativeTarget(target), unsupported);
    for (const args of [["--target", target], [`--target=${target}`], ["-t", target], [`-t${target}`], ["--", "--target", target]]) {
      assert.throws(() => resolveNativeBuildArguments(args), unsupported);
    }
  }
  assert.throws(() => resolveNativeBuildArguments(["--target"]), /requires a Rust target/u);
  assert.throws(() => resolveNativeBuildArguments(["--target", "--debug"]), /requires a Rust target/u);
  assert.throws(() => resolveNativeBuildArguments(["-t", "aarch64-apple-darwin", "--target=aarch64-apple-darwin"]), /Specify one/u);

  const harness = path.join(fixture, "targets.ps1");
  await writeFile(harness, String.raw`param($RepositoryRoot, $FixtureRoot)
$ErrorActionPreference = 'Stop'
. (Join-Path $RepositoryRoot 'scripts/lib/build-script-support.ps1')
. (Join-Path $RepositoryRoot 'scripts/lib/native-package-resources.ps1')
function Assert-Equal($Actual, $Expected) { if ($Actual -cne $Expected) { throw "Expected '$Expected'; got '$Actual'" } }
function Assert-Rejected([scriptblock]$Action, [string]$Message) {
    $failure = $null
    try { & $Action } catch { $failure = $_.Exception.Message }
    if (-not $failure -or $failure -notmatch $Message) { throw "Expected rejection '$Message'; got '$failure'" }
}
# A regressed resource check must fail the test before it can launch a downloader.
function Invoke-ExportDocExternal { throw 'Unexpected external command before target validation.' }
foreach ($target in Get-ExportDocNativeTargets) {
    $resolved = Resolve-ExportDocNativeTarget -RustTarget $target.rustTarget
    Assert-Equal $resolved.RuntimeIdentifier $target.runtimeIdentifier
    Assert-Equal $resolved.UpdaterKey $target.updaterKey
    foreach ($alias in $target.rustTargetAliases) { Assert-Equal (Resolve-ExportDocNativeTarget -RustTarget $alias).RuntimeIdentifier $target.runtimeIdentifier }
}
foreach ($platform in @('windows', 'linux')) {
    foreach ($architecture in @('x64', 'arm64')) { Assert-Equal (Resolve-ExportDocNativeTarget -HostPlatform $platform -HostArchitecture $architecture -EnvironmentTarget '').RustTarget '' }
    Assert-Rejected { Resolve-ExportDocNativeTarget -HostPlatform $platform -HostArchitecture x64 -EnvironmentTarget x86_64-apple-darwin } 'Unsupported native Rust target:.*ARM64 only'
    Assert-Equal (Resolve-ExportDocNativeTarget -HostPlatform $platform -HostArchitecture x64 -EnvironmentTarget aarch64-unknown-linux-gnu).RustTarget 'aarch64-unknown-linux-gnu'
}
Assert-Equal (Resolve-ExportDocNativeTarget -HostPlatform macos -HostArchitecture arm64 -EnvironmentTarget x86_64-apple-darwin).RustTarget 'aarch64-apple-darwin'
Assert-Rejected { Resolve-ExportDocNativeTarget -HostPlatform macos -HostArchitecture x64 -EnvironmentTarget '' } 'Unsupported native target:.*ARM64 only'
foreach ($target in @('x86_64-apple-darwin', 'universal-apple-darwin', 'i686-apple-darwin')) {
    Assert-Rejected { Resolve-ExportDocNativeTarget -RustTarget $target } 'Unsupported native Rust target:.*ARM64 only'
    Assert-Rejected { Add-ExportDocRustPackageResources -RepositoryRoot $FixtureRoot -Configuration Release -Copies ([ordered]@{}) -RustTarget $target } 'Unsupported native Rust target:.*ARM64 only'
    Assert-Rejected { Add-ExportDocNativeOcrResources -RepositoryRoot $FixtureRoot -Configuration Release -Copies ([ordered]@{}) -RustTarget $target } 'Unsupported native Rust target:.*ARM64 only'
}
Assert-Rejected { Get-ExportDocNativeRuntimeLibrary -RepositoryRoot $FixtureRoot -PackageId bblanchon.pdfium.macos -RuntimeIdentifier osx-x64 -LibraryName libpdfium.dylib } 'Invalid governed native resource identity'
Write-Host 'PowerShell native target and pre-download resource checks passed.'
`);
  const env = { ...process.env, CARGO_BUILD_TARGET: "" };
  await execute("pwsh", ["-NoProfile", "-NonInteractive", "-File", harness, root, fixture], { cwd: root, env, timeout: 30_000, windowsHide: true });
  await absent(path.join(fixture, ".codex-runtime"));

  for (const [script, option] of [["build-native.ps1", "-RustTarget"], ["package-native-web-server.ps1", "-RuntimeIdentifier"]]) {
    for (const target of retired) {
      const output = path.join(fixture, `${script}-${target}`);
      const args = ["-NoProfile", "-NonInteractive", "-File", path.join(root, "scripts", script), option, target,
        "-SkipBuild", "-NoPause", "-Version", "invalid-target-test", "-OutputRoot", output];
      await assert.rejects(execute("pwsh", args, { cwd: root, env, timeout: 30_000, windowsHide: true }),
        error => error.code !== 0 && unsupported.test(error.stdout + error.stderr), `${script} must reject ${target} before version/output/build work`);
      await absent(output);
    }
    if (process.platform !== "darwin") {
      const output = path.join(fixture, `${script}-environment-target`);
      await assert.rejects(execute("pwsh", ["-NoProfile", "-NonInteractive", "-File", path.join(root, "scripts", script),
        "-SkipBuild", "-NoPause", "-Version", "invalid-target-test", "-OutputRoot", output],
      { cwd: root, env: { ...env, CARGO_BUILD_TARGET: retired[0] }, timeout: 30_000, windowsHide: true }),
      error => error.code !== 0 && unsupported.test(error.stdout + error.stderr), `${script} must validate an inherited Cargo target`);
      await absent(output);
    }
  }
  for (const args of [["--target", retired[0]], [`--target=${retired[1]}`], ["-t", retired[2]], ["--", "--target", retired[0]]]) {
    await assert.rejects(execute(process.execPath, [path.join(root, "scripts/run-tauri-build.mjs"), ...args], {
      cwd: fixture, env: { ...env, EXPORTDOCMANAGER_PRODUCT_EDITION: "invalid-target-test" }, timeout: 15_000, windowsHide: true,
    }), error => error.code !== 0 && unsupported.test(error.stdout + error.stderr), "Tauri entry must reject before edition/config/build work");
  }
  if (process.platform !== "darwin") {
    await assert.rejects(execute(process.execPath, [path.join(root, "scripts/run-tauri-build.mjs")], {
      cwd: fixture, env: { ...env, CARGO_BUILD_TARGET: retired[0], EXPORTDOCMANAGER_PRODUCT_EDITION: "invalid-target-test" }, timeout: 15_000, windowsHide: true,
    }), error => error.code !== 0 && unsupported.test(error.stdout + error.stderr));
  }
  console.log("Native target defaults, Windows/Linux compatibility and early Intel/universal macOS rejection passed.");
}

async function testRetiredPublication() {
  const releases = path.join(fixture, "artifacts/releases");
  await mkdir(releases, { recursive: true });
  for (const architecture of ["x64", "universal", "i686"]) {
    const archive = path.join(releases, `exportdoc-desktop-1.2.3-macos-${architecture}-Document.tar.gz`);
    await writeFile(archive, "retired package fixture");
    await assert.rejects(execute(process.execPath, [path.join(root, "scripts/github/publish-native-release.mjs")], {
      cwd: fixture, timeout: 15_000, windowsHide: true,
      env: { ...process.env, RELEASE_VERSION: "1.2.3", GITHUB_REPOSITORY: "local/test", GITHUB_SHA: "a".repeat(40),
        GH_TOKEN: "local-test-token", GITHUB_API_URL: "http://127.0.0.1:1" },
    }), error => error.code !== 0 && /Unsupported macOS release asset:[\s\S]*ARM64 only/u.test(error.stdout + error.stderr),
    "final publication must reject a retired macOS archive before checksum or network access");
    await rm(archive);
  }
  console.log("Final release publication rejects Intel/universal macOS archives before network access.");
}
