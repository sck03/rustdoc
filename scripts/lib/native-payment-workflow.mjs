import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { captureScreenshot } from './web-runtime-browser-session.mjs';
import { waitFor } from './web-runtime-smoke-common.mjs';
export async function verifyDesktopPayment({ run, request, staff, cdp, output }) {
  const created = await request('CreatePayment', staff.accessToken, { voucherNo: 'DESKTOP-PRINT-001',
    payeeName: '桌面付款验收', payerName: '桌面报销人', paymentDate: staff.user.businessDate, cnyAmount: "99999999999999.99", otherExpense: "99999999999999.99" });
  assert.equal(created.status, 201);
  const payment = created.body.payment;
  const wait = expression => waitFor(() => run(expression), 30000, 'Desktop payment state timed out');
  const panel = `document.querySelector('[aria-label="付款/报销单预览"]')`;
  const button = text => `[...${panel}.querySelectorAll('button')].find(button => button.textContent.trim() === ${JSON.stringify(text)})`;
  await run(`location.hash='#/payments/${payment.id}?section=report'; true`);
  await wait(`Boolean(${panel})`);
  await wait(`Boolean(${button('预览')} && !${button('预览')}.disabled)`);
  await run(`${button('预览')}.click(); true`);
  await wait(`Boolean(${panel}.querySelector('iframe')?.srcdoc.includes('<svg'))`);
  assert.equal(await run(`document.querySelector('#payment-tab-report').getAttribute('aria-selected')`), 'true');
  assert(await run(`!${button('打印')}.disabled`));
  assert(await run(`!${button('导出 PDF')}.disabled`), 'Saved own payment enables PDF export');
  await captureScreenshot(cdp, path.join(output, 'Full-employee-payment.png'));
  async function enterField(section, label, text) {
    await run(`document.querySelector('#payment-tab-${section}').click(); true`);
    const input = `[...document.querySelectorAll('#payment-${section}-section label')].find(e=>e.textContent.trim().startsWith(${JSON.stringify(label)}))?.querySelector('input')`;
    await wait(`${input}?.checkVisibility()`);
    await run(`${input}.focus(); ${input}.select(); true`);
    assert(await run(`document.activeElement === ${input}`), `${label} must receive keyboard input`);
    await cdp.send('Input.insertText', { text });
    await wait(`${input}.value === ${JSON.stringify(text)}`);
  }
  await enterField('basic', '付款单号', '桌面打印-001');
  await enterField('amounts', 'USD 金额', '99999999999999.99');
  await run("document.querySelector('#payment-editor-navigation button[type=submit]').click(); true");
  await wait("document.body.innerText.includes('付款报销已保存。')");
  const saved = (await request('GetPayment', staff.accessToken, undefined, { id: payment.id })).body;
  assert.equal(saved.usdAmount, "99999999999999.99", 'Desktop input, save and reload preserve the exact decimal');
  await run("document.querySelector('#payment-tab-report').click(); true");
  await wait(`Boolean(${button('预览')} && !${button('预览')}.disabled)`);
  await run(`${button('预览')}.click(); true`);
  await wait(`Boolean(${panel}.querySelector('iframe')?.srcdoc.includes('<svg'))`);
  await captureScreenshot(cdp, path.join(output, 'Full-employee-payment-chinese.png'));
  const pdfPath = path.join(output, 'desktop-payment.pdf');
  const templatePath = await run(`${panel}.querySelector('select').value`);
  const job = await request('StartPaymentVoucherPdfSaveToPathJob', staff.accessToken,
    { rowVersion: saved.rowVersion, templatePath, destinationPath: pdfPath }, { paymentId: payment.id });
  assert.equal(job.status, 202, 'Desktop PDF job accepted');
  const completed = await waitFor(async () => {
    const result = await request('GetJob', staff.accessToken, undefined, { jobId: job.body.jobId });
    assert.equal(result.status, 200);
    if (['Failed', 'Canceled'].includes(result.body.status)) assert.fail(result.body.errorMessage || result.body.status);
    return result.body.status === 'Succeeded' ? result.body : null;
  }, 30000, 'Actual desktop PDF save did not complete');
  assert.equal(path.resolve(completed.outputPath), pdfPath, 'Task keeps the chosen directory and filename');
  assert.equal(fs.readFileSync(pdfPath).subarray(0, 5).toString(), '%PDF-');
  const expenseTemplate = await run(`[...${panel}.querySelector('select').options].find(option=>option.value.endsWith('expense_reimbursement_template.dtpl'))?.value`);
  assert(expenseTemplate, 'Expense template is available to the payment user');
  const expensePath = path.join(output, 'desktop-expense.pdf');
  const expenseJob = await request('StartPaymentVoucherPdfSaveToPathJob', staff.accessToken,
    { rowVersion: saved.rowVersion, templatePath: expenseTemplate, destinationPath: expensePath }, { paymentId: payment.id });
  assert.equal(expenseJob.status, 202);
  await waitFor(() => fs.existsSync(expensePath), 30000, 'Actual expense PDF did not complete');
  assert.equal(fs.readFileSync(expensePath).subarray(0, 5).toString(), '%PDF-');
}
