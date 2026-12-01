import { useState } from "react";
import type { AppSettings } from "../../api/index.ts";
import { buildDocumentEmailBody, buildDocumentEmailSubject } from "./invoiceReportPreviewModel.ts";

type RecipientDraft = { value: string; customerId: number; defaultAddress: string };
type Options = { customerId: number; defaultToAddress?: string; invoiceNo?: string; customerName?: string; businessDate: string; settings?: AppSettings };

export function useDocumentEmailDraft(options: Options) {
  const { customerId, invoiceNo, customerName, settings, businessDate } = options;
  const defaultAddress = options.defaultToAddress?.trim() ?? "";
  const [recipient, setRecipient] = useState<RecipientDraft | null>(null);
  const [subject, setSubject] = useState<string | null>(null);
  const [body, setBody] = useState<string | null>(null);
  const date = businessDate.replaceAll("-", "");
  const needsRecipientConfirmation = recipient !== null &&
    (recipient.customerId !== customerId || recipient.defaultAddress !== defaultAddress);
  return {
    toAddress: recipient?.value ?? defaultAddress,
    subject: subject ?? buildDocumentEmailSubject(settings, invoiceNo, customerName, date),
    body: body ?? buildDocumentEmailBody(settings, invoiceNo, customerName, date),
    needsRecipientConfirmation,
    // Automatic values are resolved with the server's report snapshot.
    request: { toAddress: recipient?.value.trim() ?? "", subject: subject?.trim() ?? "", body: body ?? "" },
    changeRecipient(value: string) { setRecipient({ value, customerId, defaultAddress }); },
    confirmRecipient() { if (recipient) setRecipient({ ...recipient, customerId, defaultAddress }); },
    changeSubject: setSubject,
    changeBody: setBody,
  };
}
