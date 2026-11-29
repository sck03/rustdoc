import { useEffect, useState } from "react";
import { FileText, Image as ImageIcon, Pencil, Plus } from "lucide-react";
import type {
  ApiInvoiceDetailDto,
  ApiInvoiceItemDto,
  ApiProductDto,
  ApiUnitDto,
  ExportDocManagerApiClient,
  HsCodeKnowledgeFeedbackInput,
} from "../../api/index.ts";
import { TextAreaField } from "../../ui/FormFields.tsx";
import { readApiError } from "../../ui/formUtils.ts";
import { type InvoiceItemCellSelection, InvoiceItemsEditor } from "./InvoiceItemsEditor.tsx";
import type { EditableInvoiceItemField } from "./invoiceItemTableModel.ts";
import { ShippingMarkEditorDialog } from "./ShippingMarkEditorDialog.tsx";
import { normalizeInvoiceShippingMarks } from "./invoiceModel.ts";
import { InvoicePrintRowsEditor, type EditInvoiceItems } from "./InvoicePrintRowsEditor.tsx";
import { InvoiceItemsSummary } from "./InvoiceItemsSummary.tsx";
import { isMeaningfulInvoiceItem } from "./invoiceItemsEditorModel.ts";

type InvoicePatch = Partial<ApiInvoiceDetailDto>;

export function InvoiceMarksAndItemsPanel({
  client,
  invoice,
  canRedoItemEdit,
  canSaveToProductLibrary,
  canUseHsKnowledge,
  canUndoItemEdit,
  invoiceItemBlankRowCount,
  defaultSpareColumnCount = 0,
  isEditable,
  isProductLibraryBusy,
  onChange,
  onAddItem,
  onApplyProductLibraryItem,
  onChangeItem,
  onEditItems,
  onClearItemCells,
  onDuplicateItem,
  onFillDownItemCells,
  onFillDownItemField,
  onMoveItem,
  onPasteItemTable,
  onRedoItemEdit,
  onRefreshProductLibrary,
  onOpenProductLibrary,
  onRemoveItem,
  onSaveItemToProductLibrary,
  onSearchProductLibrary,
  onUndoItemEdit,
  onHsKnowledgeFeedback,
  productLibraryMessage,
  productLibraryProducts,
  productLibraryPageNumber,
  productLibraryPageSize,
  productLibraryTotalCount,
  productLibraryTotalPages,
  onProductLibraryPageChange,
  onProductLibraryPageSizeChange,
  unitLookupMessage,
  unitOptions,
}: {
  client: ExportDocManagerApiClient;
  invoice: ApiInvoiceDetailDto;
  canRedoItemEdit: boolean;
  canSaveToProductLibrary: boolean;
  canUseHsKnowledge: boolean;
  canUndoItemEdit: boolean;
  invoiceItemBlankRowCount: number;
  defaultSpareColumnCount?: number;
  isEditable: boolean;
  isProductLibraryBusy: boolean;
  onChange: (next: InvoicePatch) => void;
  onAddItem: () => void;
  onApplyProductLibraryItem: (product: ApiProductDto, insertAfterIndex: number | null) => void;
  onChangeItem: (index: number, next: Partial<ApiInvoiceItemDto>) => void;
  onEditItems: EditInvoiceItems;
  onClearItemCells: (cells: InvoiceItemCellSelection[]) => void;
  onDuplicateItem: (index: number) => void;
  onFillDownItemCells: (cells: InvoiceItemCellSelection[]) => void;
  onFillDownItemField: (index: number, field: EditableInvoiceItemField) => void;
  onMoveItem: (index: number, direction: -1 | 1) => void;
  onPasteItemTable: (
    startRowIndex: number,
    startField: EditableInvoiceItemField,
    rows: string[][],
    targetFields?: EditableInvoiceItemField[],
  ) => void;
  onRedoItemEdit: () => void;
  onRefreshProductLibrary: () => void;
  onOpenProductLibrary: () => void;
  onRemoveItem: (index: number) => void;
  onSaveItemToProductLibrary: (index: number) => void;
  onSearchProductLibrary: (keyword: string) => void;
  onUndoItemEdit: () => void;
  onHsKnowledgeFeedback: (index: number, patch: Partial<ApiInvoiceItemDto>, feedback: HsCodeKnowledgeFeedbackInput) => void;
  productLibraryMessage: string | null;
  productLibraryProducts: ApiProductDto[];
  productLibraryPageNumber: number;
  productLibraryPageSize: number;
  productLibraryTotalCount: number;
  productLibraryTotalPages: number;
  onProductLibraryPageChange: (pageNumber: number) => void;
  onProductLibraryPageSizeChange: (pageSize: number) => void;
  unitLookupMessage: string | null;
  unitOptions: ApiUnitDto[];
}) {
  const [isShippingMarkEditorOpen, setIsShippingMarkEditorOpen] = useState(false);
  const [showPrintRows, setShowPrintRows] = useState(Boolean(invoice.useEntryPrintRows));
  const [visitedEditors, setVisitedEditors] = useState({ data: !invoice.useEntryPrintRows, print: Boolean(invoice.useEntryPrintRows) });
  function showEditor(print: boolean) {
    setShowPrintRows(print);
    setVisitedEditors(current => ({ ...current, [print ? "print" : "data"]: true }));
  }
  const [isShippingMarkSaving, setIsShippingMarkSaving] = useState(false);
  const [isShippingMarkPreviewBusy, setIsShippingMarkPreviewBusy] = useState(false);
  const [shippingMarkPreviewDataUrl, setShippingMarkPreviewDataUrl] = useState<string | null>(null);
  const [shippingMarkMessage, setShippingMarkMessage] = useState<string | null>(null);

  const shippingMarksMode = normalizeInvoiceShippingMarks(invoice).shippingMarksType;
  const shippingMarksImagePath = invoice.shippingMarksImage?.trim() ?? "";

  useEffect(() => {
    if (shippingMarksMode !== "Image" || !shippingMarksImagePath) {
      setShippingMarkPreviewDataUrl(null);
      setIsShippingMarkPreviewBusy(false);
      return;
    }

    let isCancelled = false;
    setIsShippingMarkPreviewBusy(true);
    setShippingMarkMessage(null);

    client
      .previewShippingMarkImage({ body: { imagePath: shippingMarksImagePath } })
      .then((response) => {
        if (isCancelled) {
          return;
        }

        setShippingMarkPreviewDataUrl(response.dataUrl);
        setShippingMarkMessage(null);
      })
      .catch((error) => {
        if (isCancelled) {
          return;
        }

        setShippingMarkPreviewDataUrl(null);
        setShippingMarkMessage(readApiError(error));
      })
      .finally(() => {
        if (!isCancelled) {
          setIsShippingMarkPreviewBusy(false);
        }
      });

    return () => {
      isCancelled = true;
    };
  }, [client, shippingMarksImagePath, shippingMarksMode]);

  function changeShippingMarksMode(nextMode: "Text" | "Image") {
    if (nextMode === shippingMarksMode) {
      return;
    }

    setShippingMarkMessage(null);
    onChange({ shippingMarksType: nextMode });
  }

  async function saveShippingMarkImage(imageDataUrl: string) {
    setIsShippingMarkSaving(true);
    setShippingMarkMessage(null);

    try {
      const response = await client.saveShippingMarkImage({ body: { imageDataUrl } });
      setShippingMarkPreviewDataUrl(imageDataUrl);
      onChange({
        shippingMarks: "",
        shippingMarksType: "Image",
        shippingMarksImage: response.imagePath,
      });
      setShippingMarkMessage("唛头图片已保存。");
      setIsShippingMarkEditorOpen(false);
    } catch (error) {
      setShippingMarkMessage(readApiError(error));
      throw error;
    } finally {
      setIsShippingMarkSaving(false);
    }
  }

  const supportFields = (
    <>
      <div className="shipping-mark-field invoice-items-support-panel">
        <div className="shipping-mark-mode-row">
          <span className="shipping-mark-field-title">唛头</span>
          <div className="segmented-control shipping-mark-mode-control" role="group" aria-label="唛头类型">
            <button
              type="button"
              className={shippingMarksMode === "Text" ? "segmented-active" : ""}
              disabled={!isEditable}
              onClick={() => changeShippingMarksMode("Text")}
            >
              <FileText size={15} aria-hidden="true" />
              <span>文本</span>
            </button>
            <button
              type="button"
              className={shippingMarksMode === "Image" ? "segmented-active" : ""}
              disabled={!isEditable}
              onClick={() => changeShippingMarksMode("Image")}
            >
              <ImageIcon size={15} aria-hidden="true" />
              <span>图片</span>
            </button>
          </div>
        </div>
        {shippingMarksMode === "Text" ? (
          <label className="textarea-field shipping-mark-textarea-field">
            <textarea
              value={invoice.shippingMarks ?? ""}
              disabled={!isEditable}
              onChange={(event) => onChange({ shippingMarks: event.target.value, shippingMarksType: "Text" })}
            />
          </label>
        ) : (
          <div className="shipping-mark-image-panel">
            <div className="shipping-mark-preview-frame">
              {isShippingMarkPreviewBusy ? <span>加载中</span> : null}
              {!isShippingMarkPreviewBusy && shippingMarkPreviewDataUrl ? (
                <img src={shippingMarkPreviewDataUrl} alt="唛头图片" />
              ) : null}
              {!isShippingMarkPreviewBusy && !shippingMarkPreviewDataUrl ? <span>未设置图片</span> : null}
            </div>
            <div className="shipping-mark-image-actions">
              <button
                className="command-button secondary"
                type="button"
                disabled={!isEditable || isShippingMarkSaving}
                onClick={() => {
                  setShippingMarkMessage(null);
                  setIsShippingMarkEditorOpen(true);
                }}
              >
                <Pencil size={16} aria-hidden="true" />
                <span>编辑图片</span>
              </button>
              {shippingMarksImagePath ? <span className="shipping-mark-image-path">{shippingMarksImagePath}</span> : null}
            </div>
          </div>
        )}
        {shippingMarkMessage ? <div className="item-editor-message shipping-mark-message">{shippingMarkMessage}</div> : null}
      </div>
      <TextAreaField
        className="invoice-special-terms-field"
        label="特殊条款"
        value={invoice.specialTerms ?? ""}
        disabled={!isEditable}
        onChange={(value) => onChange({ specialTerms: value })}
      />
    </>
  );

  return (
    <section
      className="form-section invoice-items-panel information-tier-required"
      aria-label="商品明细"
    >
      <div className="section-header">
        <div>
          <h2>商品明细</h2>
          <span>{invoice.items?.length ?? 0} 行已录入</span>
        </div>
        <div className="toolbar-actions invoice-items-header-actions">
          {isEditable && <button className="icon-button" type="button" title="新增商品明细" aria-label="新增商品明细" onClick={onAddItem}>
            <Plus size={17} aria-hidden="true" />
          </button>}
        </div>
      </div>
      <details className="invoice-items-support-details">
        <summary>唛头与特殊条款</summary>
        <div className="invoice-items-support-details-body">{supportFields}</div>
      </details>
      <div className="toolbar-actions invoice-items-view-controls">
        <div className="segmented-control" role="group" aria-label="商品明细视图">
          <button type="button" className={!showPrintRows ? "segmented-active" : ""} aria-pressed={!showPrintRows} onClick={() => showEditor(false)}>商品资料</button>
          <button type="button" className={showPrintRows ? "segmented-active" : ""} aria-pressed={showPrintRows} onClick={() => showEditor(true)}>打印排版</button>
        </div>
        <label>明细打印方式<select aria-label="明细打印方式" value={invoice.useEntryPrintRows ? "entries" : "products"} disabled={!isEditable} onChange={event => { const entries = event.target.value === "entries"; onChange({ useEntryPrintRows: entries }); showEditor(entries); }}><option value="products">商品资料自动组合</option><option value="entries">按录入行打印</option></select></label>
      </div>
      <div className="invoice-items-print" hidden={!showPrintRows}>{visitedEditors.print && <>
        <div className="office-muted" role="status">{invoice.useEntryPrintRows ? "内置发票、装箱单按下方行顺序打印；内置合同、报关单使用商品资料。" : "当前使用商品资料自动组合；选择“按录入行打印”后应用下方排版。"}</div>
        <InvoicePrintRowsEditor items={invoice.items} readOnly={!isEditable} onChangeItem={onChangeItem} onEditItems={onEditItems} onAddItem={onAddItem} onDuplicateItem={onDuplicateItem} onRemoveItem={onRemoveItem} onMoveItem={onMoveItem} onUndo={onUndoItemEdit} onRedo={onRedoItemEdit} canUndo={canUndoItemEdit} canRedo={canRedoItemEdit} />
        <InvoiceItemsSummary count={invoice.items.filter(isMeaningfulInvoiceItem).length} totals={invoice} currency={invoice.currency} /></>}
      </div>
      <div className="invoice-items-source" hidden={showPrintRows}>{visitedEditors.data && <InvoiceItemsEditor
        client={client}
        items={invoice.items}
        canRedoItemEdit={canRedoItemEdit}
        canSaveToProductLibrary={canSaveToProductLibrary}
        canUseHsKnowledge={canUseHsKnowledge}
        canUndoItemEdit={canUndoItemEdit}
        blankRowCount={invoiceItemBlankRowCount}
        defaultSpareColumnCount={defaultSpareColumnCount}
        currency={invoice.currency}
        totals={invoice}
        isProductLibraryBusy={isProductLibraryBusy}
        readOnly={!isEditable}
        onAddItem={onAddItem}
        onApplyProductLibraryItem={onApplyProductLibraryItem}
        onChangeItem={onChangeItem}
        onClearItemCells={onClearItemCells}
        onDuplicateItem={onDuplicateItem}
        onFillDownItemCells={onFillDownItemCells}
        onFillDownItemField={onFillDownItemField}
        onMoveItem={onMoveItem}
        onPasteItemTable={onPasteItemTable}
        onRedoItemEdit={onRedoItemEdit}
        onRefreshProductLibrary={onRefreshProductLibrary}
        onOpenProductLibrary={onOpenProductLibrary}
        onRemoveItem={onRemoveItem}
        onSaveItemToProductLibrary={onSaveItemToProductLibrary}
        onSearchProductLibrary={onSearchProductLibrary}
        onUndoItemEdit={onUndoItemEdit}
        onHsKnowledgeFeedback={onHsKnowledgeFeedback}
        productLibraryMessage={productLibraryMessage}
        productLibraryProducts={productLibraryProducts}
        productLibraryPageNumber={productLibraryPageNumber}
        productLibraryPageSize={productLibraryPageSize}
        productLibraryTotalCount={productLibraryTotalCount}
        productLibraryTotalPages={productLibraryTotalPages}
        onProductLibraryPageChange={onProductLibraryPageChange}
        onProductLibraryPageSizeChange={onProductLibraryPageSizeChange}
        unitLookupMessage={unitLookupMessage}
        unitOptions={unitOptions}
      />}</div>
      {isShippingMarkEditorOpen ? (
        <ShippingMarkEditorDialog
          initialImageDataUrl={shippingMarkPreviewDataUrl}
          isSaving={isShippingMarkSaving}
          message={shippingMarkMessage}
          onClose={() => setIsShippingMarkEditorOpen(false)}
          onSave={saveShippingMarkImage}
        />
      ) : null}
    </section>
  );
}
