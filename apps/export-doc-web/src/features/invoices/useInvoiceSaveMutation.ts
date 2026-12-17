import { useMemo, useRef, type Dispatch, type SetStateAction } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import type { ApiInvoiceDetailDto, ExportDocManagerApiClient, HsCodeKnowledgeFeedbackInput } from "../../api/index.ts";
import { queryKeys } from "../../api/queryKeys.ts";
import { isConcurrencyConflict, readApiError } from "../../ui/formUtils.ts";
import { useScopedMutation } from "../../ui/useScopedMutation.ts";
import { normalizeInvoiceForSave, normalizeInvoiceStatus } from "./invoiceModel.ts";
import { reconcileSavedInvoice } from "./invoiceSaveModel.ts";
import { invoiceViewKeys } from "./invoiceCache.ts";
import { withRouteDraftScope } from "../../ui/routeDraftScope.ts";

type TextSetter = Dispatch<SetStateAction<string | null>>;
export type InvoicePersistenceOptions = {
  client: ExportDocManagerApiClient; invoice: ApiInvoiceDetailDto | null; invoiceId: number; isNew: boolean;
  getCurrentDraft?: () => ApiInvoiceDetailDto | undefined;
  acknowledgeItemHsFeedback: (submitted: HsCodeKnowledgeFeedbackInput[]) => void;
  resetItemEditHistory: () => void; setConcurrencyMessage: TextSetter; setInvoice: Dispatch<SetStateAction<ApiInvoiceDetailDto | null>>;
  setMessage: TextSetter;
  setPersistedInvoiceDraft: Dispatch<SetStateAction<ApiInvoiceDetailDto | null>>;
  setPersistedInvoiceStatus: Dispatch<SetStateAction<string>>; setSuccessMessage: TextSetter;
};

export function useInvoiceSaveMutation(options: InvoicePersistenceOptions) {
  const { client, invoice, invoiceId, isNew, setInvoice, acknowledgeItemHsFeedback, setPersistedInvoiceDraft,
    setPersistedInvoiceStatus, resetItemEditHistory, setMessage, setConcurrencyMessage, setSuccessMessage } = options;
  const queryClient = useQueryClient(), navigate = useNavigate();
  const scope = useMemo(() => ({}), [client, invoiceId, isNew]);
  const latest = useRef({ scope, invoice, getCurrentDraft: options.getCurrentDraft });
  latest.current = { scope, invoice, getCurrentDraft: options.getCurrentDraft };
  return useScopedMutation("invoice-save", scope, {
    mutationFn: (body: ApiInvoiceDetailDto, signal) => isNew ? client.createInvoice({ body }, { signal }) : client.updateInvoice({ id: invoiceId, body }, { signal }),
    onSuccess: (response, body) => {
        if (!latest.current.invoice) return;
        const reconciled = reconcileSavedInvoice(latest.current.invoice, body, response.invoice, latest.current.getCurrentDraft?.());
        acknowledgeItemHsFeedback(body.pendingHsFeedback ?? []);
        setInvoice(reconciled.invoice);
        setPersistedInvoiceDraft(normalizeInvoiceForSave(response.invoice, response.id));
        setPersistedInvoiceStatus(normalizeInvoiceStatus(response.invoice.status));
        if (!reconciled.changed) resetItemEditHistory();
        setMessage(null); setConcurrencyMessage(null);
        const success = reconciled.changed ? "发票已保存；保存期间的后续修改仍在草稿中。" : response.isUpdate ? "发票已保存。" : "发票已创建。";
        setSuccessMessage(success);
        queryClient.setQueryData(queryKeys.invoice(response.id), response.invoice);
        if (isNew) navigate(`/invoices/${response.id}`, { replace: true, state: withRouteDraftScope(client, { successMessage: success,
          ...(reconciled.changed ? { invoiceSaveContinuation: { invoice: reconciled.invoice } } : {}) }) });
    },
    refreshKeys: response => invoiceViewKeys(response.id),
    onRefreshError: error => setMessage(`发票已保存，但关联列表刷新失败：${readApiError(error)}`),
    onError: error => {
      const message = readApiError(error);
      setMessage(isConcurrencyConflict(error) ? null : message);
      setConcurrencyMessage(isConcurrencyConflict(error) ? message : null);
      setSuccessMessage(null);
    },
  });
}
