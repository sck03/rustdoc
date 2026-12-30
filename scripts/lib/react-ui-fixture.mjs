import { once } from "node:events";
import fs from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { createRequire } from "node:module";
import { locateChromeForTesting } from "./chromium-executable.mjs";

export function createReactUiFixture(name, { fixedOutput = false } = {}) {
  const root = path.resolve(import.meta.dirname, "../.."), web = path.join(root, "apps/export-doc-web");
  const output = path.join(root, "artifacts", name, fixedOutput ? "" : String(Date.now()));
  const temp = path.join(output, "Temp");
  fs.mkdirSync(temp, { recursive: true });
  Object.assign(process.env, { TEMP: temp, TMP: temp, TMPDIR: temp });
  const require = createRequire(path.join(web, "package.json"));
  const build = fs.mkdtempDisposableSync(path.join(temp, "build-"));
  const bundle = path.join(build.path, "app.js"), stylesheet = path.join(build.path, "app.css");
  // Each test is a separate Node process. Keep its build for diagnosis only on failure.
  process.once("exit", code => { if (code === 0) build.remove(); });
  return { root, web, output, require, bundle, stylesheet,
    serve: title => serveFixture(title, bundle, stylesheet),
    source: name => JSON.stringify(path.join(web, "src", name).replaceAll("\\", "/")),
    // An empty path lets Playwright remove its profile from the fixture's temp directory on close.
    launch: (options = {}) => require("playwright").chromium.launchPersistentContext("",
      { ...options, executablePath: locateChromeForTesting(root), headless: true }) };
}

async function serveFixture(title, bundle, stylesheet) {
  const hasStylesheet = fs.existsSync(stylesheet);
  const html = `<!doctype html><html lang="zh-CN"><meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${title}</title>${hasStylesheet ? '<link rel="stylesheet" href="/app.css">' : ""}<div id="root"></div><script type="module" src="/app.js"></script></html>`;
  const assets = new Map([
    ["/", ["text/html; charset=utf-8", html]],
    ["/app.js", ["text/javascript", fs.readFileSync(bundle)]],
  ]);
  if (hasStylesheet) assets.set("/app.css", ["text/css", fs.readFileSync(stylesheet)]);
  const server = createServer((request, response) => {
    const asset = assets.get(request.url.split("?", 1)[0]);
    if (!asset) return response.writeHead(404).end();
    response.writeHead(200, { "Content-Type": asset[0] }).end(asset[1]);
  });
  await once(server.listen(0, "127.0.0.1"), "listening");
  return server;
}
