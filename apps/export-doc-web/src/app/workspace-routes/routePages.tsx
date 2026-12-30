import { RecordWorkspace } from "../../ui/layout/Workspaces.tsx";
import { PageState } from "../../ui/PageState.tsx";

export function RouteLoadingPanel() {
  return (
    <RecordWorkspace>
      <PageState tone="loading" title="正在加载页面" description="正在准备当前业务模块，请稍候。" />
    </RecordWorkspace>
  );
}

export function NoModuleAccessPage() {
  return (
    <RecordWorkspace>
      <PageState tone="permission" title="当前账号没有此页面权限" description="请从导航选择已授权的功能，或联系管理员分配本版本首页权限。" />
    </RecordWorkspace>
  );
}
