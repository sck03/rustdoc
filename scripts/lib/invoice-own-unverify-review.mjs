import assert from 'node:assert/strict';
import path from 'node:path';

export async function verifyOwnInvoiceUnverify({ invoke, openPage, url, output, adminToken, draft }) {
  const identity = { username: 'invoice-owner', fullName: '单证员反审核验收', role: 'User',
    companyScope: 'DEFAULT', departmentId: 'GENERAL', isActive: true, resetPassword: 'Invoice-Owner-2026' };
  const owner = (await invoke('createUserAccount', identity, {}, adminToken)).user;
  const token = (await invoke('Login', { username: identity.username, password: identity.resetPassword })).accessToken;
  const page = await openPage(identity.username, identity.resetPassword);
  const create = async suffix => (await invoke('CreateInvoice', { ...draft, invoiceNo: `OWN-${suffix}` }, {}, token)).invoice;
  const transition = async (invoice, targetStatus, accessToken = token) => (await invoke('TransitionInvoiceStatus',
    { rowVersion: invoice.rowVersion, targetStatus, note: `验收：${targetStatus}` }, { id: invoice.id }, accessToken)).invoice;
  const open = async invoice => {
    await page.goto(`${url}/#/invoices/${invoice.id}?section=basic`);
    await page.getByLabel('发票号', { exact: true }).and(page.locator(`input[value="${invoice.invoiceNo}"]`)).waitFor();
  };
  const unverify = async (statusLabel, expectedStatus = 200) => {
    await page.getByRole('button', { name: '反审核', exact: true }).click();
    await page.getByText(`当前状态“${statusLabel}”将退回草稿并允许继续编辑。`, { exact: true }).waitFor();
    const response = page.waitForResponse(value => value.url().endsWith('/unverify') && value.request().method() === 'POST');
    await page.getByRole('button', { name: '确认反审核', exact: true }).click();
    const result = await response;
    assert.equal(result.status(), expectedStatus);
    return result.json();
  };

  let ownInvoice;
  for (const [target, label] of [['Verified', '已核对'], ['Shipped', '已出运'], ['Completed', '已结汇']]) {
    let invoice = await create(target);
    assert.equal(invoice.ownerUserId, owner.id);
    for (const state of ['Verified', 'Shipped', 'Completed']) {
      invoice = await transition(invoice, state);
      if (state === target) break;
    }
    await open(invoice);
    assert.equal(await page.getByLabel('合同号', { exact: true }).isDisabled(), true);
    assert.equal(await page.getByRole('button', { name: '作废', exact: true }).count(), 0);
    await assert.rejects(invoke('UpdateInvoice', { ...invoice, contractNo: 'LOCKED-EDIT' }, { id: invoice.id }, token), /UpdateInvoice \(409\)/u);
    const reversed = (await unverify(label)).invoice;
    assert.equal(reversed.status, 'Draft');
    assert.notEqual(reversed.rowVersion, invoice.rowVersion);
    await page.getByLabel('合同号', { exact: true }).fill(`EDIT-AFTER-${target}`);
    const savedResponse = page.waitForResponse(value => value.url().endsWith(`/api/invoices/${invoice.id}`) && value.request().method() === 'PUT');
    await page.getByRole('button', { name: '保存发票', exact: true }).click();
    assert.equal((await savedResponse).status(), 200);
    ownInvoice = await invoke('GetInvoice', undefined, { id: invoice.id }, token);
    assert.equal(ownInvoice.contractNo, `EDIT-AFTER-${target}`);
    assert.equal(ownInvoice.status, 'Draft');
    assert.notEqual(ownInvoice.rowVersion, reversed.rowVersion);
    const history = await invoke('ListInvoiceStatusHistory', undefined, { id: invoice.id }, token);
    assert.equal(history.items[0].changedByUserId, owner.id);
    assert.equal(history.items[0].fromStatus, target);
    assert.equal(history.items[0].toStatus, 'Draft');
  }
  await page.screenshot({ path: path.join(output, 'invoice-own-unverify-edited.png'), fullPage: true });

  let stale = await transition(await create('STALE'), 'Verified');
  await open(stale);
  stale = await transition(stale, 'Shipped');
  await unverify('已核对', 409);
  assert.equal((await invoke('GetInvoice', undefined, { id: stale.id }, token)).status, 'Shipped');
  assert.equal(await page.getByLabel('合同号', { exact: true }).isDisabled(), true);
  await page.reload();
  await page.getByRole('button', { name: '反审核', exact: true }).waitFor();
  assert.equal((await unverify('已出运')).invoice.status, 'Draft');

  const cancelled = await transition(await create('CANCELLED'), 'Cancelled', adminToken);
  await open(cancelled);
  assert.equal(await page.getByRole('button', { name: '反审核', exact: true }).count(), 0);
  assert.equal(await page.getByLabel('合同号', { exact: true }).isDisabled(), true);
  await assert.rejects(invoke('UnverifyInvoice', { rowVersion: cancelled.rowVersion, note: '拒绝恢复作废发票' }, { id: cancelled.id }, token), /UnverifyInvoice \(409\)/u);

  const observer = { ...identity, username: 'invoice-observer', fullName: '跨人发票验收', permissionGrants: [
    { resourceKey: 'document.invoices', action: 'view', dataScope: 'company' },
    { resourceKey: 'document.invoices', action: 'operate', dataScope: 'own' },
  ] };
  await invoke('createUserAccount', observer, {}, adminToken);
  const observerToken = (await invoke('Login', { username: observer.username, password: observer.resetPassword })).accessToken;
  ownInvoice = await transition(ownInvoice, 'Verified');
  const otherPage = await openPage(observer.username, observer.resetPassword);
  await otherPage.goto(`${url}/#/invoices/${ownInvoice.id}?section=basic`);
  await otherPage.getByLabel('发票号', { exact: true }).and(otherPage.locator(`input[value="${ownInvoice.invoiceNo}"]`)).waitFor();
  assert.equal(await otherPage.getByRole('button', { name: '反审核', exact: true }).count(), 0);
  assert.equal(await otherPage.getByLabel('合同号', { exact: true }).isDisabled(), true);
  await assert.rejects(invoke('UnverifyInvoice', { rowVersion: ownInvoice.rowVersion, note: '拒绝越权反审核' }, { id: ownInvoice.id }, observerToken), /UnverifyInvoice \(403\)/u);
  await assert.rejects(invoke('UpdateInvoice', { ...ownInvoice, contractNo: 'FOREIGN-EDIT' }, { id: ownInvoice.id }, observerToken), /UpdateInvoice \(403\)/u);
  assert.equal((await invoke('GetInvoice', undefined, { id: ownInvoice.id }, token)).rowVersion, ownInvoice.rowVersion);
  await otherPage.screenshot({ path: path.join(output, 'invoice-other-owner-readonly.png'), fullPage: true });
  return { reversibleStatuses: ['Verified', 'Shipped', 'Completed'], savedAfterReversal: true,
    lockedEditRejected: true, staleVersionRejected: true, cancelledRejected: true, foreignOwnerRejected: true };
}
