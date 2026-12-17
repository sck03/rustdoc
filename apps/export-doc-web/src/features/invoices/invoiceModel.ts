import { ApiInvoiceDetailDto, ApiInvoiceItemDto } from "../../api/index.ts";
import { dateInputToApiDate, toDateInputValue } from "../../ui/formUtils.ts";
import { decimalText } from "../../ui/decimalSum.ts";
import { mapDocumentSpareFields } from "../../ui/documentSpareFields.ts";
import { collectInvoiceHsFeedback } from "./invoiceHsFeedbackDraft.ts";
import { isRouteDraftScopeCurrent } from "../../ui/routeDraftScope.ts";
import { invoiceItemIdentityRevision, newInvoiceItemDraft, resolveInvoiceItemIdentity } from "./invoiceItemIdentity.ts";
import {
  calculateInvoiceTotals,
  haveInvoiceTotalsInputsChanged,
  createEmptyInvoiceItem,
  isMeaningfulInvoiceItem,
  normalizeInvoiceItemForSave,
} from "./invoiceItemsEditorModel.ts";

export const invoiceTypeOptions = [
  { value: "报关数据", label: "报关数据" },
  { value: "实际数据", label: "实际数据" },
];

const invoiceStatusOptions = [
  { value: "Draft", label: "草稿" },
  { value: "Verified", label: "已核对" },
  { value: "Shipped", label: "已出运" },
  { value: "Completed", label: "已结汇" },
  { value: "Cancelled", label: "已作废" },
];

const reversibleInvoiceStatuses = new Set(["Verified", "Shipped", "Completed"]);

export function normalizeInvoiceType(value?: string) {
  const normalized = value?.trim() ?? "";
  return invoiceTypeOptions.some((option) => option.value === normalized) ? normalized : "报关数据";
}

export function getCounterpartInvoiceType(value?: string) {
  return normalizeInvoiceType(value) === "实际数据" ? "报关数据" : "实际数据";
}

export function normalizeInvoiceStatus(value?: string) {
  const normalized = value?.trim() ?? "";
  if (!normalized) {
    return "Draft";
  }

  return invoiceStatusOptions.find((option) => option.value.toLowerCase() === normalized.toLowerCase())?.value ?? normalized;
}

export function canUnverifyInvoiceStatus(value?: string) {
  return reversibleInvoiceStatuses.has(value ?? "");
}

export function isInvoiceEditableStatus(value?: string) {
  return value === "Draft";
}

export function canDeleteInvoiceStatus(value?: string) {
  return value === "Draft";
}

export function getInvoiceStatusLabel(value?: string) {
  const normalized = normalizeInvoiceStatus(value);
  return invoiceStatusOptions.find((option) => option.value === normalized)?.label ?? value?.trim() ?? "-";
}

export function getNextInvoiceStatus(value?: string) {
  switch (value) {
    case "Draft": return "Verified";
    case "Verified": return "Shipped";
    case "Shipped": return "Completed";
    default: return "";
  }
}

export function getInvoiceStatusActionLabel(value?: string) {
  switch (getNextInvoiceStatus(value)) {
    case "Verified": return "提交核对";
    case "Shipped": return "确认出运";
    case "Completed": return "确认结汇";
    default: return "";
  }
}

export function canTransitionInvoiceStatus(value?: string, target?: string) {
  if (!invoiceStatusOptions.some(option => option.value === value)) return false;
  const current = normalizeInvoiceStatus(value);
  const next = normalizeInvoiceStatus(target);
  return Boolean(next) && (getNextInvoiceStatus(current) === next || (next === "Cancelled" && ["Draft", "Verified", "Shipped", "Completed"].includes(current)));
}

export function createEmptyInvoice(businessDate: string): ApiInvoiceDetailDto {
  const today = dateInputToApiDate(businessDate);
  if (!today) throw new Error("服务端业务日期无效。");

  return {
    id: 0,
    ownerUserId: null,
    departmentId: "",
    companyScope: "",
    invoiceNo: "",
    contractNo: "",
    invoiceDate: today,
    shipmentDate: today,
    customerNameEN: "",
    customerAddressEN: "",
    notifyPartyMode: "None",
    notifyPartyName: "",
    notifyPartyAddress: "",
    exporterNameEN: "",
    exporterNameCN: "",
    exporterAddressEN: "",
    exporterAddressCN: "",
    exporterCreditCode: "",
    exporterCustomsCode: "",
    bankName: "",
    bankAccount: "",
    swiftCode: "",
    customsBrokerName: "",
    customsBrokerCode: "",
    ...mapDocumentSpareFields({}),
    customFieldsJson: "",
    currency: "USD",
    customerId: 0,
    exporterId: 0,
    paymentTerms: "",
    portOfLoading: "",
    portOfDestination: "",
    destinationCountry: "",
    shippingMarks: "",
    shippingMarksImage: "",
    tradeTerms: "",
    transportMode: "BY SEA",
    issuingBank: "",
    supervisionMode: "一般贸易",
    status: "Draft",
    type: "报关数据",
    totalAmount: "0",
    amountAdjustments: [],
    totalCartons: "0",
    totalQuantity: "0",
    totalGrossWeight: "0",
    totalNetWeight: "0",
    totalVolume: "0",
    totalPurchaseAmount: "0",
    totalTaxRefundAmount: "0",
    totalProfit: "0",
    exchangeRate: "0",
    shippingMarksType: "Text",
    specialTerms: "",
    letterOfCreditNo: "",
    letterOfCreditSourcePath: "",
    letterOfCreditContent: "",
    rowVersion: "",
    pendingHsFeedback: [],
    items: [],
  };
}

export function readRouteInvoiceDraft(state: unknown, businessDate: string, owner: object): ApiInvoiceDetailDto | null {
  if (!isRouteDraftScopeCurrent(owner, state) || !state || typeof state !== "object" || !("invoiceDraft" in state)) {
    return null;
  }

  const draft = (state as { invoiceDraft?: unknown }).invoiceDraft;
  if (!draft || typeof draft !== "object") {
    return null;
  }

  const invoiceDraft = draft as ApiInvoiceDetailDto;
  return uppercaseInvoiceEnglishText({
    ...createEmptyInvoice(businessDate),
    ...invoiceDraft,
    id: 0,
    rowVersion: "",
    items: (invoiceDraft.items ?? []).map((item) => newInvoiceItemDraft({
      ...createEmptyInvoiceItem(0),
      ...item,
      id: 0,
      invoiceId: 0,
    })),
  });
}

function uppercaseAsciiText(value?: string) {
  return value?.replace(/[a-z]/g, (character) => character.toUpperCase()) ?? "";
}

export function uppercaseInvoiceEnglishText(invoice: ApiInvoiceDetailDto): ApiInvoiceDetailDto {
  return {
    ...invoice,
    invoiceNo: uppercaseAsciiText(invoice.invoiceNo),
    contractNo: uppercaseAsciiText(invoice.contractNo),
    customerNameEN: uppercaseAsciiText(invoice.customerNameEN),
    customerAddressEN: uppercaseAsciiText(invoice.customerAddressEN),
    notifyPartyName: uppercaseAsciiText(invoice.notifyPartyName),
    notifyPartyAddress: uppercaseAsciiText(invoice.notifyPartyAddress),
    exporterNameEN: uppercaseAsciiText(invoice.exporterNameEN),
    exporterNameCN: uppercaseAsciiText(invoice.exporterNameCN),
    exporterAddressEN: uppercaseAsciiText(invoice.exporterAddressEN),
    exporterAddressCN: uppercaseAsciiText(invoice.exporterAddressCN),
    exporterCreditCode: uppercaseAsciiText(invoice.exporterCreditCode),
    exporterCustomsCode: uppercaseAsciiText(invoice.exporterCustomsCode),
    customsBrokerName: uppercaseAsciiText(invoice.customsBrokerName),
    customsBrokerCode: uppercaseAsciiText(invoice.customsBrokerCode),
    paymentTerms: uppercaseAsciiText(invoice.paymentTerms),
    portOfLoading: uppercaseAsciiText(invoice.portOfLoading),
    portOfDestination: uppercaseAsciiText(invoice.portOfDestination),
    destinationCountry: uppercaseAsciiText(invoice.destinationCountry),
    tradeTerms: uppercaseAsciiText(invoice.tradeTerms),
    transportMode: uppercaseAsciiText(invoice.transportMode),
    currency: uppercaseAsciiText(invoice.currency),
    supervisionMode: uppercaseAsciiText(invoice.supervisionMode),
    issuingBank: uppercaseAsciiText(invoice.issuingBank),
    bankName: uppercaseAsciiText(invoice.bankName),
    bankAccount: uppercaseAsciiText(invoice.bankAccount),
    swiftCode: uppercaseAsciiText(invoice.swiftCode),
    shippingMarks: uppercaseAsciiText(invoice.shippingMarks),
    specialTerms: uppercaseAsciiText(invoice.specialTerms),
    amountAdjustments: (invoice.amountAdjustments ?? []).map(row => ({ ...row, description: uppercaseAsciiText(row.description) })),
    letterOfCreditNo: uppercaseAsciiText(invoice.letterOfCreditNo),
    ...mapDocumentSpareFields(invoice, uppercaseAsciiText),
    items: (invoice.items ?? []).map((item) => ({
      ...item,
      poNumber: uppercaseAsciiText(item.poNumber),
      styleNo: uppercaseAsciiText(item.styleNo),
      styleName: uppercaseAsciiText(item.styleName),
      styleNameCN: uppercaseAsciiText(item.styleNameCN),
      fabricComposition: uppercaseAsciiText(item.fabricComposition),
      brand: uppercaseAsciiText(item.brand),
      hsCode: uppercaseAsciiText(item.hsCode),
      origin: uppercaseAsciiText(item.origin),
      unitEN: uppercaseAsciiText(item.unitEN),
      unitCN: uppercaseAsciiText(item.unitCN),
      ctnUnitEN: uppercaseAsciiText(item.ctnUnitEN),
      ctnUnitCN: uppercaseAsciiText(item.ctnUnitCN),
      ...mapDocumentSpareFields(item, uppercaseAsciiText),
    })),
  };
}

export function normalizeInvoiceForSave(
  invoice: ApiInvoiceDetailDto,
  id: number,
  details = normalizeInvoiceDetailsForSave(invoice),
): ApiInvoiceDetailDto {
  return {
    ...invoice,
    id,
    invoiceNo: invoice.invoiceNo.trim(),
    contractNo: invoice.contractNo?.trim() ?? "",
    invoiceDate: dateInputToApiDate(toDateInputValue(invoice.invoiceDate)),
    shipmentDate: dateInputToApiDate(toDateInputValue(invoice.shipmentDate)),
    customsBrokerName: invoice.customsBrokerName?.trim() ?? "",
    customsBrokerCode: invoice.customsBrokerCode?.trim() ?? "",
    ...mapDocumentSpareFields(invoice),
    customFieldsJson: invoice.customFieldsJson ?? "",
    paymentTerms: invoice.paymentTerms?.trim() ?? "",
    portOfLoading: invoice.portOfLoading?.trim() ?? "",
    portOfDestination: invoice.portOfDestination?.trim() ?? "",
    destinationCountry: invoice.destinationCountry?.trim() ?? "",
    tradeTerms: invoice.tradeTerms?.trim() ?? "",
    transportMode: invoice.transportMode?.trim() ?? "",
    customerNameEN: invoice.customerNameEN?.trim() ?? "",
    customerAddressEN: invoice.customerAddressEN?.trim() ?? "",
    notifyPartyName: invoice.notifyPartyMode === "Separate" ? invoice.notifyPartyName?.trim() ?? "" : "",
    notifyPartyAddress: invoice.notifyPartyMode === "Separate" ? invoice.notifyPartyAddress?.trim() ?? "" : "",
    exporterNameEN: invoice.exporterNameEN?.trim() ?? "",
    exporterNameCN: invoice.exporterNameCN?.trim() ?? "",
    exporterAddressEN: invoice.exporterAddressEN?.trim() ?? "",
    exporterAddressCN: invoice.exporterAddressCN?.trim() ?? "",
    exporterCreditCode: invoice.exporterCreditCode?.trim() ?? "",
    exporterCustomsCode: invoice.exporterCustomsCode?.trim() ?? "",
    bankName: invoice.bankName?.trim() ?? "",
    bankAccount: invoice.bankAccount?.trim() ?? "",
    swiftCode: invoice.swiftCode?.trim() ?? "",
    currency: invoice.currency?.trim() || "USD",
    supervisionMode: invoice.supervisionMode?.trim() || "一般贸易",
    status: normalizeInvoiceStatus(invoice.status),
    type: normalizeInvoiceType(invoice.type),
    exchangeRate: decimalText(invoice.exchangeRate),
    ...normalizeInvoiceShippingMarks(invoice),
    specialTerms: invoice.specialTerms ?? "",
    amountAdjustments: (invoice.amountAdjustments ?? []).filter(row => row.description.trim() || row.amount.trim()).map(row => ({ description: row.description.trim(), amount: row.amount.trim() })),
    letterOfCreditNo: invoice.letterOfCreditNo?.trim() ?? "",
    letterOfCreditSourcePath: invoice.letterOfCreditSourcePath?.trim() ?? "",
    letterOfCreditContent: invoice.letterOfCreditContent ?? "",
    pendingHsFeedback: collectInvoiceHsFeedback(invoice.items),
    ...details,
  };
}

/** The editor reuses this projection while only header fields change. */
export function normalizeInvoiceDetailsForSave(invoice: Pick<ApiInvoiceDetailDto, "items" | "exchangeRate" | "currency">) {
  const items = (invoice.items ?? []).map(normalizeInvoiceItemForSave)
    .filter(item => isMeaningfulInvoiceItem(item) || Boolean(item.printRows?.length));
  return { ...calculateInvoiceTotals(items, invoice.exchangeRate, invoice.currency), items };
}

/** Per-editor projection of immutable draft rows; callers must not mutate its output. */
export function createInvoiceDetailsProjector() {
  const rows = new WeakMap<ApiInvoiceItemDto, ApiInvoiceItemDto | null>();
  let previous: ReturnType<typeof normalizeInvoiceDetailsForSave> | undefined;
  let previousItems: ApiInvoiceItemDto[] | undefined;
  let previousRate: string | null | undefined, previousCurrency: string | undefined;
  let previousIdentityRevision = -1;
  return (invoice: Pick<ApiInvoiceDetailDto, "items" | "exchangeRate" | "currency">) => {
    const identityRevision = invoiceItemIdentityRevision();
    if (previous && previousItems === invoice.items && previousRate === invoice.exchangeRate
      && previousCurrency === invoice.currency && previousIdentityRevision === identityRevision) return previous;
    const items: ApiInvoiceItemDto[] = [];
    for (const item of invoice.items ?? []) {
      const cached = rows.get(item), identity = resolveInvoiceItemIdentity(item);
      if (!rows.has(item)) {
        const normalized = normalizeInvoiceItemForSave(item);
        rows.set(item, isMeaningfulInvoiceItem(normalized) || normalized.printRows?.length ? normalized : null);
      } else if (cached && (cached.id !== identity.id || cached.invoiceId !== identity.invoiceId)) {
        rows.set(item, { ...cached, ...identity });
      }
      const normalized = rows.get(item);
      if (normalized) items.push(normalized);
    }
    const totals = previous && previousRate === invoice.exchangeRate && previousCurrency === invoice.currency
      && !haveInvoiceTotalsInputsChanged(previous.items, items)
      ? previous : calculateInvoiceTotals(items, invoice.exchangeRate, invoice.currency);
    previousRate = invoice.exchangeRate; previousCurrency = invoice.currency;
    previousItems = invoice.items;
    previousIdentityRevision = identityRevision;
    previous = { ...totals, items };
    return previous;
  };
}

export function normalizeInvoiceShippingMarks(invoice: Pick<ApiInvoiceDetailDto, "shippingMarksType" | "shippingMarks" | "shippingMarksImage">) {
  const type = invoice.shippingMarksType?.trim() || "Text";
  const shippingMarksType = type.toLowerCase() === "image" ? "Image" : type.toLowerCase() === "text" ? "Text" : type;
  return {
    shippingMarksType,
    shippingMarks: shippingMarksType === "Image" ? "" : invoice.shippingMarks ?? "",
    shippingMarksImage: shippingMarksType === "Text" ? "" : invoice.shippingMarksImage?.trim() ?? "",
  };
}
