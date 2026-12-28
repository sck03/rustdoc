import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const repo = path.resolve(import.meta.dirname, "..");
const web = path.join(repo, "apps/export-doc-web");
const require = createRequire(path.join(web, "package.json"));
const output = path.join(repo, ".codex-runtime/office-model-tests");
fs.mkdirSync(output, { recursive: true });
const source = name => JSON.stringify(path.join(web, "src", name).replaceAll("\\", "/"));
const bundle = path.join(output, "model.mjs");
await require("esbuild").build({ stdin: { contents: `
  export * as office from ${source("features/office/officeModel.ts")};
  export * as oa from ${source("features/oa/oaModel.ts")};
  export { formReferenceLabels } from ${source("features/oa/oaFormModel.ts")};
  export * as personnel from ${source("features/office/personnelModel.ts")};
  export * as organization from ${source("features/organization/organizationModel.ts")};
  export { departmentSelfRouting } from ${source("features/oa/workflowSelfApprovalModel.ts")};
  export * as communication from ${source("features/communication/communicationModel.ts")};
  export * as navigation from ${source("app/workspaceNavigation.ts")};
  export { getDefaultWorkspaceRoute } from ${source("app/productEdition.ts")};
  export { isRouteAccessAllowed } from ${source("app/routeAccess.ts")};
  export { createRequestKey } from ${source("ui/createRequestKey.ts")};
  export { ApiError, ApiResponseFormatError } from ${source("api/index.ts")};
  export { acknowledgedCommands } from ${source("features/office/officeCommands.ts")};
  export { oaApi } from ${source("features/oa/oaApi.ts")};
  export { officeRequestApi } from ${source("features/office/officeRequestApi.ts")};
`, loader: "ts", resolveDir: web }, bundle: true, platform: "node", format: "esm", outfile: bundle, logLevel: "silent" });
const { office, oa, personnel, organization, communication, navigation, getDefaultWorkspaceRoute, isRouteAccessAllowed, createRequestKey, formReferenceLabels, departmentSelfRouting } = await import(pathToFileURL(bundle).href);
const { ApiError, ApiResponseFormatError, acknowledgedCommands, oaApi, officeRequestApi } = await import(pathToFileURL(bundle).href);
for (const kind of ["rooms", "supplies"]) {
  const statuses = office.officeRequestStatuses(kind);
  assert(statuses.includes("Suspended") && statuses.includes("Terminated"));
  assert(statuses.every(status => office.officeStatusLabels[status]));
  assert.equal(new Set(statuses).size, statuses.length);
}
// Exercise the real adapters: a lost response must query the same actor's receipt without resending.
for (const failure of [new TypeError("lost response"), new ApiResponseFormatError(200, "JSON", "POST")]) {
for (const kind of ["personnel", "leave", "overtime", "expense", "travel", "purchase", "general", "rooms", "supplies"]) {
  const calls = [], saved = { id: 7, versionNumber: 3 }, body = { commandKey: createRequestKey(), expectedVersion: 2 };
  const client = new Proxy({}, { get: (_target, name) => async (request, init) => {
    calls.push({ name, request, init });
    if (name.endsWith("CommandResult")) return { commandKey: body.commandKey, committedVersion: 3 };
    if (name.startsWith("get")) return saved;
    throw failure;
  } });
  const api = ["rooms", "supplies"].includes(kind) ? officeRequestApi(client, kind) : oaApi(client, kind);
  const init = { signal: new AbortController().signal };
  assert.deepEqual(await (api.submit ? api.submit(7, body, init) : api.action("approve", 7, body, init)), saved);
  assert.equal(calls.length, 3);
  assert.equal(calls[1].request.commandKey, calls[0].request.body.commandKey);
  assert.equal(calls[1].request.id, 7);
  assert(calls.every(call => call.init === init));
  calls.length = 0;
  const input = { expectedVersion: 2, note: "更正材料" };
  assert.deepEqual(await api.remove(7, 42, input, init), saved);
  assert.equal(calls.length, 3);
  assert.equal(calls[0].request.attachmentId, 42);
  assert.ok(calls[0].request.body.commandKey);
  assert.equal(calls[1].request.commandKey, calls[0].request.body.commandKey);
  assert(calls.every(call => call.init === init));
  if (api.deleteDraft) {
    calls.length = 0;
    assert.deepEqual(await api.action("remind", 7, input, init), saved);
    assert.equal(calls.length, 3);
    assert.equal(calls[1].request.commandKey, calls[0].request.body.commandKey);
    calls.length = 0;
    assert.equal(await api.deleteDraft(7, input, init), undefined);
    assert.equal(calls.length, 2, "deleted drafts have no details to refresh");
    assert.equal(calls[1].request.commandKey, calls[0].request.body.commandKey);
    assert(calls.every(call => call.init === init));
  }
}
}
{
  let sends = 0;
  const api = oaApi({ deleteLeaveRequestDraft: async () => { sends++; throw new TypeError("lost"); },
    getLeaveRequestCommandResult: async () => { throw new ApiError(404, "missing", ""); } }, "leave");
  await assert.rejects(api.deleteDraft(7, {expectedVersion:2}), /操作结果待确认/);
  await assert.rejects(api.deleteDraft(7, {expectedVersion:2}, {signal:AbortSignal.abort()}), {name:"AbortError"});
  assert.equal(sends, 1);
}
for (const stage of ["send", "receipt", "refresh"]) {
  const controller = new AbortController(), aborted = new DOMException("cancelled", "AbortError");
  const client = { getLeaveRequestCommandResult: async () => { if (stage === "receipt") { controller.abort(aborted); throw aborted; } },
    getLeaveRequest: async () => { controller.abort(aborted); throw aborted; } };
  await assert.rejects(acknowledgedCommands(client, "LeaveRequest")(7, { commandKey: "key" }, { signal: controller.signal }, async () => {
    if (stage === "send") controller.abort(aborted);
    throw new TypeError("lost response");
  }), error => error === aborted);
}
for (const status of [400, 401, 403, 409, 429]) {
  const cause = new ApiError(status, "rejected", ""), client = {};
  await assert.rejects(acknowledgedCommands(client, "LeaveRequest")(7, { commandKey: "key" }, undefined, async () => { throw cause; }), error => error === cause);
}
for (const committed of [false, true]) {
  const client = { getLeaveRequestCommandResult: async () => { if (!committed) throw new ApiError(404, "missing", ""); }, getLeaveRequest: async () => { throw new TypeError("offline"); } };
  await assert.rejects(acknowledgedCommands(client, "LeaveRequest")(7, { commandKey: "key" }, undefined, async () => { throw new DOMException("timed out", "TimeoutError"); }), committed ? /操作已提交/ : /操作结果待确认/);
}
{
  const cause = new ApiError(503, "文件库不可用", JSON.stringify({ message: "审批材料读取失败，请检查登记的文件库连接。", traceId: "write-trace" }));
  const receiptError = new ApiError(404, "回执不存在", JSON.stringify({ message: "未找到此操作的回执。" }));
  let sends = 0;
  await assert.rejects(acknowledgedCommands({ getLeaveRequestCommandResult: async () => { throw receiptError; } }, "LeaveRequest")(
    7, { commandKey: "ambiguous-write" }, undefined, async () => { sends++; throw cause; }), error => {
      assert(error instanceof AggregateError);
      assert.deepEqual(error.errors, [cause, receiptError]);
      assert.match(error.message, /操作结果待确认.*文件库连接.*未找到此操作的回执/s);
      return true;
    });
  assert.equal(sends, 1, "ambiguous writes must never be resent by receipt recovery");
}
const labels = formReferenceLabels({ fields: [{ key: "people", kind: "Table", columns: [{ key: "person", kind: "Person" }, { key: "department", kind: "Department" }] }] },
  { people: [{ person: "1", department: "1" }, { person: "2", department: "2" }] },
  { people: [{ person: "甲", department: "甲部门" }, { person: "乙", department: "乙部门" }] });
assert.equal(labels.get("Person:2"), "乙", "removing or moving the first table row preserves the second person's label");
assert.equal(labels.get("Department:2"), "乙部门", "person and department IDs cannot collide");
assert.equal(labels.get("Person:3"), undefined, "a changed reference must not inherit an old label");
const grants = scope => ["office.rooms", "office.supplies"].flatMap(resourceKey =>
  ["view", "create", "cancel", "approve", "issue", "return", "restock", "manage"].map(action => ({ resourceKey, action, dataScope: scope })));
const modules = enabledModules => ({ enabledModules, moduleAccess: enabledModules.map(moduleKey => ({ moduleKey, accessLevel: "view" })) });
const user = { id: 1, companyScope: "C1", departmentId: "D1", businessDate: "2026-09-07",
  capabilities: { ...modules(["office.rooms", "office.supplies", "system.about"]), permissions: grants("own"), productEdition: "Full" } };
const row = { id: 7, companyScope: "C1", meetingRoomId: 2, ownerUserId: 2, departmentId: "D2", status: "Pending", requiresKey: true,
  startsAt: "2026-09-07T08:00:00Z", endsAt: "2026-09-07T09:00:00Z" };
assert.deepEqual(office.officeRequestActions(row, user, "rooms"), [], "viewing a record does not allow operations beyond own scope");
const manager = { ...user, capabilities: { ...user.capabilities, permissions: grants("company") } };
assert.deepEqual(office.officeRequestActions({ ...row, canReview: true }, manager, "rooms").map(entry => entry.action), ["approve", "reject", "cancel"]);
assert(!office.officeRequestActions({ ...row, ownerUserId: 1 }, manager, "rooms").some(entry => entry.action === "approve"), "self approval must not be offered");
assert(!office.officeAccess({ ...user, capabilities: { permissions: grants("unknown") } }, "rooms").allows("approve"));
for (const kind of ['rooms', 'supplies']) {
  for (const [action, status] of [['issue', 'Approved'], ['return', kind === 'rooms' ? 'InUse' : 'Issued']]) {
    const assigned = { ...row, status, isReturnable: true, workflowTasks: [{ kind: 'Handling', action, nodeKey: 'active', canExecute: true }] };
    if (kind === 'supplies') delete assigned.meetingRoomId;
    assert(office.officeRequestActions(assigned, manager, kind).some(entry => entry.action === action));
    for (const workflowTasks of [[], [{ ...assigned.workflowTasks[0], canExecute: false }]]) {
      assert(!office.officeRequestActions({ ...assigned, workflowTasks }, manager, kind).some(entry => entry.action === action), 'broad permissions cannot bypass current node assignment');
    }
    assert.equal(office.officeHandlingTask({ ...assigned, workflowTasks: [{ ...assigned.workflowTasks[0], nodeKey: 'completed', canExecute: false }, ...assigned.workflowTasks] }, action).nodeKey, 'active');
  }
}
const oaUser = { ...user, capabilities: { permissions: ["view","edit","approve"].map(action => ({ resourceKey:"office.leave", action, dataScope:action==="view"?"company":"own" })) } };
assert.deepEqual(oa.oaActions({ ...row, kind:"leave" }, oaUser), [], "broad read access must not expose out-of-scope approval actions");
const oaManager = { ...oaUser, capabilities: { permissions: oaUser.capabilities.permissions.map(grant => ({ ...grant, dataScope:"company" })) } };
assert(!oa.oaActions({ ...row, kind:"leave", ownerUserId:user.id }, oaManager).includes("approve"), "team self-approval remains unavailable");
for (const scope of ["own", "department", "company", "all"]) {
  const cross = { ...row, companyScope: "OTHER", ownerUserId: user.id, departmentId: user.departmentId, canReview: true };
  assert.deepEqual(office.officeRequestActions(cross, { ...manager, capabilities: { permissions: grants(scope) } }, "rooms"), []);
  assert(!oa.oaAccess({ ...oaManager, capabilities: { permissions: [{ resourceKey: "office.leave", action: "view", dataScope: scope }] } }, "leave", "view", { ...cross, kind: "leave" }));
}
assert(office.officeAccess({ ...user, capabilities: { permissions: [...grants("own"), ...grants("company")] } }, "rooms").allows("cancel", row), "permission alternatives remain a union");
assert.equal(oa.oaHandlingLabels.expense, "财务接收", "fulfillment records handoff without implying payment");
assert.deepEqual(oa.oaActions({ ...row, kind: "expense", status: "Approved", workflowTasks: [] }, {
  ...user, capabilities: { permissions: [{ resourceKey: "office.expenses", action: "complete", dataScope: "company" }] },
}), [], "handling is exclusively exposed by the workflow fulfillment panel");
assert.equal(office.officeStatus({ ...row, status: "InUse" }, user.businessDate, Date.parse(row.endsAt)), "超时未归还");
assert.equal(office.officeStatus({ ...row, status: "InUse", requiresKey:false }, user.businessDate, Date.parse(row.endsAt)), "超时未结束");
assert(isRouteAccessAllowed({ pathname:"/office/approvals", user, canManageSystem:false, isDesktopRuntime:false }), "resource-only users can reach the shared request hub");
assert.equal(office.officeStatus({ status: "Issued", isReturnable: true, returnDueDate: "2026-09-06", quantity: 2, returnedQuantity: 1 }, user.businessDate), "逾期未归还");
assert.equal(office.officeStatus({ status: "Issued", isReturnable: true, returnDueDate: "2026-09-08", quantity: 2, returnedQuantity: 1 }, user.businessDate), "部分归还");
assert.deepEqual(office.officeDayRange("2026-09-08", "Asia/Shanghai"), { from: "2026-09-07T16:00:00.000Z", to: "2026-09-08T16:00:00.000Z" });
for (const [day, hours] of [["2026-03-08", 23], ["2026-11-01", 25]]) {
  const range = office.officeDayRange(day, "America/New_York");
  assert.equal((Date.parse(range.to) - Date.parse(range.from)) / 3600000, hours, "calendar days must honor daylight saving time");
}
assert.equal(office.officeDayRange("2026-02-30", "Asia/Shanghai"), null);
assert.deepEqual(office.officeDayRange("2026-09-06", "America/Santiago"), { from: "2026-09-06T04:00:00.000Z", to: "2026-09-07T03:00:00.000Z" });
const skipped = office.officeDayRange("2011-12-30", "Pacific/Apia");
assert.equal(skipped.from, skipped.to);
const repeated = office.officeDayRange("2026-11-01", "America/Havana");
assert.equal((Date.parse(repeated.to) - Date.parse(repeated.from)) / 3600000, 25);
assert.equal(office.shiftOfficeBookingEnd("2026-03-08T02:30", "America/New_York"), "");
assert.equal(office.shiftOfficeBookingEnd("2026-09-07T10:30", "Asia/Shanghai"), "2026-09-07T11:30");
assert.equal(getDefaultWorkspaceRoute(user.capabilities), "/office/approvals", "Full employees enter their authorized application workspace");
assert.equal(getDefaultWorkspaceRoute({...user.capabilities,productEdition:"Document"}),"/access-denied","shipping editions retain their fixed home boundary");
const hasApprovalEntry = capabilities => navigation.filterWorkspaceNavGroups(capabilities).some(group => group.items.some(item => item.to === "/office/approvals"));
assert(hasApprovalEntry(user.capabilities));
assert(!navigation.getWorkspaceRouteItems(navigation.filterWorkspaceNavGroups({ ...user.capabilities, moduleAccess: [] })).some(item => item.to === "/office/meeting-rooms"), "module enablement alone does not grant resource navigation access");
assert(hasApprovalEntry({ ...user.capabilities, isDesktopRuntime: true }));
for (const pathname of ["/office/meeting-rooms", "/office/supplies"]) {
  const args = { pathname, user, canManageSystem: false, isDesktopRuntime: false };
  assert(isRouteAccessAllowed(args));
  assert(isRouteAccessAllowed({ ...args, isDesktopRuntime: true }), "Full SQLite uses the same authorized routes");
  assert(!isRouteAccessAllowed({ ...args, user: { ...user, capabilities: { ...user.capabilities, productEdition: "Document" } }, isDesktopRuntime: true }), "shipping editions cannot open OA");
  assert(!isRouteAccessAllowed({ ...args, user: { ...user, capabilities: { ...user.capabilities, enabledModules: [] } } }));
}
const descriptor = Object.getOwnPropertyDescriptor(globalThis, "crypto");
const personnelUser = { ...user, capabilities: { ...user.capabilities, ...modules(["office.people"]), permissions: [{resourceKey:"office.people",action:"view",dataScope:"company"}] } };
assert.equal(getDefaultWorkspaceRoute(personnelUser.capabilities), "/office/directory");
assert(isRouteAccessAllowed({ pathname:"/office/directory",user:personnelUser,canManageSystem:false,isDesktopRuntime:false }));
assert(!isRouteAccessAllowed({ pathname:"/office/people",user:personnelUser,canManageSystem:false,isDesktopRuntime:false }));
assert(!isRouteAccessAllowed({ pathname:"/office/people",user:personnelUser,canManageSystem:true,isDesktopRuntime:true }));
assert(!personnel.canViewPersonnelDetails(personnelUser));
assert(personnel.canViewPersonnelDetails({ ...personnelUser, capabilities:{permissions:[{resourceKey:"office.people",action:"view-details",dataScope:"department"}]} }));
assert.deepEqual(personnel.personnelWorkflows({ canTransition:false,employee:{status:"Active"} }), []);
assert.deepEqual(personnel.personnelWorkflows({ canTransition:true,employee:{status:"Departed"} }), ["Rehire"]);
assert.deepEqual(personnel.personnelReminders({ employee:{status:"Probation"},profile:{identityLongTerm:false,identityValidUntil:null},probationEndsOn:"2026-09-07",contractEndsOn:"2026-10-08" },"2026-09-07"), ["试用期即将到期：2026-09-07"]);
assert.deepEqual(personnel.personnelReminders({employee:{status:"Active"},profile:{identityLongTerm:false,identityValidUntil:"2026-09-08"}},"2026-09-07"),["身份证即将到期：2026-09-08"]);
const identityForm = new FormData();
identityForm.set("identityNumber","11010519491231002x");identityForm.set("identityLongTerm","on");identityForm.set("identityValidUntil","2030-01-01");
assert.equal(personnel.readPersonnelProfile(identityForm).identityNumber,"11010519491231002X");
assert.equal(personnel.readPersonnelProfile(identityForm).identityValidUntil,null);
const departments=[{code:"ROOT",name:"总部",isActive:true,managerName:""},{code:"SALES",name:"销售部",parentCode:"ROOT",isActive:true,managerName:"张宁"},
  {code:"TEAM",name:"一组",parentCode:"SALES",isActive:true,managerName:""}];
assert.equal(organization.departmentOptions(departments).find(item=>item.code==="TEAM").label,"总部 / 销售部 / 一组");
assert.deepEqual(organization.parentDepartmentOptions(departments,"SALES").map(item=>item.code),["ROOT"]);
assert.deepEqual(organization.filterDepartmentTree(departments,"一组").map(item=>item.code),["ROOT","SALES","TEAM"]);
assert.deepEqual(organization.filterDepartmentTree(departments,"张宁").map(item=>item.code),["ROOT","SALES"]);
assert.deepEqual(organization.buildDepartmentTreeRows(departments,"",1,{}).map(item=>item.code),["ROOT","SALES"]);
assert.deepEqual(organization.buildDepartmentTreeRows(departments,"",0,{}).map(item=>item.code),["ROOT"]);
assert.deepEqual(organization.buildDepartmentTreeRows(departments,"",Infinity,{}).map(item=>item.code),["ROOT","SALES","TEAM"]);
assert.deepEqual(organization.buildDepartmentTreeRows(departments,"",Infinity,{ROOT:false}).map(item=>item.code),["ROOT"]);
assert.deepEqual(organization.buildDepartmentTreeRows(departments,"一组",0,{ROOT:false}).map(item=>item.code),["ROOT","SALES","TEAM"]);
const siblingDepartments=[...departments,{code:"ADMIN",name:"行政部",parentCode:"ROOT",isActive:true,managerName:"",sortOrder:0}];
assert.deepEqual(organization.moveDepartment(siblingDepartments,siblingDepartments[3],1).map(item=>item.code),["SALES","ADMIN"]);
assert.equal(organization.moveDepartment(siblingDepartments,siblingDepartments[3],-1),null);
const filteredSibling=organization.buildDepartmentTreeRows(siblingDepartments,"张宁",1,{}).find(item=>item.code==="SALES");
assert.equal(filteredSibling.siblingIndex,1);assert.equal(filteredSibling.siblingCount,2,"filtered rows still move within the complete sibling set");
const selfStage={source:"DepartmentManager",selfApproval:"Skip",repeatedApprover:"Allow"};
assert.equal(departmentSelfRouting(selfStage).skips,true);
assert.equal(departmentSelfRouting({...selfStage,repeatedApprover:"Reject"}).skips,false);
assert.equal(departmentSelfRouting({...selfStage,revisionPolicy:{protectedUserIds:[7]}}).skips,false);
assert.equal(departmentSelfRouting({...selfStage,selfApproval:"Reject"}).skips,false);
assert.equal(departmentSelfRouting({...selfStage,source:"CompanyExecutive"}),null);
const deepDepartments=Array.from({length:32},(_,index)=>({code:`D${index}`,name:`部门${index}`,parentCode:index?`D${index-1}`:null,isActive:true,managerName:""}));
const deepMatch=organization.buildDepartmentTreeRows(deepDepartments,"部门31",1,{});
assert.equal(deepMatch.length,32);assert.equal(deepMatch.at(-1).depth,31);assert.equal(deepMatch.at(-1).ancestors.length,31);
assert.throws(()=>organization.departmentOptions([{code:"A",name:"A",parentCode:"B"},{code:"B",name:"B",parentCode:"A"}]),/循环/);
assert.deepEqual(office.officeRequestFocus(new URLSearchParams("requestId=15&applicantUserId=7&employeeId=5")), {requestId:15,applicantUserId:7,employeeId:5});
assert.deepEqual(office.officeRequestFocus(new URLSearchParams("requestId=-1&applicantUserId=2147483648&employeeId=0")), {requestId:undefined,applicantUserId:undefined,employeeId:undefined});
const fullDesktopUser = { ...manager, capabilities: { ...manager.capabilities, productEdition:"Full",
  canManageSettings:true, canManageUsers:true, ...modules(["office.rooms","office.supplies","office.people","system.about"]),
  permissions:[...grants("all"), ...["view","view-details"].map(action=>({resourceKey:"office.people",action,dataScope:"all"}))] } };
assert.equal(getDefaultWorkspaceRoute(fullDesktopUser.capabilities), "/office/approvals");
assert.deepEqual(navigation.filterWorkspaceNavGroups({ ...fullDesktopUser.capabilities, isDesktopRuntime:true }).filter(group=>['office','personnel'].includes(group.key)).flatMap(group=>group.items.map(item=>item.to)).sort(), ["/office/approvals","/office/directory","/office/meeting-rooms","/office/people","/office/supplies","/system/organization"]);
assert(!navigation.filterWorkspaceNavGroups({ ...fullDesktopUser.capabilities, isDesktopRuntime:true,
  permissions:fullDesktopUser.capabilities.permissions.filter(grant=>grant.resourceKey==="office.people")
}).some(group=>group.items.some(item=>item.to==="/office/approvals")), "personnel access alone does not grant approval navigation");
// Full SQLite is the explicit local test edition; formal desktop editions remain separate.
const fullTeamUser = { ...fullDesktopUser, capabilities: { ...fullDesktopUser.capabilities, productEdition: "Full", canUseDocumentWorkspace: true, canUseSalesWorkspace: true } };
for (const pathname of ["/office/people", "/office/meeting-rooms", "/office/supplies"]) {
  assert(isRouteAccessAllowed({ pathname, user: fullTeamUser, canManageSystem: true, isDesktopRuntime: false }), "Full team edition permits direct administration routes");
  assert(!isRouteAccessAllowed({ pathname, user: { ...fullTeamUser, capabilities: { ...fullTeamUser.capabilities, enabledModules: [], permissions: [] } }, canManageSystem: true, isDesktopRuntime: false }), "edition availability never overrides missing grants");
}
for (const pathname of ["/office/people", "/office/meeting-rooms", "/office/supplies", "/system/access-control", "/system/organization"]) {
  assert(isRouteAccessAllowed({ pathname, user:fullDesktopUser, canManageSystem:true, isDesktopRuntime:true }));
}
assert(!isRouteAccessAllowed({pathname:"/system/organization",user:personnelUser,canManageSystem:false,isDesktopRuntime:false}));
assert(navigation.searchWorkspaceNavGroups("部门",navigation.filterWorkspaceNavGroups(fullDesktopUser.capabilities)).some(group=>group.items.some(item=>item.to==="/system/organization")));
assert(!isRouteAccessAllowed({pathname:"/invoices",user:fullDesktopUser,canManageSystem:true,isDesktopRuntime:true}));
assert.equal(office.officeRequestActions({...row,status:"Approved"},fullDesktopUser,"rooms").find(item=>item.action==='cancel').label,"取消申请");
const supplyRow = {companyScope:"C1",id:8,officeSupplyId:2,ownerUserId:2,status:"Approved",serviceId:"daily",canHandle:false,isReturnable:false};
assert(!office.officeRequestActions(supplyRow,manager,"supplies").some(entry=>entry.action==="issue"),"company permission cannot bypass an explicit custodian");
const handlingTasks = action => [{ kind: "Handling", action, nodeKey: action, canExecute: true }];
assert(office.officeRequestActions({...supplyRow,canHandle:true,workflowTasks:handlingTasks("issue")},user,"supplies").some(entry=>entry.action==="issue"),"a designated custodian can issue outside ordinary own scope");
assert(!office.officeRequestActions({...supplyRow,status:"Issued",canHandle:true},manager,"supplies").some(entry=>entry.action==="return"),"consumable issue is terminal and offers no return action");
const assignedRoom = { ...row, status: "Approved", serviceId: "meeting", canHandle: true, workflowTasks:handlingTasks("issue") };
assert.equal(communication.notificationLink({ requestKind: "bookings", requestId: 7 }), "/office/meeting-rooms?view=requests&requestId=7");
assert(office.officeRequestActions(assignedRoom, user, "rooms").some(entry => entry.action === "issue"));
assert(!office.officeRequestActions({ ...assignedRoom, canHandle: false, workflowTasks: [] }, manager, "rooms").some(entry => entry.action === "issue"));
assert(office.officeRequestActions({ ...assignedRoom, status: "InUse", workflowTasks:handlingTasks("return") }, user, "rooms").some(entry => entry.action === "return"));
const issueOnly = { ...user, capabilities: { ...user.capabilities, permissions: grants("own").filter(grant => grant.action !== "return") } };
assert(!office.officeRequestActions({ ...assignedRoom, status: "InUse", workflowTasks:handlingTasks("return") }, issueOnly, "rooms").some(entry => entry.action === "return"), "being assigned does not grant unconfigured actions");
const crypto = globalThis.crypto;
try {
  Object.defineProperty(globalThis, "crypto", { configurable: true, value: { getRandomValues: crypto.getRandomValues.bind(crypto) } });
  const keys = Array.from({ length: 32 }, createRequestKey);
  assert.equal(new Set(keys).size, keys.length);
  assert(keys.every(key => /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(key)));
} finally { Object.defineProperty(globalThis, "crypto", descriptor); }
process.stdout.write("Office models, permissions, business time and intranet request keys passed.\n");

// Minute-resolution inputs must retain untouched instants, including nanoseconds and offset.
const originalBooking = { versionNumber: 8, startsAt: "2026-11-30T09:00:37.123456789+08:00", endsAt: "2026-11-30T10:00:37.987654321+08:00" };
const bookingForm = new FormData();
for (const [key,value] of Object.entries({ title:"只改会议主题", attendeeCount:"5", startsAt:"2026-11-30T09:00", endsAt:"2026-11-30T10:00" })) bookingForm.set(key,value);
const bookingUpdate = office.readMeetingBookingUpdate(bookingForm,originalBooking,"Asia/Shanghai");
assert.equal(bookingUpdate.startsAt,originalBooking.startsAt);
assert.equal(bookingUpdate.endsAt,originalBooking.endsAt);
assert.equal(bookingUpdate.expectedVersion,8);
bookingForm.set("startsAt","2026-03-08T02:30");
assert.throws(()=>office.readMeetingBookingUpdate(bookingForm,originalBooking,"America/New_York"));
