import { useState } from "react";
import { useQuery, type QueryKey } from "@tanstack/react-query";
import { Button } from "../../ui/Button.tsx";
import { InlineNotice } from "../../ui/PageState.tsx";
import { useServerPageNumber } from "../../ui/useServerPageNumber.ts";
import { Pagination } from "../../ui/primitives/Pagination.tsx";
import { OfficeField } from "../office/OfficeUi.tsx";
import { readApiError } from "../../ui/formUtils.ts";

type Option = { id: string; name: string; code: string };
type Page = { items: Option[]; totalCount: number };

/** Keep one server page and the selected label; unobserved pages leave the cache. */
export function PagedReferencePicker({ queryKey, load, label, value, onChange, required, emptyLabel }: {
  queryKey: QueryKey; load(page: number, pageSize: number, signal: AbortSignal): Promise<Page>;
  label: string; value?: string | null; onChange(id: string | null): void; required?: boolean; emptyLabel: string;
}) {
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Option>();
  const size = 40;
  const query = useQuery({ queryKey: [...queryKey, page], queryFn: ({ signal }) => load(page, size, signal), gcTime: 0, refetchOnWindowFocus: false });
  useServerPageNumber(query, page, setPage, size);
  const items = query.data?.items ?? [];
  const current = items.find(item => item.id === value) ?? (selected?.id === value ? selected : undefined);
  return <>
    <OfficeField label={label}><select required={required} value={value ?? ""} disabled={query.isFetching} onChange={event => { const id = event.target.value; setSelected(items.find(item => item.id === id)); onChange(id || null); }}>
      <option value="">{emptyLabel}</option>
      {value && !items.some(item => item.id === value) && <option value={value}>{current ? current.name + " · " + current.code : "当前编号 #" + value + "（未核验）"}</option>}
      {items.map(item => <option key={item.id} value={item.id}>{item.name} · {item.code}</option>)}
    </select></OfficeField>
    {query.isError && <InlineNotice tone="error">{readApiError(query.error)} <Button type="button" onClick={() => void query.refetch()}>重试</Button></InlineNotice>}
    <Pagination pageNumber={page} pageSize={size} totalCount={query.data?.totalCount ?? page * size} isBusy={query.isFetching} onPageChange={next => { if (current) setSelected(current); setPage(next); }} />
  </>;
}
