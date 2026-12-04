import { useRef } from "react";
import type { ExportDocManagerApiClient, OrganizationManagerRecord } from "../../api/index.ts";
import { Button } from "../../ui/Button.tsx";
import { Field, FilterBar } from "../../ui/primitives/Field.tsx";
import { OfficeDialog, OfficePager, OfficeQueryState } from "../office/OfficeUi.tsx";
import { useOrganizationManagers } from "./useOrganizationDirectory.ts";
import "../../styles/routes/employee-appointment-picker.css";

export function EmployeeAppointmentPicker({ title, client, companyCode, onSelect, onClose, personnel = false }: {
  title: string; client: ExportDocManagerApiClient; companyCode: string; onSelect: (person: OrganizationManagerRecord & { appointmentId: string; jobTitle: string }) => void; onClose: () => void; personnel?: boolean;
}) {
  const model = useOrganizationManagers(client, companyCode, personnel);
  const searchRef = useRef<HTMLInputElement>(null);
  return <OfficeDialog title={title} onClose={onClose} initialFocusRef={searchRef}>
    <FilterBar label="人员查询" onSubmit={(event) => { event.preventDefault(); event.stopPropagation(); model.search(); }}>
      <Field label="姓名或工号" className="employee-appointment-search-field"><input ref={searchRef} maxLength={100} value={model.keyword} onChange={(event) => model.setKeyword(event.target.value)} /></Field>
      <Button type="submit">搜索</Button>
    </FilterBar>
    <OfficeQueryState query={model.query} emptyTitle="没有符合条件的在职人员" />
    {!model.query.isError && Boolean(model.query.data?.items.length) && <ul className="organization-managers">{model.query.data?.items.map((person) => <li key={person.id}>
      {(person.appointments ?? []).map(appointment => <button key={appointment.id} type="button" className="command-button secondary" onClick={() => onSelect({ ...person, appointmentId: appointment.id, departmentName: appointment.departmentName, jobTitle: appointment.jobTitle })}><strong>{person.fullName}</strong><span>{person.employeeNumber} · {appointment.departmentName} · {appointment.jobTitle}</span></button>)}
    </li>)}</ul>}
    <OfficePager page={model.query.data} paging={model.paging} busy={model.query.isFetching} />
  </OfficeDialog>;
}
