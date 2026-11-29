import type { OaWorkflowBlocker } from "../../api/index.ts";

const actionLabels: Record<string, string> = { view: "查看", approve: "审批", issue: "发放／交接", return: "归还", complete: "办理核验" };

export function WorkflowBlockerNotice({ blocker, code }: { blocker?: OaWorkflowBlocker; code?: string }) {
  if (!code) return null;
  return <div role="status">
    <p>{blocker?.message ?? "节点受阻，请管理员核对任务记录。"}</p>
    {blocker?.action && <p>{blocker.action}</p>}
    <small>{blocker?.requiredAction && `所需动作：${actionLabels[blocker.requiredAction] ?? blocker.requiredAction} · `}错误码：{code}</small>
  </div>;
}
