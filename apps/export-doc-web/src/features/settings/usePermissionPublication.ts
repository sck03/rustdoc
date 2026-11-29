import { useEffect, useMemo, useRef, useState } from "react";
import type { ApiPermissionTemplateDto, ExportDocManagerApiClient, PermissionSchemeTarget, PermissionSchemeApply } from "../../api/index.ts";
import { identityQueryRoots } from "../../api/queryKeys.ts";
import { useOfficeOperation } from "../office/useOfficeData.ts";
import { createRequestKey } from "../../ui/createRequestKey.ts";
import { useTransientPreview } from "../../ui/useTransientPreview.ts";
import { readApiError } from "../../ui/formUtils.ts";

export function usePermissionPublication(client: ExportDocManagerApiClient, scheme: ApiPermissionTemplateDto, targetKind: "Account" | "Unit", disabled: boolean, onPublished: (versionNumber: number) => void) {
  const [note, setNote] = useState("");
  const [selected, setSelected] = useState<PermissionSchemeTarget[]>([]);
  const [version, setVersion] = useState<number | null>(scheme.publishedVersion ?? null);
  const [message, setMessage] = useState("");
  const [previewError, setPreviewError] = useState("");
  const operation = useOfficeOperation(identityQueryRoots, true, 'permission-publication:' + scheme.id + ':' + targetKind, client);
  const command = useRef<{ payload: string; key: string } | null>(null);
  const key = (body: unknown) => {
    const payload = JSON.stringify(body);
    if (command.current?.payload !== payload) command.current = { payload, key: createRequestKey() };
    return command.current.key;
  };
  const scope = useMemo(() => ({ client, id: scheme.id, revision: scheme.versionNumber, targetKind, version, selected, note, disabled }), [client, scheme.id, scheme.versionNumber, targetKind, version, selected, note, disabled]);
  const preview = useTransientPreview(scope, (signal, body: PermissionSchemeApply) => client.previewPermissionSchemeApplication({ body }, { signal }), error => setPreviewError(readApiError(error)));
  useEffect(() => { setPreviewError(""); }, [scope]);
  useEffect(() => { setMessage(""); command.current = null; }, [client, scheme.id, targetKind]);
  const applyBody = (): PermissionSchemeApply => {
    const body = { schemeId: String(scheme.id), version: version ?? 0, targets: selected.map(({ kind, id, expectedVersion }) => ({ kind, id, expectedVersion })), note };
    return { ...body, commandKey: key(body) };
  };
  const publish = () => {
    preview.clear();
    const body = { schemeId: String(scheme.id), expectedVersion: scheme.versionNumber ?? 1, note };
    return operation.run(signal => client.publishPermissionScheme({ body: { ...body, commandKey: key(body) } }, { signal }), result => {
      command.current = null; setVersion(result.version); setMessage('已发布版本 ' + result.version); onPublished(result.versionNumber);
    });
  };
  const apply = () => {
    preview.clear();
    return operation.run(signal => client.applyPermissionSchemeVersion({ body: applyBody() }, { signal }), result => {
      command.current = null; setMessage('已应用到 ' + result.targets.length + ' 个身份。'); setSelected([]);
    });
  };
  return { note, setNote, selected, setSelected, version, setVersion, message, error: previewError || operation.error,
    busy: operation.busy || preview.isPending, preview: preview.preview, publish, apply,
    generatePreview: () => { setPreviewError(""); return preview.generate(applyBody()); } };
}
