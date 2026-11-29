import type { ApiInvoiceItemDto, HsCodeKnowledgeFeedbackInput } from "../../api/index.ts";
import { buildInvoiceHsFeedbackContext } from "./invoiceHsKnowledgeModel.ts";

// Draft metadata follows immutable rows and undo snapshots; API projections strip it.
type DraftItem = ApiInvoiceItemDto & {
  hsFeedbackDraft?: { input: HsCodeKnowledgeFeedbackInput; fingerprint: string };
};
function fingerprint(item: ApiInvoiceItemDto) {
  return JSON.stringify([item.hsCode.trim(), buildInvoiceHsFeedbackContext(item)]).toLowerCase();
}
export function attachInvoiceHsFeedback(item: ApiInvoiceItemDto, input: HsCodeKnowledgeFeedbackInput): ApiInvoiceItemDto {
  return { ...item, hsFeedbackDraft: { input, fingerprint: fingerprint(item) } } as DraftItem;
}
export function stripInvoiceHsFeedback(item: DraftItem): ApiInvoiceItemDto {
  const { hsFeedbackDraft: _feedback, ...persisted } = item;
  return persisted;
}
export function collectInvoiceHsFeedback(items: DraftItem[]): HsCodeKnowledgeFeedbackInput[] {
  const pending = new Map<string, HsCodeKnowledgeFeedbackInput>();
  for (const item of items) {
    const draft = item.hsFeedbackDraft;
    if (draft && draft.fingerprint === fingerprint(item)) pending.set(JSON.stringify(draft.input), draft.input);
  }
  return [...pending.values()].slice(-100);
}
export function acknowledgeInvoiceHsFeedback(items: DraftItem[], submitted: HsCodeKnowledgeFeedbackInput[]) {
  const saved = new Set(submitted.map(input => JSON.stringify(input)));
  return items.map(item => item.hsFeedbackDraft && saved.has(JSON.stringify(item.hsFeedbackDraft.input))
    ? stripInvoiceHsFeedback(item) : item);
}
