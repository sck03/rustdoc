import { unicodeRange, remainderUnicodeRange } from "../../../../Resources/Fonts/OpenSource/ui-font-ranges.json";

export const interfaceFontProfile = "bundled";

export const portableSansFontSources: readonly (readonly [source: string, weight: string, unicodeRange: string])[] = [
  [new URL("../../../../Resources/Fonts/OpenSource/ExportDocUISans-Regular.woff2", import.meta.url).href, "400", unicodeRange],
  [new URL("../../../../Resources/Fonts/OpenSource/NotoSansCJKsc-Regular.woff2", import.meta.url).href, "400", remainderUnicodeRange],
  [new URL("../../../../Resources/Fonts/OpenSource/ExportDocUISans-Medium.woff2", import.meta.url).href, "500", unicodeRange],
  [new URL("../../../../Resources/Fonts/OpenSource/NotoSansCJKsc-Medium.woff2", import.meta.url).href, "500", remainderUnicodeRange],
  [new URL("../../../../Resources/Fonts/OpenSource/ExportDocUISans-Bold.woff2", import.meta.url).href, "700", unicodeRange],
  [new URL("../../../../Resources/Fonts/OpenSource/NotoSansCJKsc-Bold.woff2", import.meta.url).href, "700", remainderUnicodeRange],
];
