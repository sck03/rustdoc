import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { ExportDocManagerApiClient, InformationSource, SourceSettings } from "../../api/index.ts";
import { Dialog } from "../../ui/primitives/Dialog.tsx";
import { Field, FormGrid } from "../../ui/primitives/Field.tsx";
import { Check } from "../../ui/primitives/Check.tsx";
import { useScopedSave } from "../../ui/useScopedSave.ts";
import { useUnsavedChangesGuard } from "../../ui/unsavedChangesGuard.tsx";
import { isAbortError } from "../../ui/useAbortableOperation.ts";
import { readApiError } from "../../ui/formUtils.ts";

const selectors = [
  ["entrySelector", "条目选择器", "例如 article 或 .news-list li，匹配每条资讯的容器。", true],
  ["titleSelector", "标题选择器", "例如 h2，匹配条目容器内的标题。", true],
  ["linkSelector", "原文链接选择器", "例如 a[href]，匹配条目容器内带 href 的链接。", true],
  ["summarySelector", "摘要选择器（选填）", "例如 .summary，匹配条目容器内的摘要。", false],
  ["dateSelector", "日期选择器（选填）", "例如 time；读取 datetime 或文本，须为 YYYY-MM-DD 或带时区的 RFC 3339 时间。", false],
] as const;

export function sourceDraft(source: InformationSource): SourceSettings {
  const { key, name, url, category, enabled, expectedVersion, parser,
    entrySelector, titleSelector, linkSelector, summarySelector, dateSelector } = source;
  return { key, name, url, category, enabled, expectedVersion, parser,
    entrySelector, titleSelector, linkSelector, summarySelector, dateSelector };
}

export function SourceEditor({ client, initial, onClose }: {
  client: ExportDocManagerApiClient; initial: SourceSettings; onClose: () => void;
}) {
  const [draft, setDraft] = useState(initial), [error, setError] = useState("");
  const [sample, setSample] = useState<{ titles: string[]; count: number } | null>(null);
  const [accepted, setAccepted] = useState(false), queries = useQueryClient();
  const owner = useMemo(() => ({ client, key: initial.key }), [client, initial.key]);
  const command = useScopedSave("information-source", owner);
  const { confirmDiscardChanges } = useUnsavedChangesGuard({ isDirty: JSON.stringify(initial) !== JSON.stringify(draft) });
  const close = () => { if (!command.isSaving) void confirmDiscardChanges().then(ok => { if (ok) onClose(); }); };
  const thirdParty = (() => {
    try { const host = new URL(draft.url).hostname; return host === "chwang.com" || host.endsWith(".chwang.com"); }
    catch { return false; }
  })();
  function change<K extends keyof SourceSettings>(key: K, value: SourceSettings[K]) {
    setSample(null); setError("");
    if (key === "url") setAccepted(false);
    setDraft(current => ({ ...current, [key]: value }));
  }
  async function run(preview: boolean) {
    try { await command.run(async ({ signal, checkCurrent }) => {
      setError("");
      if (!preview && draft.enabled && thirdParty && !accepted)
        throw new Error("启用出海网前，请确认组织内部免费使用或已取得商业交付书面授权。");
      // Freeze the submitted settings; a late sample must never describe a newer draft.
      const submitted = { ...draft };
      if (preview) {
        const result = await client.previewInformationSource({ body: submitted }, { signal });
        checkCurrent(); setSample(result);
      } else {
        await client.saveInformationSource({ body: submitted }, { signal });
        checkCurrent(); void queries.invalidateQueries({ queryKey: ["information"] }); onClose();
      }
    }); } catch (cause) { if (!isAbortError(cause)) setError(readApiError(cause)); }
  }
  return <Dialog title="资讯来源" onClose={close} busy={command.isSaving} error={error} footer={<>
    <button type="button" className="command-button secondary" disabled={command.isSaving} onClick={() => void run(true)}>验证样本</button>
    <button type="submit" form="source-settings" className="command-button" disabled={command.isSaving}>保存来源</button>
  </>}>
    <form id="source-settings" onSubmit={event => { event.preventDefault(); void run(false); }}>
      <fieldset className="information-source-fields" disabled={command.isSaving}>
        <FormGrid>
          <Field label="标识"><input required maxLength={64} pattern="[a-z0-9-]+" disabled={initial.expectedVersion > 0} value={draft.key} onChange={event => change("key", event.target.value)} /></Field>
          <Field label="名称"><input required maxLength={80} value={draft.name} onChange={event => change("name", event.target.value)} /></Field>
          <Field label="公开 HTTPS 地址" wide><input type="url" required maxLength={1024} value={draft.url} onChange={event => change("url", event.target.value)} /></Field>
          <Field label="主题"><input maxLength={60} value={draft.category} onChange={event => change("category", event.target.value)} /></Field>
          <Field label="解析方式"><select value={draft.parser ?? "auto"} onChange={event => change("parser", event.target.value === "html" ? "html" : "auto")}>
            <option value="auto">自动（RSS/Atom 或内置栏目）</option><option value="html">静态网页</option>
          </select></Field>
          <Check checked={draft.enabled} onChange={event => change("enabled", event.target.checked)}>启用定时采集</Check>
        </FormGrid>
        {draft.parser === "html" && <FormGrid>
          {selectors.map(([key, label, description, required]) => <Field key={key} label={label} description={description} wide>
            <input required={required} maxLength={256} value={draft[key] ?? ""} onChange={event => change(key, event.target.value)} />
          </Field>)}
          <p>只读取公开静态列表；需要登录或由 JavaScript 生成的内容须单独适配。</p>
        </FormGrid>}
        {thirdParty && <Check checked={accepted} onChange={event => setAccepted(event.target.checked)}>用于组织内部免费使用，或已取得商业交付书面授权</Check>}
      </fieldset>
    </form>
    {sample && <section aria-label="来源样本"><p role="status">匹配 {sample.count} 条，显示前 {sample.titles.length} 条。</p>
      <ul>{sample.titles.map((title, index) => <li key={index}>{title}</li>)}</ul>
    </section>}
  </Dialog>;
}
