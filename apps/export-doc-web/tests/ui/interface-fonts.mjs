import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const repo = path.resolve(import.meta.dirname, '../../../..');
const app = path.join(repo, 'apps/export-doc-web/src/app');
const source = path.join(app, 'typographyPolicy.ts');
const tokens = await fs.readFile(path.join(repo, 'apps/export-doc-web/src/styles/tokens/type.css'), 'utf8');

for (const systemFonts of [false, true]) {
  const result = await build({
    stdin: {
      contents: `import * as typography from ${JSON.stringify(source)}; globalThis.typography = typography;`,
      resolveDir: app,
      loader: 'ts',
    },
    bundle: true,
    write: false,
    format: 'iife',
    platform: 'browser',
    logLevel: 'silent',
    define: { 'import.meta.url': JSON.stringify(pathToFileURL(source).href) },
    plugins: systemFonts ? [{
      name: 'station-font-profile',
      setup(builder) {
        builder.onResolve({ filter: /^\.\/portableSansFonts\.ts$/ }, () => ({ path: path.join(app, 'portableSansFonts.system.ts') }));
        builder.onResolve({ filter: /^\.\/portableSerifFont\.ts$/ }, () => ({ path: path.join(app, 'portableSerifFont.disabled.ts') }));
      },
    }] : [],
  });
  const code = result.outputFiles[0].text;
  const document = { documentElement: { dataset: {} }, fonts: new Set() };
  const context = vm.createContext({
    document,
    URL,
    FontFace: class {
      constructor(family, source, descriptors) {
        Object.assign(this, { family, source, ...descriptors });
      }
    },
  });
  vm.runInContext(code, context);
  const { typography } = context;
  typography.installPortableFonts();
  assert.equal(document.documentElement.dataset.interfaceFontProfile, systemFonts ? 'system-ui' : 'bundled');
  assert.equal(document.fonts.size, systemFonts ? 0 : 4, 'The selected profile registers exactly its available faces');
  assert.equal(typography.portableReportSansFontFamily, 'Noto Sans CJK SC', 'Report family identity stays stable');
  assert.equal(typography.portableReportSerifFontFamily, 'Noto Serif CJK SC');
  if (systemFonts) {
    assert(!code.includes('.woff2'), 'The station module graph contains no bundled font asset URLs');
  } else {
    const sans = [...document.fonts].filter(face => face.family === typography.portableReportSansFontFamily);
    assert.deepEqual(sans.map(face => face.weight), ['400', '500', '700'], 'Bundled products retain all real Sans weights');
    assert([...document.fonts].every(face => face.display === 'swap'), 'Font loading keeps the interface available');
    for (const name of ['NotoSansCJKsc-Regular', 'NotoSansCJKsc-Medium', 'NotoSansCJKsc-Bold', 'NotoSerifCJKsc-Regular']) {
      assert(code.includes(`${name}.woff2`), `The complete approved ${name} asset remains referenced`);
    }
    const target = new Set();
    typography.sharePortableFonts(target);
    assert.equal(target.size, 4, 'Report and iframe previews still share every bundled face');
  }
}

assert.match(tokens, /:root\s*\{\s*--edm-font-sans:\s*"Noto Sans CJK SC",\s*sans-serif;/u, 'Bundled typography remains the default');
assert.match(tokens, /:root\[data-interface-font-profile="system-ui"\]\s*\{\s*--edm-font-sans:\s*system-ui,\s*"Microsoft YaHei UI",\s*"Microsoft YaHei",\s*sans-serif;\s*\}/u, 'The Windows station changes only the shared family token');
console.log('Interface font profiles passed: asset-free system UI and complete bundled report faces');
