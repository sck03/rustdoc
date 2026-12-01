import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { withOfficeUi } from "./lib/native-office-ui.mjs";
import { approvalStage, configureWorkflowHandling, linkBusinessPerson, publishDefinitions } from "./lib/approval-fixtures.mjs";

await withOfficeUi("workflow-schedule-http-ui", async ({ url, invoke, openPage, operations }) => {
  const token = (await invoke("Login", { username: "oa-review", password: "Review-2026-Test" })).accessToken;
  const reviewer = (await invoke("createUserAccount", {
    username: "schedule-reviewer", fullName: "发布调度审批员", role: "OfficeEmployee",
    companyScope: "DEFAULT", departmentId: "GENERAL", isActive: true, resetPassword: "Schedule-UI-2026",
    permissionGrants: ["view", "approve"].map(action => ({ resourceKey: "office.general", action, dataScope: "company" })),
  }, {}, token)).user;
  await linkBusinessPerson(invoke, token, reviewer);
  const applicant = await invoke("CreatePersonnel", {
    requestKey: randomUUID(), employeeNumber: randomUUID(), departmentId: "GENERAL", jobTitle: "调度样例申请人",
    employmentType: "FullTime", hireDate: "2026-01-01", profile: { fullName: "发布调度样例" },
  }, {}, token);
  const policy = await invoke("GetOaApprovalSettings", undefined, {}, token);
  policy.rules.find(rule => rule.key === "general").stages = [approvalStage("review", [reviewer.id])];
  await configureWorkflowHandling(invoke, token, policy, ["general"]);
  const sample = { employeeId: applicant.employee.id, appointmentId: applicant.organization.primaryAssignmentId,
    amount: "0", currency: "CNY", duration: "1", category: "Other", serviceId: "fixture-Other" };
  const saved = await publishDefinitions(invoke, token, policy, ["general"], { general: [sample] });
  const scheduled = await invoke("ScheduleOaDefinition", { expectedVersion: saved.versionNumber,
    expectedRevision: saved.revisions["rule:general"], definitionKey: "general", commandKey: randomUUID(),
    activateAt: new Date(Date.now() + 3600000).toISOString(), samples: [sample] }, {}, token);
  assert(!("activations" in scheduled), "settings no longer embeds a truncated activation list");
  const route = operations.get("ListOaActivations").route;
  assert.equal((await fetch(url + route)).status, 401);
  const reader = (await invoke("Login", { username: "schedule-reviewer", password: "Schedule-UI-2026" })).accessToken;
  assert.equal((await fetch(url + route, { headers: { authorization: `Bearer ${reader}` } })).status, 403);
  const page = await openPage("oa-review", "Review-2026-Test");
  const loaded = page.waitForResponse(response => new URL(response.url()).pathname === route);
  await page.goto(`${url}/#/office/approval-settings?view=runtime`);
  const response = await loaded;
  assert(response.ok(), await response.text());
  const result = await response.json();
  assert.equal(result.totalCount, 1);
  assert.equal(result.items[0].failure, null);
  assert.equal(new URL(response.url()).searchParams.get("pageSize"), "20");
  const section = page.getByRole("region", { name: "定时发布", exact: true });
  const cancelled = page.waitForResponse(response => response.url().includes("/activations/") && response.request().method() !== "GET");
  await section.getByRole("button", { name: "取消定时启用", exact: true }).click();
  assert((await cancelled).ok());
  await section.getByText("暂无待启用或失败调度。", { exact: true }).waitFor();
  assert.equal((await invoke("ListOaActivations", undefined, { pageNumber: 1, pageSize: 20 }, token)).totalCount, 0);
  console.log("Workflow schedule HTTP/React: authentication, management permission, generated paging and cancellation passed.");
});
