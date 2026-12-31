import { Eye, ExternalLink, FileSpreadsheet, Globe2, RefreshCw, Save, Search } from "lucide-react";
import { Fragment, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type { ApiHsCodeDto, ApiHsCodeImportPreviewResponse, ExportDocManagerApiClient } from "../../api/index.ts";
import { isDesktopBridgeAvailable, selectExcelFile } from "../../desktop/desktopBridge.ts";
import { ExternalAnchor } from "../../ui/ExternalAnchor.tsx";
import { readApiError } from "../../ui/formUtils.ts";
import { ResponsiveTableFrame } from "../../ui/ResponsiveTable.tsx";
import { InlineNotice } from "../../ui/PageState.tsx";
import { useScopedMutation } from "../../ui/useScopedMutation.ts";
import {
  applyHsCodeRemoteDetailResolution, buildHsCodeResultKey, normalizeHsCodeDtoForRequest,
  replaceHsCodeResult, shouldFetchRemoteHsCodeDetail,
} from "./masterDataModel.ts";
import { HsCodeCleanupPanel } from "./HsCodeCleanupPanel.tsx";
import { HsCodeImportPreview } from "./HsCodeImportPreview.tsx";
import { HsCodeObsoleteReviewPanel } from "./HsCodeObsoleteReviewPanel.tsx";
import { useHsReferenceSave } from "./useHsReferenceSave.ts";
import { useRefreshHsKnowledge } from "./hsKnowledgeCache.ts";
import { hsYearError, hsYearRange, validHsYear } from "./hsYear.ts";
import "../../styles/features/hs-code-tools.css";

type ToolProps = { client: ExportDocManagerApiClient; disabled: boolean };

function useToolFeedback() {
  const [feedback, setFeedback] = useState<{ tone: "success" | "error"; message: string } | null>(null);
  return {
    notice: feedback && <InlineNotice tone={feedback.tone}>{feedback.message}</InlineNotice>,
    clear: () => setFeedback(null),
    showSuccess: (message: string) => setFeedback({ tone: "success", message }),
    showError: (message: string) => setFeedback({ tone: "error", message }),
  };
}

export function HsAnnualImport({ businessYear, client, disabled }: ToolProps & { businessYear: number }) {
  const input = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<"Incremental" | "CompleteSnapshot">("Incremental");
  const [source, setSource] = useState("");
  const [year, setYear] = useState(String(businessYear));
  const [ownedPreview, setOwnedPreview] = useState<{ client: ExportDocManagerApiClient; data: ApiHsCodeImportPreviewResponse } | null>(null);
  const preview = ownedPreview?.client === client ? ownedPreview.data : null;
  // Each session owns its cleanup handle, including after a client change.
  const activePreview = useMemo(() => ({ current: null as { token: string; committing: boolean } | null }), [client]);
  useEffect(() => () => {
    const current = activePreview.current;
    if (current && !current.committing) {
      // Navigation cleanup is best effort. The server's bounded expiry remains
      // the fallback when the session/network has already ended.
      void client.discardHsCodeImportPreview({ token: current.token }).catch(() => undefined);
    }
  }, [client, activePreview]);
  const { notice, showSuccess, showError, clear } = useToolFeedback();
  const refresh = useRefreshHsKnowledge();
  const effectiveYear = Number(year);
  const valid = /^\d{4}$/.test(year) && validHsYear(effectiveYear);
  const future = valid && effectiveYear > businessYear;
  const analyze = useScopedMutation(JSON.stringify([disabled, mode, source, year]), client, {
    mutationFn: async (file: File | undefined, signal) => {
      if (!valid) throw new Error(hsYearError);
      const options = { mode, sourceName: source.trim(), effectiveYear };
      if (file) return client.previewHsCodesImportUpload({ ...options, fileName: file.name, body: file }, { signal });
      const filePath = await selectExcelFile("tabular");
      signal.throwIfAborted();
      return filePath ? client.previewHsCodesImportFromPath({ body: { ...options, filePath } }, { signal }) : null;
    },
    onSuccess: result => { if (result) setOwnedPreview({ client, data: result }); },
    onError: error => showError(`税则预检：${readApiError(error)}`),
  });
  const commit = useScopedMutation(`hs-commit:${disabled}`, client, {
    mutationFn: ({ token, confirmClears }: { token: string; confirmClears: boolean }, signal) => client.commitHsCodesImport({ body: { token, confirmClears } }, { signal }),
    onSuccess: result => { activePreview.current = null; setOwnedPreview(null); showSuccess(result.message); },
    refresh,
    onError: error => showError(`税则确认导入：${readApiError(error)}`),
  });
  const discard = useScopedMutation(`hs-discard:${disabled}`, client, {
    mutationFn: (token: string, signal) => client.discardHsCodeImportPreview({ token }, { signal }),
    onSuccess: () => { activePreview.current = null; clear(); setOwnedPreview(null); },
    onError: error => showError(`释放预检：${readApiError(error)}`),
  });
  activePreview.current = preview ? { token: preview.token, committing: commit.isPending } : null;
  const busy = disabled || analyze.isPending || commit.isPending || discard.isPending;
  return <section className="form-section hs-code-tools" aria-label="年度税则智能导入">
    <div className="section-header"><h2>年度税则智能导入</h2></div>
    {notice}
    <HsCodeCleanupPanel client={client} disabled={busy} onChanged={refresh} />
    <HsCodeObsoleteReviewPanel client={client} disabled={busy} businessYear={businessYear} onChanged={refresh} />
    <div className="hs-code-import-wizard">
      {preview ? <HsCodeImportPreview key={preview.token} client={client} preview={preview} busy={busy}
        onBack={() => discard.mutate(preview.token)} onCommit={confirmClears => commit.mutate({ token: preview.token, confirmClears })} /> : <>
        <div className="hs-code-import-settings">
          <label><span>数据来源</span><input disabled={busy} maxLength={200} value={source} onChange={event => setSource(event.target.value)} placeholder="默认使用文件名" /></label>
          <label><span>适用年份</span><input type="number" {...hsYearRange} required disabled={busy} aria-invalid={!valid} value={year} onChange={event => setYear(event.target.value)} /></label>
          <label><span>导入方式</span><select disabled={busy} value={mode} onChange={event => setMode(event.target.value as typeof mode)}>
            <option value="Incremental">增量资料</option><option value="CompleteSnapshot">完整年度库</option>
          </select></label>
        </div>
        {!valid ? <InlineNotice tone="error">{hsYearError}</InlineNotice>
          : future ? <div className="warning-note">未来年度仅供参考，保留现行资料，不判断作废。生效后请重新导入。</div>
          : mode === "CompleteSnapshot" && <div className="warning-note">缺失编码将标记为疑似作废，请确认文件包含完整年度税则。</div>}
        <input ref={input} type="file" accept=".csv,.xls,.xlsx,.xlsm" disabled={busy || !valid} className="visually-hidden" onChange={event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file && !busy && valid) { clear(); analyze.mutate(file); }
        }} />
        <div className="hs-code-import-source-actions">
          <button className="command-button" type="button" disabled={busy || !valid} onClick={() => {
            clear();
            if (isDesktopBridgeAvailable()) analyze.mutate(undefined);
            else input.current?.click();
          }}><FileSpreadsheet size={17} /><span>{analyze.isPending ? "正在预检" : "选择 Excel 或 CSV 文件"}</span></button>
        </div>
      </>}
    </div>
  </section>;
}

export function HsRemoteSearch({ client, disabled, readOnlySearch }: ToolProps & { readOnlySearch: boolean }) {
  const [remoteKeyword, setRemoteKeyword] = useState("");
  const [remoteResults, setRemoteResults] = useState<ApiHsCodeDto[]>([]);
  const [expandedResultKey, setExpandedResultKey] = useState<string | null>(null);
  const { notice, showSuccess, showError, clear } = useToolFeedback();
  const commandScope = `hs-remote:${disabled}:${readOnlySearch}`;
  const onLocalDataChanged = useRefreshHsKnowledge();
  const remoteSearchMutation = useScopedMutation(commandScope, client, {
    mutationFn: (keyword: string, signal) =>
      readOnlySearch ? client.searchRemoteHsCodes({ keyword }, { signal }) : client.captureRemoteHsCodes({
        body: {
          keyword,
        },
      }, { signal }),
    onSuccess: (response) => {
      const items = response.items ?? [];
      const pendingDetailCount = items.filter(shouldFetchRemoteHsCodeDetail).length;
      setRemoteResults(items);
      setExpandedResultKey(null);

      if (readOnlySearch) {
        showSuccess(`查到 ${items.length} 条当前编码，未写入候选池。`);
        return;
      }

      if (pendingDetailCount > 0) {
        showSuccess(`联网查询完成：找到 ${response.standardCodeCount ?? items.length} 条当前编码，${response.declarationExampleCount ?? 0} 条申报实例已进入候选池；其中 ${pendingDetailCount} 条编码可按需补全详情。`);
        return;
      }

      showSuccess(
        items.length > 0
          ? `联网查询完成：找到 ${response.standardCodeCount ?? items.length} 条当前编码，${response.declarationExampleCount ?? 0} 条申报实例已进入候选池。`
          : (response.declarationExampleCount ?? 0) > 0
            ? `已保存 ${response.declarationExampleCount} 条申报实例到候选池，但暂未解析到当前标准编码。`
            : "联网查询完成，未找到当前编码或申报实例。",
      );
    },
    refreshKeys: () => readOnlySearch ? [] : [["hs-remote-candidates"]],
    onError: error => showError(readApiError(error)),
  });

  const fetchDetailMutation = useScopedMutation(commandScope, client, {
    mutationFn: async (item: ApiHsCodeDto, signal) => {
      const body = normalizeHsCodeDtoForRequest(item);
      if (!readOnlySearch) return client.resolveRemoteHsCodeDetail({ body }, { signal });
      const detail = await client.fetchRemoteHsCodeDetail({ body }, { signal });
      return { items: [detail], removedItems: [], updatedCount: 1, removedCount: 0,
        message: "远程详情已读取。", storagePolicy: "只读取远程详情。" };
    },
    onSuccess: (response, item) => {
      setRemoteResults((current) => applyHsCodeRemoteDetailResolution(current, item, response));
      setExpandedResultKey(null);
      showSuccess(response.message || `已补全 ${item.code} 的远程详情。`);
    },
    refreshKeys: () => readOnlySearch ? [] : [["hs-remote-candidates"]],
    onError: (error) => showError(readApiError(error)),
  });

  const saveRemoteMutation = useHsReferenceSave({
    client, scope: commandScope,
    onSaved: ({ record, updated }, item) => {
      setRemoteResults((current) => replaceHsCodeResult(current, item, record));
      showSuccess(`HS编码 ${record.code || item.code} ${updated ? "已更新本地参考资料。" : "已保存为本地参考资料，导入年度税则后才会标记为当前有效。"}`);
    },
    refresh: onLocalDataChanged,
    onError: (error) => showError(readApiError(error)),
  });

  const health = useScopedMutation(commandScope, client, {
    mutationFn: (_: void, signal) => client.getHsCodeRemoteHealth({ signal }),
    onSuccess: result => result.available ? showSuccess(result.message) : showError(result.message),
    onError: error => showError(readApiError(error)),
  });
  const isBusy = disabled || remoteSearchMutation.isPending || fetchDetailMutation.isPending || saveRemoteMutation.isPending || health.isPending;
  function handleRemoteSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!remoteKeyword.trim() || isBusy) return;
    setRemoteResults([]);
    clear();
    remoteSearchMutation.mutate(remoteKeyword.trim());
  }
  return <section className="form-section hs-code-tools" aria-label="联网补充">
    <div className="section-header"><h2>联网补充</h2></div>
    {notice}
    <div className="hs-code-remote-workspace">
      <form className="hs-code-remote-form" onSubmit={handleRemoteSearch}>
        <div className="search-form hs-code-remote-search"><Search size={17} /><input aria-label="联网查询 HS 编码" value={remoteKeyword} onChange={(event) => setRemoteKeyword(event.target.value)} placeholder="HS 编码、品名或关键词" /></div>
        <button className="command-button" type="submit" disabled={isBusy || !remoteKeyword.trim()}><Globe2 size={17} /><span>查询</span></button>
        <button className="command-button secondary" type="button" disabled={isBusy} onClick={() => { clear(); health.mutate(); }}><RefreshCw size={17} /><span>{health.isPending ? "正在检查" : "检查联网状态"}</span></button>
      </form>
      {remoteResults.length > 0 ? <HsCodeRemoteResults items={remoteResults} expandedResultKey={expandedResultKey} setExpandedResultKey={setExpandedResultKey} isBusy={isBusy} readOnly={readOnlySearch} fetchDetail={(item) => fetchDetailMutation.mutate(item)} saveItem={(item) => saveRemoteMutation.mutate(item)} /> : null}
    </div>
  </section>;
}

function HsCodeRemoteResults({ items, expandedResultKey, setExpandedResultKey, isBusy, readOnly, fetchDetail, saveItem }: {
  items: ApiHsCodeDto[];
  expandedResultKey: string | null;
  setExpandedResultKey: (value: string | null) => void;
  isBusy: boolean;
  readOnly: boolean;
  fetchDetail: (item: ApiHsCodeDto) => void;
  saveItem: (item: ApiHsCodeDto) => void;
}) {
  return <ResponsiveTableFrame label="HS 编码联网结果" className="hs-code-remote-table-frame" mobileLayout="scroll"><table className="hs-code-remote-table" aria-label="HS 编码联网结果"><thead><tr><th>编码</th><th>名称</th><th>来源证据</th><th>单位</th><th>退税率</th><th>监管条件</th><th className="row-actions-cell">操作</th></tr></thead><tbody>
    {items.map((item, index) => {
      const key = buildHsCodeResultKey(item, index);
      const expanded = expandedResultKey === key;
      return <Fragment key={key}><tr><td className="strong-cell">{item.code || "-"}</td><td>{item.name || "-"}</td><td><span className="remote-evidence-kind">{remoteRecordKindLabel(item.remoteRecordKind)}</span><small className="remote-evidence-count">{remoteEvidenceCount(item)}</small></td><td>{item.unit || "-"}</td><td>{item.rebateRate || "-"}</td><td>{item.supervisionConditions || "-"}</td><td className="row-actions-cell"><button className="icon-button compact-icon-button" type="button" title="查看详情" aria-label="查看详情" onClick={() => setExpandedResultKey(expanded ? null : key)}><Eye size={15} /></button><button className="icon-button compact-icon-button" type="button" title="补全详情" aria-label="补全详情" disabled={isBusy || !item.detailUrl} onClick={() => fetchDetail(item)}><RefreshCw size={15} /></button><button className="icon-button compact-icon-button" type="button" title="保存为本地参考资料" aria-label="保存为本地参考资料" disabled={isBusy || readOnly || !item.code} onClick={() => saveItem(item)}><Save size={15} /></button></td></tr>{expanded ? <tr className="hs-code-detail-row"><td colSpan={7}><HsCodeRemoteDetail item={item} /></td></tr> : null}</Fragment>;
    })}
  </tbody></table></ResponsiveTableFrame>;
}

function HsCodeRemoteDetail({ item }: { item: ApiHsCodeDto }) {
  return (
    <div className="hs-code-detail-panel">
      <div className="hs-code-detail-grid">
        <DetailField label="HS编码" value={item.code || item.normalizedCode} />
        <DetailField label="商品名称" value={item.name} />
        <DetailField label="法定单位" value={item.unit} />
        <DetailField label="退税率" value={item.rebateRate} />
        <DetailField label="普通税率" value={item.normalTariffRate} />
        <DetailField label="优惠/最惠国税率" value={item.preferentialTariffRate} />
        <DetailField label="出口税率" value={item.exportTariffRate} />
        <DetailField label="消费税率" value={item.consumptionTaxRate} />
        <DetailField label="增值税率" value={item.valueAddedTaxRate} />
        <DetailField label="监管条件" value={item.supervisionConditions} />
        <DetailField label="检验检疫" value={item.inspectionCategory} />
        <DetailField label="申报要素" value={item.elements} wide />
        <DetailField label="描述" value={item.description} wide />
        <DetailField label="备注" value={item.notes} wide />
      </div>
      <div className="hs-code-remote-evidence">
        <div><span>证据类型</span><strong>{remoteRecordKindLabel(item.remoteRecordKind)}</strong></div>
        <div><span>实例数量</span><strong>{remoteEvidenceCount(item)}</strong></div>
        <div><span>观察时间</span><strong>{formatObservedAt(item.observedAt)}</strong></div>
        {item.personalPostalTaxCode ? <div><span>个人行邮税号</span><strong>{item.personalPostalTaxCode}</strong></div> : null}
        <div className="hs-code-evidence-links">
          {item.evidenceUrl ? <ExternalAnchor href={item.evidenceUrl} >来源详情<ExternalLink size={14} /></ExternalAnchor> : null}
          {item.summaryUrl ? <ExternalAnchor href={item.summaryUrl} >实例汇总<ExternalLink size={14} /></ExternalAnchor> : null}
        </div>
      </div>
      {item.ciqEntries?.length ? <ReferenceList label="CIQ分类" entries={item.ciqEntries.map(entry => `${entry.code} ${entry.name}`)} /> : null}
      {item.classificationEntries?.length ? <ReferenceList label="所属分类" entries={item.classificationEntries.map(entry => `${entry.code} ${entry.name}`)} /> : null}
    </div>
  );
}

function ReferenceList({ label, entries }: { label: string; entries: string[] }) {
  return <div className="hs-code-reference-list"><span>{label}</span><div>{entries.map(entry => <small key={entry}>{entry}</small>)}</div></div>;
}

function remoteRecordKindLabel(kind?: string) {
  return kind === "DeclarationExample" ? "申报实例" : "标准税则";
}

function remoteEvidenceCount(item: ApiHsCodeDto) {
  if (item.remoteRecordKind === "DeclarationExample") return "申报实例 1 条";
  if (item.instanceCount != null) return `实例汇总 ${item.instanceCount.toLocaleString()} 条`;
  if (item.declarationExampleCount != null && item.declarationExampleCount > 0) return `已提取 ${item.declarationExampleCount} 条`;
  return "尚未提取实例";
}

function formatObservedAt(value?: string | null) {
  if (!value) return "-";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString("zh-CN", { hour12: false });
}

function DetailField({ label, value, wide = false }: { label: string; value?: string; wide?: boolean }) {
  return (
    <div className={wide ? "hs-code-detail-field hs-code-detail-wide" : "hs-code-detail-field"}>
      <span>{label}</span>
      <p>{value?.trim() || "-"}</p>
    </div>
  );
}
