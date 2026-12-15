import type { ApiRequestInit, ExportDocManagerApiClient, OaCommandAction } from "../../api/index.ts";
import { requiresReceipt } from "../../api/errorRecovery.ts";
import { createRequestKey } from "../../ui/createRequestKey.ts";
import { readApiError } from "../../ui/formUtils.ts";
export type OfficeActionInput = Omit<OaCommandAction,"commandKey"> & {commandKey?:string};
export type ReceiptTarget = { [K in keyof ExportDocManagerApiClient]: K extends `get${infer N}CommandResult` ? N : never }[keyof ExportDocManagerApiClient];
export type RequestRow<N extends ReceiptTarget> = Awaited<ReturnType<ExportDocManagerApiClient[`get${N}`]>>;
const commands = new WeakMap<ExportDocManagerApiClient,Map<string,string>>();
/** Reuse acknowledgement keys only within this API client identity. */
export function officeCommand<T extends {commandKey?:string}>(client:ExportDocManagerApiClient,target:string,body:T):T & {commandKey:string} {
  if(body.commandKey)return {...body,commandKey:body.commandKey};
  let keys=commands.get(client);
  if(!keys){keys=new Map();commands.set(client,keys);}
  const request=JSON.stringify([target,body]);
  let key=keys.get(request);
  if(!key){key=createRequestKey();keys.set(request,key);if(keys.size>500)keys.delete(keys.keys().next().value!);}
  return {...body,commandKey:key};
}
/** Resolve an ambiguous write via its actor-scoped receipt, without resending it. */
export async function withReceipt<R>(client: ExportDocManagerApiClient, name: ReceiptTarget,
  id: number, commandKey: string, init: ApiRequestInit | undefined, send: () => Promise<R>,
  committed: () => Promise<R>): Promise<R> {
  init?.signal?.throwIfAborted();
  try { return await send(); }
  catch (cause) {
    init?.signal?.throwIfAborted();
    if (!requiresReceipt(cause)) throw cause;
    try { await client[`get${name}CommandResult`]({id, commandKey}, init); }
    catch (receiptError) {
      init?.signal?.throwIfAborted();
      throw new AggregateError([cause, receiptError], `操作结果待确认，请刷新后核对，勿重复提交。原操作：${readApiError(cause)}；回执查询：${readApiError(receiptError)}`);
    }
    init?.signal?.throwIfAborted();
    try { return await committed(); }
    catch (refreshError) {
      init?.signal?.throwIfAborted();
      throw new Error(`操作已提交，刷新详情失败，请重新打开记录。${readApiError(refreshError)}`, {cause:refreshError});
    }
  }
}

export function acknowledgedCommands<N extends ReceiptTarget>(client: ExportDocManagerApiClient, name: N) {
  type Row = RequestRow<N>;
  return <T extends {commandKey: string}>(id: number, body: T, init: ApiRequestInit | undefined,
    send: (request: {id:number; body:T}, init?: ApiRequestInit) => Promise<Row>) =>
    withReceipt(client, name, id, body.commandKey, init, () => send({id,body},init),
      () => client[`get${name}`]({id},init) as Promise<Row>);
}
