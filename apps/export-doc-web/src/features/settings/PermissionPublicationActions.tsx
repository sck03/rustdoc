import { useEffect, useRef, useState } from "react";
import type { ApiPermissionTemplateDto, ExportDocManagerApiClient, PermissionSchemeTarget, PermissionSchemeApply } from "../../api/index.ts";
import { OfficeField } from "../office/OfficeUi.tsx";
import { useOrganizationOperation } from "../organization/useOrganizationDirectory.ts";
import { createRequestKey } from "../../ui/createRequestKey.ts";
import { PermissionVersionPicker } from "./PermissionVersionPicker.tsx";
import { PermissionTargetPicker } from "./PermissionTargetPicker.tsx";
export function PermissionPublicationActions({ client, scheme, disabled, targetKind, onPublished, onBusy }: { client: ExportDocManagerApiClient; scheme: ApiPermissionTemplateDto; disabled: boolean; targetKind: "Account" | "Unit"; onPublished: (versionNumber: number) => void; onBusy?: (busy: boolean) => void }) {
  const [opened, setOpened] = useState(false);
  const [note, setNote] = useState("");
  const [selected, setSelected] = useState<PermissionSchemeTarget[]>([]);
  const [version, setVersion] = useState<number | null>(scheme.publishedVersion ?? null);
  const [message, setMessage] = useState("");
  const operation = useOrganizationOperation();
  const command = useRef<{ payload: string; key: string } | null>(null);
  const key = (body: unknown) => { const payload = JSON.stringify(body); if (command.current?.payload !== payload) command.current = { payload, key: createRequestKey() }; return command.current.key; };
  useEffect(() => { onBusy?.(operation.busy); return()=>onBusy?.(false); }, [operation.busy, onBusy]);
  const applyBody = (): PermissionSchemeApply => { const body = { schemeId: String(scheme.id), version: version ?? 0, targets: selected.map(({ kind, id, expectedVersion }) => ({ kind, id, expectedVersion })), note }; return { ...body, commandKey: key(body) }; };
  return <details onToggle={event => setOpened(event.currentTarget.open)}><summary>发布版本与权限应用</summary><p>先保存草稿，再发布。现有身份继续使用原版本，应用时重新核验权限上限和在途职责。</p><OfficeField label="发布或应用原因"><input required maxLength={500} value={note} disabled={operation.busy} onChange={event => setNote(event.target.value)} /></OfficeField>
    <button type="button" className="command-button" disabled={disabled || operation.busy || !note.trim()} onClick={() => { const body = { schemeId: String(scheme.id), expectedVersion: scheme.versionNumber ?? 1, note }; void operation.run(signal => client.publishPermissionScheme({ body: { ...body, commandKey: key(body) } }, { signal }), result => { command.current = null; setVersion(result.version); setMessage(`已发布版本 ${result.version}`); onPublished(result.versionNumber); }); }}>发布当前草稿</button>
    {opened && <PermissionVersionPicker key={scheme.id} client={client} schemeId={scheme.id} value={version} disabled={operation.busy} onChange={setVersion} />}
    {opened && <PermissionTargetPicker client={client} schemeId={scheme.id} kind={targetKind} selected={selected} onChange={setSelected} disabled={operation.busy} />}
    <div className="office-card-actions"><button type="button" disabled={operation.busy || !version || !selected.length || !note.trim()} onClick={() => void operation.run(signal => client.previewPermissionSchemeApplication({ body: applyBody() }, { signal }), result => setMessage(`已核验 ${result.targets.length} 个身份；预览未改变权限。`))}>预览所选身份影响</button><button type="button" disabled={operation.busy || !version || !selected.length || !note.trim()} onClick={() => void operation.run(signal => client.applyPermissionSchemeVersion({ body: applyBody() }, { signal }), result => { command.current = null; setMessage(`已应用到 ${result.targets.length} 个身份。`); setSelected([]); })}>应用所选发布版本</button></div>
    {operation.error && <p role="alert">{operation.error}</p>}{message && <p role="status">{message}</p>}
  </details>;
}
