import { useQuery } from "@tanstack/react-query";
import type { ExportDocManagerApiClient } from "../../api/index.ts";
import { queryPollingInterval } from "../../api/queryPollingPolicy.ts";
import { Button } from "../../ui/Button.tsx";
import { InlineNotice, PageState } from "../../ui/PageState.tsx";
import { readApiError } from "../../ui/formUtils.ts";
import { formatBytes } from "./settingsFormatters.ts";

export function RuntimeMetricsSection({ client }: { client: ExportDocManagerApiClient }) {
  const query = useQuery({ queryKey: ["runtime-metrics"], gcTime: 0, retry: false,
    queryFn: ({ signal }) => client.getRuntimeMetrics({ signal }),
    refetchInterval: current => queryPollingInterval(current, 10_000), refetchIntervalInBackground: false });
  if (query.isPending) return <PageState tone="loading" title="正在读取资源使用情况" />;
  if (query.isError) return <PageState tone="error" title="运行指标读取失败" description={readApiError(query.error)} action={<Button onClick={() => void query.refetch()}>重试</Button>} />;
  const { storage, jobs, http, workflowSchedule } = query.data;
  const schedules = [["流程调度", workflowSchedule], ["汇率调度", workflowSchedule.exchange]] as const;
  const values = [
    ["数据库连接", `${storage.leased} / ${storage.capacity}`],
    ["数据库状态", storage.failed || storage.writeCoordinatorFailed ? "异常" : "正常"],
    ["写入等待 P95", `${(storage.writeWait.p95UpperBoundMicroseconds / 1000).toFixed(1)} ms`],
    ["活动文件任务", String(jobs.active)],
    ["任务输入", formatBytes(jobs.retainedInputBytes)], ["任务输出", formatBytes(jobs.retainedOutputBytes)],
    ["文件缓冲预算", `${formatBytes(jobs.downloadMemory.reservedBytes)} / ${formatBytes(jobs.downloadMemory.capacityBytes)}`],
    ...(http ? [["HTTP 执行请求", `${http.requestCapacity - http.availableRequestSlots} / ${http.requestCapacity}`],
      ["HTTP 等待请求", `${http.queuedRequests} / ${http.queueCapacity}`],
      ["JSON 缓冲预算", `${formatBytes(http.responseMemory.reservedBytes)} / ${formatBytes(http.responseMemory.capacityBytes)}`],
      ["JSON 缓冲拒绝", String(http.responseMemory.rejections)], ["文件下载超时", String(http.downloadTimeouts)]] : []),
  ];
  return <section aria-label="运行资源指标"><div className="toolbar-actions"><Button aria-label="刷新资源使用" disabled={query.isFetching} onClick={() => void query.refetch()}>刷新</Button></div>
    {schedules.map(([name, status]) => status && (status.blocked || status.threadAlive === false || status.lastErrorStatus) ?
      <InlineNotice key={name} tone="error" title={`${name}异常`}>
        {status.blocked ? "调度已停止自动执行，请核查数据库和支持包后重启服务。" : status.threadAlive === false ? "调度线程已停止，请检查服务状态并重启。" : `最近一次执行失败（${status.lastErrorStatus}），请核查待处理事项和支持包。`}
        {status.lastSuccessAt && ` 最近成功：${status.lastSuccessAt}。`}
      </InlineNotice> : null)}
    {jobs.failed && <InlineNotice tone="error">文件任务服务异常。请下载支持包核查任务失败原因；恢复前不要重复提交文件任务。</InlineNotice>}
    {jobs.stopping && <InlineNotice tone="warning">文件任务服务正在停止，请等待关闭完成后再启动。</InlineNotice>}
    {jobs.retentionFailure && <InlineNotice tone="error">任务清理失败：{jobs.retentionFailure} 请检查运行目录的空间和访问权限。</InlineNotice>}
    {Boolean(http?.downloadReadErrors) && <InlineNotice tone="warning">文件下载读取失败累计 {http?.downloadReadErrors} 次。请核对文件库连接与原件状态，结合支持包定位失败对象。</InlineNotice>}
    {Boolean(http?.logWriteErrors) && <InlineNotice tone="error">日志写入失败累计 {http?.logWriteErrors} 次。请检查日志目录的剩余空间和写入权限。</InlineNotice>}
    <p className="section-description">显示每个服务实例的请求名额与缓冲预算，程序总内存需单独监测。</p>
    <details className="settings-section">
      <summary>请求与连接诊断</summary>
      <dl className="detail-grid">
        <div className="detail-item"><dt>连接获取超时</dt><dd>{storage.acquireTimeouts}</dd></div>
        {http && <>
          <div className="detail-item"><dt>请求准入拒绝</dt><dd>{http.admissionRejected}</dd></div>
          <div className="detail-item"><dt>批量请求拒绝</dt><dd>{http.bulkRejected}</dd></div>
          <div className="detail-item"><dt>日志丢弃</dt><dd>{http.logsDropped}</dd></div>
        </>}
      </dl>
    </details>
    <dl className="detail-grid">{values.map(([name, value]) => <div className="detail-item" key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
  </section>;
}
