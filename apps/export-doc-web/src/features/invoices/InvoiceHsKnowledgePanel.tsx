import { useRef, type KeyboardEvent } from "react";
import { Check, Search, ShieldCheck } from "lucide-react";
import type {
  ApiInvoiceItemDto,
  ExportDocManagerApiClient,
  HsCodeKnowledgeFeedbackInput,
  HsCodeKnowledgeSearchResult,
} from "../../api/index.ts";
import { Drawer } from "../../ui/primitives/Dialog.tsx";
import { isComposingKey } from "../../ui/keyboardEvent.ts";
import { useInvoiceHsKnowledge } from "./useInvoiceHsKnowledge.ts";

export function InvoiceHsKnowledgePanel({
  client,
  item,
  open,
  onApply,
  onClose,
}: {
  client: ExportDocManagerApiClient;
  item: ApiInvoiceItemDto | null;
  open: boolean;
  onApply: (patch: Partial<ApiInvoiceItemDto>, result: HsCodeKnowledgeSearchResult, pendingFeedback: HsCodeKnowledgeFeedbackInput) => void;
  onClose: () => void;
}) {
  const { draft, setDraft, results, message, busy, search, apply } = useInvoiceHsKnowledge(client, item, open, onApply, onClose);
  const queryRef = useRef<HTMLTextAreaElement | null>(null);

  function handleSearchKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (isComposingKey(event.nativeEvent) || event.key !== "Enter" || !(event.ctrlKey || event.metaKey)) return;
    event.preventDefault();
    void search();
  }

  if (!open) return null;
  return (
    <Drawer title="智能匹配 HS 编码" description="查询本地已审核知识，回填后记录本次选择；最终结果随发票保存生效。"
      busy={busy} onClose={onClose} closeLabel="关闭" initialFocusRef={queryRef}>
      <div className="invoice-hs-panel">
        <div className="invoice-hs-search" role="search" aria-label="智能匹配 HS 编码">
          <textarea
            ref={queryRef}
            aria-label="HS 编码匹配条件"
            value={draft}
            maxLength={500}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={handleSearchKeyDown}
            placeholder="商品名称、材质、用途、规格或至少 4 位 HS 编码"
          />
          <div className="invoice-hs-search-actions">
            <small>Ctrl / Cmd + Enter 查询</small>
            <button className="command-button" type="button" disabled={busy || !draft.trim()} onClick={() => void search()}>
              <Search size={16}/>{busy ? "查询中" : "查询"}
            </button>
          </div>
        </div>
        {message ? <div className="invoice-hs-message" role="status" aria-live="polite">{message}</div> : null}
        <div className="invoice-hs-results">
          {results.map((result) => (
            <article key={`${result.currentCode}-${result.rawCode}`} className={result.canUse ? "usable" : "warning"}>
              <div className="invoice-hs-result-main">
                <div className="invoice-hs-result-title"><strong>{result.currentCode || result.rawCode}</strong><span>{result.standardName || result.name}</span></div>
                <p>{result.specification || result.name}</p>
                <div className="invoice-hs-provenance"><ShieldCheck size={14}/><span>{result.standardSource || "来源未标明"}</span><span>{result.effectiveYear ? `${result.effectiveYear} 年` : "年度未标明"}</span><span>{formatDate(result.lastVerifiedAt)}</span></div>
                {result.conflictWarnings.map((warning) => <small className="conflict" key={warning}>{warning}</small>)}
              </div>
              <div className="invoice-hs-result-action">
                <b>{result.score}</b><small>{result.exampleCount} 条实例</small>
                <button className="command-button" type="button" disabled={!result.canUse || busy} onClick={() => void apply(result)}><Check size={15}/>回填当前行</button>
              </div>
            </article>
          ))}
        </div>
      </div>
    </Drawer>
  );
}

function formatDate(value?: string | null) {
  if (!value) return "未标明验证时间";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : `验证于 ${date.toLocaleDateString("zh-CN")}`;
}
