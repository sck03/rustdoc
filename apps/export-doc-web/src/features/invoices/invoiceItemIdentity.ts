import type { ApiInvoiceDetailDto, ApiInvoiceItemDto } from "../../api/index.ts";

// Symbols follow immutable edits and undo rows, but never enter JSON or browser history.
const draftKey = Symbol("invoice-item");
type DraftItem = ApiInvoiceItemDto & { [draftKey]?: { initialId: number } };
const savedIds = new WeakMap<object, { id: number; invoiceId: number }>();
let revision = 0;
export const invoiceItemIdentityRevision = () => revision;

export function newInvoiceItemDraft(item: ApiInvoiceItemDto): ApiInvoiceItemDto {
  return { ...item, [draftKey]: { initialId: item.id } } as DraftItem;
}

export function invoiceItemRenderKey(item: DraftItem, index: number) {
  return `${(item[draftKey]?.initialId ?? item.id) || "new"}-${index}`;
}

export function withInvoiceItemDrafts(invoice: ApiInvoiceDetailDto): ApiInvoiceDetailDto {
  return { ...invoice, items: invoice.items.map(newInvoiceItemDraft) };
}

export function rememberSavedInvoiceItem(submitted: DraftItem, saved: ApiInvoiceItemDto) {
  if (submitted[draftKey] && saved.id > 0) {
    const previous = savedIds.get(submitted[draftKey]);
    if (previous?.id !== saved.id || previous.invoiceId !== saved.invoiceId) {
      savedIds.set(submitted[draftKey], { id: saved.id, invoiceId: saved.invoiceId });
      revision += 1;
    }
  }
}

export function resolveInvoiceItemIdentity(item: DraftItem) {
  const saved = item[draftKey] && savedIds.get(item[draftKey]);
  return saved || { id: item.id, invoiceId: item.invoiceId };
}
