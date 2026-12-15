import { sharedRequestApi } from "../office/officeRequestApi.ts";
import type { ApiRequestInit, ExportDocManagerApiClient, OaRequestSave } from "../../api/index.ts";
import { acknowledgedCommands, officeCommand, withReceipt, type OfficeActionInput } from "../office/officeCommands.ts";
import type { OaActionName, OaKind } from "./oaModel.ts";

const names = { personnel: "PersonnelChange", leave: "Leave", overtime: "Overtime", expense: "Expense", travel: "Travel", purchase: "Purchase", general: "General" } as const;
// Only generated client methods own URLs, authentication, errors and cancellation.
export function oaApi(client: ExportDocManagerApiClient, kind: OaKind) {
  const name = names[kind];
  const execute = acknowledgedCommands(client, `${name}Request`);
  return {
    ...sharedRequestApi(client, `${name}Request`),
    deleteDraft: (id: number, input: OfficeActionInput, init?: ApiRequestInit) => {
      const body = officeCommand(client, `${kind}:${id}:delete-draft`, input);
      return withReceipt(client, `${name}Request`, id, body.commandKey, init,
        () => client[`delete${name}RequestDraft`]({id, body}, init), () => Promise.resolve());
    },
    list: (request: { pageNumber: number; pageSize: number; mineOnly: boolean; status?: string; financeOnly?: boolean; approvalsOnly?: boolean; handlingOnly?: boolean; definitionKey?:string }, init?: ApiRequestInit) => client[`list${name}Request`](request, init),
    previewApproval: (id: number, init?: ApiRequestInit) => client[`previewApprovalOf${name}Request`]({ id }, init),
    create: (body: OaRequestSave, init?: ApiRequestInit) => client[`create${name}Request`]({ body }, init),
    update: (id: number, body: OaRequestSave, init?: ApiRequestInit) => client[`update${name}Request`]({ id, body }, init),
    action: (action: OaActionName, id: number, input: OfficeActionInput, init?: ApiRequestInit) => {
      const body=officeCommand(client,`${kind}:${id}:${action}`,input);
      return execute(id,body,init,(request,options) => {
        if (action === "return") return client[`returnForCorrection${name}Request`](request,options);
        if (action === "void") {
          if (kind === "personnel") throw new Error("人员变动最终批准后自动生效；后续变更须另行申请。");
          return client[`${action}${names[kind]}Request`](request,options);
        }
        return client[`${action}${name}Request`](request,options);
      });
    },
    history: (id: number, pageNumber: number, init?: ApiRequestInit) => client[`listHistoryOf${name}Request`]({ id, pageNumber, pageSize: 20 }, init),
  };
}
