import { useEffect, useState } from "react";
import type { ApiPermissionResourceDefinitionDto, ApiPermissionTemplateDto, ExportDocManagerApiClient } from "../../api/index.ts";
import { OfficeField } from "../office/OfficeUi.tsx";
import { Button } from "../../ui/Button.tsx";
import { InlineNotice } from "../../ui/PageState.tsx";
import { PermissionVersionPicker } from "./PermissionVersionPicker.tsx";
import { PermissionTargetPicker } from "./PermissionTargetPicker.tsx";
import { PermissionApplicationPreview } from "./PermissionApplicationPreview.tsx";
import { usePermissionPublication } from "./usePermissionPublication.ts";

export function PermissionPublicationActions({ client, scheme, resources, disabled, targetKind, onPublished, onBusy }: {
  client: ExportDocManagerApiClient; scheme: ApiPermissionTemplateDto; resources: ApiPermissionResourceDefinitionDto[];
  disabled: boolean; targetKind: "Account" | "Unit"; onPublished: (versionNumber: number) => void; onBusy?: (busy: boolean) => void;
}) {
  const [opened, setOpened] = useState(false);
  const state = usePermissionPublication(client, scheme, targetKind, disabled, onPublished);
  useEffect(() => { onBusy?.(state.busy); return () => onBusy?.(false); }, [state.busy, onBusy]);
  const applyDisabled = state.busy || !state.version || !state.selected.length || !state.note.trim();
  return <details onToggle={event => setOpened(event.currentTarget.open)}><summary>发布版本与权限应用</summary>
    <p>先保存草稿，再发布。现有身份继续使用原版本，应用时重新核验权限上限和在途职责。</p>
    <OfficeField label="发布或应用原因"><input required maxLength={500} value={state.note} disabled={state.busy} onChange={event => state.setNote(event.target.value)} /></OfficeField>
    <Button className="command-button" disabled={disabled || state.busy || !state.note.trim()} onClick={() => void state.publish()}>发布当前草稿</Button>
    {opened && <PermissionVersionPicker key={scheme.id} client={client} schemeId={scheme.id} value={state.version} disabled={state.busy} onChange={state.setVersion} />}
    {opened && <PermissionTargetPicker client={client} schemeId={scheme.id} kind={targetKind} selected={state.selected} onChange={state.setSelected} disabled={state.busy} />}
    <div className="office-card-actions"><Button disabled={applyDisabled} onClick={() => void state.generatePreview()}>预览所选身份影响</Button><Button disabled={applyDisabled} onClick={() => void state.apply()}>应用所选发布版本</Button></div>
    {state.error && <InlineNotice tone="error">{state.error}</InlineNotice>}
    {state.message && <p role="status">{state.message}</p>}
    {state.preview && <PermissionApplicationPreview result={state.preview} targets={state.selected} resources={resources} />}
  </details>;
}
