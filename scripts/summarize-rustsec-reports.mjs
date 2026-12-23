import { readFileSync } from "node:fs";
import { parseRustSecReport } from "./lib/dependency-audit.mjs";

const reports = process.argv.slice(2);
if (!reports.length) throw new Error("Specify the cargo-audit JSON reports to summarize.");
for (const file of reports) {
  let report;
  try { report = parseRustSecReport(readFileSync(file, "utf8")); }
  catch (error) { console.error(`${file}: ${error.message}`); process.exitCode = 1; continue; }
  console.log(`${file}: ${report.lockfile["dependency-count"]} dependencies; ${report.database["advisory-count"]} advisories; ${report.vulnerabilities.count} vulnerabilities.`);
  for (const [kind, findings] of [["vulnerability", report.vulnerabilities.list], ...Object.entries(report.warnings)]) for (const finding of findings) {
    const advisory = finding.advisory ? `: ${finding.advisory.id}: ${finding.advisory.title}; patched ${finding.versions.patched.join(", ") || "none"}` : "";
    console.log(`  ${kind}: ${finding.package.name} ${finding.package.version}${advisory}.`);
  }
}
