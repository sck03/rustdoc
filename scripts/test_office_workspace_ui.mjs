import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { createRequire } from "node:module";
import { CdpClient, closeChrome, delay } from "./lib/chromium-cdp.mjs";
import { createChromeProfile, locateChromeForTesting } from "./lib/chromium-executable.mjs";
import { startChrome, createPageSession, evaluate, captureScreenshot } from "./lib/web-runtime-browser-session.mjs";
import { runPersonnelOrganizationUi } from "./lib/personnel-organization-ui-scenarios.mjs";
import { runAdministrationMaintenanceUi } from "./lib/administration-maintenance-ui-scenarios.mjs";

const repo = path.resolve(import.meta.dirname, "..");
await using browserProfile = createChromeProfile(repo);
const web = path.join(repo, "apps/export-doc-web");
const output = path.join(repo, "artifacts/office-workspace-ui");
const require = createRequire(path.join(web, "package.json"));
fs.mkdirSync(output, { recursive: true });
const source = name => JSON.stringify(path.join(web, "src", name).replaceAll("\\", "/"));
await require("esbuild").build({ stdin: { loader: "tsx", resolveDir: web, contents: `
   import ${source("styles/index.css")};
  import ${source("styles/workspaces.css")}; import ${source("styles/responsive.css")};
  import React from 'react';
  import { createRoot } from 'react-dom/client';
  import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
  import { MemoryRouter, Routes, Route } from 'react-router';
  import { ConfirmationProvider } from ${source("ui/ConfirmationProvider.tsx")};
  import { UnsavedChangesProvider } from ${source("ui/unsavedChangesGuard.tsx")};
  import { FileUploadPolicyProvider } from ${source("ui/FileUploadPolicy.tsx")};
  import { MeetingRoomsPage } from ${source("features/office/MeetingRoomsPage.tsx")};
  import { OfficeSuppliesPage } from ${source("features/office/OfficeSuppliesPage.tsx")};
  import { OaApprovalHubPage } from ${source("features/oa/OaApprovalHubPage.tsx")};
  import { PersonnelPage } from ${source("features/office/PersonnelPage.tsx")};
  import { AccessControlPage } from ${source("features/access-control/AccessControlPage.tsx")};
  import { OrganizationDirectoryPage } from ${source("features/organization/OrganizationDirectoryPage.tsx")};
  const params = new URLSearchParams(location.search), mode=params.get('mode') || 'rooms', admin=params.get('role') !== 'employee';
  const unlinked=params.get('role')==='unlinked';
  const now=Date.now(), date=new Date(now).toISOString().slice(0,10);
  const actions=['view','create','cancel','edit','approve','issue','return','restock','manage'];
  const permissions=['office.rooms','office.supplies'].flatMap(resourceKey=>(admin?actions:actions.slice(0,4)).map(action=>({resourceKey,action,dataScope:admin?'company':'own'})));
  const personnelActions=['view','view-details','create','edit','delete','transition','assign'];
  permissions.push(...(admin?personnelActions:['view']).map(action=>({resourceKey:'office.people',action,dataScope:'company'})));
  if(admin)permissions.push(...['view','create'].map(action=>({resourceKey:'office.personnel-changes',action,dataScope:'company'})));
  const user={id:admin?99:1,username:admin?'admin':'employee',fullName:admin?'行政管理员':'示例员工',companyScope:'DEMO',departmentId:'D1',businessDate:date,businessTimeZone:'Asia/Shanghai',capabilities:{permissions:permissions.filter(p=>!unlinked||p.action!=='assign'),enabledModules:[...new Set(permissions.map(p=>p.resourceKey))],canManageUsers:admin}};
  const room={id:1,name:'三层第一会议室',location:'办公楼三层东侧',equipment:'投影设备、白板、视频会议终端',capacity:12,maximumBookingHours:8,advanceBookingDays:90,requiresKey:true,isActive:true,inUse:false,versionNumber:1};
  const supply={id:1,name:'会议投影设备',unit:'台',location:'行政办公室',description:'会议及培训临时借用，请按期归还。',isReturnable:true,isActive:true,stockQuantity:12,reservedQuantity:2,availableQuantity:10,minimumStock:3,lowStock:false,versionNumber:2};
  const booking={companyScope:"DEMO",id:1,meetingRoomId:1,roomName:room.name,location:room.location,requiresKey:true,ownerUserId:1,applicantName:'示例员工',departmentId:'D1',title:'项目周会与交付沟通',attendeeCount:5,startsAt:new Date(now+7200000).toISOString(),endsAt:new Date(now+10800000).toISOString(),status:'Pending',canReview:admin,reviewTaskKeys:['review:99'],createdAt:new Date(now-600000).toISOString(),versionNumber:1};
  const request={companyScope:"DEMO",id:1,officeSupplyId:1,supplyName:supply.name,unit:'台',isReturnable:true,ownerUserId:1,applicantName:'示例员工',departmentId:'D1',purpose:'客户交流会议',quantity:2,returnedQuantity:0,returnDueDate:date,status:'Pending',createdAt:booking.createdAt,versionNumber:1};
  const page=items=>({items,totalCount:items.length,pageNumber:1,pageSize:24,totalPages:1});
  const departments=[{id:101,code:'D1',name:'业务部',isActive:true},{id:102,code:'D2',name:'运营部',isActive:true}].map(item=>({...item,companyCode:'DEMO',versionNumber:1,parentCode:null,managerEmployeeId:null,managerName:''}));
  const companies=[{id:100,code:'DEMO',name:'示例公司',isActive:true,versionNumber:1}];
  let organizationId=103;
  if(params.get('role')==='complex') {
    companies.push({code:'BRANCH',name:'华东分公司',isActive:true,versionNumber:1},{code:'OLD',name:'已停用公司',isActive:false,versionNumber:1});
    const addDepartment=(code,name,parentCode,managerName='')=>departments.push({code,name,parentCode,managerName,companyCode:'DEMO',isActive:true,versionNumber:1,managerEmployeeId:managerName?1:null});
    for(let area=1;area<=3;area++) {
      addDepartment('AREA-'+area,'业务事业部'+area,null,'张宁');
      for(let team=1;team<=10;team++) {
        const parent='AREA-'+area+'-TEAM-'+team;addDepartment(parent,'区域团队'+team,'AREA-'+area,'李明');
        for(let group=1;group<=4;group++)addDepartment(parent+'-GROUP-'+group,area===2&&team===3&&group===2?'重点客户协作组':'业务小组'+group,parent);
      }
    }
    for(let depth=0;depth<20;depth++)addDepartment('DEEP-'+depth,'专项组'+depth,depth?'DEEP-'+(depth-1):'AREA-1');
  }
  const imageFiles=new Map();
  const profile={fullName:'张宁',workEmail:'zhang.ning@example.test',workPhone:'010-5555 1001',workLocation:'总部三楼',personalPhone:'13800000000',emergencyContact:'家属',emergencyPhone:'13900000000',notes:'人事档案示例备注',identityNumber:'11010519491231002X',identityAuthority:'示例签发机关',registeredAddress:'测试地址',identityValidFrom:'2020-01-01',identityValidUntil:null,identityLongTerm:true};
  let person={employee:{id:1,employeeNumber:'EMP-001',fullName:profile.fullName,departmentId:'D1',departmentName:'业务部',jobTitle:'业务专员',workEmail:profile.workEmail,workPhone:profile.workPhone,workLocation:profile.workLocation,status:'Probation',canViewDetails:admin},profile,employmentType:'FullTime',hireDate:date,lastEffectiveDate:date,probationEndsOn:date,contractEndsOn:null,confirmedOn:null,departedOn:null,account:{id:1,username:'employee',fullName:profile.fullName,departmentId:'D1',isActive:true,versionNumber:1},versionNumber:1,canEdit:admin,canTransition:admin,canLinkAccount:admin};
  user.employee = admin ? null : { id: 1, employeeNumber: 'EMP-001', fullName: profile.fullName, jobTitle: '业务专员', status: 'Probation' };
  if(unlinked){person.account=null;person.canLinkAccount=false;}
  window.__personnelClear=false; window.__personnelConflict=false;
  const resources=['office.rooms','office.supplies'].map((key,index)=>({key,name:index?'物品领用':'会议室预约',group:'公司行政',workspace:'office',moduleKey:key,sortOrder:index,isTechnical:false,supportsDataScope:true,actions:actions.filter(action=>index||action!=='restock').map((key,index)=>({key,name:({view:'查看',create:'申请',cancel:'取消',approve:'审批',issue:'交接',return:'归还登记',restock:'库存补充',manage:'资源管理'})[key],description:'操作公司行政资源',sortOrder:index,presetLevel:index<1?'view':index<3?'operate':'manage'}))}));
  const template={id:7,code:'OfficeEmployee',name:'公司员工',description:'会议室与物品申请',isSystem:true,isActive:true,versionNumber:1,grants:permissions.filter(p=>p.resourceKey==='office.people'?p.action==='view':['view','create','cancel'].includes(p.action)).map(p=>({...p,dataScope:p.resourceKey==='office.people'?'company':'own'})),effectiveGrants:[]};
  resources.push({key:'office.people',name:'人员信息管理',group:'公司行政',workspace:'office',moduleKey:'office.people',sortOrder:350,isTechnical:false,supportsDataScope:true,actions:personnelActions.map((key,index)=>({key,name:({view:'公司通讯录','view-details':'人事档案与记录',create:'入职登记',edit:'编辑档案',transition:'转正、调岗与离职',assign:'关联账号'})[key],description:'人员管理动作',sortOrder:index,presetLevel:index===0?'view':index<4?'operate':'manage'}))});
  person.images=[];
  person.companyScope='DEMO';
  if(mode==='rooms'||mode==='supplies')person.organization={primaryAssignmentId:'primary',additionalAssignments:[{id:'secondary',companyCode:'DEMO',departmentId:'D2',jobTitle:'协作专员'}]};
  person.canDelete=admin;person.canCorrectRegistration=unlinked;person.deleteRestriction='';
  let personDeleted=false;
  window.__officeCalls=[]; window.__officeErrors=[];
  window.addEventListener('error',e=>window.__officeErrors.push(e.message));
  window.addEventListener('unhandledrejection',e=>window.__officeErrors.push(String(e.reason)));
  const record=(name,input,value)=>{window.__officeCalls.push({name,input}); return Promise.resolve(value)};
  let bookingDraft, supplyDraft;
  window.__officeUploadFail=false;
  const upload=(kind,input)=>{
    window.__officeCalls.push({name:kind+'Upload',input:{id:input.id}});
    if(window.__officeUploadFail){window.__officeUploadFail=false;return Promise.reject(new Error('模拟附件上传中断'));}
    const draft=kind==='booking'?bookingDraft:supplyDraft;
    draft.versionNumber++;
    return Promise.resolve({...draft});
  };
  const client={
    getFileStoragePolicy:async()=>({fileBytes:1048576,requestFiles:20,requestBytes:20971520}),
    updateDraftOfMeetingBooking:input=>{Object.assign(bookingDraft,input.body,{versionNumber:bookingDraft.versionNumber+1});return record('updateBookingDraft',input,{...bookingDraft});},
    updateDraftOfOfficeSupplyRequest:input=>{Object.assign(supplyDraft,input.body,{versionNumber:supplyDraft.versionNumber+1});return record('updateSupplyDraft',input,{...supplyDraft});},
    uploadAttachmentToMeetingBooking:input=>upload('booking',input),
    uploadAttachmentToOfficeSupplyRequest:input=>upload('supply',input),
    deleteOrganizationCompany:input=>{companies.splice(companies.findIndex(item=>item.id===input.id),1);return record('deleteCompany',input,undefined)},
    deleteOrganizationDepartment:input=>{departments.splice(departments.findIndex(item=>item.id===input.id),1);return record('deleteDepartment',input,undefined)},
    getOrganizationDirectory:async()=>structuredClone({companies,departments}),
    createOrganizationCompany:input=>{const item={...input.body,id:organizationId++,versionNumber:1};companies.push(item);return record('createCompany',input,structuredClone(item))},
    updateOrganizationCompany:input=>{const item=companies.find(item=>item.id===input.id);Object.assign(item,input.body,{versionNumber:item.versionNumber+1});return record('updateCompany',input,structuredClone(item))},
    createOrganizationDepartment:input=>{const item={...input.body,id:organizationId++,versionNumber:1,managerName:input.body.managerEmployeeId?person.employee.fullName:''};departments.push(item);return record('createDepartment',input,structuredClone(item))},
    updateOrganizationDepartment:input=>{const item=departments.find(item=>item.id===input.id);Object.assign(item,input.body,{versionNumber:item.versionNumber+1,managerName:input.body.managerEmployeeId?person.employee.fullName:''});return record('updateDepartment',input,structuredClone(item))},
    listOrganizationManagers:async()=>page([{id:person.employee.id,fullName:person.employee.fullName,employeeNumber:person.employee.employeeNumber,departmentName:person.employee.departmentName,appointments:[{id:'demo-primary',departmentId:person.employee.departmentId,departmentName:person.employee.departmentName,jobTitle:person.employee.jobTitle}]}]),
    getUnitMembers:async()=>({...page([]),unitId:'100',departments}),
    getUnitAccessDirectory:async()=>({items:[],users:[],companies,resources,permissionTemplates:[template],grantCeiling:null}),
    getUnitPermissionTemplates:async()=>({unitId:100,items:[]}),
    getUnitWorkflowSummary:async()=>({...page([]),asOf:new Date(now).toISOString(),completedSince:new Date(now-30*86400000).toISOString()}),
    getPersonnelAvatar:input=>record('readAvatar',input,imageFiles.get('Avatar')),
    getPersonnelImage:input=>record('readImage',input,imageFiles.get(input.kind)),
    uploadPersonnelImage:input=>{const file=input.body.get('file');person.versionNumber++;const contentHash='image-'+person.versionNumber;imageFiles.set(input.kind,file);person.images=[...person.images.filter(item=>item.kind!==input.kind),{kind:input.kind,contentType:file.type,byteLength:file.size,contentHash}];if(input.kind==='Avatar')person.employee.avatarHash=contentHash;return record('uploadImage',{id:input.id,kind:input.kind,expectedVersion:Number(input.body.get('expectedVersion'))},structuredClone(person))},
    deletePersonnelImage:input=>{person.versionNumber++;person.images=person.images.filter(item=>item.kind!==input.kind);imageFiles.delete(input.kind);if(input.kind==='Avatar')person.employee.avatarHash=null;return record('deleteImage',input,structuredClone(person))},
    listMeetingRooms:async()=>page([room]), getMeetingRoomAvailability:async()=>[{startsAt:booking.startsAt,endsAt:booking.endsAt,status:'Approved'}],
    listMeetingBookings:async(input)=>record('listBookings',input,page(!input.status||input.status===booking.status?[booking]:[])),
    createMeetingBooking:input=>{bookingDraft={...booking,id:2,...input.body,status:input.body.submitImmediately===false?'Draft':'Pending'};return record('createBooking',input,bookingDraft)},
    submitMeetingBooking:input=>record('submitBooking',input,{...bookingDraft,status:'Pending',versionNumber:bookingDraft.versionNumber+1}),
    cancelMeetingBooking:input=>{booking.status='Cancelled';booking.versionNumber++;return record('cancelBooking',input,structuredClone(booking))},
    deleteMeetingRoom:input=>record('deleteRoom',input,undefined),
    createMeetingRoom:input=>record('createRoom',input,room), updateMeetingRoom:input=>record('updateRoom',input,room),
    listOfficeSupplies:async()=>page([supply]), listOfficeSupplyRequests:async(input)=>page(!input.status||input.status===request.status?[request]:[]),
    createOfficeSupplyRequest:input=>{supplyDraft={...request,id:2,...input.body,status:input.body.submitImmediately===false?'Draft':'Pending'};return record('createSupplyRequest',input,supplyDraft)},
    submitOfficeSupplyRequest:input=>record('submitSupplyRequest',input,{...supplyDraft,status:'Pending',versionNumber:supplyDraft.versionNumber+1}),
    getOaApprovalHub:async()=>({entries:['rooms','supplies'].flatMap(kind=>[{kind,finance:false,handling:false,status:'Pending',page:page([{id:1,employeeName:'示例员工',employeeId:1,title:kind==='rooms'?booking.title:request.supplyName}])},...['Approved',kind==='rooms'?'InUse':'Issued'].map(status=>({kind,finance:false,handling:true,status,page:page([])}))])}),
    cancelOfficeSupplyRequest:input=>{request.status='Cancelled';request.versionNumber++;return record('cancelRequest',input,structuredClone(request))},
    deleteOfficeSupply:input=>record('deleteSupply',input,undefined),
    createOfficeSupply:input=>record('createSupply',input,supply), updateOfficeSupply:input=>record('updateSupply',input,supply),
    restockOfficeSupply:input=>record('restock',input,{}), stocktakeOfficeSupply:input=>record('stocktake',input,{}),
    approveMeetingBooking:input=>{booking.status='Approved';return record('approveBooking',input,booking)},
    approveOfficeSupplyRequest:input=>{request.status='Approved';return record('approveSupply',input,request)},
    getMeetingBookingHistory:async()=>page([{id:1,action:'Submit',actorName:'示例员工',note:'',createdAt:booking.createdAt}]),
    getOfficeSupplyRequestHistory:async()=>page([{id:1,action:'Submit',actorName:'示例员工',note:'',createdAt:booking.createdAt}]),
    getOfficeStockHistory:async()=>page([{id:1,kind:'Restock',quantityDelta:12,stockAfter:12,actorName:'行政管理员',note:'采购入库',createdAt:booking.createdAt}]),
    listPermissionTemplates:async()=>({resources,templates:[template],dataScopes:['own','department','company','all'],accessLevels:['view','operate','manage'],securityNote:''}),
    listUsers:async()=>({users:[],companies:[{code:'DEMO',name:'示例公司',isActive:true,versionNumber:1}],departments:[],roles:['Admin','User'],permissionTemplates:[template]}),
    updatePermissionTemplate:input=>{Object.assign(template,input.body);return record('savePermissions',input,template)},
    getPersonnelOptions:async()=>({departments,canCreate:admin}),
    listPersonnel:async input=>page(!personDeleted&&(!input.keyword||person.employee.fullName.includes(input.keyword))&&(!input.status||person.employee.status===input.status)?[person.employee]:[]),
    getPersonnel:input=>record('getPerson',input,structuredClone(person)),
    deletePersonnel:input=>{personDeleted=true;return record('deletePerson',input,undefined)},
    createPersonnel:input=>{person={...person,account:null,canLinkAccount:true,profile:input.body.profile,hireDate:input.body.hireDate,employee:{...person.employee,id:2,employeeNumber:input.body.employeeNumber,fullName:input.body.profile.fullName,jobTitle:input.body.jobTitle,departmentId:input.body.departmentId}};return record('createPerson',input,structuredClone(person))},
    updatePersonnel:input=>{if(window.__personnelConflict){window.__personnelConflict=false;return Promise.reject(new Error('记录已被其他人修改，请刷新后重试。'))}person={...person,...input.body,versionNumber:person.versionNumber+1,employee:{...person.employee,fullName:input.body.profile.fullName}};return record('updatePerson',input,structuredClone(person))},
    getPersonnelHistory:async()=>page([{id:1,action:'Hire',effectiveDate:date,actorName:'人事管理员',summary:'入职登记',note:'办理入职手续',createdAt:new Date(now).toISOString()}]),
    getPersonnelClearance:async()=>{const managedDepartments=departments.filter(item=>item.managerEmployeeId===person.employee.id).map(({code,name})=>({code,name}));const blockers=managedDepartments.length?[{kind:'departments',count:managedDepartments.length,otherUnitCount:0,departureOnly:true,message:'部门负责人职责待交接；请指定接任人。'}]:[];if(!window.__personnelClear)blockers.push({kind:'meetings',count:1,otherUnitCount:0,departureOnly:false,message:'未结预约 1 项；请结束使用或取消预约。'});return {isClear:!!window.__personnelClear,canDepart:blockers.length===0,blockers,managedDepartments,meetingCount:window.__personnelClear?0:1,supplyCount:0,items:window.__personnelClear?[]:[{kind:'rooms',requestId:1,resourceName:room.name,status:'InUse',outstandingQuantity:1}]}},
    listPersonnelAccountOptions:async()=>page([{id:2,username:'new-account',fullName:'张宁',departmentId:'D1',isActive:true,versionNumber:3}]),
    linkPersonnelAccount:input=>{person={...person,canLinkAccount:false,account:{id:2,username:'new-account',fullName:person.employee.fullName,departmentId:'D1',isActive:true,versionNumber:4}};return record('linkPerson',input,person)},
  };
  const queries=new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}});
  const initialPath=mode==='organization'?'/system/organization':mode==='permissions'?'/permissions':mode==='directory'||mode==='people'&&!admin?'/office/directory':mode==='people'?'/office/people':mode==='supplies'?'/office/supplies':'/office/meeting-rooms';
  createRoot(document.getElementById('root')).render(<MemoryRouter initialEntries={[mode==='hub'?'/office/approvals':initialPath]}><QueryClientProvider client={queries}><FileUploadPolicyProvider client={client}><ConfirmationProvider><UnsavedChangesProvider>
    <main className='workspace-content'><h1>公司行政工作台</h1><Routes>
      <Route path='/permissions' element={<AccessControlPage client={client} canManageUsers={true}/>}/>
      <Route path='/office/people' element={<PersonnelPage client={client} user={user}/>}/>
      <Route path='/office/people/:employeeId' element={<PersonnelPage client={client} user={user}/>}/>
      <Route path='/office/directory' element={<PersonnelPage key='directory' client={client} user={user} directoryOnly/>}/>
      <Route path='/system/organization' element={<OrganizationDirectoryPage client={client} user={user}/>}/>
      <Route path='/office/supplies' element={<OfficeSuppliesPage client={client} user={user}/>}/>
      <Route path='/office/approvals' element={<OaApprovalHubPage client={client} user={user}/>}/>
      <Route path='/office/meeting-rooms' element={<MeetingRoomsPage client={client} user={user}/>}/>
    </Routes></main>
  </UnsavedChangesProvider></ConfirmationProvider></FileUploadPolicyProvider></QueryClientProvider></MemoryRouter>);
` }, outfile:path.join(output,"app.js"), bundle:true, format:"esm", platform:"browser", jsx:"automatic", logLevel:"silent" });
const server=http.createServer((request,response)=>{
  const name=new URL(request.url,"http://localhost").pathname.slice(1);
  if(!name){response.setHeader("Content-Type","text/html; charset=utf-8");response.end('<!doctype html><html lang="zh-CN"><meta name="viewport" content="width=device-width, initial-scale=1"><title>公司行政验证</title><link rel="stylesheet" href="/app.css"><div id="root"></div><script type="module" src="/app.js"></script></html>');return;}
  if(!["app.js","app.css"].includes(name)){response.writeHead(404).end();return;}
  response.setHeader("Content-Type",name.endsWith("js")?"text/javascript":"text/css");response.end(fs.readFileSync(path.join(output,name)));
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
let chrome,cdp;
const results=[];
const read=async(page,expression)=>(await evaluate(page,expression,true)).value;
async function waitFor(page,expression){const until=Date.now()+20000;while(Date.now()<until){if(await read(page,`Boolean(${expression})`))return;await delay(60);}throw new Error(`Timed out: ${expression}; ${await read(page,"document.body.innerText.slice(0,2500)")}`);}
async function clickText(page,text,selector="button"){await read(page,`(()=>{const node=[...document.querySelectorAll(${JSON.stringify(selector)})].find(n=>n.getClientRects().length&&n.textContent.trim()===${JSON.stringify(text)});if(!node)throw new Error('Missing button: '+${JSON.stringify(text)});node.click()})()`);await delay(100);}
async function input(page,selector,value){await read(page,`(()=>{const node=document.querySelector(${JSON.stringify(selector)});Object.getOwnPropertyDescriptor(node instanceof HTMLSelectElement?HTMLSelectElement.prototype:node instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,'value').set.call(node,${JSON.stringify(value)});node.dispatchEvent(new Event('input',{bubbles:true}));node.dispatchEvent(new Event('change',{bubbles:true}))})()`);await delay(60);}
async function selectEmployee(page){
  await input(page,'input[role="combobox"]',"张宁");
  await waitFor(page,"document.querySelector('[role=listbox] [role=option]')?.textContent.includes('EMP-001')");
  await read(page,"document.querySelector('[role=listbox] [role=option]').click()");
  await waitFor(page,"!document.querySelector('[role=listbox]') && document.querySelector('input[role=combobox]').value.includes('张宁')");
}
async function audit(page,label){
  await read(page,"document.fonts.ready.then(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true)))))");
  await read(page,"Promise.all(document.getAnimations().filter(animation=>animation.effect?.getTiming().iterations!==Infinity).map(animation=>animation.finished.catch(()=>{})))");
  await evaluate(page,fs.readFileSync(require.resolve("axe-core/axe.min.js"),"utf8"),false);
  const violations=await read(page,"axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}}).then(result=>result.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))})))");
  if(violations.length)await captureScreenshot(page,path.join(output,`${label}-failed.png`));
  assert.deepEqual(violations,[],`${label}: accessibility`);
  const overflow=await read(page,"document.documentElement.scrollWidth > innerWidth + 1 ? [...document.querySelectorAll('body *')].filter(n=>n.getBoundingClientRect().right>innerWidth+1).slice(0,12).map(n=>({tag:n.tagName,class:n.className,width:n.getBoundingClientRect().width,right:n.getBoundingClientRect().right})) : []");
  if(overflow.length)await captureScreenshot(page,path.join(output,`${label}-overflow.png`));
  assert.deepEqual(overflow,[],`${label}: page overflow`);
  assert.equal(await read(page,"[...document.querySelectorAll('.office-workspace')].every(node=>node.dataset.ui==='workspace' && parseFloat(getComputedStyle(node).paddingLeft)>=12)"),true,`${label}: shared workspace spacing`);
  assert.equal(await read(page,"[...document.querySelectorAll('[data-dialog-purpose=content] [data-ui=dialog-body]')].every(n=>n.scrollWidth<=n.clientWidth+1)"),true,`${label}: dialog overflow`);
  assert.deepEqual(await read(page,"window.__officeErrors"),[],`${label}: browser errors`);
  results.push(label);
}
try {
  chrome=await startChrome({browserExecutable:locateChromeForTesting(repo),userDataDir:browserProfile.path,timeoutMs:30000});
  cdp=await CdpClient.connect(chrome.browserWebSocketUrl);
  const page=await createPageSession(cdp);
  const open=async(mode,width,role="admin")=>{
    await page.send("Emulation.setDeviceMetricsOverride",{width,height:960,deviceScaleFactor:1,mobile:false});
    await page.send("Page.navigate",{url:`http://127.0.0.1:${server.address().port}/?mode=${mode}&role=${role}`});
    if(mode==='permissions'){await waitFor(page,"document.querySelector('[role=tablist][aria-label=账号与权限管理]')");await clickText(page,'权限方案');}
    await waitFor(page,"document.querySelector('.office-resource-card, .permission-resource-card, .permission-module-grid, .personnel-card, .organization-node, .oa-hub-queue')");
  };
  for(const width of [1440,1024,768,390,320]){
    for(const mode of ["rooms","supplies"]){
      await open(mode,width);await audit(page,`${mode}-${width}`);
      await captureScreenshot(page,path.join(output,`${mode}-${width}.png`));
      if(mode==="supplies") {
        assert.equal(await read(page,"document.querySelector('.office-secondary-actions').open"),false);
        await clickText(page,"更多操作","summary");await audit(page,`supply-more-actions-${width}`);
        await clickText(page,"库存流水");await waitFor(page,"document.querySelector('.office-history')");
        await read(page,"document.querySelector('[data-dialog-purpose=content] [aria-label=关闭窗口]').click()");
      }
      await clickText(page,mode==="rooms"?"查看日程与预约":"申请借用");
      await waitFor(page,"document.querySelector('[role=dialog]') && !document.querySelector('[data-dialog-purpose=content] [aria-busy=true]')");
      await audit(page,`${mode}-dialog-${width}`);
      if(width===390)await captureScreenshot(page,path.join(output,`${mode}-dialog-${width}.png`));
    }
  }
  for (const mode of ['rooms','supplies']) {
    await open(mode,1024);await clickText(page,mode==='rooms'?'查看日程与预约':'申请借用');await selectEmployee(page);
    await input(page,mode==='rooms'?'input[name="title"]':'textarea[name="purpose"]','重试前的申请');
    await waitFor(page,"document.querySelector('input[type=file]') && !document.querySelector('input[type=file]').disabled");
    await read(page,"(()=>{window.__officeUploadFail=true;const input=document.querySelector('input[type=file]');const files=new DataTransfer();files.items.add(new File(['%PDF-1.7 retry'],'retry.pdf',{type:'application/pdf'}));input.files=files.files;input.dispatchEvent(new Event('change',{bubbles:true}));})()");
    await clickText(page,mode==='rooms'?'提交预约':'提交申请');
    await waitFor(page,"document.body.innerText.includes('模拟附件上传中断') && document.body.innerText.includes('申请身份已锁定')");
    assert(await read(page,"document.querySelector('input[role=combobox]').matches(':disabled')"));
    assert(await read(page,"[...document.querySelectorAll('.permission-fieldset select')].every(node=>node.matches(':disabled'))"));
    await input(page,mode==='rooms'?'input[name="title"]':'textarea[name="purpose"]','重试后的内容');
    await clickText(page,mode==='rooms'?'提交预约':'提交申请');
    await waitFor(page,"!document.querySelector('[data-dialog-purpose=content]')");
    assert.equal(await read(page,"window.__officeCalls.filter(call=>call.name==='createBooking'||call.name==='createSupplyRequest').length"),1);
    assert.equal(await read(page,"window.__officeCalls.find(call=>call.name==='createBooking'||call.name==='createSupplyRequest').input.body.employeeId"),1);
    results.push(mode+'-retry-keeps-applicant');
  }
  await open("rooms",1024,"employee");assert.equal(await read(page,"document.body.innerText.includes('添加会议室')"),false);
  await clickText(page,"查看日程与预约");await input(page,'input[name="title"]',"跨部门项目沟通");
  await clickText(page,"提交预约");await waitFor(page,"window.__officeCalls.some(c=>c.name==='createBooking') && !document.querySelector('[data-dialog-purpose=content]')");
  const booking=await read(page,"window.__officeCalls.find(c=>c.name==='createBooking').input.body");
  assert.match(booking.requestKey,/^[0-9a-f-]{36}$/);assert.match(booking.startsAt,/Z$/);assert.equal(booking.title,"跨部门项目沟通");results.push("employee-booking");
  await clickText(page,"预约记录与审批");await waitFor(page,"document.querySelector('.office-request-card')");assert.equal(await read(page,"[...document.querySelectorAll('button')].some(b=>b.textContent.trim()==='批准')"),false);results.push("employee-permissions");
  await open("rooms",1024);await clickText(page,"预约记录与审批");await waitFor(page,"document.querySelector('.office-request-card')");await clickText(page,"批准");
  await clickText(page,"批准","[data-dialog-purpose=content] button");await waitFor(page,"window.__officeCalls.some(c=>c.name==='approveBooking')");
  assert.equal((await read(page,"window.__officeCalls.find(c=>c.name==='approveBooking').input.body")).expectedVersion,1);results.push("admin-approval");
  await open("supplies",390);await clickText(page,"补充库存");await input(page,'textarea[name="note"]',"采购入库");await input(page,'input[name="quantity"]',"8");await clickText(page,"确认入库");
  await waitFor(page,"window.__officeCalls.some(c=>c.name==='restock')");assert.equal((await read(page,"window.__officeCalls.find(c=>c.name==='restock').input.body")).quantity,8);results.push("stock-replenishment");
  await open("supplies",390);await clickText(page,"申请借用");await input(page,'textarea[name="purpose"]',"保留草稿");await read(page,"document.querySelector('[data-dialog-purpose=content] [aria-label=关闭窗口]').click()");
  await waitFor(page,"document.querySelector('[data-dialog-purpose=confirmation]')");await audit(page,"nested-discard-confirmation");await clickText(page,"取消","[data-dialog-purpose=confirmation] button");assert.equal(await read(page,"document.querySelector('textarea[name=purpose]').value"),"保留草稿");
  await open("permissions",1440);await waitFor(page,"document.querySelector('.permission-template-meta-grid input')?.value === '公司员工'");await audit(page,"office-permission-modules");await captureScreenshot(page,path.join(output,"permission-modules.png"));
  await input(page,'select[aria-label="模块分类"]','行政与人事');
  await read(page,"document.querySelector('input[aria-label=\"会议室预约：审批\"]').click()");
  await read(page,"(()=>{const select=document.querySelector('select[aria-label=\"会议室预约审批数据范围\"]');select.value='company';select.dispatchEvent(new Event('change',{bubbles:true}))})()");
  await clickText(page,"保存方案");await waitFor(page,"window.__officeCalls.some(c=>c.name==='savePermissions')");
  const grants=await read(page,"window.__officeCalls.find(c=>c.name==='savePermissions').input.body.grants");
  assert(grants.some(g=>g.resourceKey==='office.rooms'&&g.action==='approve'&&g.dataScope==='company'));assert(grants.some(g=>g.resourceKey==='office.supplies'&&g.action==='create'));results.push("permission-module-save");
  await page.send("Emulation.setDeviceMetricsOverride",{width:390,height:960,deviceScaleFactor:1,mobile:false});await audit(page,"office-permission-modules-mobile");
  for(const width of [1440,1024,768,390,320]){
    await open("people",width);await audit(page,`people-${width}`);await captureScreenshot(page,path.join(output,`people-${width}.png`));
    await clickText(page,"人员档案");await waitFor(page,"document.querySelector('.personnel-facts')");await audit(page,`people-detail-${width}`);
    if(width===390)await captureScreenshot(page,path.join(output,"people-detail-390.png"));
  }
  await open("people",390,"employee");assert.equal(await read(page,"document.body.innerText.includes('入职登记') || document.body.innerText.includes('人员档案') || document.body.innerText.includes('13800000000')"),false);results.push("personnel-directory-privacy");
  await open("people",1024);await clickText(page,"入职登记");await input(page,'input[name="employeeNumber"]',"EMP-002");await input(page,'input[name="fullName"]',"李明");await input(page,'input[name="jobTitle"]',"运营专员");
  await audit(page,"personnel-hire-form");await read(page,"(()=>{const button=[...document.querySelectorAll('button')].find(n=>n.textContent.trim()==='登记入职');button.click();button.click()})()");
  await waitFor(page,"window.__officeCalls.some(c=>c.name==='createPerson') && document.querySelector('.personnel-facts')");
  assert.equal((await read(page,"window.__officeCalls.filter(c=>c.name==='createPerson')")).length,1);results.push("personnel-hire-single-submit");
  await clickText(page,"关联账号");await waitFor(page,"document.querySelector('.personnel-account-list input')");await read(page,"document.querySelector('.personnel-account-list input').click()");await clickText(page,"确认关联");
  await waitFor(page,"window.__officeCalls.some(c=>c.name==='linkPerson')");assert.equal((await read(page,"window.__officeCalls.find(c=>c.name==='linkPerson').input.body")).expectedAccountVersion,3);results.push("personnel-account-link");
  await open("people",390);await clickText(page,"人员档案");await waitFor(page,"document.querySelector('.personnel-facts')");await clickText(page,"编辑档案");await input(page,'input[name="workPhone"]',"分机 1002");
  await read(page,"window.__personnelConflict=true");await clickText(page,"保存档案");await waitFor(page,"document.body.innerText.includes('记录已被其他人修改')");assert.equal(await read(page,"document.querySelector('input[name=workPhone]').value"),"分机 1002");results.push("personnel-conflict-keeps-draft");
  await clickText(page,"保存档案");await waitFor(page,"window.__officeCalls.some(c=>c.name==='updatePerson') && !document.querySelector('input[name=workPhone]')");
  assert(await read(page,"document.querySelector('a[href*=\"change=Confirm\"]')?.textContent==='申请转正'"));
  assert(await read(page,"document.querySelector('a[href*=\"change=Depart\"]')?.getAttribute('href').includes('employeeId=1')"));
  assert.equal(await read(page,"[...document.querySelectorAll('button')].some(n=>['办理转正','办理调岗','办理离职'].includes(n.textContent.trim()))"),false);results.push("personnel-changes-use-approval-routes");
  await open("people",1024);await clickText(page,"人员档案");await waitFor(page,"document.querySelector('.personnel-facts')");await clickText(page,"任职与操作记录");await waitFor(page,"document.querySelector('.office-history li')");await audit(page,"personnel-history");
  await clickText(page,"交接事项");await waitFor(page,"document.querySelector('.personnel-clearance a[href*=requestId]')");await read(page,"document.querySelector('.personnel-clearance a[href*=requestId]').click()");await waitFor(page,"document.querySelector('.office-request-card')");
  assert(await read(page,"window.__officeCalls.some(c=>c.name==='listBookings' && c.input.requestId===1 && c.input.mineOnly===false)"));results.push("personnel-clearance-opens-exact-request");
  await open("permissions",390);await input(page,'select[aria-label="模块分类"]','行政与人事');await waitFor(page,"document.querySelector('input[aria-label=\"人员信息管理：人事档案与记录\"]')");
  await read(page,"document.querySelector('input[aria-label=\"人员信息管理：人事档案与记录\"]').click()");await clickText(page,"保存方案");await waitFor(page,"window.__officeCalls.some(c=>c.name==='savePermissions')");
  assert(await read(page,"window.__officeCalls.find(c=>c.name==='savePermissions').input.body.grants.some(g=>g.resourceKey==='office.people' && g.action==='view-details')"));await audit(page,"personnel-permission-module-save");
  for(const width of [1024,390]){
    await open("rooms",width,"unlinked");await clickText(page,"查看日程与预约");
    assert(await read(page,"[...document.querySelectorAll('button')].find(n=>n.textContent.trim()==='提交预约').disabled"));
    await selectEmployee(page);await input(page,'input[name="title"]',"行政登记例会");
    await audit(page,`local-booking-${width}`);await captureScreenshot(page,path.join(output,`local-booking-${width}.png`));
    await clickText(page,"提交预约");await waitFor(page,"window.__officeCalls.some(c=>c.name==='createBooking')");
    assert.equal((await read(page,"window.__officeCalls.find(c=>c.name==='createBooking').input.body")).employeeId,1);
    await clickText(page,"预约记录与审批");await waitFor(page,"document.querySelector('.office-request-card')");
    assert.equal(await read(page,"[...document.querySelectorAll('button')].some(n=>n.textContent.trim()==='批准')"),true);results.push(`local-booking-submit-${width}`);
    await open("supplies",width,"unlinked");await clickText(page,"申请借用");
    await selectEmployee(page);await input(page,'textarea[name="purpose"]',"培训使用");
    await audit(page,`local-supply-${width}`);await clickText(page,"提交申请");await waitFor(page,"window.__officeCalls.some(c=>c.name==='createSupplyRequest')");
    assert.equal((await read(page,"window.__officeCalls.find(c=>c.name==='createSupplyRequest').input.body")).employeeId,1);results.push(`local-supply-submit-${width}`);
    await clickText(page,"领用记录与审批");await waitFor(page,"document.querySelector('.office-request-card')");
    assert.equal(await read(page,"document.querySelector('select[aria-label=申请状态]').value"),"Pending");results.push(`local-admin-records-${width}`);
  }
  for(const role of ['unlinked','employee']) {
    await open('hub',390,role);await waitFor(page,"document.querySelectorAll('.oa-hub-queue li').length===2");
    assert.equal(await read(page,"[...document.querySelectorAll('.oa-hub-queue h3')].filter(title=>['会议室预约','物品领用'].includes(title.textContent.trim())).length"),2);
    await audit(page,`resource-hub-${role}`);await captureScreenshot(page,path.join(output,`resource-hub-${role}.png`));
    await read(page,"document.querySelector('.oa-hub-queue li a').click()");await waitFor(page,"document.querySelector('.office-request-card')");
    assert(await read(page,"window.__officeCalls.some(c=>c.name==='listBookings'&&c.input.requestId===1)"));results.push(`resource-hub-navigation-${role}`);
  }
  await open("people",1024,"unlinked");await clickText(page,"人员档案");await waitFor(page,"document.querySelector('.personnel-facts')");
  assert.equal(await read(page,"[...document.querySelectorAll('button')].some(n=>n.textContent.trim()==='关联账号')"),false);
  await clickText(page,"交接事项");await waitFor(page,"document.querySelector('.personnel-clearance a')");
  assert(await read(page,"document.querySelector('a[href*=\"change=Depart\"]') !== null"));
  await audit(page,"local-departure-blocked-without-account");
  await open("people",1024,"unlinked");await clickText(page,"人员档案");await waitFor(page,"document.querySelector('.personnel-facts')");await clickText(page,"交接事项");
  await waitFor(page,"document.querySelector('.personnel-clearance')");await read(page,"[...document.querySelectorAll('.personnel-clearance a')].find(n=>n.textContent==='全部预约记录').click()");
  await waitFor(page,"window.__officeCalls.some(c=>c.name==='listBookings'&&c.input.employeeId===1)");results.push("local-employee-clearance-navigation");
  await runPersonnelOrganizationUi({page,open,read,waitFor,clickText,input,audit,results,output,captureScreenshot});
  await runAdministrationMaintenanceUi({page,open,read,waitFor,clickText,input,audit,results,output,captureScreenshot});
  fs.writeFileSync(path.join(output,"summary.json"),JSON.stringify({passed:results.length,results},null,2));
  process.stdout.write(`Office UI contracts passed (${results.length} cases).\n`);
} finally {cdp?.close();if(chrome)await closeChrome(chrome.browserWebSocketUrl,chrome.process);await new Promise(resolve=>server.close(resolve));}
