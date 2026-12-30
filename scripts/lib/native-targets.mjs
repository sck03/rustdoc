import { readFileSync } from "node:fs";

const catalogue = JSON.parse(readFileSync(new URL("../native-targets.json", import.meta.url), "utf8"));
if (catalogue.schemaVersion !== 1 || !Array.isArray(catalogue.targets) || !catalogue.targets.length) {
  throw new Error("Invalid native target catalogue.");
}
export const nativeTargets = catalogue.targets;

export function resolveNativeTarget(rustTarget, { platform = process.platform, architecture = process.arch, environmentTarget = process.env.CARGO_BUILD_TARGET } = {}) {
  const os = platform === "darwin" ? "macos" : platform === "win32" ? "windows" : platform;
  // macOS defaults are explicit, so Cargo environment settings cannot select Intel.
  rustTarget ||= os === "macos" ? undefined : environmentTarget;
  const target = rustTarget
    ? nativeTargets.find(item => item.rustTarget === rustTarget || item.rustTargetAliases.includes(rustTarget))
    : nativeTargets.find(item => item.os === os && item.architecture === architecture);
  if (!target) {
    throw new Error(`Unsupported native target: ${rustTarget || `${os}/${architecture}`}. macOS supports ARM64 only; use aarch64-apple-darwin.`);
  }
  return { ...target, rustTarget: rustTarget || (target.os === "macos" ? target.rustTarget : "") };
}

export function resolveNativeBuildArguments(args, host) {
  const result = [...args];
  const targetFlags = result.flatMap((value, index) => value === "--target" || value === "-t" || value.startsWith("--target=") || /^-t.+/u.test(value) ? [index] : []);
  if (targetFlags.length > 1) throw new Error("Specify one native build target.");
  const index = targetFlags[0];
  const hasTarget = index !== undefined;
  const configured = hasTarget ? result[index].startsWith("--target=") ? result[index].slice(9) : /^-t.+/u.test(result[index]) ? result[index].slice(2) : result[index + 1] : undefined;
  if (hasTarget && (!configured || configured.startsWith("-"))) throw new Error("--target requires a Rust target.");
  const target = resolveNativeTarget(configured, host);
  if (!hasTarget && target.rustTarget) {
    const separator = result.indexOf("--");
    result.splice(separator < 0 ? result.length : separator, 0, "--target", target.rustTarget);
  }
  return result;
}
