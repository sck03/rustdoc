import { useState } from "react";
import { useQuery, type QueryKey } from "@tanstack/react-query";
import { useServerPageNumber } from "./useServerPageNumber.ts";

type Reference = { id: number | string };
type Page<T> = { items: T[]; totalCount: number; pageNumber?: number; pageSize?: number };

/** Retain only the current selection and one query page, scoped to its owner. */
export function usePagedReferenceOptions<T extends Reference>({ queryKey, load, value, selected, enabled = true, pageSize = 40 }: {
  queryKey: QueryKey; load(page: number, size: number, keyword: string, signal: AbortSignal): Promise<Page<T>>;
  value?: number | string | null; selected?: T | null; enabled?: boolean; pageSize?: number;
}) {
  const identity = JSON.stringify(queryKey);
  const initial = { identity, page: 1, keyword: "", input: "" };
  const [state, setState] = useState(initial);
  const current = state.identity === identity ? state : initial;
  const [retained, setRetained] = useState<{ identity: string; item?: T }>();
  const query = useQuery({ queryKey: [...queryKey, current.keyword, current.page], enabled,
    queryFn: ({ signal }) => load(current.page, pageSize, current.keyword, signal), gcTime: 0, refetchOnWindowFocus: false });
  const rows = query.data?.items ?? [];
  const matches = (item?: T | null) => item && String(item.id) === String(value) ? item : undefined;
  const chosen = matches(selected) ?? rows.find(item => String(item.id) === String(value))
    ?? (retained?.identity === identity ? matches(retained.item) : undefined);
  const options = chosen && !rows.some(item => String(item.id) === String(chosen.id)) ? [chosen, ...rows] : rows;
  function remember(item = chosen) { setRetained({ identity, item }); }
  function setPageNumber(page: number) {
    remember(); setState({ ...current, page });
  }
  useServerPageNumber(query, current.page, setPageNumber, pageSize);
  return {
    query, options, chosen,
    select: (id: number | string) => remember(options.find(item => String(item.id) === String(id))),
    keywordInput: current.input,
    setKeywordInput: (input: string) => setState({ ...current, input }),
    search: () => {
      remember();
      const keyword = current.input.trim();
      if (keyword === current.keyword && current.page === 1) void query.refetch();
      else setState({ ...current, keyword, page: 1 });
    },
    pagination: { pageNumber: current.page, pageSize, totalCount: query.data?.totalCount,
      isBusy: query.isFetching, onPageChange: setPageNumber },
  };
}
