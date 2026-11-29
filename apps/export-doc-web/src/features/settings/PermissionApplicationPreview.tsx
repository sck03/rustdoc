import { useState } from "react";
import type { ApiPermissionResourceDefinitionDto, PermissionSchemeApplication, PermissionSchemeTarget } from "../../api/index.ts";
import { Pagination } from "../../ui/primitives/Pagination.tsx";
import { scopeLabels } from "./permissionSchemeModel.ts";

export function PermissionApplicationPreview({ result, targets, resources }: {
  result: PermissionSchemeApplication; targets: PermissionSchemeTarget[]; resources: ApiPermissionResourceDefinitionDto[];
}) {
  const [page, setPage] = useState(1);
  const pageSize = 20;
  const labels = new Map(targets.map(target => [target.kind + ':' + target.id, target.label]));
  const catalog = new Map(resources.map(resource => [resource.key, resource]));
  function describe(value: string) {
    const [resourceKey, actionKey, scope] = value.split(":");
    const resource = catalog.get(resourceKey);
    const action = resource?.actions.find(action => action.key === actionKey);
    return [resource?.name ?? resourceKey, action?.name ?? actionKey, scopeLabels[scope] ?? scope].filter(Boolean).join(" · ");
  }
  return <section aria-label="权限变更预览">
    <p role="status">已核验 {result.targets.length} 个身份；预览未改变权限。</p>
    {result.targets.slice((page - 1) * pageSize, page * pageSize).map(target => <details key={target.kind + ':' + target.id} open>
      <summary>{labels.get(target.kind + ':' + target.id) ?? target.id}：{target.fromVersion ? '版本 ' + target.fromVersion : '独立配置'} → 版本 {target.toVersion}</summary>
      {!target.addedActions.length && !target.removedActions.length ? <p>动作与数据范围无变化。</p> : <>
        {target.addedActions.length > 0 && <div><strong>新增授权</strong><ul>{target.addedActions.map(action => <li key={action}>{describe(action)}</li>)}</ul></div>}
        {target.removedActions.length > 0 && <div><strong>移除授权</strong><ul>{target.removedActions.map(action => <li key={action}>{describe(action)}</li>)}</ul></div>}
      </>}
    </details>)}
    {result.targets.length > pageSize && <Pagination pageNumber={page} pageSize={pageSize} totalCount={result.targets.length} isBusy={false} onPageChange={setPage} />}
  </section>;
}
