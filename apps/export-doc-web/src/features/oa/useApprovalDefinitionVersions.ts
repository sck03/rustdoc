import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { ExportDocManagerApiClient } from "../../api/index.ts";
import { largeDocumentQueryOptions } from "../../api/queryRetention.ts";

export function useApprovalDefinitionVersions(client: ExportDocManagerApiClient, definitionKey: string, enabled = true) {
  const [page, setPage] = useState({ key: definitionKey, number: 1 });
  const pageNumber = page.key === definitionKey ? page.number : 1;
  const pageSize = 20;
  const query = useQuery({
    ...largeDocumentQueryOptions,
    queryKey: ["office", "approval-settings", "versions", definitionKey, pageNumber],
    enabled: enabled && Boolean(definitionKey),
    queryFn: ({ signal }) => client.listOaDefinitionVersions({ definitionKey, pageNumber, pageSize }, { signal }),
    refetchOnWindowFocus: false,
  });
  return { query, pageNumber, pageSize, setPageNumber: (number: number) => setPage({ key: definitionKey, number }) };
}

export function useApprovalDefinitionVersion(client: ExportDocManagerApiClient, definitionKey: string, version: number) {
  return useQuery({
    ...largeDocumentQueryOptions,
    queryKey: ["office", "approval-settings", "version", definitionKey, version],
    enabled: Boolean(definitionKey) && version > 0,
    queryFn: ({ signal }) => client.getOaDefinitionVersion({ definitionKey, version }, { signal }),
    staleTime: Infinity,
  });
}
