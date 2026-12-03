// Explicit versioned definitions for end-to-end workflow scenarios.
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';

export async function openDefinitionInUi(page, key, tab = '节点图') {
  await page.getByRole('tablist', { name: '流程管理分区' }).getByRole('tab', { name: '流程定义', exact: true }).click();
  await page.locator(`tr[data-definition-key=${JSON.stringify(key)}]`).getByRole('button', { name: '编辑流程', exact: true }).click();
  const definition = page.locator(`section[data-definition-key=${JSON.stringify(key)}]`);
  await definition.getByRole('tablist', { name: '流程定义编辑' }).getByRole('tab', { name: tab, exact: true }).click();
  return definition;
}

export async function saveApprovalPartInUi(page, label) {
  const response = page.waitForResponse(response => response.url().endsWith('/api/office/approval-settings') && response.request().method() === 'PUT');
  await page.getByRole('button', { name: label, exact: true }).click();
  const saved = await response; assert.equal(saved.status(), 200, await saved.text());
  await page.waitForFunction(() => !document.querySelector('.oa-workspace fieldset')?.disabled);
}

export async function fulfillNodeInUi(page, note) {
  await page.getByRole('button', { name: '办理此节点', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('实际办理说明', { exact: true }).fill(note);
  await dialog.getByRole('button', { name: '保存办理结果', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
}

export async function selectSimulationApplicant(page, simulation, applicantName, appointmentName) {
  await simulation.getByRole('button', { name: '选择申请人', exact: true }).click();
  const picker = page.getByRole('dialog', { name: '选择申请人及任职', exact: true });
  await picker.getByRole('textbox', { name: '姓名或工号', exact: true }).fill(applicantName);
  await picker.getByRole('button', { name: '搜索', exact: true }).click();
  const applicants = picker.getByRole('button').filter({ hasText: applicantName });
  await (appointmentName ? applicants.filter({ hasText: appointmentName }) : applicants).click();
  await picker.waitFor({ state: 'hidden' });
}

export async function publishDefinitionInUi(page, definition, applicantName, operations, configureSample, appointmentName) {
  await definition.getByRole('tablist', { name: '流程定义编辑' }).getByRole('tab', { name: '仿真与发布', exact: true }).click();
  await definition.getByRole('button', { name: '按样例发布', exact: true }).click();
  const simulation = page.getByRole('dialog', { name: /^按样例发布 · /u });
  assert(await simulation.getByRole('button', { name: '保存并发布此流程', exact: true }).isDisabled());
  await selectSimulationApplicant(page, simulation, applicantName, appointmentName);
  if (configureSample) await configureSample(simulation);
  const simulated = page.waitForResponse(response => response.request().method() === 'POST' && response.url().endsWith(operations.get('SimulateOaDefinition').route));
  await simulation.getByRole('button', { name: '查看模拟路线', exact: true }).click();
  const simulationResponse = await simulated;
  assert.equal(simulationResponse.status(), 200, await simulationResponse.text());
  await simulation.getByRole('button', { name: '保留此发布样例', exact: true }).click();
  const published = page.waitForResponse(response => response.request().method() === 'POST' && response.url().endsWith(operations.get('PublishOaDefinition').route));
  await simulation.getByRole('button', { name: '保存并发布此流程', exact: true }).click();
  const publication = await published;
  assert.equal(publication.status(), 200, await publication.text());
  await simulation.waitFor({ state: 'hidden' });
  return publication;
}

export async function personnelChange(invoke, admin, person, change) {
  const key = randomUUID();
  const user = (await invoke('createUserAccount', { username:`review-${key}`, fullName:'独立人事审批员', role:'OfficeEmployee',
    companyScope:'DEFAULT',departmentId:'GENERAL',isActive:true,resetPassword:'Workflow-UI-2026',
    permissionGrants:['view','approve'].map(action=>({resourceKey:'office.personnel-changes',action,dataScope:'company'}))
  }, {}, admin)).user;
  const reviewer = await invoke('CreatePersonnel', { requestKey:key,employeeNumber:key,departmentId:'GENERAL',jobTitle:'审批员',employmentType:'FullTime',hireDate:'2026-01-01',profile:{fullName:user.fullName} }, {}, admin);
  await invoke('LinkPersonnelAccount', { expectedVersion:reviewer.versionNumber,userId:user.id,expectedAccountVersion:user.versionNumber }, {id:reviewer.employee.id}, admin);
  const token = (await invoke('Login',{username:user.username,password:'Workflow-UI-2026'})).accessToken;
  const settings = await invoke('GetOaApprovalSettings',undefined,{},admin);
  const definition = `personnel:${change.action}`;
  await publishDefinitions(invoke,admin,{...settings,rules:settings.rules.map(rule=>rule.key===definition?{...rule,stages:[approvalStage('personnel-review',[user.id])]}:rule)},[definition]);
  const draft = await invoke('CreatePersonnelChangeRequest',{requestKey:randomUUID(),employeeId:person.employee.id,title:'正式任职变动',reason:'验证批准后生效',personnelChange:{...change,expectedPersonnelVersion:person.versionNumber}}, {}, admin);
  await invoke('SubmitPersonnelChangeRequest',{expectedVersion:draft.versionNumber,note:'提交独立复核'}, {id:draft.id}, admin);
  await approveTask(invoke,token,'PersonnelChange',draft.id);
  return invoke('GetPersonnel',undefined,{id:person.employee.id},admin);
}

export async function linkBusinessPerson(invoke, admin, user) {
  const key=randomUUID();
  const person=await invoke('CreatePersonnel',{requestKey:key,employeeNumber:key,departmentId:user.departmentId,jobTitle:'验收岗位',employmentType:'FullTime',hireDate:'2026-01-01',profile:{fullName:user.fullName}},{},admin);
  return invoke('LinkPersonnelAccount',{expectedVersion:person.versionNumber,userId:user.id,expectedAccountVersion:user.versionNumber},{id:person.employee.id},admin);
}

export async function createApprovedExpense(invoke, admin, url, headers = {}) {
  const users = [], people = [];
  for (const [name,role,grants] of [['applicant','OfficeEmployee',undefined],['reviewer','OfficeEmployee',['view','approve'].map(action=>({resourceKey:'office.expenses',action,dataScope:'company'}))],['finance','Finance',undefined]]) {
    const user=(await invoke('createUserAccount',{username:`pdf-${name}`,fullName:`PDF验收${name}`,role,companyScope:'DEFAULT',departmentId:'GENERAL',isActive:true,resetPassword:'Pdf-Review-2026',...(grants?{permissionGrants:grants}:{})},{},admin)).user;
    users.push(user);people.push(await linkBusinessPerson(invoke,admin,user));
  }
  const settings=await invoke('GetOaApprovalSettings',undefined,{},admin);
  const definition=settings.rules.find(rule=>rule.key==='expense');
  definition.stages=[approvalStage('review',[users[1].id]),...definition.stages.filter(node=>node.phase==='Fulfillment').map(node=>({...node,dependsOn:['review'],...(node.kind==='Handling'?{source:'Named',approverUserIds:[users[2].id]}:{})}))];
  await publishDefinitions(invoke,admin,settings,['expense']);
  const applicant=await invoke('Login',{username:users[0].username,password:'Pdf-Review-2026'});
  const row=await invoke('CreateExpenseRequest',{requestKey:randomUUID(),title:'桌面正式审批单验收',reason:'预览、打印与保存',currency:'CNY',lines:[{category:'Other',spentOn:applicant.user.businessDate,description:'交通费',amount:'12.35'}]},{},applicant.accessToken);
  const form=new FormData();form.set('file',new Blob(['%PDF-1.7\n%%EOF'],{type:'application/pdf'}),'proof.pdf');form.set('expectedVersion',String(row.versionNumber));
  const uploaded=await fetch(`${url}/api/office/expense-requests/${row.id}/attachments`,{method:'POST',headers:{...headers,authorization:`Bearer ${applicant.accessToken}`},body:form,signal:AbortSignal.timeout(60000)});
  assert(uploaded.ok,await uploaded.text());
  const latest=await invoke('GetExpenseRequest',undefined,{id:row.id},applicant.accessToken);
  await invoke('SubmitExpenseRequest',{expectedVersion:latest.versionNumber,note:'提交审批'},{id:row.id},applicant.accessToken);
  const reviewer=(await invoke('Login',{username:users[1].username,password:'Pdf-Review-2026'})).accessToken;
  await approveTask(invoke,reviewer,'Expense',row.id);
  return row.id;
}

export async function publishPermissionScheme(invoke, token, scheme) {
  return invoke('PublishPermissionScheme',{schemeId:String(scheme.id),expectedVersion:scheme.versionNumber,note:'发布验收权限版本'}, {}, token);
}
export function approvalStage(key, approverUserIds = [], dependsOn = [], source = 'Named') {
  return { key, name: key, dependsOn, source, approverUserIds, decision: 'All', selfApproval: 'Skip', repeatedApprover: 'Allow', conditions: [], dueHours: 48 };
}

export async function listHandlingServices(invoke, token) {
  const items=[]; let after='';
  do { const page=await invoke('ListManagedHandlingServices',undefined,{after,pageSize:100},token); items.push(...page.items); after=page.nextCursor; } while(after);
  return items;
}
export async function saveApprovalSettings(invoke, token, settings) {
  if(settings.handlingServices) {
    const current = await listHandlingServices(invoke, token);
    for(const old of current) if(!settings.handlingServices.some(row=>row.key===old.key)) await invoke('RemoveHandlingService',{service:old,commandKey:randomUUID()},{},token);
    for(const row of settings.handlingServices) await invoke('SaveHandlingService',{service:{...row,revision:row.revision??current.find(old=>old.key===row.key)?.revision??0},commandKey:randomUUID()},{},token);
  }
  let saved=await invoke('GetOaApprovalSettings',undefined,{},token);
  for(const rule of settings.rules) {
    if(JSON.stringify(saved.rules.find(item=>item.key===rule.key))===JSON.stringify(rule))continue;
    saved=await invoke('SaveOaApprovalSettings',{section:'rules',definitionKey:rule.key,rule,expectedRevision:saved.revisions?.[`rule:${rule.key}`]??0},{},token);
  }
  for(const section of ['calendar','delegations','sheetTemplates']) {
    if(settings[section]!==undefined&&JSON.stringify(saved[section])!==JSON.stringify(settings[section]))saved=await invoke('SaveOaApprovalSettings',{section,expectedRevision:saved.revisions?.[section]??0,[section]:settings[section]},{},token);
  }
  return saved;
}
// Explicit business-handler setup for positive integration scenarios. Tests that
// exercise missing responsibilities do not call this helper.
export async function configureWorkflowHandling(invoke, token, settings, keys, categories = ['Other']) {
  const password = 'Workflow-Handler-2026';
  const resources = [...new Set(keys.map(key => 'office.' + ({ expense: 'expenses', room: 'rooms', supply: 'supplies' }[key] ?? key)))];
  const user = (await invoke('createUserAccount', {
    username: 'handler-' + randomUUID(), fullName: '验收业务办理员', role: 'OfficeEmployee',
    companyScope: 'DEFAULT', departmentId: 'GENERAL', isActive: true, resetPassword: password,
    permissionGrants: resources.flatMap(resourceKey => (['office.rooms', 'office.supplies'].includes(resourceKey)
      ? ['view', 'issue', 'return'] : ['view', 'complete']).map(action => ({ resourceKey, action, dataScope: 'company' }))),
  }, {}, token)).user;
  await linkBusinessPerson(invoke, token, user);
  const original = await invoke('GetOaApprovalSettings', undefined, {}, token);
  settings.rules = settings.rules.map(rule => {
    if (!keys.includes(rule.key)) return rule;
    const nodes = original.rules.find(item => item.key === rule.key).stages.filter(node => node.phase === 'Fulfillment');
    const approval = rule.stages.filter(node => node.phase !== 'Fulfillment');
    const fulfillmentKeys = new Set(nodes.map(node => node.key));
    return { ...rule, stages: [...approval, ...nodes.map(node => ({
      ...node, dependsOn: [...new Set(node.dependsOn.flatMap(key => fulfillmentKeys.has(key) ? [key] : approval.map(stage => stage.key)))],
      ...(node.kind === 'Handling' ? { source: 'Named', approverUserIds: [user.id] } : {}),
    }))] };
  });
  const services = keys.includes('general') ? await createHandlingServices(invoke, token, user.id, categories) : {};
  return { user, password, services };
}

export async function createHandlingServices(invoke, token, handlerId, categories = ['Other']) {
  const services = {};
  for (const category of categories) {
    const service = { key: 'fixture-' + category, category, name: category + '验收事项', handlerUserIds: [handlerId], isActive: true, revision: 0 };
    await invoke('SaveHandlingService', { service, commandKey: randomUUID() }, {}, token);
    services[category] = service.key;
  }
  return services;
}

export async function publishDefinitions(invoke, token, settings, keys, samplesByDefinition = {}) {
  let saved = await saveApprovalSettings(invoke, token, settings);
  // Isolated test setup supplies a dedicated applicant; production never searches for one.
  let applicant;
  if (keys.some(key => !samplesByDefinition[key])) {
    const user = await invoke('getCurrentUser', undefined, {}, token), key = randomUUID();
    applicant = await invoke('CreatePersonnel', { requestKey:key, employeeNumber:key,
      departmentId:user.departmentId, jobTitle:'发布测试申请人', employmentType:'FullTime',
      hireDate:'2026-01-01', profile:{fullName:'发布测试申请人'} }, {}, token);
  }
  const services = keys.some(key => saved.rules.find(rule => rule.key === key)?.kind === 'general')
    ? await listHandlingServices(invoke, token) : [];
  for (const definitionKey of keys) {
    let samples = samplesByDefinition[definitionKey];
    if (!samples) {
      const rule = saved.rules.find(rule => rule.key === definitionKey);
      const base = { employeeId:applicant.employee.id, appointmentId:applicant.organization.primaryAssignmentId,
        amount:'0', currency:'CNY', duration:'1', isReturnable:true };
      const categories = rule.kind === 'general' ? ['Seal','Certificate','IT','Repair','Other'] : [rule.kind === 'leave' ? 'Annual' : 'Other'];
      samples = categories.flatMap(category => {
        const service = services.find(row => row.category === category && row.isActive);
        if (rule.kind === 'general' && rule.generalHandling?.[category] !== 'ApprovalOnly' && !service) return [];
        return [{...base, category, ...(service ? {serviceId:service.key,serviceRevision:service.revision} : {})}];
      });
    }
    const {items, ...preview} = await invoke('PreviewOaDeployment', {action:'Publish', items:[{definitionKey,samples}]}, {}, token);
    assert(items[0].ready, items[0].failure?.message);
    saved = await invoke('ApplyOaDeployment', {...preview, items:[{definitionKey,samples,expectedRevision:items[0].expectedRevision}], commandKey:randomUUID()}, {}, token);
  }
  return saved;
}

export async function approveTask(invoke, token, kind, id, note = '审批验收') {
  const row = await invoke(`Get${kind}Request`, undefined, { id }, token);
  if (!row.reviewTaskKeys?.length) throw new Error(`No assigned task for ${kind} #${id}`);
  return invoke(`Approve${kind}Request`, { expectedVersion: row.versionNumber, taskKey: row.reviewTaskKeys[0], note }, { id }, token);
}


export async function approveResourceTask(invoke, token, kind, title) {
  const room = kind === 'room';
  const page = await invoke(room ? 'ListMeetingBookings' : 'ListOfficeSupplyRequests', undefined, { mineOnly: false, status: 'Pending' }, token);
  const row = page.items.find(row => (room ? row.title : row.supplyName) === title);
  if (!row?.reviewTaskKeys?.length) throw new Error('Missing resource approval task: ' + title);
  return invoke(room ? 'ApproveMeetingBooking' : 'ApproveOfficeSupplyRequest', { expectedVersion: row.versionNumber, taskKey: row.reviewTaskKeys[0], note: '资源独立审批' }, { id: row.id }, token);
}
