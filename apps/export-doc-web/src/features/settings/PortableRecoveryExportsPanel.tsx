import type { ExportDocManagerApiClient } from "../../api/index.ts";
import { Button } from "../../ui/Button.tsx";
import { InlineNotice } from "../../ui/PageState.tsx";
import { CollapsibleSection } from "../../ui/primitives/Card.tsx";
import { ResponsiveTableFrame } from "../../ui/ResponsiveTable.tsx";
import { formatBytes, formatRuntimeDate } from "./settingsFormatters.ts";
import { usePortableRecoveryExports } from "./usePortableRecoveryExports.ts";

export function PortableRecoveryExportsPanel({ client, disabled }: { client: ExportDocManagerApiClient; disabled: boolean }) {
  const c = usePortableRecoveryExports(client);
  const data = c.query.data;
  const busy = disabled || c.busy || c.query.isFetching;
  return <CollapsibleSection title="本机便携副本" error={Boolean(c.error)}>
    {c.error && <InlineNotice tone="error">{c.error}</InlineNotice>}
    {c.message && <InlineNotice tone="success">{c.message}</InlineNotice>}
    <div className="section-header"><span>{data ? `${data.totalCount} 个副本 · ${formatBytes(data.totalBytes)}` : "正在读取副本"}</span><Button variant="secondary" disabled={busy} onClick={() => void c.query.refetch()}>刷新副本</Button></div>
    <ResponsiveTableFrame className="backup-table-frame" label="本机便携副本列表"><table className="backup-table" aria-label="本机便携副本列表"><thead><tr><th scope="col">文件</th><th scope="col">生成时间</th><th scope="col">大小</th><th scope="col">操作</th></tr></thead>
      <tbody>{data?.items.map(row => <tr key={row.id}><td>{row.fileName}</td><td>{formatRuntimeDate(row.createdAt)}</td><td>{formatBytes(row.sizeBytes)}</td><td><Button variant="danger" disabled={busy} aria-label={`删除副本 ${row.fileName}`} onClick={() => void c.cleanup(row)}>删除</Button></td></tr>)}</tbody>
    </table></ResponsiveTableFrame>
    {data && data.totalCount === 0 && <p>没有本机便携副本。</p>}
    {data && data.totalCount > data.pageSize && <div className="form-actions"><Button variant="secondary" disabled={busy || data.page <= 1} onClick={() => c.setPage(c.page - 1)}>上一页</Button><span>第 {data.page} / {Math.ceil(data.totalCount / data.pageSize)} 页</span><Button variant="secondary" disabled={busy || data.page * data.pageSize >= data.totalCount} onClick={() => c.setPage(c.page + 1)}>下一页</Button></div>}
  </CollapsibleSection>;
}
