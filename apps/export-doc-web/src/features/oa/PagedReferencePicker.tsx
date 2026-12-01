import type { QueryKey } from "@tanstack/react-query";
import { Button } from "../../ui/Button.tsx";
import { InlineNotice } from "../../ui/PageState.tsx";
import { usePagedReferenceOptions } from "../../ui/usePagedReferenceOptions.ts";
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
  const picker = usePagedReferenceOptions({ queryKey, value, load: (page, size, _keyword, signal) => load(page, size, signal) });
  const { query, options: items, chosen: current } = picker;
  return <>
    <OfficeField label={label}><select required={required} value={value ?? ""} disabled={query.isFetching} onChange={event => { const id = event.target.value; picker.select(id); onChange(id || null); }}>
      <option value="">{emptyLabel}</option>
      {value && !items.some(item => item.id === value) && <option value={value}>{current ? current.name + " · " + current.code : "当前编号 #" + value + "（未核验）"}</option>}
      {items.map(item => <option key={item.id} value={item.id}>{item.name} · {item.code}</option>)}
    </select></OfficeField>
    {query.isError && <InlineNotice tone="error">{readApiError(query.error)} <Button type="button" onClick={() => void query.refetch()}>重试</Button></InlineNotice>}
    <Pagination {...picker.pagination} />
  </>;
}
