//! Safe workflow diagnostics shared by every API projection; never includes private actor data.
use serde_json::{Value, json};

pub fn project(code: &str, node_key: &str, required_action: &str) -> Value {
    if code.is_empty() {
        return Value::Null;
    }
    let (message, action) = match code {
        "IdentityAccountInactive" => (
            "节点所需账号已停用。",
            "请管理员核对停用原因；恢复合法授权后重试，或移交给有效账号。",
        ),
        "IdentityPersonUnavailable" => (
            "节点所需账号没有关联在职人员。",
            "请管理员核对人员账号关联及在职状态，处理后重试或移交节点。",
        ),
        "IdentityUnitUnavailable" => (
            "节点所需单位身份已撤销、到期或不再有效。",
            "请管理员核对单位启用状态和身份授权有效期，恢复后重试或移交节点。",
        ),
        "IdentityAppointmentUnavailable" => (
            "节点所需业务任职已结束或不属于该单位。",
            "请在人事管理中核对任职部门与有效期，并为节点选择有效任职身份。",
        ),
        "AssignmentIdentityUnavailable" | "DocumentIdentityUnavailable" => (
            "节点所需的账号或单位任职身份已不可用。",
            "请管理员核对账号启用状态、在职人员关联及该单位任职有效期；修复后移交或重试节点。",
        ),
        "AssignmentPersonUnavailable" => (
            "节点绑定的签署人员与当前账号身份不一致或已不在职。",
            "请管理员核对人员与账号关联并移交本节点，不要借用其他人员账号。",
        ),
        "AssignmentOriginUnavailable" => (
            "节点指定的任职、职责或项目来源已失效。",
            "请管理员核对本节点的选人来源及有效期，并移交给具备相应职责的人员。",
        ),
        "AssignmentViewDenied" => (
            "节点责任身份缺少查看该类申请的权限。",
            "请管理员为该单位身份授予查看权限，并核对数据范围后重试节点。",
        ),
        "AssignmentActionDenied" => (
            "节点责任身份缺少本节点要求的动作权限。",
            "请管理员核对审批或办理动作授权；配置职责本身不会授予账号权限。",
        ),
        "AssignmentScopeDenied" => (
            "申请超出了节点责任身份的授权数据范围。",
            "请管理员核对单位、部门及项目限制，并移交给可访问本申请的责任身份。",
        ),
        "AssignmentIndependenceRequired" => (
            "节点责任人员不满足独立审批要求。",
            "请将本节点移交给与申请人、代填人不同且具备审批资格的人员。",
        ),
        "AssignmentUnavailable" => (
            "节点没有足够的有效责任身份。",
            "请管理员核对节点选人、人员任职、职责及动作授权后移交或重试。",
        ),
        "StockInsufficient" => (
            "批准已保留，现有可用库存不足以预留。",
            "请补充库存后由办理人重新执行发放，系统将再次核对数量。",
        ),
        "ApprovalDocumentFailed" => (
            "审批单生成未完成。",
            "请在文件任务中核对生成任务的错误与回执，处理模板或存储问题后重试技术节点。",
        ),
        "EscalationTargetUnavailable" => (
            "超时升级的接任身份不可用或不符合独立审批要求。",
            "请管理员核对升级选人配置及身份资格，移交当前节点。",
        ),
        "EscalationExhausted" => (
            "节点持续超时，已进入异常处理。",
            "请管理员核对未办理原因并移交或重试节点。",
        ),
        "SubflowWaitingForChild" => (
            "子流程仍有未完成节点。",
            "请展开子流程，完成或处理其未完成节点。",
        ),
        "SubflowRejected" | "SubflowCancelled" | "SubflowBlocked" => (
            "子流程已驳回、关闭或受阻。",
            "请核对下级节点的决定与阻碍，按流程规则重试、终止或登记补偿。",
        ),
        _ => (
            "节点存在尚未分类的阻碍。",
            "请管理员按本节点编号和错误码核对任务记录；不要重复提交申请。",
        ),
    };
    json!({"code":code,"message":message,"action":action,"nodeKey":node_key,"requiredAction":required_action})
}
