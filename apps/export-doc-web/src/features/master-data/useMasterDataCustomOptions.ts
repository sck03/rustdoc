import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { ExportDocManagerApiClient } from "../../api/index.ts";
import { queryKeys } from "../../api/queryKeys.ts";
import { useModulePermission } from "../../app/PermissionAccessContext.tsx";
import { normalizeText, readApiError } from "../../ui/formUtils.ts";
import { useScopedMutation } from "../../ui/useScopedMutation.ts";
import { hasCustomOptionValue, loadCustomOptionMap, masterDataCustomOptionTypes } from "../custom-options/customOptionModel.ts";
import type { MasterDataEntityConfig } from "./masterDataTypes.ts";

const supportedTypes = new Set<string>(masterDataCustomOptionTypes);

export function useMasterDataCustomOptions({ client, config, scope, canOperate }: {
  client: ExportDocManagerApiClient;
  config: MasterDataEntityConfig;
  scope: string;
  canOperate: boolean;
}) {
  const permission = useModulePermission("document.custom-options");
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => setMessage(null), [client, scope]);
  const types = useMemo(() => [...new Set(config.sections.flatMap(section => section.fields)
    .map(field => field.customOptionType).filter((type): type is string => Boolean(type && supportedTypes.has(type))))], [config]);
  const query = useQuery({
    queryKey: queryKeys.customOptionsGroup(`master-data-${config.key}`),
    queryFn: ({ signal }) => loadCustomOptionMap(client, types, signal),
    enabled: permission.canView && types.length > 0,
    staleTime: 5 * 60 * 1000,
  });
  const customOptions = permission.canView ? query.data ?? {} : {};
  const save = useScopedMutation(`${scope}:custom-options`, client, {
    mutationFn: ({ optionType, value }: { optionType: string; value: string }, signal) =>
      client.saveCustomOption({ optionType, body: { value } }, { signal }),
    refreshKeys: () => permission.canView ? [queryKeys.customOptionsRoot()] : [],
    onSuccess: () => setMessage(null),
    onError: error => setMessage(`分类候选项保存失败：${readApiError(error)}`),
    onRefreshError: error => setMessage(`分类候选项已保存，但重新加载失败：${readApiError(error)}`),
  });

  return {
    customOptions,
    message,
    loadError: permission.canView && query.isError ? readApiError(query.error) : null,
    commit: (optionType: string, value: string) => {
      const normalized = normalizeText(value);
      if (canOperate && permission.canOperate && types.includes(optionType) && normalized
        && !hasCustomOptionValue(customOptions, optionType, normalized)) {
        setMessage(null);
        save.mutate({ optionType, value: normalized });
      }
    },
  };
}
