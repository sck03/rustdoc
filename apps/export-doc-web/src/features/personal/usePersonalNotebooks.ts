import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { ApiUserDto, ExportDocManagerApiClient } from "../../api/index.ts";
import { queryPollingInterval } from "../../api/queryPollingPolicy.ts";
import { useDebouncedValue } from "../../ui/useDebouncedValue.ts";

export function usePersonalNotebooks(client: ExportDocManagerApiClient, user: ApiUserDto) {
  const [keyword, setKeyword] = useState(""), [pageNumber, setPageNumber] = useState(1);
  const request = { keyword: useDebouncedValue(keyword), pageNumber, pageSize: 50 };
  const query = useQuery({
    queryKey: ["personal", user.id, user.contextId, user.permissionSchemeVersion, "notebooks", request],
    queryFn: ({ signal }) => client.listPersonalNotebooks(request, { signal }), gcTime: 0,
    refetchInterval: query => queryPollingInterval(query, 60_000), refetchIntervalInBackground: false,
  });
  return { query, keyword, pageNumber, setPageNumber,
    search: (value: string) => { setKeyword(value); setPageNumber(1); } };
}
