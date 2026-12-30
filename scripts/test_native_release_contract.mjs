import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { normalizeReleaseVersion } from "./lib/release-version.mjs";
import { createReleasePlan } from "./lib/native-release-plan.mjs";
import { normalizeProductEdition, productEditionCatalog } from "./lib/product-editions.mjs";
import { verifyProductVersionContracts } from "./lib/product-version-contracts.mjs";
import { promoteContainerRelease } from "./lib/container-release.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const scratch = path.join(root, ".codex-runtime", "release-contract-tests");
await mkdir(scratch, { recursive: true });
const temporary = await mkdtemp(path.join(scratch, "run-"));
const write = async (name, content) => {
  const file = path.join(temporary, name);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, content);
};
try {
  assert.equal(normalizeReleaseVersion(" v2.3.4-beta.1 "), "2.3.4-beta.1");
  for (const invalid of ["", "1.2", "01.2.3", "1.2.3-beta.01", "1.2.3+build", "1.2.3\nX=1", "1.2.3-", "65536.0.0", "$(echo 1.2.3)"]) {
    assert.throws(() => normalizeReleaseVersion(invalid));
  }
  const base = { product: "desktop", os: "all", architecture: "all", version: "v2.3.4", repository: "Owner/RustDoc" };
  const plan = createReleasePlan(base);
  assert.equal(plan.matrix.include.length, 5);
  assert(plan.matrix.include.every(item => item.edition === 'Document'));
  assert.deepEqual(Object.keys(productEditionCatalog.editions), ['Document', 'Sales']);
  assert.deepEqual(Object.keys(productEditionCatalog.localTestEditions), ['Full']);
  assert.deepEqual(Object.keys(productEditionCatalog.companionEditions), ['SingleWindow']);
  assert.equal(productEditionCatalog.companionEditions.SingleWindow.targetOS, 'windows');
  assert.deepEqual(productEditionCatalog.companionEditions.SingleWindow.resourceProfile, { ocr: false, documentResources: false, singleWindowResources: true, reportResources: false, uiFontProfile: 'system-ui', frontendRoutes: 'single-window', webView2Installer: false });
  for (const edition of [...Object.values(productEditionCatalog.editions), ...Object.values(productEditionCatalog.localTestEditions)]) {
    assert.equal(edition.resourceProfile.reportResources, true);
    assert.equal(edition.resourceProfile.webView2Installer, true);
    assert.equal(edition.resourceProfile.uiFontProfile, 'bundled');
    assert.equal(edition.resourceProfile.frontendRoutes, 'all');
  }
  assert.equal(productEditionCatalog.localTestEditions.Full.resourceProfile.documentResources, true);
  assert.equal(normalizeProductEdition(), 'Document');
  assert.equal(normalizeProductEdition(' sales '), 'Sales');
  const allEditions = createReleasePlan({ ...base, edition: 'All' }).matrix.include;
  assert.equal(allEditions.length, 10);
  assert.equal(new Set(allEditions.map(item => `${item.artifact}-${item.edition}`)).size, 10);
  for (const edition of ['Full', 'Administration', 'SingleWindow']) {
    assert.throws(() => createReleasePlan({ ...base, edition }));
    assert.throws(() => normalizeProductEdition(edition));
  }
  assert.deepEqual(createReleasePlan({ ...base, os: 'windows', architecture: 'x64', edition: 'Sales' }).matrix.include.map(item => item.edition), ['Sales']);
  assert.throws(() => createReleasePlan({ ...base, edition: 'invalid' }));
  assert.throws(() => createReleasePlan({ ...base, product: 'web', edition: 'All' }));
  for (const product of ['web', 'container']) {
    assert.doesNotThrow(() => createReleasePlan({ ...base, product, os: 'linux', edition: 'Full' }));
    assert.throws(() => createReleasePlan({ ...base, product, os: 'linux', edition: 'Sales' }));
  }
  assert.equal(plan.image, "ghcr.io/owner/exportdoc-rust-native");
  assert.deepEqual(createReleasePlan({ ...base, product: "container", os: "linux" }).matrix.include.map(item => item.platform), ["linux/amd64", "linux/arm64"]);
  assert.deepEqual(createReleasePlan({ ...base, product: "web" }).matrix.include.map(item => item.artifact), ["windows-x64", "linux-x64", "linux-arm64", "macos-arm64"]);
  assert.equal(createReleasePlan({ ...base, os: "linux", architecture: "arm64" }).matrix.include[0].runner, "ubuntu-24.04-arm");
  for (const selection of [{ os: "macos", architecture: "x64" }, { product: "web", os: "windows", architecture: "arm64" }, { product: "container", os: "windows" }]) {
    assert.throws(() => createReleasePlan({ ...base, ...selection }));
  }

  await verifyProductVersionContracts(root, temporary, write);

  await testPublication();
  await testPackageWorkflow();
  await testContainerRestartWorkflows();
  await testScriptSuiteExitStatus();
  testContainerPromotion();
  console.log("Native release version, architecture, lock preservation and publication contracts passed.");
} finally {
  // Only the freshly allocated test directory may be removed.
  assert.equal(path.dirname(temporary), scratch);
  await rm(temporary, { recursive: true, force: true });
}

async function testPackageWorkflow() {
  const workflow = await readFile(path.join(root, ".github/workflows/native-package-reusable.yml"), "utf8");
  const block = workflow.match(/name: Build and archive product package\r?\n\s+shell: pwsh\r?\n\s+run: \|\r?\n([\s\S]*?)(?=      - uses:)/u)?.[1];
  assert(block, "package workflow contains an executable build/archive step");
  await write("workflow.ps1", "$ErrorActionPreference = 'Stop'\n" + block.replace(/^          /gmu, ""));
  const stub = "param($Edition='Document')\n$desktop = \"artifacts/native-desktop/ExportDocManager.Tauri.$Edition\"\nNew-Item -ItemType Directory -Force -Path $desktop, 'artifacts/native-web-server', 'target/test/release/bundle' | Out-Null\n";
  for (const script of ["build-native", "package-native-web-server"]) await write(`scripts/${script}.ps1`, stub);
  await write("scripts/test_native_ocr.mjs", "import assert from 'node:assert/strict'; import {statSync,writeFileSync} from 'node:fs'; import path from 'node:path'; const target=path.resolve(process.argv[2]); assert.equal(target,path.resolve('artifacts/native-desktop/ExportDocManager.Tauri.'+process.env.RELEASE_EDITION)); assert(statSync(target).isDirectory()); if(process.env.OCR_FIXTURE_EXIT) process.exit(Number(process.env.OCR_FIXTURE_EXIT)); writeFileSync('ocr-verified.txt','verified');\n");
  await write("scripts/lib/archive-native-release.ps1", "param($Source,$Destination)\nif (!(Test-Path -LiteralPath $Source)) { throw 'Missing package' }\nNew-Item -ItemType Directory -Force -Path (Split-Path -Parent $Destination) | Out-Null\nSet-Content -LiteralPath $Destination -Value archive\n");
  const execute = promisify(execFile);
  for (const [product, edition] of [["desktop", "Document"], ["desktop", "Sales"], ["web", "Full"]]) {
    const buildScript = `scripts/${product === "desktop" ? "build-native" : "package-native-web-server"}.ps1`;
    await write(buildScript, stub);
    const env = { ...process.env, RELEASE_PRODUCT: product, RELEASE_EDITION: edition, RELEASE_VERSION: "1.2.3", ARTIFACT_PLATFORM: "test", RUST_TARGET: "test", BUNDLE_TARGETS: "test", CARGO_TARGET_DIR: path.join(temporary, "target") };
    delete env.OCR_FIXTURE_EXIT;
    const ocrMarker = path.join(temporary, "ocr-verified.txt");
    await rm(ocrMarker, { force: true });
    await execute("pwsh", ["-NoProfile", "-File", path.join(temporary, "workflow.ps1")], { cwd: temporary, env, timeout: 30000 });
    const extension = process.platform === "win32" ? "zip" : "tar.gz";
    const suffix = edition === 'Full' ? '' : `-${edition}`;
    assert.equal((await readFile(path.join(temporary, `artifacts/releases/exportdoc-${product}-1.2.3-test${suffix}.${extension}`), "utf8")).trim(), "archive");
    if (product === "desktop") {
      assert.equal(await readFile(ocrMarker, "utf8"), "verified");
      const archives = ["", "-installers"].map(part => path.join(temporary, `artifacts/releases/exportdoc-desktop-1.2.3-test${suffix}${part}.${extension}`));
      assert.equal((await readFile(archives[1], "utf8")).trim(), "archive");
      for (const archive of archives) await rm(archive);
      await assert.rejects(execute("pwsh", ["-NoProfile", "-File", path.join(temporary, "workflow.ps1")], { cwd: temporary, env: { ...env, OCR_FIXTURE_EXIT: "31" }, timeout: 30000 }), error => error.code === 31);
      for (const archive of archives) await assert.rejects(readFile(archive), error => error.code === "ENOENT", "OCR failure must prevent portable and installer archives");
    } else await assert.rejects(readFile(ocrMarker), error => error.code === "ENOENT", "web packages do not execute the desktop OCR probe");
    await write(buildScript, "exit 23\n");
    await assert.rejects(execute("pwsh", ["-NoProfile", "-File", path.join(temporary, "workflow.ps1")], { cwd: temporary, env, timeout: 30000 }), error => error.code === 23);
  }
  const dockerfile = await readFile(path.join(root, "deploy/rust-native/Dockerfile"), "utf8");
  assert.match(dockerfile, /^ARG EXPORTDOCMANAGER_BUILD_REVISION=""$/mu, 'source archives can receive the build revision explicitly');
  const rustStage = dockerfile.split(" AS rust")[1].split("FROM postgres:")[0];
  for (const resource of ["singlewindow_reference_catalogs.json", "customs_coo_issuing_authorities.json", "customs_coo_issuing_authorities.address_overrides.json"]) {
    assert.match(rustStage, /^COPY Resources\/SingleWindow\/ Resources\/SingleWindow\/$/mu, `${resource} must be available when compiling Domain`);
    JSON.parse(await readFile(path.join(root, "Resources/SingleWindow", resource), "utf8"));
  }
}

async function testScriptSuiteExitStatus() {
  const workflow = await readFile(path.join(root, '.github/workflows/release-script-validation.yml'), 'utf8');
  const command = workflow.match(/name: Validate script syntax and process contracts\r?\n\s+shell: pwsh\r?\n\s+run: ([^\r\n]+)/u)?.[1];
  assert(command, 'script validation workflow has an executable PowerShell step');
  // Match Actions' PowerShell prologue/epilogue, including its LASTEXITCODE propagation.
  const wrapper = `$ErrorActionPreference = 'Stop'\n$LASTEXITCODE = 37\n${command}\nif (Test-Path -LiteralPath variable:\\LASTEXITCODE) { exit $LASTEXITCODE }\n`;
  await write('script-suite-workflow.ps1', wrapper);
  const execute = promisify(execFile);
  const run = cwd => execute('pwsh', ['-NoProfile', '-NonInteractive', '-Command', ". '" + path.join(temporary, 'script-suite-workflow.ps1').replaceAll("'", "''") + "'"], {
    cwd, timeout: 120000, windowsHide: true,
  });
  const result = await run(root);
  assert.match(result.stdout, /"Success": true/u, 'expected negative tests do not fail the successful suite');
  const fixture = path.join(temporary, 'script-suite-fixture');
  for (const name of ['verify-script-suite.ps1', 'lib/build-script-support.ps1', 'lib/platform-path-safety.ps1', 'lib/product-editions.ps1', 'lib/rust-build-paths.ps1', 'lib/native-targets.ps1', 'native-targets.json']) {
    await write(`script-suite-fixture/scripts/${name}`, await readFile(path.join(root, 'scripts', name)));
  }
  await write('script-suite-fixture/scripts/invalid.ps1', 'function Invalid {\n');
  await assert.rejects(run(fixture), error => error.code === 1 && /PowerShell syntax validation failed/u.test(error.stdout + error.stderr),
    'a real script failure still fails the Actions step');
  await write('script-suite-fixture/scripts/invalid.ps1', 'function WrongHost { Node --version }\n');
  await assert.rejects(run(fixture), error => error.code === 1 && /invalid\.ps1:1: Node/u.test(error.stdout + error.stderr),
    'PowerShell validation checks direct native invocations in nested script blocks');

  const registry = 'scripts/verify-test-suite-registry.mjs';
  await write(`script-suite-fixture/${registry}`, await readFile(path.join(root, registry)));
  await write('script-suite-fixture/scripts/lib/manual-validation.json', '{"tests":{}}');
  await write('script-suite-fixture/apps/export-doc-web/package.json', '{}');
  await write('script-suite-fixture/.github/workflows/sample.yml', '');
  const check = () => execute(process.execPath, ['--experimental-vm-modules', registry, '--check-modules'],
    { cwd: fixture, timeout: 15000, windowsHide: true });
  const module = 'script-suite-fixture/scripts/lib/probe.mjs';
  await write(module, 'import "./missing.mjs"; await 0; throw Error("must not execute");');
  await check();
  await write(module, 'export const broken = ;');
  await assert.rejects(check(), error => error.code === 1 && error.stderr.includes('scripts/lib/probe.mjs'),
    'a nested syntax error must fail with the module name');
}

async function testContainerRestartWorkflows() {
  const execute = promisify(execFile);
  const entry = await readFile(path.join(root, '.github/workflows/rust-native-validation.yml'), 'utf8');
  assert.match(entry, /uses: \.\/\.github\/workflows\/native-full-validation\.yml/u, 'full validation remains reachable from the public workflow');
  for (const name of ['native-full-validation', 'rust-native-container-release']) {
    const workflow = await readFile(path.join(root, `.github/workflows/${name}.yml`), 'utf8');
    const blocks = [...workflow.matchAll(/name: (?:Restart|Reapply|Restore with independent)[^\n]+\r?\n\s+shell: pwsh\r?\n\s+run: \|\r?\n([\s\S]*?)(?=      - name:)/gu)].map(match => match[1]);
    assert.equal(blocks.length, 3, `${name} verifies live redeployment, maintenance restore and persistence`);
    for (const block of blocks) {
    await write('restart.ps1', "$ErrorActionPreference = 'Stop'\n" + block.replace(/^          /gmu, ''));
    await write('scripts/run-native-docker.ps1', '# Successful PowerShell scripts need not set LASTEXITCODE.\n');
    await write('scripts/verify-native-docker.mjs', "import {writeFileSync} from 'node:fs'; writeFileSync('verified.txt', 'verified');\n");
    const verifyPath = path.join(temporary, 'verified.txt');
    await rm(verifyPath, { force: true });
    await execute('pwsh', ['-NoProfile', '-File', path.join(temporary, 'restart.ps1')], { cwd: temporary, timeout: 30000 });
    assert.equal(await readFile(verifyPath, 'utf8'), 'verified');
    await rm(verifyPath);
    await write('scripts/run-native-docker.ps1', 'exit 23\n');
    await assert.rejects(execute('pwsh', ['-NoProfile', '-File', path.join(temporary, 'restart.ps1')], { cwd: temporary, timeout: 30000 }), error => error.code === 23);
    await assert.rejects(readFile(verifyPath), error => error.code === 'ENOENT');
    }
  }
}

function testContainerPromotion() {
  const image = "ghcr.io/owner/exportdoc-rust-native";
  const revision = "a".repeat(40);
  const records = ["x64", "arm64"].map((architecture, index) => ({ architecture, image, revision,
    version: "2.3.4", digest: `sha256:${String(index + 1).repeat(64)}` }));
  const desired = JSON.stringify({ manifests: records.map(record => ({ digest: record.digest,
    platform: { os: "linux", architecture: record.architecture === "x64" ? "amd64" : "arm64" } })) });
  let existing = null;
  const mutations = [];
  const docker = args => {
    if (args.includes("--dry-run")) return desired;
    if (args.includes("inspect")) return existing;
    mutations.push(args);
    existing = desired;
    return "";
  };
  const options = { image, revision, requestedVersion: "v2.3.4", selection: "all", publishLatest: true, records, docker };
  assert.equal(promoteContainerRelease(options).reference, `${image}:2.3.4`);
  assert.equal(mutations.length, 2, "version and latest publish only after receipt verification");
  mutations.length = 0;
  promoteContainerRelease({ ...options, publishLatest: false });
  assert.equal(mutations.length, 0, "identical version index is immutable on retry");
  assert.throws(() => promoteContainerRelease({ ...options, selection: "x64", records: records.slice(0, 1) }), /latest/u);
  assert.throws(() => promoteContainerRelease({ ...options, requestedVersion: "2.3.4-beta.1" }), /latest/u);
  assert.throws(() => promoteContainerRelease({ ...options, records: [records[0]] }), /Missing/u);
  assert.throws(() => promoteContainerRelease({ ...options, revision: "b".repeat(40) }), /receipt/u);
  existing = desired.replace(records[0].digest, `sha256:${"f".repeat(64)}`);
  assert.throws(() => promoteContainerRelease(options), /different image set/u);
  assert.equal(mutations.length, 0, "conflicting index must never be overwritten");
  assert.throws(() => promoteContainerRelease({ ...options, docker: () => desired.replace('"amd64"', '"arm64"') }), /platform/u);
}

async function testPublication() {
  const version = "2.3.4";
  const name = `exportdoc-web-${version}-linux-x64.tar.gz`;
  const bytes = "test archive bytes";
  const digest = createHash("sha256").update(bytes).digest("hex");
  await write(`artifacts/releases/${name}`, bytes);
  await write(`artifacts/releases/${name}.sha256`, `${digest}  ${name}\n`);
  const revision = "a".repeat(40);
  let release = null;
  let tagExists = false;
  let tagRevision = revision;
  const mutations = [];
  const assets = [];
  const server = createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = Buffer.concat(chunks);
    const route = request.url.split("?")[0];
    const send = (status, value) => { response.writeHead(status, { "Content-Type": "application/json" }); response.end(JSON.stringify(value)); };
    if (request.method === "GET") {
      if (route.includes("/git/ref/tags/")) return send(tagExists ? 200 : 404, {});
      if (route.includes("/commits/")) return send(200, { sha: tagRevision });
      if (route.includes("/releases/tags/")) return send(release && !release.draft ? 200 : 404, release);
      if (route.endsWith("/releases")) return send(200, release ? [release] : []);
      if (route.endsWith("/assets")) return send(200, assets);
    }
    mutations.push(`${request.method} ${route}`);
    if (route === "/upload") {
      assets.push({ name: new URL(request.url, "http://localhost").searchParams.get("name"), digest: `sha256:${createHash("sha256").update(body).digest("hex")}` });
      return send(201, {});
    }
    if (request.method === "POST" && route.endsWith("/releases")) {
      release = { ...JSON.parse(body), id: 1, upload_url: `http://127.0.0.1:${server.address().port}/upload{?name}`, html_url: "https://example.invalid/release" };
      return send(201, release);
    }
    if (request.method === "PATCH") {
      Object.assign(release, JSON.parse(body));
      tagExists = true;
      return send(200, release);
    }
    return send(500, { unexpected: route });
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const run = () => promisify(execFile)(process.execPath, [path.join(root, "scripts/github/publish-native-release.mjs")], {
    cwd: temporary, timeout: 15_000, windowsHide: true,
    env: { ...process.env, RELEASE_VERSION: version, GITHUB_REPOSITORY: "owner/repo", GITHUB_SHA: revision,
      GH_TOKEN: "local-test-token", GITHUB_API_URL: `http://127.0.0.1:${server.address().port}` },
  });
  try {
    await run();
    assert.deepEqual(mutations.map(item => item.split(" ")[0]), ["POST", "POST", "POST", "PATCH"]);
    assert.equal(release.draft, false);
    assert.equal(assets.length, 2);
    release.draft = true;
    tagExists = false;
    await run();
    assert.equal(mutations.length, 5, "retry must recover an existing draft without re-uploading or creating another release");
    const before = mutations.length;
    await run();
    assert.equal(mutations.length, before, "identical retries must not replace assets");
    tagRevision = "b".repeat(40);
    await assert.rejects(run(), /different commit/u);
    assert.equal(mutations.length, before, "different commit must not mutate release");
    tagRevision = revision;
    assets[0].digest = `sha256:${"0".repeat(64)}`;
    await assert.rejects(run(), /different or unverifiable bytes/u);
    assert.equal(mutations.length, before, "asset conflict must fail before upload");
    await write(`artifacts/releases/${name}`, "tampered");
    await assert.rejects(run(), /checksum mismatch/u);
    assert.equal(mutations.length, before);
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
}
