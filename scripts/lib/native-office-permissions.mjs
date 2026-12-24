import assert from 'node:assert/strict';
import path from 'node:path';
import { captureScreenshot } from './web-runtime-browser-session.mjs';
import { verifyDesktopPayment } from './native-payment-workflow.mjs';
import { linkBusinessPerson } from './approval-fixtures.mjs';

export async function verifyDesktopOfficePermissions({ run, wait, signIn, request, token, cdp, output, edition }) {
  const identity = { username: 'desktop-employee', fullName: '普通员工桌面验收', role: 'OfficeEmployee',
    permissionTemplateId: null, companyScope: 'DEFAULT', departmentId: 'GENERAL', isActive: true,
    resetPassword: 'Desktop-Employee-2026',
    permissionGrants: ['office.rooms', 'office.supplies'].map(resourceKey => ({ resourceKey, action: 'view', dataScope: 'own' })) };
  const account = await request('createUserAccount', token, identity);
  assert.equal(account.status, 200);
  const person = await linkBusinessPerson(async (id, body, parameters, accessToken) => {
    const result = await request(id, accessToken, body, parameters);
    assert.equal(result.status, 200, JSON.stringify(result.body));
    return result.body;
  }, token, account.body.user);
  const signInEmployee = async () => {
    await wait("!!document.querySelector('input[autocomplete=username]')", 'employee login missing', 30000);
    await signIn(identity.username, identity.resetPassword);
  };
  await run("document.querySelector('button.account-menu-trigger[aria-haspopup=menu]').click(); true");
  await wait("[...document.querySelectorAll('[role=menuitem]')].some(item=>item.textContent.trim()==='退出登录')", 'sign out missing', 10000);
  await run("[...document.querySelectorAll('[role=menuitem]')].find(item=>item.textContent.trim()==='退出登录').click(); true");
  await signInEmployee();
  await wait("location.hash==='#/office/approvals'", 'employee approval workspace missing');
  const text = await run('document.body.innerText');
  assert(text.includes('行政与人事') && text.includes('申请与审批'));
  const navigation = await run("document.querySelector('#workspace-primary-navigation').textContent");
  assert(navigation.includes('行政与人事') && !navigation.includes('付款报销打印') && !navigation.includes('报表模板管理'));
  assert(!text.includes('单证概览') && !text.includes('账号与权限') && !text.includes('人员档案'));
  await captureScreenshot(cdp, path.join(output, `${edition}-employee.png`));
  await run("location.hash='#/office/approvals?view=requests'; true");
  await wait("document.body.innerText.includes('我的申请记录')", 'employee requests missing');
  const requestLinks = await run("[...document.querySelectorAll('.oa-application-catalog a')].map(link=>link.getAttribute('href'))");
  assert.deepEqual(requestLinks.sort(), ['#/office/meeting-rooms?view=requests&mineOnly=true&status=', '#/office/supplies?view=requests&mineOnly=true&status='].sort(), 'Resource-only employees can reach their own meeting and supply requests');
  await captureScreenshot(cdp, path.join(output, `${edition}-resource-requests.png`));
  const permissionGrants = [['document.payments', ['view', 'operate']], ['document.payment-output', ['preview', 'print', 'export-pdf']],
    ['document.report-templates', ['view', 'design', 'clone']], ['document.report-resources', ['upload']]]
    .flatMap(([resourceKey, actions]) => actions.map(action => ({ resourceKey, action, dataScope: 'own' })));
  const updated = await request('updateUserAccount', token,
    { ...identity, resetPassword: '', expectedVersion: person.account.versionNumber, permissionGrants }, { id: account.body.user.id });
  assert.equal(updated.status, 200);
  // A permission change revokes the old session; reload and authenticate afresh.
  await cdp.send('Page.reload');
  await signInEmployee();
  await run("location.hash='#/reports/templates/manage'; true");
  const source = await wait("document.querySelector('.template-select-field select')?.value", 'payment template catalog missing', 30000);
  assert(!await run("!!document.querySelector('option[value=ExportDocument]')"), 'Payment designer excludes export documents');
  const staff = await request('Login', '', { username: identity.username, password: identity.resetPassword });
  assert.equal(staff.status, 200);
  await verifyDesktopPayment({ run, request, staff: staff.body, cdp, output });
  const cloned = await request('CloneUserReportTemplate', staff.body.accessToken,
    { reportType: 'PaymentVoucher', name: '桌面私人付款模板', sourceTemplatePath: source });
  assert.equal(cloned.status, 201); assert.equal(cloned.body.shareScope, 'Private');
  await run(`location.hash='#/reports/templates?reportType=PaymentVoucher&userTemplateId=${cloned.body.id}'; true`);
  await wait("!!document.querySelector('[data-v3-element-id]')", 'payment designer did not render', 30000);
  await captureScreenshot(cdp, path.join(output, `${edition}-employee-designer.png`));
}
