import { useQueryClient } from "@tanstack/react-query";

export function hsKnowledgeKeys() {
  return [["hs-knowledge"], ["hs-remote-candidates"], ["hs-history-candidates"], ["master-data", "hs-codes"]] as const;
}

export function useRefreshHsKnowledge() {
  const cache = useQueryClient();
  return async () => {
    await Promise.all(hsKnowledgeKeys().map(queryKey => cache.invalidateQueries({ queryKey }, { throwOnError: true })));
  };
}
