import { validHsYear } from "../master-data/hsYear.ts";
import { useEffect, useMemo, useState } from "react";
import type { ApiInvoiceItemDto, ExportDocManagerApiClient, HsCodeKnowledgeFeedbackInput, HsCodeKnowledgeSearchResult } from "../../api/index.ts";
import { ExactDecimal, decimalText } from "../../ui/decimalSum.ts";
import { normalizeText, readApiError } from "../../ui/formUtils.ts";
import { useScopedMutation } from "../../ui/useScopedMutation.ts";
import { useTransientPreview } from "../../ui/useTransientPreview.ts";
import { buildInvoiceHsFeedbackContext, buildInvoiceHsQuery } from "./invoiceHsKnowledgeModel.ts";

export type InvoiceHsApply = (patch: Partial<ApiInvoiceItemDto>, result: HsCodeKnowledgeSearchResult, feedback: HsCodeKnowledgeFeedbackInput) => void;

export function useInvoiceHsKnowledge(client: ExportDocManagerApiClient, item: ApiInvoiceItemDto | null, open: boolean, onApply: InvoiceHsApply, onClose: () => void) {
  const [draft, setDraft] = useState("");
  const [message, setMessage] = useState("");
  const scope = useMemo(() => ({ client, item, open, draft }), [client, item, open, draft]);
  useEffect(() => {
    setDraft(open ? buildInvoiceHsQuery(item) : "");
    setMessage("");
  }, [client, item, open]);
  const lookup = useTransientPreview(scope, async (signal, query: string) => ({
    submittedQuery: query, ...await client.searchInvoiceHsCodeKnowledge({ query, maxResults: 20 }, { signal }),
  }), error => setMessage(readApiError(error)), result => setMessage(result.message));
  const applyCommand = useScopedMutation("invoice-hs", scope, {
    mutationFn: async (result: HsCodeKnowledgeSearchResult, signal) => {
      const snapshot = lookup.preview;
      if (!open || !snapshot?.items.includes(result) || !result.canUse || !result.currentCode) {
        throw new Error("匹配条件已变化，请重新查询。");
      }
      const standard = await client.getInvoiceHsCode({ code: result.currentCode }, { signal });
      if (standard.status !== "Active" || standard.requiresAnnualReview || !standard.sourceName?.trim() || !standard.lastVerifiedAt ||
        !validHsYear(standard.effectiveYear)) {
        throw new Error("该编码已不再是经过年度验证的当前有效编码，请重新查询。");
      }
      const context = buildInvoiceHsFeedbackContext(item, result.name, result.specification);
      const feedback: HsCodeKnowledgeFeedbackInput = {
        queryText: snapshot.submittedQuery, productName: context.productName, specification: context.specification,
        candidateCode: result.currentCode, accepted: true,
      };
      const patch: Partial<ApiInvoiceItemDto> = { hsCode: result.currentCode };
      if (!normalizeText(item?.unitCN) && normalizeText(standard.unit)) patch.unitCN = normalizeText(standard.unit);
      if (ExactDecimal.from(item?.taxRebateRate ?? "0").compare(0) === 0) {
        const rate = parsePercent(standard.rebateRate);
        if (rate != null) patch.taxRebateRate = rate;
      }
      return { patch, feedback };
    },
    onSuccess: ({ patch, feedback }, result) => { onApply(patch, result, feedback); onClose(); },
    onError: error => setMessage(readApiError(error)),
  });
  const busy = lookup.isPending || applyCommand.isPending;
  return {
    draft, message, busy, results: lookup.preview?.items ?? [],
    setDraft: (value: string) => { setDraft(value); setMessage(""); },
    search: () => { if (open && draft.trim() && !busy) { setMessage(""); void lookup.generate(draft.trim()); } },
    apply: (result: HsCodeKnowledgeSearchResult) => { if (!busy) { setMessage(""); applyCommand.mutate(result); } },
  };
}

function parsePercent(value?: string) {
  const text = (value ?? "").trim().replace(/%$/, "").trim();
  if (!text) return null;
  try {
    const decimal = ExactDecimal.from(decimalText(text));
    return decimal.compare(0) >= 0 && decimal.compare(100) <= 0 ? decimal.toString() : null;
  } catch { return null; }
}
