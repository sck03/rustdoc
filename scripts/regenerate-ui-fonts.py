"""Explicit maintenance tool; ordinary builds only verify the committed subsets."""

import argparse
import hashlib
import json
from pathlib import Path

import brotli
import fontTools
from fontTools import subset
from fontTools.ttLib import TTFont


ROOT = Path(__file__).resolve().parent.parent
FONT_ROOT = ROOT / "Resources/Fonts/OpenSource"
RANGES = FONT_ROOT / "ui-font-ranges.json"


def ranges(points):
    result = []
    for point in sorted(points):
        if result and point == result[-1][1] + 1:
            result[-1][1] = point
        else:
            result.append([point, point])
    return ",".join(f"U+{start:X}" + (f"-{end:X}" if end != start else "") for start, end in result)


def write_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--refresh-characters", action="store_true", help="Refresh the reviewed character snapshot from current React sources.")
    args = parser.parse_args()
    if (fontTools.__version__, brotli.__version__) != ("4.63.0", "1.2.0"):
        raise RuntimeError("Use fontTools 4.63.0 and Brotli 1.2.0 for reproducible WOFF2 output; this tool never installs dependencies.")
    if args.refresh_characters:
        points = set(range(0x250))
        for path in sorted((ROOT / "apps/export-doc-web/src").rglob("*")):
            if path.is_file() and path.suffix in (".ts", ".tsx"):
                points.update(map(ord, path.read_text(encoding="utf-8-sig")))
        # Source whitespace and control characters do not need outline glyphs.
        points.difference_update(range(0x20))
        points.difference_update(range(0x7F, 0xA0))
        points.add(0x20)
    else:
        points = set(map(ord, json.loads(RANGES.read_text(encoding="utf-8"))["characters"]))
    manifest_path = FONT_ROOT / "font-manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    for font in manifest["fonts"]:
        if font["family"] != "Noto Sans CJK SC":
            continue
        source = FONT_ROOT / font["fileName"]
        if hashlib.sha256(source.read_bytes()).hexdigest().upper() != font["sha256"]:
            raise RuntimeError(f"Source font SHA-256 mismatch: {source}")
        original = TTFont(source, recalcTimestamp=False)
        expected = set(original.getBestCmap()) & points
        metrics = {point: original["hmtx"][glyph] for point, glyph in original.getBestCmap().items() if point in expected}
        options = subset.Options()
        options.name_IDs = ["*"]
        options.name_legacy = True
        options.name_languages = ["*"]
        worker = subset.Subsetter(options=options)
        worker.populate(unicodes=points)
        worker.subset(original)
        # Derivatives use a distinct internal name and retain all copyright/license records.
        style = source.stem.split("-")[-1]
        names = {1: "ExportDoc UI Sans", 3: f"ExportDoc UI Sans {style}", 4: f"ExportDoc UI Sans {style}", 6: f"ExportDocUISans-{style}", 16: "ExportDoc UI Sans"}
        for record in original["name"].names:
            if record.nameID in names:
                record.string = names[record.nameID].encode(record.getEncoding())
        cff = original["CFF "].cff
        cff.fontNames = [f"ExportDocUISans-{style}"]
        cff.topDictIndex[0].FamilyName = "ExportDoc UI Sans"
        cff.topDictIndex[0].FullName = f"ExportDoc UI Sans {style}"
        destination = FONT_ROOT / f"ExportDocUISans-{style}.woff2"
        original.flavor = "woff2"
        original.save(destination)
        with TTFont(destination, recalcTimestamp=False) as generated:
            assert set(generated.getBestCmap()) == expected, "Subset must retain every requested supported character"
            assert all(generated["hmtx"][glyph] == metrics[point] for point, glyph in generated.getBestCmap().items()), "Subset must preserve layout metrics"
        font["uiSubset"] = {"fileName": destination.name, "sha256": hashlib.sha256(destination.read_bytes()).hexdigest().upper()}
        print(f"{destination.name}: {destination.stat().st_size} bytes, {len(expected)} mapped characters")
    write_json(RANGES, {"schemaVersion": 1, "generator": "fontTools 4.63.0 / Brotli 1.2.0", "characters": "".join(map(chr, sorted(points))), "unicodeRange": ranges(points), "remainderUnicodeRange": ranges(set(range(0x110000)) - points)})
    write_json(manifest_path, manifest)


if __name__ == "__main__":
    main()
