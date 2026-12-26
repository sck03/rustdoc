import { useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { ApiUserDto, ExportDocManagerApiClient, PersonalSave, WorkspaceResult } from "../../api/index.ts";
import { requiresReceipt } from "../../api/errorRecovery.ts";
import { usePermission } from "../../app/PermissionAccessContext.tsx";
import { useScopedSave } from "../../ui/useScopedSave.ts";
import { useUnsavedChangesGuard } from "../../ui/unsavedChangesGuard.tsx";
import { isAbortError } from "../../ui/useAbortableOperation.ts";
import { readApiError } from "../../ui/formUtils.ts";
import { useConfirmation } from "../../ui/confirmationContext.ts";
import { readPersonalReceipt, PersonalReceiptMissing, type PersonalCommand } from "./personalCommands.ts";
import { restoreSubmittedEdit } from "./noteEdit.ts";

type Pending = { operation: PersonalCommand; submitted: PersonalSave; owner: unknown; send: (signal: AbortSignal)=>Promise<Result>; rollback?:PersonalSave };
type Result = WorkspaceResult & { digest?: string };
function acceptedBody(body: string, key: string, digest?: string) {
  return digest ? body.replaceAll(`personal-image:pending:${key}`, `personal-image:${digest}`) : body;
}

export function usePersonalDraft(client: ExportDocManagerApiClient, user: ApiUserDto, initial: PersonalSave,
  onSaved: (item: PersonalSave) => void, onClose: () => void) {
  const [draft, setDraft] = useState(initial), [baseline, setBaseline] = useState(initial);
  const [error, setError] = useState(""), [savedNotice, setSavedNotice] = useState("");
  const latest = useRef(draft); latest.current = draft;
  const pending = useRef<Pending | null>(null), queries = useQueryClient();
  const requestConfirmation = useConfirmation();
  const canOperate = usePermission("common.personal", "operate").allowed;
  const owner = useMemo(() => ({ client, id: user.id, context: user.contextId, version: user.permissionSchemeVersion, canOperate }),
    [client, user.id, user.contextId, user.permissionSchemeVersion, canOperate]);
  const save = useScopedSave(`personal:${initial.id}`, owner);
  const { confirmDiscardChanges } = useUnsavedChangesGuard({ isDirty: Boolean(pending.current) || JSON.stringify(draft) !== JSON.stringify(baseline) });
  const close = () => { if (!save.isSaving) void confirmDiscardChanges("关闭记录").then(ok => { if (ok) onClose(); }); };
  const change = <K extends keyof PersonalSave>(key: K, value: PersonalSave[K]) => {
    setSavedNotice(""); setDraft(current => ({ ...current, [key]: value }));
  };
  async function lookup(command: Pending, signal: AbortSignal): Promise<Result> {
    return readPersonalReceipt(client, command.operation, command.submitted.commandKey, signal);
  }
  function accept(command: Pending, result: Result) {
    pending.current = null;
    if (command.operation === "RemovePersonalItem") {
      setBaseline(latest.current); onClose(); return;
    }
    const submitted = command.submitted;
    const accepted = { ...submitted, commandKey: "", id: result.id, expectedVersion: result.versionNumber,
      body: acceptedBody(submitted.body, submitted.commandKey, result.digest) };
    const continued = JSON.stringify({ ...latest.current, commandKey: "" }) !== JSON.stringify({ ...submitted, commandKey: "" });
    setBaseline(accepted);
    setDraft(current => ({ ...current, id: result.id, expectedVersion: result.versionNumber, commandKey: "",
      body: acceptedBody(current.body, submitted.commandKey, result.digest) }));
    setSavedNotice(continued ? "已保存，后续修改保留在草稿中。" : "已保存");
    if (!continued) onSaved(accepted);
  }
  async function perform(operation: Pending["operation"], submitted: PersonalSave,
    send: (signal: AbortSignal) => Promise<Result>, signal: AbortSignal, check: () => void, rollback?:PersonalSave) {
    const command = { operation, submitted, owner, send, rollback }; pending.current = command;
    let result: Result;
    try { result = await send(signal); }
    catch (cause) {
      signal.throwIfAborted();
      if (!requiresReceipt(cause)) {
        pending.current = null;
        if(rollback)setDraft(current=>({...current,body:restoreSubmittedEdit(current.body,rollback.body,submitted.body),title:current.title===submitted.title?rollback.title:current.title}));
        throw cause;
      }
      try { result = await lookup(command, signal); }
      catch (receiptError) { throw new AggregateError([cause, receiptError], `操作结果待核对。原操作：${readApiError(cause)}；回执查询：${readApiError(receiptError)}`); }
    }
    check(); accept(command, result);
    void queries.invalidateQueries({ queryKey: ["personal"] });
  }
  async function run(work: (signal: AbortSignal, check: () => void) => Promise<void>) {
    if (!canOperate) return;
    try { await save.run(async ({ signal, checkCurrent }) => {
      setError(""); setSavedNotice("");
      if (pending.current) {
        const command = pending.current;
        if(command.owner!==owner)throw new Error("上次操作属于先前的登录身份，请重新打开记录核对。");
        let result: Result;
        try {result=await lookup(command,signal);}
        catch(cause) {
          if(!(cause instanceof PersonalReceiptMissing))throw cause;
          const accepted=await requestConfirmation({title:"确认上次保存",description:"服务器尚无成功回执。确认后将沿用原操作编号提交上次的同一份内容，后续修改继续保留。",confirmLabel:"确认原提交"});
          checkCurrent();if(!accepted)return;
          await perform(command.operation,command.submitted,command.send,signal,checkCurrent,command.rollback);return;
        }
        checkCurrent(); accept(command, result);
        void queries.invalidateQueries({ queryKey: ["personal"] });
        return;
      }
      await work(signal, checkCurrent);
    }); } catch (cause) { if (!isAbortError(cause)) setError(readApiError(cause)); }
  }
  const submit = () => run(async (signal, check) => {
    const submitted = { ...latest.current, commandKey: crypto.randomUUID() };
    await perform("SavePersonalItem", submitted, signal => client.savePersonalItem({ body: submitted }, { signal }), signal, check);
  });
  const uploadImage = (file: File, insert: (text: string, body: string) => string) => run(async (signal, check) => {
    if (!/^image\/(png|jpeg)$/.test(file.type) || !file.size || file.size > 5 * 1024 * 1024)
      throw new Error("请选择 PNG/JPEG 图片，每张最多 5 MiB。");
    const commandKey = crypto.randomUUID(), name = file.name || "截图.png";
    const rollback=latest.current;
    const alt = name.replace(/[\[\]\\\r\n]/g, "");
    const body = insert(`![${alt}](personal-image:pending:${commandKey})`, latest.current.body);
    const submitted = { ...latest.current, itemType: "note", commandKey, body,
      title: latest.current.title || (latest.current.body.trim() ? "" : Array.from(alt.replace(/\.[^.]+$/, "")||"图片笔记").slice(0,180).join("")) };
    latest.current = { ...submitted, commandKey: "" }; setDraft(latest.current);
    const data = new FormData(); data.append("file", file, name); data.append("draft", JSON.stringify(submitted));
    await perform("UploadPersonalImage", submitted, signal => client.uploadPersonalImage({ body: data }, { signal }), signal, check, rollback);
  });
  const remove = () => run(async (signal, check) => {
    if (!latest.current.id) return;
    const accepted = await requestConfirmation({ title: "删除笔记", description: `确认删除“${latest.current.title || "无标题笔记"}”？未保存的修改也会丢弃。`, confirmLabel: "删除", tone: "danger" });
    check(); if (!accepted) return;
    const submitted = { ...latest.current, commandKey: crypto.randomUUID() };
    await perform("RemovePersonalItem", submitted, signal => client.removePersonalItem({ body: {
      id: submitted.id, expectedVersion: submitted.expectedVersion, commandKey: submitted.commandKey,
    } }, { signal }), signal, check);
  });
  return { draft, change, error, setError, savedNotice, canOperate, save, close, submit, remove, uploadImage, needsReceipt: Boolean(pending.current)&&!save.isSaving };
}
