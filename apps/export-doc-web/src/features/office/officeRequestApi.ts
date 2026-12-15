import { downloadOfficeFile } from "./downloadOfficeFile.ts";
import type { ApiRequestInit, ExportDocManagerApiClient, OaWorkflowCommandSave } from "../../api/index.ts";
import { acknowledgedCommands, officeCommand, type OfficeActionInput, type ReceiptTarget, type RequestRow } from "./officeCommands.ts";
import type { OfficeKind, OfficeRequestRow } from "./officeModel.ts";

export function officeRequestApi(client: ExportDocManagerApiClient, kind: OfficeKind) {
  const name = kind === "rooms" ? "MeetingBooking" : "OfficeSupplyRequest";
  const execute = acknowledgedCommands(client, name);
  return {
    ...sharedRequestApi(client, name),
    submit: (id: number, body: OfficeActionInput, init?: ApiRequestInit): Promise<OfficeRequestRow> => execute(id,officeCommand(client,`${kind}:${id}:submit`,body),init,(request,options)=>client[`submit${name}`](request,options)),
  };
}

/** Nine request kinds share the same generated operations, with distinct row types. */
export function sharedRequestApi<N extends ReceiptTarget>(client: ExportDocManagerApiClient, name: N) {
  type Row = Promise<RequestRow<N>>;
  type Submission = ReturnType<ExportDocManagerApiClient[`getSubmissionOf${N}`]>;
  type SubmissionPage = ReturnType<ExportDocManagerApiClient[`listSubmissionsOf${N}`]>;
  const execute = acknowledgedCommands(client, name);
  return {
    get: (id: number, init?: ApiRequestInit) => client[`get${name}`]({id},init) as Row,
    workflow: (id:number, body:OaWorkflowCommandSave, init?:ApiRequestInit) =>
      execute(id, body, init, request => client[`execute${name}Workflow`](request,init) as Row),
    fulfillment: (id:number, input:OfficeActionInput, init?:ApiRequestInit) =>
      execute(id, officeCommand(client,`${name}:${id}:fulfillment`,input), init,
        request => client[`execute${name}Fulfillment`](request,init) as Row),
    workflowCandidates:(id:number,targetNodeKey:string,beforeId?:number,init?:ApiRequestInit)=>client[`list${name}WorkflowCandidates`]({id,targetNodeKey,beforeId},init),
    upload: (id: number, body: FormData, init?: ApiRequestInit) => client[`uploadAttachmentTo${name}`]({id,body},init) as Row,
    download: (id: number, attachmentId: number, fileName: string, init?: ApiRequestInit) => downloadOfficeFile(client, { operationId: `DownloadAttachmentOf${name}`, id, attachmentId }, fileName, init),
    remove: (id: number, attachmentId: number, input: OfficeActionInput, init?: ApiRequestInit) =>
      execute(id, officeCommand(client,`${name}:${id}:remove:${attachmentId}`,input), init,
        request => client[`deleteAttachmentOf${name}`]({...request,attachmentId},init) as Row),
    submissions: (id: number, pageNumber: number, init?: ApiRequestInit) => client[`listSubmissionsOf${name}`]({id,pageNumber,pageSize:20},init) as SubmissionPage,
    submission: (id: number, submissionId: number, init?: ApiRequestInit) => client[`getSubmissionOf${name}`]({id,submissionId},init) as Submission,
    decisions:(id:number,pageNumber:number,init?:ApiRequestInit)=>client[`listDecisionsOf${name}`]({id,pageNumber,pageSize:20},init),
    generateApproval: (id: number, submissionId: number, init?: ApiRequestInit) => client[`generateApprovalOf${name}`]({id,submissionId},init) as Submission,
    approvalPdf: (id: number, submissionId: number, init?: ApiRequestInit) => client[`downloadApprovalOf${name}`]({id,submissionId},{ ...init, maxBlobBytes: 16 * 1024 * 1024 }),
    approvalDownload: (id: number, submissionId: number, fileName: string, init?: ApiRequestInit) => downloadOfficeFile(client, { operationId: `DownloadApprovalOf${name}`, id, submissionId }, fileName, init),
    materials: (id: number, submissionId: number, fileName: string, init?: ApiRequestInit) => downloadOfficeFile(client, { operationId: `DownloadMaterialsOf${name}`, id, submissionId }, fileName, init),
  };
}
