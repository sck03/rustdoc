import { normalizeReleaseVersion } from "./release-version.mjs";
import { normalizeProductEdition, productEditionCatalog } from "./product-editions.mjs";
import { nativeTargets } from "./native-targets.mjs";

const targets = nativeTargets.map(({ os, architecture, runner, rustTarget, bundles }) => ({ os, architecture, runner, target: rustTarget, bundles }));

export function createReleasePlan({ product, os, architecture, version, repository, edition }) {
  if (!["desktop", "web", "container"].includes(product)) throw new Error("Unknown release product.");
  if (!["windows", "linux", "macos", "all"].includes(os)) throw new Error("Unknown release OS.");
  if (!["x64", "arm64", "all"].includes(architecture)) throw new Error("Unknown release architecture.");
  if (product === "container" && os !== "linux") throw new Error("Containers require Linux.");
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/u.test(repository)) throw new Error("Invalid GitHub repository.");
  const include = targets.filter(target => (os === "all" || target.os === os)
    && (architecture === "all" || target.architecture === architecture)
    // The governed PostgreSQL Windows client is x64 only.
    && !(product === "web" && target.os === "windows" && target.architecture === "arm64"))
    .map(target => ({ ...target, artifact: `${target.os}-${target.architecture}`,
      ...(product === "container" ? { platform: `linux/${target.architecture === "x64" ? "amd64" : "arm64"}` } : {}) }));
  if (!include.length) throw new Error("该产品没有支持的 OS/架构组合；macOS 仅 ARM64，Windows 网页服务仅 x64。");
  const selection = edition || (product === 'desktop' ? productEditionCatalog.defaultEdition : 'Full');
  if (product !== 'desktop' && selection !== 'Full') throw new Error('Web and container products retain the Full edition.');
  const editions = product !== 'desktop' ? [] : selection === 'All'
    ? Object.keys(productEditionCatalog.editions) : [normalizeProductEdition(selection)];
  const matrix = { include: product === 'desktop' ? include.flatMap(target => editions.map(edition => ({ ...target, edition }))) : include };
  return { version: normalizeReleaseVersion(version), matrix,
    image: `ghcr.io/${repository.split("/")[0].toLowerCase()}/exportdoc-rust-native` };
}
