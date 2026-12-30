import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { defineConfig, searchForWorkspaceRoot } from "vite";
import react from "@vitejs/plugin-react";

const apiTarget =
  process.env.EXPORTDOC_DEV_API_PROXY_TARGET ??
  process.env.VITE_EXPORTDOC_API_BASE_URL ??
  "http://127.0.0.1:5188";

const edition = process.env.EXPORTDOCMANAGER_PRODUCT_EDITION ?? "Full";
const catalog = JSON.parse(readFileSync(new URL("../../scripts/product-editions.json", import.meta.url), "utf8"));
const profile = { ...catalog.editions, ...catalog.localTestEditions, ...catalog.companionEditions }[edition]?.resourceProfile;
if (typeof profile?.reportResources !== "boolean") throw new Error(`Missing frontend resource profile for ${edition}`);
if (!["bundled", "system-ui"].includes(profile.uiFontProfile) || !["all", "single-window"].includes(profile.frontendRoutes)) {
  throw new Error(`Invalid frontend profile for ${edition}`);
}
const frontendProfile = { schemaVersion: 1, reportResources: profile.reportResources, uiFontProfile: profile.uiFontProfile, frontendRoutes: profile.frontendRoutes };
const aliases = [
  ...(!profile.reportResources ? [{
    find: /^\.\/portableSerifFont\.ts$/,
    replacement: fileURLToPath(new URL("./src/app/portableSerifFont.disabled.ts", import.meta.url)),
  }] : []),
  ...(profile.uiFontProfile === "system-ui" ? [{
    find: /^\.\/portableSansFonts\.ts$/,
    replacement: fileURLToPath(new URL("./src/app/portableSansFonts.system.ts", import.meta.url)),
  }] : []),
  ...(profile.frontendRoutes === "single-window" ? [{
    find: /^\.\/workspace-routes\/registry\.tsx$/,
    replacement: fileURLToPath(new URL("./src/app/workspace-routes/stationRegistry.tsx", import.meta.url)),
  }] : []),
];

export default defineConfig({
  plugins: [react(), {
    name: "exportdoc-product-resources",
    generateBundle() {
      this.emitFile({ type: "asset", fileName: "exportdoc-frontend-profile.json", source: JSON.stringify(frontendProfile) });
    },
  }],
  resolve: { alias: aliases },
  build: {
    chunkSizeWarningLimit: 600,
    rolldownOptions: {
      preserveEntrySignatures: "allow-extension",
      output: {
        strictExecutionOrder: true,
        codeSplitting: {
          includeDependenciesRecursively: false,
          groups: [
            { name: "vendor-initial", test: /node_modules[\\/]/, tags: ["$initial"], priority: 100 },
            { name: "vendor-calendar", test: /node_modules[\\/]@fullcalendar[\\/]/, priority: 40, includeDependenciesRecursively: false },
            { name: "vendor-markdown", test: /node_modules[\\/](?:react-markdown|remark[^\\/]*|rehype[^\\/]*|unified|micromark[^\\/]*|mdast[^\\/]*|hast[^\\/]*|unist[^\\/]*|vfile[^\\/]*|decode-named-character-reference|character-entities[^\\/]*|property-information|space-separated-tokens|comma-separated-tokens|html-url-attributes|bail|trough|is-plain-obj|devlop|ccount|zwitch|trim-lines|longest-streak)[\\/]/, priority: 40, includeDependenciesRecursively: false },
            { name: "vendor-three", test: /node_modules[\\/]three[\\/]/, priority: 30 },
            { name: "vendor-react", test: /node_modules[\\/](?:react|react-dom|react-router|scheduler|@tanstack)[\\/]/, priority: 20 },
            { name: "vendor-icons", test: /node_modules[\\/]lucide-react[\\/]dist[\\/]esm[\\/](?!icons[\\/])/, priority: 10 },
            { name: "vendor", test: /node_modules[\\/](?!lucide-react[\\/])/ },
          ],
        },
      },
    },
  },
  server: {
    host: "127.0.0.1",
    port: 5173,
    fs: {
      allow: [
        searchForWorkspaceRoot(fileURLToPath(new URL(".", import.meta.url))),
        fileURLToPath(new URL("../../Resources/Fonts/OpenSource", import.meta.url)),
      ],
    },
    proxy: {
      "/api": apiTarget,
      "/downloads": apiTarget,
      "/healthz": apiTarget,
      "/livez": apiTarget,
      "/readyz": apiTarget,
      "/openapi": apiTarget,
    },
  },
});
