import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { ApiInvoiceDetailDto, ApiInvoiceItemDto, ApiProductDto, ExportDocManagerApiClient, HsCodeKnowledgeFeedbackInput } from "../../api/index.ts";
import { acknowledgeInvoiceHsFeedback, attachInvoiceHsFeedback } from "./invoiceHsFeedbackDraft.ts";
import { newInvoiceItemDraft } from "./invoiceItemIdentity.ts";
import { queryKeys } from "../../api/queryKeys.ts";
import { useConfirmation } from "../../ui/confirmationContext.ts";
import { useScopedMutation } from "../../ui/useScopedMutation.ts";
import { normalizeText, readApiError } from "../../ui/formUtils.ts";
import {
  type InvoiceItemCellSelection,
  createEmptyInvoiceItem,
  recalculateInvoiceItem,
  maxInvoiceItemRows,
} from "./invoiceItemsEditorModel.ts";
import { type EditableInvoiceItemField, invoiceItemEditableColumns } from "./invoiceItemTableModel.ts";
import { createInvoiceItemFromProduct, createProductDraftFromInvoiceItem } from "./invoiceProductLibrary.ts";
import type { createInvoiceDetailsProjector } from "./invoiceModel.ts";
import {
  areInvoiceItemsEqual,
  areInvoiceItemValuesEqual,
  readInvoiceItemTableNumber,
} from "./invoiceEditorHelpers.ts";

const maxInvoiceItemHistoryDepth = 30;
type InvoiceItemEditHistory = { redo: ApiInvoiceItemDto[][]; undo: ApiInvoiceItemDto[][] };
const emptyInvoiceItemEditHistory: InvoiceItemEditHistory = { redo: [], undo: [] };

function readInvoiceItemHistoryDepth(currentItems: ApiInvoiceItemDto[]) {
  return currentItems.length > 500 ? 10 : currentItems.length > 150 ? 20 : maxInvoiceItemHistoryDepth;
}

type Options = {
  projectDetails: ReturnType<typeof createInvoiceDetailsProjector>;
  client: ExportDocManagerApiClient;
  invoice: ApiInvoiceDetailDto | null;
  setInvoice: Dispatch<SetStateAction<ApiInvoiceDetailDto | null>>;
  setSuccessMessage: Dispatch<SetStateAction<string | null>>;
  isEditable: boolean;
  canSaveToProductLibrary: boolean;
  setMessage: Dispatch<SetStateAction<string | null>>;
};

export function useInvoiceItemsWorkspace({
  projectDetails,
  client,
  invoice,
  setInvoice,
  setSuccessMessage,
  isEditable,
  canSaveToProductLibrary,
  setMessage,
}: Options) {
  const requestConfirmation = useConfirmation();
  const [editHistory, setEditHistoryState] = useState<InvoiceItemEditHistory>(emptyInvoiceItemEditHistory);
  const [productLibraryKeyword, setProductLibraryKeyword] = useState("");
  const [productLibraryMessage, setProductLibraryMessage] = useState<string | null>(null);
  const [productLibraryEnabled, setProductLibraryEnabled] = useState(false);
  const [productLibraryPageNumber, setProductLibraryPageNumber] = useState(1);
  const [productLibraryPageSize, setProductLibraryPageSize] = useState(30);
  const latestInvoiceItemsRef = useRef(invoice?.items ?? []);
  const latestEditHistoryRef = useRef(editHistory);

  useEffect(() => {
    latestInvoiceItemsRef.current = invoice?.items ?? [];
  }, [invoice?.id, invoice?.items]);

  function replaceEditHistory(nextHistory: InvoiceItemEditHistory) {
    latestEditHistoryRef.current = nextHistory;
    setEditHistoryState(nextHistory);
  }

  function updateEditHistory(buildHistory: (history: InvoiceItemEditHistory) => InvoiceItemEditHistory) {
    replaceEditHistory(buildHistory(latestEditHistoryRef.current));
  }

  const productsQuery = useQuery({
    queryKey: queryKeys.masterDataList("products", productLibraryPageNumber, productLibraryPageSize, productLibraryKeyword),
    queryFn: ({ signal }) => client.listProducts({
      keyword: productLibraryKeyword || undefined,
      pageNumber: productLibraryPageNumber,
      pageSize: productLibraryPageSize,
    }, { signal }),
    enabled: productLibraryEnabled,
    placeholderData: keepPreviousData,
    staleTime: 5 * 60 * 1000,
  });
  const saveProductMutation = useScopedMutation(
    `${invoice?.id ?? 0}:${isEditable}:${canSaveToProductLibrary}`, client, {
    mutationFn: async ({ item }: { item: ApiInvoiceItemDto }, signal, { checkCurrent }) => {
      const productCode = normalizeText(item.styleNo);
      if (!productCode) throw new Error("商品编码(款号)不能为空。");

      const candidates = await client.listProducts(
        { productCode, pageNumber: 1, pageSize: 2 },
        { signal },
      );
      if (candidates.totalCount > 1) throw new Error("获准范围内有多个同编码商品，请到商品库选择对应档案后更新。");
      const existing = candidates.items[0] ?? null;
      checkCurrent();
      if (existing && !await requestConfirmation({
        title: "更新商品库",
        description: `商品库中已存在编码为 ${productCode} 的商品，是否用当前发票明细更新？`,
        details: ["只更新商品主数据，不会修改其他历史发票。"],
        confirmLabel: "更新商品",
      })) {
        return { cancelled: true, isUpdate: true, productCode };
      }

      const body = createProductDraftFromInvoiceItem(item, existing);
      checkCurrent();
      if (existing) {
        await client.updateProduct({ id: existing.id, body }, { signal });
        return { cancelled: false, isUpdate: true, productCode };
      }
      await client.createProduct({ body }, { signal });
      return { cancelled: false, isUpdate: false, productCode };
    },
    onSuccess: (result) => {
      if (result.cancelled) {
        setProductLibraryMessage("已取消商品库更新。");
        return;
      }
      setProductLibraryMessage(result.isUpdate ? `商品库已更新：${result.productCode}` : `商品已保存到商品库：${result.productCode}`);
    },
    refreshKeys: result => result.cancelled ? [] : [queryKeys.masterDataRoot("products")],
    onError: error => setProductLibraryMessage(readApiError(error)),
  });

  function resetEditHistory() {
    replaceEditHistory(emptyInvoiceItemEditHistory);
  }

  function reset() {
    resetEditHistory();
    setProductLibraryMessage(null);
  }

  function searchProductLibrary(keyword: string) {
    const nextKeyword = normalizeText(keyword);
    setProductLibraryMessage(null);
    setProductLibraryEnabled(true);
    setProductLibraryPageNumber(1);
    setProductLibraryKeyword(nextKeyword);
  }

  function refreshProductLibrary() {
    setProductLibraryMessage(null);
    if (!productLibraryEnabled) {
      setProductLibraryEnabled(true);
      return;
    }
    void productsQuery.refetch();
  }

  function openProductLibrary() {
    setProductLibraryMessage(null);
    setProductLibraryEnabled(true);
  }

  function changeProductLibraryPageSize(pageSize: number) {
    setProductLibraryPageSize(pageSize);
    setProductLibraryPageNumber(1);
  }

  function setInvoiceItems(
    buildItems: (items: ApiInvoiceItemDto[], invoiceId: number) => ApiInvoiceItemDto[],
    options: { trackHistory?: boolean } = { trackHistory: true },
  ) {
    if (!isEditable || !invoice) return;
    const invoiceId = invoice.id;
    const currentItems = latestInvoiceItemsRef.current;
    let nextItems: ApiInvoiceItemDto[];
    let totals: Partial<ApiInvoiceDetailDto>;
    try {
      nextItems = buildItems(currentItems, invoiceId);
      if (nextItems.length > maxInvoiceItemRows) { setMessage(`商品明细最多 ${maxInvoiceItemRows} 行，未应用本次修改。`); return; }
      if (areInvoiceItemsEqual(currentItems, nextItems)) return;
      const { items: _items, ...calculated } = projectDetails({ ...invoice, items: nextItems });
      totals = calculated;
    } catch (error) { setMessage(readApiError(error)); return; }
    // Validate and calculate before publishing either the draft or its undo snapshot.
    latestInvoiceItemsRef.current = nextItems;

    if (options.trackHistory !== false) {
      // Invoice item rows are treated as immutable by this workspace. Keep
      // the existing array as the history snapshot so every keystroke does
      // not clone the whole table; subsequent edits always allocate a new
      // array before changing a row.
      const historyDepth = readInvoiceItemHistoryDepth(currentItems);
      updateEditHistory((history) => ({
        undo: [...history.undo, currentItems].slice(-historyDepth),
        redo: [],
      }));
    }
    setInvoice((current) => {
      if (!current || current.id !== invoiceId) return current;
      const next = { ...current, items: nextItems };
      if (current.exchangeRate === invoice.exchangeRate && current.currency === invoice.currency) {
        return { ...next, ...totals };
      }
      const { items: _items, ...updated } = projectDetails(next);
      return { ...next, ...updated };
    });
    setSuccessMessage(null);
    setMessage(null);
  }

  function addItem() {
    setInvoiceItems((items, invoiceId) => [...items, createEmptyInvoiceItem(invoiceId)]);
  }

  function applyProductLibraryItem(product: ApiProductDto, insertAfterIndex: number | null) {
    setInvoiceItems((items, invoiceId) => {
      const targetIndex = insertAfterIndex == null || insertAfterIndex < 0 || insertAfterIndex >= items.length
        ? items.length
        : Math.min(items.length, insertAfterIndex + 1);
      return [
        ...items.slice(0, targetIndex),
        createInvoiceItemFromProduct(product, invoiceId),
        ...items.slice(targetIndex),
      ];
    });
    setProductLibraryMessage(`已从商品库新增明细：${normalizeText(product.productCode) || product.id}`);
  }

  function saveItemToProductLibrary(index: number) {
    if (!canSaveToProductLibrary) {
      setProductLibraryMessage("当前权限只能读取商品库，不能新增或更新商品资料。");
      return;
    }
    const item = invoice?.items?.[index];
    if (!item) {
      setProductLibraryMessage("请先选择一行要保存的商品明细。");
      return;
    }
    if (!normalizeText(item.styleNo)) {
      setProductLibraryMessage("商品编码(款号)不能为空。");
      return;
    }
    setProductLibraryMessage(null);
    saveProductMutation.mutate({ item: { ...item } });
  }

  function duplicateItem(index: number) {
    setInvoiceItems((items, invoiceId) => {
      const source = items[index];
      if (!source) return items;
      const duplicated = newInvoiceItemDraft({ ...source, id: 0, invoiceId });
      return [...items.slice(0, index + 1), duplicated, ...items.slice(index + 1)];
    });
  }

  function moveItem(index: number, direction: -1 | 1) {
    setInvoiceItems((items) => {
      const targetIndex = index + direction;
      if (index < 0 || index >= items.length || targetIndex < 0 || targetIndex >= items.length) return items;
      const nextItems = [...items];
      [nextItems[index], nextItems[targetIndex]] = [nextItems[targetIndex], nextItems[index]];
      return nextItems;
    });
  }

  function fillDownItemField(index: number, field: EditableInvoiceItemField) {
    setInvoiceItems((items, invoiceId) => {
      const source = items[index - 1];
      const target = items[index];
      if (!source || !target) return items;
      const patch = { [field]: source[field] } as Partial<ApiInvoiceItemDto>;
      return items.map((item, itemIndex) => itemIndex === index
        ? recalculateInvoiceItem({ ...createEmptyInvoiceItem(invoiceId), ...item, ...patch }, [field])
        : item);
    });
  }

  function fillDownItemCells(cells: InvoiceItemCellSelection[]) {
    if (cells.length < 2) return;
    setInvoiceItems((items, invoiceId) => {
      const rowsByField = new Map<EditableInvoiceItemField, Set<number>>();
      for (const cell of cells) {
        if (cell.rowIndex < 0 || cell.rowIndex >= items.length) continue;
        const rows = rowsByField.get(cell.field) ?? new Set<number>();
        rows.add(cell.rowIndex);
        rowsByField.set(cell.field, rows);
      }

      const patchesByRow = new Map<number, Partial<ApiInvoiceItemDto>>();
      const changedFieldsByRow = new Map<number, Set<EditableInvoiceItemField>>();
      rowsByField.forEach((rowSet, field) => {
        const rowIndices = Array.from(rowSet).sort((left, right) => left - right);
        if (rowIndices.length < 2) return;
        const source = items[rowIndices[0]];
        if (!source) return;
        const sourceValue = source[field];
        rowIndices.slice(1).forEach((rowIndex) => {
          const target = items[rowIndex];
          if (!target || areInvoiceItemValuesEqual(target[field], sourceValue)) return;
          const patch = patchesByRow.get(rowIndex) ?? {};
          (patch as Record<string, unknown>)[field] = sourceValue;
          patchesByRow.set(rowIndex, patch);
          const fields = changedFieldsByRow.get(rowIndex) ?? new Set<EditableInvoiceItemField>();
          fields.add(field);
          changedFieldsByRow.set(rowIndex, fields);
        });
      });
      if (patchesByRow.size === 0) return items;
      return items.map((item, itemIndex) => {
        const patch = patchesByRow.get(itemIndex);
        const fields = changedFieldsByRow.get(itemIndex);
        return patch && fields
          ? recalculateInvoiceItem({ ...createEmptyInvoiceItem(invoiceId), ...item, ...patch }, Array.from(fields))
          : item;
      });
    });
  }

  function pasteItemTable(
    startRowIndex: number,
    startField: EditableInvoiceItemField,
    rows: string[][],
    targetFields = invoiceItemEditableColumns.map((column) => column.field),
  ) {
    if (Math.max(0, startRowIndex) + rows.length > maxInvoiceItemRows) throw new Error(`从当前行粘贴会超过 ${maxInvoiceItemRows} 行，草稿未修改。`);
    const targetColumns = targetFields
      .map((field) => invoiceItemEditableColumns.find((column) => column.field === field))
      .filter((column): column is (typeof invoiceItemEditableColumns)[number] => Boolean(column));
    const startColumnIndex = targetColumns.findIndex((column) => column.field === startField);
    if (startColumnIndex < 0 || rows.length === 0) return;

    setInvoiceItems((items, invoiceId) => {
      const nextItems = [...items];
      rows.forEach((row, rowOffset) => {
        const targetIndex = Math.max(0, startRowIndex) + rowOffset;
        const current = nextItems[targetIndex] ?? createEmptyInvoiceItem(invoiceId);
        const patch: Partial<ApiInvoiceItemDto> = {};
        const changedFields: string[] = [];
        row.forEach((cell, colOffset) => {
          const column = targetColumns[startColumnIndex + colOffset];
          if (!column) return;
          (patch as Partial<Record<EditableInvoiceItemField, string | number | undefined>>)[column.field] =
            column.kind === "number" ? readInvoiceItemTableNumber(cell) : cell.trim();
          changedFields.push(column.field);
        });
        if (changedFields.length === 0) return;
        nextItems[targetIndex] = recalculateInvoiceItem({
          ...createEmptyInvoiceItem(invoiceId),
          ...current,
          ...patch,
          id: current.id ?? 0,
          invoiceId,
        }, changedFields);
      });
      return nextItems;
    });
  }

  function patchItem(index: number, next: Partial<ApiInvoiceItemDto>, feedback?: HsCodeKnowledgeFeedbackInput) {
    const changedFields = Object.keys(next);
    setInvoiceItems((items, invoiceId) => {
      if (index < 0) return items;
      const nextItems = [...items];
      while (nextItems.length <= index) nextItems.push(createEmptyInvoiceItem(invoiceId));
      return nextItems.map((item, itemIndex) => {
        if (itemIndex !== index) return item;
        const updated = recalculateInvoiceItem({ ...createEmptyInvoiceItem(invoiceId), ...item, ...next }, changedFields);
        return feedback ? attachInvoiceHsFeedback(updated, feedback) : updated;
      });
    });
  }

  function clearItemCells(cells: InvoiceItemCellSelection[]) {
    if (cells.length === 0) return;
    setInvoiceItems((items, invoiceId) => {
      const cellsByRow = new Map<number, Set<EditableInvoiceItemField>>();
      cells.forEach((cell) => {
        if (cell.rowIndex < 0 || cell.rowIndex >= items.length) return;
        const fields = cellsByRow.get(cell.rowIndex) ?? new Set<EditableInvoiceItemField>();
        fields.add(cell.field);
        cellsByRow.set(cell.rowIndex, fields);
      });
      if (cellsByRow.size === 0) return items;
      return items.map((item, itemIndex) => {
        const fields = cellsByRow.get(itemIndex);
        if (!fields?.size) return item;
        const patch: Partial<ApiInvoiceItemDto> = {};
        const changedFields = Array.from(fields);
        changedFields.forEach((field) => {
          const column = invoiceItemEditableColumns.find((entry) => entry.field === field);
          (patch as Partial<Record<EditableInvoiceItemField, string | number | undefined>>)[field] =
            column?.kind === "number" ? undefined : "";
        });
        return recalculateInvoiceItem({ ...createEmptyInvoiceItem(invoiceId), ...item, ...patch }, changedFields);
      });
    });
  }

  function removeItem(index: number) {
    setInvoiceItems((items) => items.filter((_, itemIndex) => itemIndex !== index));
  }
  function acknowledgeHsFeedback(submitted: HsCodeKnowledgeFeedbackInput[]) {
    if (!submitted.length) return;
    updateEditHistory(history => ({
      undo: history.undo.map(items => acknowledgeInvoiceHsFeedback(items, submitted)),
      redo: history.redo.map(items => acknowledgeInvoiceHsFeedback(items, submitted)),
    }));
  }
  function applyItemsSnapshot(items: ApiInvoiceItemDto[]) {
    setInvoiceItems(() => items, { trackHistory: false });
  }
  function undoItemEdit() {
    const history = latestEditHistoryRef.current;
    if (!invoice || history.undo.length === 0) return;
    const previousItems = history.undo[history.undo.length - 1];
    const currentItems = latestInvoiceItemsRef.current;
    applyItemsSnapshot(previousItems);
    const historyDepth = readInvoiceItemHistoryDepth(
      currentItems.length >= previousItems.length ? currentItems : previousItems,
    );
    replaceEditHistory({
      undo: history.undo.slice(0, -1),
      redo: [...history.redo, currentItems].slice(-historyDepth),
    });
    setSuccessMessage(null);
  }
  function redoItemEdit() {
    const history = latestEditHistoryRef.current;
    if (!invoice || history.redo.length === 0) return;
    const nextItems = history.redo[history.redo.length - 1];
    const currentItems = latestInvoiceItemsRef.current;
    applyItemsSnapshot(nextItems);
    const historyDepth = readInvoiceItemHistoryDepth(
      currentItems.length >= nextItems.length ? currentItems : nextItems,
    );
    replaceEditHistory({
      undo: [...history.undo, currentItems].slice(-historyDepth),
      redo: history.redo.slice(0, -1),
    });
    setSuccessMessage(null);
  }

  return {
    products: productsQuery.data?.items ?? [],
    productLibraryPageNumber: productsQuery.data?.pageNumber ?? productLibraryPageNumber,
    productLibraryPageSize: productsQuery.data?.pageSize ?? productLibraryPageSize,
    productLibraryTotalCount: productsQuery.data?.totalCount ?? 0,
    productLibraryTotalPages: productsQuery.data?.totalPages ?? 1,
    productLibraryMessage: productsQuery.isError ? readApiError(productsQuery.error) : productLibraryMessage,
    isProductLibraryBusy: productsQuery.isFetching || saveProductMutation.isPending,
    acknowledgeHsFeedback,
    canUndoItemEdit: editHistory.undo.length > 0,
    canRedoItemEdit: editHistory.redo.length > 0,
    reset,
    resetEditHistory,
    searchProductLibrary,
    refreshProductLibrary,
    openProductLibrary,
    setProductLibraryPageNumber,
    changeProductLibraryPageSize,
    addItem,
    editItems: setInvoiceItems,
    applyProductLibraryItem,
    saveItemToProductLibrary,
    duplicateItem,
    moveItem,
    fillDownItemField,
    fillDownItemCells,
    pasteItemTable,
    patchItem,
    clearItemCells,
    removeItem,
    undoItemEdit,
    redoItemEdit,
  };
}
