import { useEffect, useRef, useState } from "react";
import type { ExportDocManagerApiClient, OaApprovalSettings, OaDeploymentApply, OaDeploymentResult } from "../../api/index.ts";
import { createRequestKey } from "../../ui/createRequestKey.ts";
import { useOfficeOperation } from "../office/useOfficeData.ts";
import type { PublicationApplicant, PublicationSample } from "./simulationSamples.ts";

export function useApprovalDeployment(client: ExportDocManagerApiClient, settings: OaApprovalSettings, action: "Publish" | "Disable", onSaved: (settings: OaApprovalSettings) => void) {
  const [selected, setSelected] = useState<string[]>([]);
  const [applicant, setApplicant] = useState<PublicationApplicant | null>(null);
  const [samples, setSamples] = useState<Record<string, PublicationSample[]>>({});
  const [result, setResult] = useState<OaDeploymentResult>();
  const generation = useRef(0);
  const attempt = useRef<OaDeploymentApply | undefined>(undefined);
  const operation = useOfficeOperation([["office", "approval-settings"]], false);
  const invalidate = () => { generation.current++; setResult(undefined); attempt.current = undefined; };
  useEffect(() => { invalidate(); setSamples({}); }, [client, settings, action]);
  const select = (keys: string[]) => { invalidate(); setSelected(keys); };
  const chooseApplicant = (value: PublicationApplicant) => { invalidate(); setApplicant(value); setSamples({}); };
  const collect = (key: string, value: PublicationSample[]) => { invalidate(); setSamples(current => ({ ...current, [key]: value })); };
  const canPreview = selected.length > 0 && (action === "Disable" || (!!applicant && selected.every(key => samples[key]?.length)));
  const preview = () => {
    if (!canPreview) return;
    invalidate();
    const current = generation.current;
    void operation.run(signal => client.previewOaDeployment({ body: {
      action, items: selected.map(definitionKey => ({ definitionKey, ...(action === "Publish" ? { samples: samples[definitionKey].map(entry => entry.sample) } : {}) })),
    } }, { signal }), value => { if (current === generation.current) setResult(value); }, false);
  };
  const ready = !!result && result.items.length > 0 && result.items.every(item => item.ready);
  const apply = () => {
    if (!result || !ready) return;
    attempt.current ??= { action, expectedVersion: result.expectedVersion, catalogRevision: result.catalogRevision,
      commandKey: createRequestKey(), items: result.items.map(({ definitionKey, expectedRevision }) => ({ definitionKey, expectedRevision,
        ...(action === "Publish" ? { samples: samples[definitionKey].map(entry => entry.sample) } : {}) })) };
    void operation.run(signal => client.applyOaDeployment({ body: attempt.current! }, { signal }), onSaved);
  };
  return { selected, applicant, samples, result, operation, select, chooseApplicant, collect, canPreview, preview, ready, apply };
}
