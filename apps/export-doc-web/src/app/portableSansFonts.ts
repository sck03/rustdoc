export const interfaceFontProfile = "bundled";

export const portableSansFontSources: readonly (readonly [source: string, weight: string])[] = [
  [new URL("../../../../Resources/Fonts/OpenSource/NotoSansCJKsc-Regular.woff2", import.meta.url).href, "400"],
  [new URL("../../../../Resources/Fonts/OpenSource/NotoSansCJKsc-Medium.woff2", import.meta.url).href, "500"],
  [new URL("../../../../Resources/Fonts/OpenSource/NotoSansCJKsc-Bold.woff2", import.meta.url).href, "700"],
];
