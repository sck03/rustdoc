import { useState } from "react";
import type { ApiUserDto, ExportDocManagerApiClient, GetOaRequestProjectsRequest } from "../../api/index.ts";
import { PagedReferencePicker } from "./PagedReferencePicker.tsx";

export function WorkflowProjectPicker({ client, user, kind, employeeId, appointmentId, departmentId, value, onChange }: {
  client: ExportDocManagerApiClient; user: ApiUserDto; kind: GetOaRequestProjectsRequest["kind"];
  employeeId?: number; appointmentId?: string; departmentId?: string; value?: string | null;
  onChange: (id: string | null) => void;
}) {
  const [opened, setOpened] = useState(Boolean(value));
  const applicant = employeeId ?? user.employee?.id;
  const scope = [user.id, user.companyScope, user.contextId, kind, applicant, appointmentId, departmentId];
  return <details className="office-field-wide" open={opened} onToggle={event => setOpened(event.currentTarget.open)}>
    <summary>项目审批范围（可选）</summary>
    {!applicant ? <p>请先选择申请人员及任职。</p> : opened && <PagedReferencePicker key={JSON.stringify(scope)} queryKey={["office", "request-projects", ...scope]} label="申请项目" value={value} onChange={onChange} emptyLabel="不涉及项目"
      load={(pageNumber, pageSize, signal) => client.getOaRequestProjects({ kind, employeeId: applicant, appointmentId, departmentId, pageNumber, pageSize }, { signal })} />}
  </details>;
}
