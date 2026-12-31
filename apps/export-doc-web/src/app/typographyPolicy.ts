import { portableSerifFontSource } from "./portableSerifFont.ts";
import { interfaceFontProfile, portableSansFontSources } from "./portableSansFonts.ts";

// Bundled report families match Resources/Fonts/OpenSource/font-manifest.json.
export const portableReportSansFontFamily = "Noto Sans CJK SC";

export const portableReportSerifFontFamily = "Noto Serif CJK SC";

export const portableReportFontFaces = [
  { value: "sans", label: "黑体 · 常规（Noto Sans）", fontFamily: portableReportSansFontFamily, bold: false },
  { value: "sans-bold", label: "黑体 · 粗体（Noto Sans）", fontFamily: portableReportSansFontFamily, bold: true },
  { value: "serif", label: "宋体 · 常规（Noto Serif）", fontFamily: portableReportSerifFontFamily, bold: false },
] as const;

export function installPortableFonts() {
  document.documentElement.dataset.interfaceFontProfile = interfaceFontProfile;
  const sources: (readonly [string, string, string, string])[] = portableSansFontSources.map(
    ([source, weight, unicodeRange]) => [portableReportSansFontFamily, source, weight, unicodeRange],
  );
  if (portableSerifFontSource) sources.push([portableReportSerifFontFamily, portableSerifFontSource, "400", "U+0-10FFFF"]);
  for (const [family, source, weight, unicodeRange] of sources) {
    document.fonts.add(new FontFace(family, `url("${source}")`, { weight, unicodeRange, style: "normal", display: "swap" }));
  }
}

export function sharePortableFonts(target: FontFaceSet) {
  for (const face of document.fonts) {
    const family = face.family.replace(/^["']|["']$/g, "");
    if (family === portableReportSansFontFamily || family === portableReportSerifFontFamily) target.add(face);
  }
}

export function buildPortableCanvasFont(weight: number, sizePx: number) {
  return `${weight} ${sizePx}px ${portableReportSansFontFamily}`;
}
