import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const require = createRequire(path.join(root, "apps/export-doc-web/package.json"));
const { decompress } = require("wawoff2");
const fontRoot = path.join(root, "Resources/Fonts/OpenSource");
const manifest = JSON.parse(await readFile(path.join(fontRoot, "font-manifest.json"), "utf8"));
const ui = JSON.parse(await readFile(path.join(fontRoot, "ui-font-ranges.json"), "utf8"));
const uiPoints = new Set([...ui.characters].map(character => character.codePointAt(0)));
function tables(bytes) {
  assert.equal(bytes.toString("ascii", 0, 4), "OTTO");
  const result = new Map();
  for (let i = 0; i < bytes.readUInt16BE(4); i++) {
    const record = 12 + i * 16;
    const tag = bytes.toString("ascii", record, record + 4);
    const offset = bytes.readUInt32BE(record + 8), length = bytes.readUInt32BE(record + 12);
    assert(offset + length <= bytes.length);
    const value = Buffer.from(bytes.subarray(offset, offset + length));
    if (tag === "DSIG") {
      // WOFF2 omits the original container signature. Pinned Noto fonts have
      // an empty signature table; binary provenance remains SHA-256 verified.
      assert.equal(value.toString("hex"), "0000000100000000");
      continue;
    }
    if (tag === "head") {
      value.fill(0, 8, 12); // container checksum changes with table offsets
      value.writeUInt16BE(value.readUInt16BE(16) & ~0x0800, 16); // WOFF2 lossless-compression flag
    }
    result.set(tag, value);
  }
  return result;
}
function cmap(font) {
  const bytes = font.get('cmap');
  const offsets = Array.from({ length: bytes.readUInt16BE(2) }, (_, index) => bytes.readUInt32BE(4 + index * 8 + 4));
  const offset = offsets.find(value => bytes.readUInt16BE(value) === 12) ?? offsets.find(value => bytes.readUInt16BE(value) === 4);
  assert.notEqual(offset, undefined);
  const result = new Map();
  if (bytes.readUInt16BE(offset) === 12) {
    for (let i = 0; i < bytes.readUInt32BE(offset + 12); i++) {
      const group = offset + 16 + i * 12;
      const start = bytes.readUInt32BE(group), end = bytes.readUInt32BE(group + 4), glyph = bytes.readUInt32BE(group + 8);
      for (let point = start; point <= end; point++) if (glyph + point - start) result.set(point, glyph + point - start);
    }
  } else {
    const count = bytes.readUInt16BE(offset + 6) / 2;
    for (let i = 0; i < count; i++) {
      const end = bytes.readUInt16BE(offset + 14 + i * 2), start = bytes.readUInt16BE(offset + 16 + count * 2 + i * 2);
      const delta = bytes.readInt16BE(offset + 16 + count * 4 + i * 2), address = offset + 16 + count * 6 + i * 2, range = bytes.readUInt16BE(address);
      for (let point = start; point <= end && point < 0xFFFF; point++) {
        let glyph = range ? bytes.readUInt16BE(address + range + 2 * (point - start)) : point;
        if (!range || glyph) glyph = (glyph + delta) & 0xFFFF;
        if (glyph) result.set(point, glyph);
      }
    }
  }
  return result;
}
function metrics(font, glyph) {
  const count = font.get('hhea').readUInt16BE(34), bytes = font.get('hmtx');
  return [bytes.readUInt16BE(Math.min(glyph, count - 1) * 4), bytes.readInt16BE(glyph < count ? glyph * 4 + 2 : count * 4 + (glyph - count) * 2)];
}
function licenseNames(font) {
  const bytes = font.get('name'), strings = bytes.readUInt16BE(4), result = [];
  for (let i = 0; i < bytes.readUInt16BE(2); i++) {
    const offset = 6 + i * 12;
    if ([0, 13, 14].includes(bytes.readUInt16BE(offset + 6))) {
      const start = strings + bytes.readUInt16BE(offset + 10), length = bytes.readUInt16BE(offset + 8);
      result.push(bytes.subarray(offset, offset + 10).toString('hex') + ':' + bytes.subarray(start, start + length).toString('hex'));
    }
  }
  return result.sort();
}
let rawBytes = 0, webBytes = 0, uiBytes = 0;
for (const font of manifest.fonts) {
  assert(font.web, `${font.fileName}: declared web representation`);
  const original = await readFile(path.join(fontRoot, font.fileName));
  const compressed = await readFile(path.join(fontRoot, font.web.fileName));
  assert.equal(createHash("sha256").update(compressed).digest("hex").toUpperCase(), font.web.sha256);
  const before = tables(original), after = tables(Buffer.from(await decompress(compressed)));
  assert.deepEqual([...after.keys()].sort(), [...before.keys()].sort());
  for (const [tag, bytes] of before) assert.deepEqual(after.get(tag), bytes, `${font.fileName}: ${tag} preserves all glyphs, shaping, metrics and metadata`);
  if (font.uiSubset) {
    const bytes = await readFile(path.join(fontRoot, font.uiSubset.fileName));
    assert.equal(createHash('sha256').update(bytes).digest('hex').toUpperCase(), font.uiSubset.sha256);
    const generated = tables(Buffer.from(await decompress(bytes))), originalCmap = cmap(before), subsetCmap = cmap(generated);
    const expectedPoints = [...originalCmap.keys()].filter(point => uiPoints.has(point)).sort((a, b) => a - b);
    assert.deepEqual([...subsetCmap.keys()].sort((a, b) => a - b), expectedPoints, `${font.fileName}: every supported UI character is retained`);
    for (const [point, glyph] of subsetCmap) assert.deepEqual(metrics(generated, glyph), metrics(before, originalCmap.get(point)), `${font.fileName}: U+${point.toString(16)} preserves advance and bearing`);
    assert.deepEqual(licenseNames(generated), licenseNames(before), 'Subsetting retains copyright and OFL metadata');
    assert(bytes.length < compressed.length / 10, 'UI font subset materially reduces cold loading');
    uiBytes += bytes.length;
  }
  rawBytes += original.length; webBytes += compressed.length;
}
assert(webBytes < rawBytes);
console.log(JSON.stringify({ fonts: manifest.fonts.length, rawBytes, webBytes, uiBytes, savedBytes: rawBytes - webBytes, reductionPercent: (100 * (1 - webBytes / rawBytes)).toFixed(2) }));
