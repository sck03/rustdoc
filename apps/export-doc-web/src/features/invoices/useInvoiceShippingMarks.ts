import { useEffect, useMemo, useState } from "react";
import type { ApiInvoiceDetailDto, ExportDocManagerApiClient } from "../../api/index.ts";
import { readApiError } from "../../ui/formUtils.ts";
import { useScopedSave } from "../../ui/useScopedSave.ts";
import { useTransientPreview } from "../../ui/useTransientPreview.ts";
import { isAbortError } from "../../ui/useAbortableOperation.ts";
import { normalizeInvoiceShippingMarks } from "./invoiceModel.ts";

export function useInvoiceShippingMarks(client: ExportDocManagerApiClient, invoice: ApiInvoiceDetailDto,
  isEditable: boolean, onChange: (patch: Partial<ApiInvoiceDetailDto>) => void, onSaved: () => void) {
  const [message, setMessage] = useState<string | null>(null);
  const mode = normalizeInvoiceShippingMarks(invoice).shippingMarksType;
  const imagePath = invoice.shippingMarksImage?.trim() ?? "";
  const owner = useMemo(() => ({}), [client, invoice.id, isEditable]);
  useEffect(() => { setMessage(null); }, [owner]);
  const save = useScopedSave(`${mode}:${imagePath}`, owner);
  const previewScope = useMemo(() => ({}), [client, invoice.id, mode, imagePath]);
  const preview = useTransientPreview(previewScope,
    async signal => (await client.previewShippingMarkImage({ body: { imagePath } }, { signal })).dataUrl,
    error => setMessage(readApiError(error)));
  useEffect(() => {
    if (mode === "Image" && imagePath) void preview.generate();
  }, [previewScope]);

  async function saveImage(imageDataUrl: string) {
    if (!isEditable) return;
    setMessage(null);
    try {
      await save.run(async ({ signal, checkCurrent }) => {
        const response = await client.saveShippingMarkImage({ body: { imageDataUrl } }, { signal });
        checkCurrent();
        onChange({ shippingMarks: "", shippingMarksType: "Image", shippingMarksImage: response.imagePath });
        setMessage("唛头图片已保存。");
        onSaved();
      });
    } catch (error) {
      if (!isAbortError(error)) setMessage(readApiError(error));
      throw error;
    }
  }
  return { mode, imagePath, message, setMessage, saveImage, cancelSave: save.cancel,
    isSaving: save.isSaving, isPreviewBusy: preview.isPending, previewDataUrl: preview.preview };
}
