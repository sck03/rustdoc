import type { ApiInvoiceDetailDto } from "../../api/index.ts";
import { normalizeInvoiceForSave } from "./invoiceModel.ts";
import { acknowledgeInvoiceHsFeedback, collectInvoiceHsFeedback } from "./invoiceHsFeedbackDraft.ts";
import { createInvoiceDraftComparer } from "./invoiceDraftEquality.ts";
import { isRouteDraftScopeCurrent } from "../../ui/routeDraftScope.ts";
import { newInvoiceItemDraft, rememberSavedInvoiceItem, resolveInvoiceItemIdentity, withInvoiceItemDrafts } from "./invoiceItemIdentity.ts";

export function reconcileSavedInvoice(current: ApiInvoiceDetailDto, submitted: ApiInvoiceDetailDto, saved: ApiInvoiceDetailDto,
  currentDraft = normalizeInvoiceForSave(current, submitted.id)) {
  const items = acknowledgeInvoiceHsFeedback(current.items, submitted.pendingHsFeedback ?? []);
  const compare = createInvoiceDraftComparer();
  const changed = collectInvoiceHsFeedback(items).length > 0 ||
    !compare({ ...currentDraft, pendingHsFeedback: [] }, { ...submitted, pendingHsFeedback: [] });
  submitted.items.forEach((item, index) => {
    const persisted = saved.items[index];
    if (persisted) rememberSavedInvoiceItem(item, persisted);
  });
  return {
    changed,
    invoice: changed ? { ...saved, ...current, id: saved.id, rowVersion: saved.rowVersion,
      ownerUserId: saved.ownerUserId, companyScope: saved.companyScope, departmentId: saved.departmentId,
      items: items.map(item => ({ ...item, ...resolveInvoiceItemIdentity(item), invoiceId: saved.id })) } : {
        ...saved, items: saved.items.map((item, index) => submitted.items[index]
          ? { ...submitted.items[index], ...item } : newInvoiceItemDraft(item)),
      },
  };
}

export type InvoiceSaveContinuation = { invoice: ApiInvoiceDetailDto };
export function readInvoiceSaveContinuation(state: unknown, saved: ApiInvoiceDetailDto, owner: object): InvoiceSaveContinuation | null {
  if (!isRouteDraftScopeCurrent(owner, state) || !state || typeof state !== "object" || !("invoiceSaveContinuation" in state)) return null;
  const continuation = state.invoiceSaveContinuation as InvoiceSaveContinuation | undefined;
  return continuation?.invoice?.id === saved.id && continuation.invoice.rowVersion === saved.rowVersion
    && Array.isArray(continuation.invoice.items) ? { invoice: withInvoiceItemDrafts(continuation.invoice) } : null;
}
