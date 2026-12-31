import type { UnitAccessSave } from "../../api/index.ts";

const emptyManagement = () => ({ organization: false, appointments: false, workflows: false, roles: false, analytics: false });

export function normalizeUnitAccess(draft: UnitAccessSave): UnitAccessSave {
  const administration = draft.mode === "Administration";
  const inherited = !administration && draft.permissionGrants === null;
  return {
    ...draft,
    appointmentId: draft.mode === "Business" ? draft.appointmentId : "",
    management: administration ? draft.management : emptyManagement(),
    includeDescendants: administration && draft.includeDescendants,
    permissionTemplateId: inherited ? draft.permissionTemplateId : null,
    permissionSchemeVersion: inherited ? draft.permissionSchemeVersion : null,
    oaAssignedOnly: draft.mode === "Collaboration" || draft.oaAssignedOnly,
  };
}

export function changeUnitAccessMode(draft: UnitAccessSave, mode: UnitAccessSave["mode"]): UnitAccessSave {
  return normalizeUnitAccess({
    ...draft, mode, appointmentId: "", management: emptyManagement(), includeDescendants: false,
    permissionGrants: [], permissionTemplateId: null, permissionSchemeVersion: null, disabledModules: [],
    oaAssignedOnly: mode === "Collaboration",
  });
}
