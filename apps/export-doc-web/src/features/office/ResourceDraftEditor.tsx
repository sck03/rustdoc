import { useState, type FormEvent } from "react";
import type { ApiUserDto, ExportDocManagerApiClient } from "../../api/index.ts";
import { AttachmentDraftFields } from "../../ui/AttachmentDraftFields.tsx";
import { useAttachmentDraft } from "../../ui/useAttachmentDraft.ts";
import { attachmentUploadForm } from "../../ui/documentAttachments.ts";
import { toBusinessDateTimeLocalInput } from "../../ui/businessTime.ts";
import { OfficeDialog, OfficeField, OfficeSubmit } from "./OfficeUi.tsx";
import { useOfficeResourceOperation } from "./useOfficeData.ts";
import { isMeetingBooking, readMeetingBookingUpdate, readSupplyRequestUpdate, type OfficeKind, type OfficeRequestRow } from "./officeModel.ts";
import { officeRequestApi } from "./officeRequestApi.ts";

type Props = { client: ExportDocManagerApiClient; user: ApiUserDto; kind: OfficeKind; row: OfficeRequestRow; onClose: () => void };

export function ResourceDraftEditor({ client, user, kind, row, onClose }: Props) {
  const operation = useOfficeResourceOperation(kind, client, row.id);
  const attachments = useAttachmentDraft<OfficeRequestRow>(row);
  const api = officeRequestApi(client, kind);
  const [dirty, setDirty] = useState(false);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void operation.run(async signal => {
      // Parse inside the operation so invalid local times use the dialog's error boundary.
      const body = isMeetingBooking(row)
        ? readMeetingBookingUpdate(form, row, user.businessTimeZone)
        : readSupplyRequestUpdate(form, row.versionNumber);
      return attachments.save(JSON.stringify(body), signal, (current, signal) => {
        const expectedVersion = current?.versionNumber ?? row.versionNumber;
        return "startsAt" in body
          ? client.updateDraftOfMeetingBooking({ id: row.id, body: { ...body, expectedVersion } }, { signal })
          : client.updateDraftOfOfficeSupplyRequest({ id: row.id, body: { ...body, expectedVersion } }, { signal });
      }, (current, entry, signal) => {
        const upload = attachmentUploadForm(entry.file, current.versionNumber);
        upload.set("purpose", "Supporting");
        return api.upload(current.id, upload, { signal });
      });
    }, () => { setDirty(false); onClose(); });
  }

  return <OfficeDialog title="编辑资源申请草稿" onClose={onClose} {...operation} protectChanges hasChanges={dirty}>
    <form onChangeCapture={() => setDirty(true)} onSubmit={submit}>
      <fieldset disabled={operation.busy} className="office-form-grid">
        {isMeetingBooking(row) ? <>
          <OfficeField label="会议主题" wide><input name="title" required maxLength={200} defaultValue={row.title} /></OfficeField>
          <OfficeField label="参会人数"><input name="attendeeCount" required type="number" min={1} max={10000} defaultValue={row.attendeeCount} /></OfficeField>
          <OfficeField label="开始时间"><input name="startsAt" required type="datetime-local" defaultValue={toBusinessDateTimeLocalInput(row.startsAt, user.businessTimeZone)} /></OfficeField>
          <OfficeField label="结束时间"><input name="endsAt" required type="datetime-local" defaultValue={toBusinessDateTimeLocalInput(row.endsAt, user.businessTimeZone)} /></OfficeField>
        </> : <>
          <OfficeField label={`申请数量（${row.unit}）`}><input name="quantity" required type="number" min={1} max={1000000} defaultValue={row.quantity} /></OfficeField>
          {row.isReturnable && <OfficeField label="预计归还日期"><input name="returnDueDate" required type="date" min={user.businessDate} defaultValue={row.returnDueDate ?? user.businessDate} /></OfficeField>}
          <OfficeField label="领用用途" wide><textarea name="purpose" required maxLength={500} defaultValue={row.purpose} /></OfficeField>
        </>}
        <AttachmentDraftFields draft={attachments} busy={operation.busy} existingFiles={attachments.saved?.attachments} />
      </fieldset>
      <OfficeSubmit busy={operation.busy} label="保存草稿" />
    </form>
  </OfficeDialog>;
}
