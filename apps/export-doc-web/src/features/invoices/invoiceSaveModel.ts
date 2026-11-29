import type { ApiInvoiceDetailDto } from "../../api/index.ts";
import { normalizeInvoiceForSave } from "./invoiceModel.ts";
import { acknowledgeInvoiceHsFeedback, collectInvoiceHsFeedback } from "./invoiceHsFeedbackDraft.ts";

export function reconcileSavedInvoice(current: ApiInvoiceDetailDto, submitted: ApiInvoiceDetailDto, saved: ApiInvoiceDetailDto) {
  const items = acknowledgeInvoiceHsFeedback(current.items, submitted.pendingHsFeedback ?? []);
  const content = (invoice: ApiInvoiceDetailDto) => ({ ...normalizeInvoiceForSave(invoice, submitted.id), pendingHsFeedback: [] });
  const changed = collectInvoiceHsFeedback(items).length > 0 ||
    JSON.stringify(content(current)) !== JSON.stringify(content(submitted));
  return {
    changed,
    invoice: changed ? { ...saved, ...current, id: saved.id, rowVersion: saved.rowVersion,
      ownerUserId: saved.ownerUserId, companyScope: saved.companyScope, departmentId: saved.departmentId,
      items: items.map(item => ({ ...item, invoiceId: saved.id })) } : saved,
  };
}

export type InvoiceSaveContinuation = { invoice: ApiInvoiceDetailDto };
export function readInvoiceSaveContinuation(state: unknown, saved: ApiInvoiceDetailDto): InvoiceSaveContinuation | null {
  if (!state || typeof state !== "object" || !("invoiceSaveContinuation" in state)) return null;
  const continuation = state.invoiceSaveContinuation as InvoiceSaveContinuation | undefined;
  return continuation?.invoice?.id === saved.id && continuation.invoice.rowVersion === saved.rowVersion
    && Array.isArray(continuation.invoice.items) ? continuation : null;
}
