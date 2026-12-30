import {
  singleWindowCustomsCooAplAddPath,
  singleWindowCustomsCooFetchPlacePath,
  singleWindowCustomsCooOrgCodePath,
  systemUpdaterEndpointPath,
} from "./settingsConfigurationPaths.ts";
import { settingsCategoryForPath } from "./settingsDraftModel.ts";
import { allSettingsCategories, filterDocumentSettingsSections, hasSettingsCategoryAccess, type documentSettingsSections, type SettingsCategoryCapabilities, type SettingsCategoryKey } from "./settingsCategoryCatalog.ts";
import type { SettingPatch } from "./settingsTypes.ts";

type DefaultSettingPatch = SettingPatch & { section?: typeof documentSettingsSections[number]["key"] };

export const systemDefaultPatches: DefaultSettingPatch[] = [
  { path: systemUpdaterEndpointPath, value: "" },
  { path: ["system", "itemEntryBlankRowCount"], value: 20, section: "documentDefaults" },
  { path: ["system", "itemEntrySpareColumnCount"], value: 0, section: "documentDefaults" },
  { path: ["system", "documentFieldLabels"], value: { invoice: {}, item: {}, payment: {} }, section: "documentFields" },
  { path: ["system", "logRetentionDays"], value: 30 },
  { path: ["system", "logRetainedFileCount"], value: 14 },
  { path: ["system", "defaultExportDirectory"], value: "" },
  { path: ["singleWindow", "customsCooDefaults", "applName"], value: "", section: "singleWindow" },
  { path: ["singleWindow", "customsCooDefaults", "applicant"], value: "", section: "singleWindow" },
  { path: ["singleWindow", "customsCooDefaults", "applTel"], value: "", section: "singleWindow" },
  { path: singleWindowCustomsCooOrgCodePath, value: "", section: "singleWindow" },
  { path: singleWindowCustomsCooFetchPlacePath, value: "", section: "singleWindow" },
  { path: singleWindowCustomsCooAplAddPath, value: "", section: "singleWindow" },
];

export function defaultPatchesForCategory(category: SettingsCategoryKey, desktop: boolean, capabilities: SettingsCategoryCapabilities) {
  const config = allSettingsCategories.find(item => item.key === category);
  if (!config || !hasSettingsCategoryAccess(config, capabilities)) return [];
  const sections = filterDocumentSettingsSections(capabilities.permissions);
  return systemDefaultPatches.filter(({ path, section }) => settingsCategoryForPath(path) === category
    && (!section || sections.some(item => item.key === section))
    && (desktop || !["updaterEndpoint", "defaultExportDirectory"].includes(path[1] ?? "")));
}
