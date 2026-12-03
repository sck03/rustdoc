import type { ExportDocManagerApiClient, OrganizationManagerRecord } from "../../api/index.ts";
import { OfficeDialog, OfficePager, OfficeQueryState } from "../office/OfficeUi.tsx";
import { useOrganizationManagers } from "./useOrganizationDirectory.ts";

export function EmployeeAppointmentPicker({ title, client, companyCode, onSelect, onClose, personnel = false }: {
  title: string; client: ExportDocManagerApiClient; companyCode: string; onSelect: (person: OrganizationManagerRecord & { appointmentId: string; jobTitle: string }) => void; onClose: () => void; personnel?: boolean;
}) {
  const model = useOrganizationManagers(client, companyCode, personnel);
  return <OfficeDialog title={title} onClose={onClose}>
    <form className="office-search" onSubmit={(event) => { event.preventDefault(); event.stopPropagation(); model.search(); }}>
      <label>姓名或工号 <input maxLength={100} value={model.keyword} onChange={(event) => model.setKeyword(event.target.value)} autoFocus /></label>
      <button type="submit" className="command-button secondary">搜索</button>
    </form>
    <OfficeQueryState query={model.query} emptyTitle="没有符合条件的在职人员" />
    {!model.query.isError && <ul className="organization-managers">{model.query.data?.items.map((person) => <li key={person.id}>
      {(person.appointments ?? []).map(appointment => <button key={appointment.id} type="button" className="command-button secondary" onClick={() => onSelect({ ...person, appointmentId: appointment.id, departmentName: appointment.departmentName, jobTitle: appointment.jobTitle })}><strong>{person.fullName}</strong><span>{person.employeeNumber} · {appointment.departmentName} · {appointment.jobTitle}</span></button>)}
    </li>)}</ul>}
    <OfficePager page={model.query.data} paging={model.paging} busy={model.query.isFetching} />
  </OfficeDialog>;
}
