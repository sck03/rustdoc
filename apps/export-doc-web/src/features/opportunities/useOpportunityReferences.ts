import { useMemo } from "react";
import { createRequestKey } from "../../ui/createRequestKey.ts";
import { usePagedReferenceOptions } from "../../ui/usePagedReferenceOptions.ts";
import { opportunityClosed } from "./salesOpportunityModel.ts";
import type { SalesOpportunityWorkspace } from "./useSalesOpportunityWorkspace.ts";

export function useOpportunityReferences({ client, record, draft, permissions }: SalesOpportunityWorkspace) {
  const scope = useMemo(createRequestKey, [client]);
  const editable = !opportunityClosed(record) && (record ? permissions.edit : permissions.create);
  const quoteEditable = record ? permissions.editQuote : permissions.createQuote;
  const customers = usePagedReferenceOptions({
    queryKey: ["sales-opportunity-options", scope, record?.id ?? "new", "customers", editable],
    value: draft.values.crmCustomerId, enabled: editable,
    selected: record ? { id: record.crmCustomerId, name: record.customerName } : undefined,
    load: async (pageNumber, pageSize, keyword, signal) => {
      const page = await client.queryCrmCustomers({ keyword, pageNumber, pageSize }, { signal });
      return { ...page, items: page.items.map(({ id, name }) => ({ id, name })) };
    },
  });
  const products = usePagedReferenceOptions({
    queryKey: ["sales-opportunity-options", scope, record?.id ?? "new", "products", editable, quoteEditable],
    value: draft.values.productId, enabled: editable && quoteEditable,
    selected: record?.productId ? { id: record.productId, name: [record.productCode, record.productName].filter(Boolean).join(" · ") } : undefined,
    load: async (pageNumber, pageSize, keyword, signal) => {
      const page = await client.listProducts({ keyword, pageNumber, pageSize }, { signal });
      return { ...page, items: page.items.map(item => ({ id: item.id, name: (item.productCode || "无货号") + " · " + (item.nameCN || item.nameEN) })) };
    },
  });
  return { customers, products, editable, quoteEditable };
}
