import { Mail, Settings } from "lucide-react";
import { TextAreaField, TextField } from "../../ui/FormFields.tsx";
import { Button } from "../../ui/Button.tsx";
import { InlineNotice } from "../../ui/PageState.tsx";

type Props = {
  body: string; canSend: boolean; includeMergedPdf: boolean; isBusy: boolean;
  selectedTemplateCount: number; subject: string; toAddress: string;
  validationMessage: string | null; needsRecipientConfirmation: boolean;
  onBodyChange(value: string): void; onIncludeMergedPdfChange(value: boolean): void;
  onOpenSettings(): void; onSend(): void; onSubjectChange(value: string): void;
  onToAddressChange(value: string): void; onConfirmRecipient(): void;
};

export function InvoiceDocumentEmailPanel(p: Props) {
  return <div className="document-email-panel">
    <div className="document-package-heading">
      <h3>邮件附件</h3>
      <div className="toolbar-actions">
        <span>{p.selectedTemplateCount + Number(p.includeMergedPdf)} 个附件</span>
        <Button disabled={p.isBusy} onClick={p.onOpenSettings} icon={<Settings size={17} aria-hidden="true" />}>邮件设置</Button>
      </div>
    </div>
    <div className="document-email-grid">
      <label><span>收件人</span><input type="email" value={p.toAddress} disabled={p.isBusy} onChange={event => p.onToAddressChange(event.target.value)} /></label>
      <TextField label="主题" value={p.subject} disabled={p.isBusy} onChange={p.onSubjectChange} />
      <TextAreaField label="正文" value={p.body} disabled={p.isBusy} onChange={p.onBodyChange} />
    </div>
    {p.validationMessage && <InlineNotice tone="warning">
      {p.validationMessage}
      {p.needsRecipientConfirmation && <Button disabled={p.isBusy || !p.toAddress.trim()} onClick={p.onConfirmRecipient}>确认收件人</Button>}
    </InlineNotice>}
    <div className="document-email-actions">
      <label className="toggle-field">
        <input type="checkbox" checked={p.includeMergedPdf} disabled={p.isBusy || p.selectedTemplateCount < 2} onChange={e => p.onIncludeMergedPdfChange(e.target.checked)} />
        <span>合并 PDF</span>
      </label>
      <Button disabled={!p.canSend} onClick={p.onSend} icon={<Mail size={17} aria-hidden="true" />}>发送邮件</Button>
    </div>
  </div>;
}

