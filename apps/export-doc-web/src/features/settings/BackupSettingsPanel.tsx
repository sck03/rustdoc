import { readJobMessage } from "../jobs/jobPresentation.ts";
import { lazy, Suspense, useEffect } from "react";
import { RefreshCw, Save } from "lucide-react";
import type { ApiBackupPlanStatus, ExportDocManagerApiClient } from "../../api/index.ts";
import { useRouteQuery } from "../../ui/useRouteQuery.ts";
import { InlineNotice, PageState } from "../../ui/PageState.tsx";
import { readApiError } from "../../ui/formUtils.ts";
import { ViewJobButton } from "../jobs/ViewJobButton.tsx";
import { SegmentedNav } from "../../ui/primitives/Tabs.tsx";
import { backupSections, operationSection, type BackupSection } from "./systemOperationNavigation.ts";
import { BackupSchedulePanel } from "./BackupSchedulePanel.tsx";
import { BackupReplicaPanel } from "./BackupReplicaPanel.tsx";
import { BackupArchivesPanel } from "./BackupArchivesPanel.tsx";
import { BackupArchiveRestorePanel } from "./BackupArchiveRestorePanel.tsx";
import { RecoveryRepositoryPanel } from "./RecoveryRepositoryPanel.tsx";
import { PortableRecoveryExportsPanel } from "./PortableRecoveryExportsPanel.tsx";
import { useBackupPlan } from "./useBackupPlan.ts";
import { backupResultLabel } from "./backupPlanModel.ts";
import { formatRuntimeDate } from "./settingsFormatters.ts";

const BackupManagementPanel = lazy(() => import("./BackupManagementPanel.tsx"));
const PostgreSqlMaintenancePanel = lazy(() => import("./MaintenancePostgreSqlPanel.tsx").then((module) => ({ default: module.PostgreSqlMaintenancePanel })));

export default function BackupSettingsPanel({ client, databaseProvider, disabled, canManageSettings, search, onPathError, onSettingsSaved, onDirtyChange }: {
  client: ExportDocManagerApiClient; databaseProvider: string | null; disabled: boolean; canManageSettings: boolean;
  search: string; onPathError: (message: string) => void; onSettingsSaved?: (status: ApiBackupPlanStatus, previousRevision: number) => void; onDirtyChange?: (dirty: boolean) => void;
}) {
  const section = operationSection(search, "backup") as BackupSection;
  const c = useBackupPlan(client, canManageSettings, onSettingsSaved, section === "points" || section === "recovery");
  const { update } = useRouteQuery();
  const postgres = databaseProvider === "postgresql";
  const selectedId = new URLSearchParams(search).get("archive") ?? "";
  const setSection = (section: BackupSection, archive: string | null = null) => update({ section, archive }, false);
  useEffect(() => { onDirtyChange?.(c.dirty); }, [c.dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);
  const busy = disabled || c.busy;
  if (!canManageSettings) return <PageState tone="error" title="只有系统管理员可以管理备份与恢复" />;
  return <>
    <SegmentedNav label="备份与恢复分类" items={backupSections} value={section} onChange={setSection} />
    {c.query.isError && <InlineNotice tone="error" title="无法读取灾备配置">{readApiError(c.query.error)}</InlineNotice>}
    {c.message && <InlineNotice tone="error">{c.message}</InlineNotice>}
    {c.success && <InlineNotice tone="success">{c.success}</InlineNotice>}
    <div className="section-header backup-plan-toolbar"><span role="status">{c.dirty ? "灾备设置有未保存修改" : "灾备设置已保存"}</span><div className="toolbar-actions">
      <button className="command-button secondary" type="button" disabled={c.busy || c.query.isFetching} onClick={() => void c.reload()}><RefreshCw size={16} aria-hidden="true" /><span>重新加载灾备设置</span></button>
      {(section === "plan" || section === "destination") && <button className="command-button" type="button" disabled={busy || !c.draft || !c.dirty} onClick={c.save}><Save size={16} aria-hidden="true" /><span>{section === "plan" ? "保存计划" : "保存备份位置"}</span></button>}
    </div></div>
    {!c.status && c.query.isLoading && <PageState tone="loading" title="正在读取灾备设置" />}
    {section === "plan" && c.status && <InlineNotice tone={c.status.lastError ? "warning" : "info"} title={`最近灾备：${backupResultLabel(c.status.lastResult)}`}>
      {formatRuntimeDate(c.status.lastRunAt ?? undefined)}{c.status.lastError && ` · ${c.status.lastError}`}
    </InlineNotice>}
    {c.jobId && <InlineNotice tone={c.jobError || c.job?.status === "Failed" ? "error" : "info"} title={c.job?.title || "后台任务"}
      action={<div className="toolbar-actions"><ViewJobButton jobId={c.jobId} />{c.activeJob && <button className="command-button secondary" type="button" disabled={c.busy} onClick={c.cancel}>取消任务</button>}
        {c.jobError && <><button className="command-button secondary" type="button" disabled={c.jobFetching} onClick={c.retryJob}>重试查询</button><button className="command-button secondary" type="button" onClick={c.dismissJob}>停止跟踪</button></>}
        {!c.activeJob && !c.jobError && <button className="command-button secondary" type="button" onClick={c.dismissJob}>停止跟踪</button>}
      </div>}>
      {c.jobError || (c.job ? readJobMessage(c.job) : "正在读取任务状态")}
    </InlineNotice>}
    {section === "plan" && <BackupSchedulePanel controller={c} disabled={busy} onCredentials={() => setSection("points")} />}
    {section === "points" && <BackupArchivesPanel controller={c} disabled={busy} onRestore={(id) => setSection("recovery", id)} />}
    {section === "points" && <RecoveryRepositoryPanel client={client} disabled={busy} />}
    {section === "points" && <PortableRecoveryExportsPanel client={client} disabled={busy} />}
    {section === "destination" && <BackupReplicaPanel controller={c} disabled={busy} />}
    {section === "recovery" && databaseProvider && <>
      {postgres && <InlineNotice tone="warning" title="恢复前须隔离旧实例">请选择接回原文件库或重建到新位置。核验通过后，在维护期间切换数据库与配置。</InlineNotice>}
      <BackupArchiveRestorePanel client={client} controller={c} disabled={busy} postgres={postgres} selectedId={selectedId} />
    </>}
    <Suspense fallback={<PageState tone="loading" title="正在加载迁移与恢复工具" />}>
      {(section === "migration" || section === "recovery") && databaseProvider && (postgres
        ? <PostgreSqlMaintenancePanel client={client} canManageSettings={!busy} onPathError={onPathError} view={section} />
        : <BackupManagementPanel client={client} canManageSettings={!busy} onPathError={onPathError} view={section} />)}
    </Suspense>
  </>;
}
