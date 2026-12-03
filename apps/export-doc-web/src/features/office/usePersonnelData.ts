import { queryPollingInterval } from "../../api/queryPollingPolicy.ts";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ApiUserDto, ExportDocManagerApiClient, PersonnelRecord } from "../../api/index.ts";
import { useOfficeOperation, useOfficePaging } from "./useOfficeData.ts";
import { identityQueryRoots } from "../../api/queryKeys.ts";
import { useDirectoryLocation } from "../../ui/useDirectoryLocation.ts";
import { useRouteQuery } from "../../ui/useRouteQuery.ts";
import { useServerPageNumber } from "../../ui/useServerPageNumber.ts";

export const usePersonnelOperation = (client?: ExportDocManagerApiClient, id = 0) => useOfficeOperation(identityQueryRoots, true, `personnel:${id}`, client);

export function useAcceptPersonnelRecord(user: ApiUserDto) {
  const queries = useQueryClient();
  return (saved: PersonnelRecord) => queries.setQueriesData<PersonnelRecord>(
    { queryKey: ["office", "people", "detail", user.id, user.companyScope] }, current => current?.employee.id === saved.employee.id && current.versionNumber < saved.versionNumber ? saved : current);
}

export function usePersonnelAttachments(client: ExportDocManagerApiClient, id: number, version: number) {
  const [cursors, setCursors] = useState<string[]>([""]);
  const after = cursors.at(-1)!;
  const query = useQuery({ queryKey: ["office", "people", "attachments", id, version, after],
    queryFn: ({ signal }) => client.listPersonnelAttachments({ id, after: after || undefined }, { signal }) });
  return { query, canPrevious: cursors.length > 1,
    previous: () => setCursors(current => current.slice(0, -1)),
    next: () => { if (query.data?.nextCursor) setCursors(current => [...current, query.data!.nextCursor!]); },
  };
}

export function usePersonnelDirectory(client: ExportDocManagerApiClient, user: ApiUserDto, directoryOnly = false, enabled = true, employeeId?: number) {
  const list = useDirectoryLocation("people", 24);
  const { params, update } = useRouteQuery();
  const paging = { pageNumber: list.pageNumber, pageSize: list.pageSize, setPageNumber: list.setPageNumber, resetPage: () => list.setPageNumber(1), changePageSize: list.setPageSize };
  const keyword = list.keywordInput, search = list.keyword;
  const departmentId = params.get("departmentId") ?? "";
  const status = directoryOnly ? "" : list.status;
  const attentionOnly = !directoryOnly && params.get("attention") === "true";
  const options = useQuery({ queryKey: ["office", "people", "options", user.id, user.companyScope, employeeId],
    queryFn: ({ signal }) => client.getPersonnelOptions({ employeeId }, { signal }) });
  const query = useQuery({
    queryKey: ["office", "people", "directory", user.id, user.companyScope, search, departmentId, status, attentionOnly, paging.pageNumber, paging.pageSize],
    queryFn: ({ signal }) => client.listPersonnel({ keyword: search || undefined, departmentId: departmentId || undefined,
      status: status || undefined, attentionOnly, pageNumber: paging.pageNumber, pageSize: paging.pageSize }, { signal }),
    refetchInterval: query => queryPollingInterval(query, 60_000), refetchIntervalInBackground: false,
    enabled,
  });
  useServerPageNumber(query, paging.pageNumber, paging.setPageNumber);
  return { paging, query, options, keyword, departmentId, status, attentionOnly,
    changeKeyword: (text: string) => { list.setKeywordInput(text); if (!text) list.setKeyword(""); },
    search: () => list.setKeyword(keyword),
    changeDepartment: (id: string) => update({ departmentId: id, peoplePage: null }),
    changeStatus: (next: string) => update({ peopleStatus: next, attention: null, peoplePage: null }),
    changeAttention: (next: boolean) => update({ attention: next, peopleStatus: null, peoplePage: null }),
  };
}

export function usePersonnelRecord(client: ExportDocManagerApiClient, user: ApiUserDto, id: number) {
  return useQuery({ queryKey: ["office", "people", "detail", user.id, user.companyScope, id],
    queryFn: ({ signal }) => client.getPersonnel({ id }, { signal }) });
}

export function usePersonnelClearance(client: ExportDocManagerApiClient, user: ApiUserDto, id: number) {
  return useQuery({ queryKey: ["office", "people", "clearance", user.id, user.companyScope, id],
    queryFn: ({ signal }) => client.getPersonnelClearance({ id }, { signal }), refetchInterval: query => queryPollingInterval(query, 15_000), refetchIntervalInBackground: false });
}

export function usePersonnelHistory(client: ExportDocManagerApiClient, user: ApiUserDto, id: number) {
  const paging = useOfficePaging();
  const query = useQuery({ queryKey: ["office", "people", "history", user.id, user.companyScope, id, paging.pageNumber, paging.pageSize],
    queryFn: ({ signal }) => client.getPersonnelHistory({ id, pageNumber: paging.pageNumber, pageSize: paging.pageSize }, { signal }) });
  useServerPageNumber(query, paging.pageNumber, paging.setPageNumber);
  return { paging, query };
}

export function usePersonnelAccountOptions(client: ExportDocManagerApiClient, user: ApiUserDto, id: number) {
  const paging = useOfficePaging();
  const [keyword, setKeyword] = useState("");
  const [search, setSearch] = useState("");
  const query = useQuery({ queryKey: ["office", "people", "accounts", user.id, user.companyScope, id, search, paging.pageNumber, paging.pageSize],
    queryFn: ({ signal }) => client.listPersonnelAccountOptions({ id, keyword: search || undefined, pageNumber: paging.pageNumber, pageSize: paging.pageSize }, { signal }) });
  useServerPageNumber(query, paging.pageNumber, paging.setPageNumber);
  return { paging, query, keyword, setKeyword, search: () => { setSearch(keyword.trim()); paging.resetPage(); } };
}
