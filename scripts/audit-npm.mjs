import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { classifyNpmAudit } from "./lib/dependency-audit.mjs";

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const packageRoot = process.argv[2]
  ? path.resolve(process.cwd(), process.argv[2])
  : path.join(repositoryRoot, "apps", "export-doc-web");
const npmExecPath = String(process.env.npm_execpath || (process.platform === "win32"
  ? path.join(path.dirname(process.execPath), "node_modules", "npm", "bin", "npm-cli.js")
  : "")).trim();
const npmCommand = npmExecPath ? process.execPath : "npm";
const npmArguments = [
  ...(npmExecPath ? [npmExecPath] : []),
  "audit",
  "--package-lock-only",
  "--include=dev",
  "--include=optional",
  "--include=peer",
  "--audit-level=high",
  "--json",
  "--registry=https://registry.npmjs.org",
];
const audit = spawnSync(
  npmCommand,
  npmArguments,
  {
    cwd: packageRoot,
    encoding: "utf8",
    windowsHide: true,
    timeout: 120_000,
    maxBuffer: 8 * 1024 * 1024,
  },
);

try {
  const result = classifyNpmAudit(audit);
  if (result.state !== "passed") process.stderr.write(`${JSON.stringify(result.report, null, 2)}\n`);
  process.stdout.write(`npm full audit ${result.state}: ${path.relative(repositoryRoot, packageRoot)} (includes development dependencies; blocks high/critical).\n`);
  process.exitCode = result.exitCode;
} catch (error) {
  process.stderr.write(`npm full audit execution failed: ${error.message}\n`);
  process.exitCode = 2;
}
