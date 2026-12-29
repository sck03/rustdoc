import type { ReactNode } from "react";
import { useRouteQuery } from "../../ui/useRouteQuery.ts";
import { SelectField } from "../../ui/FormFields.tsx";
import { DocumentFieldLabelsSettingsPanel } from "./DocumentFieldLabelsSettingsPanel.tsx";
import { NumberSetting, readSettingString } from "./SettingsFieldControls.tsx";
import { SettingsSectionNav } from "./SettingsSectionNav.tsx";
import { readDocumentFieldGroup } from "./settingsNavigationModel.ts";
import type { SettingsRecord } from "./settingsTypes.ts";
import { useModulePermission } from "../../app/PermissionAccessContext.tsx";

const documentSections = [
  { key: "documentDefaults", label: "录入默认值", moduleKey: "document.invoices" },
  { key: "documentFields", label: "字段名称", moduleKey: "document.invoices" },
  { key: "singleWindow", label: "申报默认值", moduleKey: "document.single-window" },
] as const;

export default function DocumentSettingsPanel({ settings, disabled, search, onChange, declarationDefaults }: {
  settings: SettingsRecord;
  disabled: boolean;
  search: string;
  onChange: (path: string[], value: unknown) => void;
  declarationDefaults: ReactNode;
}) {
  const { update } = useRouteQuery();
  const invoices = useModulePermission("document.invoices");
  const singleWindow = useModulePermission("document.single-window");
  const sections = documentSections.filter(item => item.moduleKey === "document.invoices" ? invoices.canView : singleWindow.canView);
  const section = sections.find((item) => item.key === new URLSearchParams(search).get("section"))?.key ?? sections[0]?.key;
  const group = readDocumentFieldGroup(search);

  return <>
    {sections.length > 1 && <SettingsSectionNav label="单据设置分类" sections={sections} activeSection={section ?? ""} onSelect={(next) => update({ section: next }, false)} />}
    {section === "singleWindow" ? declarationDefaults : section === "documentFields"
      ? <DocumentFieldLabelsSettingsPanel settings={settings} disabled={disabled} group={group} onGroupChange={(next) => update({ group: next })} onChange={onChange} />
      : section === "documentDefaults" ? <section className="form-section" aria-label="发票录入默认值">
        <div className="section-header"><h2>发票录入默认值</h2></div>
        <fieldset className="settings-fieldset" disabled={disabled}>
          <div className="field-grid document-settings-fields">
            <SelectField label="默认显示备用列数"
              value={readSettingString(settings, ["system", "itemEntrySpareColumnCount"]) || "0"}
              includeEmptyOption={false}
              options={Array.from({ length: 11 }, (_, count) => ({ value: String(count), label: count ? `显示前 ${count} 个备用列` : "隐藏全部空备用列（默认）" }))}
              description="新建和编辑发票均适用；已有内容的备用列自动显示。可在明细表的“显示列”中临时调整。"
              onChange={(value) => onChange(["system", "itemEntrySpareColumnCount"], Number(value))} />
            <NumberSetting settings={settings} path={["system", "itemEntryBlankRowCount"]} label="明细空白行数" onChange={onChange} />
          </div>
        </fieldset>
      </section> : null}
  </>;
}
