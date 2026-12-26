import type { ExportDocManagerApiClient, PersonalCommandReceipt } from "../../api/index.ts";

export type PersonalCommand = "SavePersonalItem" | "UploadPersonalImage" | "RemovePersonalItem";
export class PersonalReceiptMissing extends Error {
  constructor() { super("上次操作尚无成功回执，请先核对上次提交；当前草稿已保留。"); }
}
export async function readPersonalReceipt(client: ExportDocManagerApiClient, operation: PersonalCommand,
  commandKey: string, signal: AbortSignal): Promise<PersonalCommandReceipt> {
  const receipt = await client.getPersonalCommandReceipt({ commandKey }, { signal });
  if (!receipt.found) throw new PersonalReceiptMissing();
  if (receipt.operation !== operation) throw new Error("操作回执与当前命令不一致，请重新打开记录核对。");
  if(receipt.id<=0||receipt.versionNumber<=0||(operation==="UploadPersonalImage"&&!/^[a-f0-9]{64}$/.test(receipt.digest)))
    throw new Error("上次操作回执不完整，请重新打开记录并核对保存内容。");
  return receipt;
}
