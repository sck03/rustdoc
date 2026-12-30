export function documentEditorUiFixture(source) {
  return `
import ${source("styles/index.css")};
import ${source("styles/workspaces.css")}; import ${source("styles/responsive.css")};
import React from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { MemoryRouter, Routes, Route, useLocation, useNavigate } from 'react-router';
import { mockIPC } from '@tauri-apps/api/mocks';
import { PermissionAccessProvider } from ${source("app/PermissionAccessContext.tsx")};
import { permissionResources, permissionActions } from ${source("app/permissionCatalog.ts")};
import { ConfirmationProvider } from ${source("ui/ConfirmationProvider.tsx")};
import { UnsavedChangesProvider, useConfirmUnsavedChanges } from ${source("ui/unsavedChangesGuard.tsx")};
import { InvoiceEditorPage } from ${source("features/invoices/InvoiceEditorPage.tsx")};
import { PaymentEditorPage } from ${source("features/payments/PaymentEditorPage.tsx")};
import { MasterDataEditorRoute } from ${source("features/master-data/MasterDataPages.tsx")};
import { getMasterDataConfig } from ${source("features/master-data/masterDataConfigs.ts")};
import { SettingsPage } from ${source("features/settings/SettingsPage.tsx")};
import { BackupRecoveryPage } from ${source("features/settings/BackupRecoveryPage.tsx")};
import { SystemMaintenancePage } from ${source("features/settings/SystemMaintenancePage.tsx")};
import { ReportExportDefaultsPanel } from ${source("features/reports/ReportExportDefaultsPanel.tsx")};
import { useReportExportDefaults } from ${source("features/reports/useReportExportDefaults.ts")};
import { ApiError } from ${source("api/index.ts")};
import { createEmptyInvoice } from ${source("features/invoices/invoiceModel.ts")};
import { createEmptyInvoiceItem } from ${source("features/invoices/invoiceItemsEditorModel.ts")};
import { createEmptyPayment } from ${source("features/payments/paymentModel.ts")};
import { setNestedValue } from ${source("features/settings/settingsValueUtils.ts")};
const params=new URLSearchParams(location.search), mode=params.get('mode')||'new', readonly=params.get('role')==='reader';
const date='2026-09-11';
window.__calls=[]; window.__errors=[]; window.__failCustomOption=false;
if(params.has('payment-output')) {
  window.isTauri=true; window.__pdfDialogCount=0;
  mockIPC(command=>{if(command!=='select_save_pdf_path')throw new Error('Unexpected fixture IPC: '+command);window.__pdfDialogCount++;return new Promise(resolve=>{window.__finishPdfDialog=resolve;});});
}
addEventListener('error',event=>window.__errors.push(event.message));
addEventListener('unhandledrejection',event=>window.__errors.push(String(event.reason)));
const provider=params.get('provider')||'Sqlite';
let settings={revision:0,email:{documentEmailSubjectTemplate:'',documentEmailBodyTemplate:'',smtpHost:'mail.example.test',smtpPort:587,password:''},webDav:{url:'',password:'',enabled:false},batchExport:{items:[],mergePdf:false,zipAfterExport:false,outputFileNamePattern:'发票号',outputFolderPattern:'发票号'},system:{defaultExportDirectory:'',databaseProvider:provider,sqliteDatabaseFileName:'exportdoc-native.db',logRetentionDays:30,logRetainedFileCount:14,itemEntryBlankRowCount:3,itemEntrySpareColumnCount:Number(params.get('spares')||0),documentFieldLabels:params.has('renamed')
  ?{invoice:{spare1:'船名航次'},item:{spare1:'材质规格',spare10:'客户货号'},payment:{spare1:'费用归属'}}:{invoice:{},item:{},payment:{}}}};
let invoice={...createEmptyInvoice(date),id:7,invoiceNo:'INV-2026-091',customerNameEN:'NORTHSTAR TRADING',exporterNameEN:'BRIDGE EXPORT',exporterNameCN:'示例出口公司',currency:'USD',rowVersion:1,
  items:[{...createEmptyInvoiceItem(7),styleNo:'STYLE-091',styleName:'COTTON SHIRT',quantity:"5",unitPrice:"10",totalPrice:"50",spare10:params.has('populated')?'保留原始备注':''}],totalAmount:"50"};
if(params.has('rows')) { invoice.items=Array.from({length:Number(params.get('rows'))},(_,index)=>({...invoice.items[0],id:index+1,styleNo:'STYLE-'+(index+1)}));invoice.totalAmount=String(invoice.items.length*50); }
let payment={...createEmptyPayment(date),id:9,invoiceNo:'PAY-2026-091',paymentMethod:'电汇',receiptDate:date,rowVersion:1};
const invoices=new Map([[7,invoice]]), masters=new Map();
const invoiceFor=id=>{if(!invoices.has(id))invoices.set(id,{...invoice,id,invoiceNo:'INV-'+id,rowVersion:1,items:invoice.items.map(item=>({...item,invoiceId:id}))});return invoices.get(id);};
const masterFor=(kind,id)=>{const key=kind+':'+id,config=getMasterDataConfig(kind);if(!masters.has(key))masters.set(key,{...config.emptyRecord(),id,[config.primaryField]:'MASTER-'+kind+'-'+id,rowVersion:'native:1'});return masters.get(key);};
const custom={PaymentMethod:['支票','电汇','预付'],PaymentPayerName:[],Currency:['USD','CNY'],SupervisionMode:['一般贸易'],PaymentTerms:['T/T']};
const record=(name,input,result)=>{window.__calls.push({name,input});return Promise.resolve(structuredClone(result))};
const page=items=>({items,pageNumber:1,pageSize:50,totalCount:items.length,totalPages:1,hasNextPage:false,hasPreviousPage:false});
window.__invoiceSaves=[];
const saveInvoice=(name,input,init)=>{
  const id=name==='createInvoice'?7:input.id;
  invoice={...input.body,id,rowVersion:(invoiceFor(id).rowVersion||0)+1};invoices.set(id,invoice);
  const response=record(name,input,{id,invoice,isUpdate:name==='updateInvoice'});
  if(!window.__delayInvoiceSave)return response;
  return new Promise((resolve,reject)=>window.__invoiceSaves.push({signal:init?.signal,resolve:()=>resolve(response),reject}));
};
window.__finishInvoiceSave=(index=0)=>window.__invoiceSaves[index].resolve();
const conflict=()=>new ApiError(409,'Conflict',JSON.stringify({code:'ConcurrencyConflict',message:'数据已被其他用户更新，请重新加载最新设置后再保存。'}));
let backupPlan={revision:0,plan:{enabled:false,frequency:'Daily',time:'02:00',weekday:1,retentionCount:14,retentionDays:0,replicaMode:'None',s3:{endpoint:'',region:'us-east-1',bucket:'',prefix:'ExportDocManager',accessKeyId:'',addressing:'virtualHost'}},encryptionPasswordSet:false,webDavPasswordSet:false,s3SecretAccessKeySet:false,s3SessionTokenSet:false,s3Available:true,timeZone:'Asia/Shanghai',nextRunAt:null,runningJobId:null,lastRunAt:null,lastResult:'NotRun',lastError:''};
const backupStatus=()=>({...backupPlan,settingsRevision:settings.revision,webDav:{enabled:settings.webDav.enabled,url:settings.webDav.url,userName:settings.webDav.userName||''}});
const savePayment=(name,input)=>{
  if(name==='updatePayment'&&input.body.rowVersion!==payment.rowVersion)return Promise.reject(conflict());
  payment={...input.body,id:9,rowVersion:(payment.rowVersion||0)+1};return record(name,input,{id:9,payment});
};
const client={
  getBackupPlan:()=>record('getBackupPlan',{},backupStatus()),
  listRecoveryArchives:input=>record('listRecoveryArchives',input,{items:[],page:1,pageSize:input.pageSize,totalCount:0}),
  saveBackupPlan:input=>{
    const body=input.body;if(body.expectedRevision!==backupPlan.revision||body.expectedSettingsRevision!==settings.revision)return Promise.reject(conflict());
    backupPlan={...backupPlan,revision:backupPlan.revision+1,plan:structuredClone(body.plan),encryptionPasswordSet:backupPlan.encryptionPasswordSet||Boolean(body.encryptionPassword),s3SecretAccessKeySet:body.s3SecretAccessKey===null?backupPlan.s3SecretAccessKeySet:Boolean(body.s3SecretAccessKey),s3SessionTokenSet:body.s3SessionToken===null?backupPlan.s3SessionTokenSet:Boolean(body.s3SessionToken),webDavPasswordSet:body.webDavPassword===null?backupPlan.webDavPasswordSet:Boolean(body.webDavPassword)};
    settings={...settings,revision:settings.revision+1,webDav:{...body.webDav,password:''}};
    return record('saveBackupPlan',input,backupStatus());
  },
  runBackupPlan:()=>record('runBackupPlan',{}, {jobId:'backup-fixture',status:'Succeeded'}),
  testBackupReplica:()=>record('testBackupReplica',{}, {jobId:'replica-fixture',status:'Succeeded'}),
  getJob:input=>record('getJob',input,{jobId:input.jobId,status:'Succeeded',title:'灾备验证',detailText:'任务已完成',errorMessage:''}),
  getHealth:()=>window.__failHealth?Promise.reject(new Error('运行状态暂时不可用')):record('getHealth',{}, {databaseProvider:provider==='PostgreSQL'?'当前是数据库共享模式（PostgreSQL）':'当前是单机模式（SQLite）',databaseProviderKey:provider==='PostgreSQL'?'postgresql':'sqlite'}),
  listDatabaseBackups:()=>record('listDatabaseBackups',{}, {backupRoot:'App_Data/Backups',backups:[]}),
  listPostgreSqlPhysicalBackups:()=>record('listPostgreSqlPhysicalBackups',{}, {status:{postgreSqlConfigured:true,toolsReady:true},backups:[]}),
  getServerMigrationStatus:()=>record('getServerMigrationStatus',{}, {supported:true,toolsReady:true,pendingRestore:false}),
  cleanupSystemLogs:()=>record('cleanupSystemLogs',{}, {message:'日志清理已完成。'}),
  testEmailConnection:()=>record('testEmailConnection',{}, {message:'邮件连接正常。'}),
  getInvoice:input=>window.__failInvoiceReadId===input.id?Promise.reject(new Error('发票读取失败')):record('getInvoice',input,invoiceFor(input.id)),listInvoiceStatusHistory:()=>Promise.resolve([]),
  deleteInvoice:input=>record('deleteInvoice',input,{success:true,message:'已删除'}),
  createInvoice:(input,init)=>saveInvoice('createInvoice',input,init),updateInvoice:(input,init)=>saveInvoice('updateInvoice',input,init),
  getPayment:input=>{if(window.__failPaymentReload){window.__failPaymentReload=false;return Promise.reject(new Error('付款读取失败'));}return record('getPayment',input,payment);},
  createPayment:input=>savePayment('createPayment',input),updatePayment:input=>savePayment('updatePayment',input),
  getSettings:()=>{if(window.__failSettingsReload){window.__failSettingsReload=false;return Promise.reject(new Error('设置读取失败'));}return record('getSettings',{}, {settings,canManageSettings:!readonly});},
  updateSettings:input=>{
    if(readonly)return Promise.reject(new ApiError(403,'Forbidden',''));
    if(input.body.settings.revision!==settings.revision)return Promise.reject(conflict());
    settings={...structuredClone(input.body.settings),revision:settings.revision+1};
    return record('updateSettings',input,{success:true,settings,message:'设置已保存。',requiresRestart:false});
  },
  listCustomOptions:input=>record('listCustomOptions',input,{optionType:input.optionType,options:custom[input.optionType]||[],allowCustomValues:true}),
  saveCustomOption:input=>{
    window.__calls.push({name:'saveCustomOption',input});
    if(window.__failCustomOption){window.__failCustomOption=false;return Promise.reject(new Error('候选项服务暂时不可用'));}
    const values=custom[input.optionType]??=[];if(!values.some(value=>value.toLowerCase()===input.body.value.toLowerCase()))values.push(input.body.value);
    return Promise.resolve({optionType:input.optionType,options:[...values],allowCustomValues:true});
  },
  listUnits:()=>Promise.resolve([]),listProducts:()=>Promise.resolve(page([])),
  listCustomersPage:()=>Promise.resolve(page([])),listExportersPage:()=>Promise.resolve(page([])),listPayeesPage:()=>Promise.resolve(page([])),
  listReportTemplates:input=>record('listReportTemplates',input,params.has('payment-output')?[{reportType:'PaymentVoucher',templatePath:'Templates/Internal/payment_voucher_template.dtpl',displayName:'付款单',withSealDefault:false}]:[]),
  startPaymentVoucherPdfSaveToPathJob:input=>record('startPaymentVoucherPdfSaveToPathJob',input,{jobId:'fixture-pdf'}),
  reviewInvoice:input=>record('reviewInvoice',input,{ready:true,issues:[]}),
};
for(const [kind,type] of [['customers','Customer'],['exporters','Exporter'],['payees','Payee'],['products','Product'],['ports','Port'],['units','Unit']]){
  client['get'+type]=input=>window.__failMasterRead===kind+':'+input.id?Promise.reject(new Error('主数据读取失败')):record('get'+type,input,masterFor(kind,input.id));
  client['update'+type]=input=>{const saved={...input.body,id:input.id,rowVersion:'native:2'};masters.set(kind+':'+input.id,saved);return record('update'+type,input,saved);};
  client['delete'+type]=input=>record('delete'+type,input,{success:true,message:'已删除'});
}
const queries=new QueryClient({defaultOptions:{queries:{retry:false,refetchOnWindowFocus:false},mutations:{retry:false}}});
window.__reloadOptions=()=>queries.invalidateQueries({queryKey:['custom-options']});
window.__updateDefaultSpares=async count=>{settings.system.itemEntrySpareColumnCount=count;await queries.invalidateQueries({queryKey:['settings']});};
window.__renameField=async(group,key,name)=>{settings.system.documentFieldLabels[group][key]=name;await queries.invalidateQueries({queryKey:['settings']});};
window.__changeSettingOnServer=(path,value)=>{settings=structuredClone(settings);setNestedValue(settings,path,value);settings.revision++;};
window.__changeBackupPlanOnServer=()=>{backupPlan={...backupPlan,revision:backupPlan.revision+1};};
window.__changePaymentOnServer=patch=>{payment={...payment,...patch,rowVersion:payment.rowVersion+1};};
function LocationProbe(){const current=useLocation(),navigate=useNavigate(),confirm=useConfirmUnsavedChanges();window.__navigate=navigate;window.__navigateGuarded=async target=>{if(await confirm('离开当前页面'))navigate(target);};window.__route=current.pathname+current.search;return null;}
function ExportDefaultsFixture(){
  const query=useQuery({queryKey:['settings'],queryFn:()=>client.getSettings()});
  const defaults=useReportExportDefaults({client,response:query.data,onFeedback:message=>{window.__feedback=message;}});
  return <ReportExportDefaultsPanel {...defaults} isBusy={defaults.isBusy||query.isFetching} canManageSettings={!readonly} templates={[]}/>;
}
const grants=['document.invoices','document.payments','document.master-data','document.custom-options','document.reports','document.excel'].map(moduleKey=>({moduleKey,accessLevel:readonly?'view':'manage'}));
const permissions=Object.values(permissionResources).flatMap(resourceKey=>Object.values(permissionActions).map(action=>({resourceKey,action,dataScope:'all'})));
permissions.push(...grants.flatMap(({moduleKey})=>(readonly?['view']:['view','operate','manage']).map(action=>({resourceKey:moduleKey,action,dataScope:'all'}))));
permissions.push({resourceKey:'system.email-policy',action:'configure',dataScope:'all'},{resourceKey:'common.exchange-rates',action:'view',dataScope:'all'});
const entry=mode==='master'?'/master-data/'+(params.get('entity')||'payees')+'/1':mode==='payment'?'/payments/9':mode==='payment-new'?'/payments/new':mode==='settings'?(params.get('path')||'/settings')+'?'+new URLSearchParams({section:params.get('section')||'documentDefaults',group:params.get('group')||'invoice'}):mode==='export-defaults'?'/export-defaults':mode==='edit'?'/invoices/7':'/invoices/new';
const settingsProps={client,canManageSettings:!readonly,canManageUsers:!readonly&&!params.has('desktop'),canUseDocumentWorkspace:params.get('edition')!=='Sales',isDesktopRuntime:params.has('desktop'),productName:'单据工作台'};
createRoot(document.getElementById('root')).render(<MemoryRouter initialEntries={[entry]}><QueryClientProvider client={queries}>
  <PermissionAccessProvider grants={grants} permissions={permissions} subject={{id:1,companyScope:'DEMO',departmentId:'OFFICE'}} canManageSettings={!readonly}><ConfirmationProvider><UnsavedChangesProvider>
    <main className='workspace-content'><h1>单据工作台</h1><LocationProbe/><Routes>
      <Route path='/invoices/new' element={<InvoiceEditorPage client={client} businessDate={date} mode='new'/>}/>
      <Route path='/invoices/:invoiceId' element={<InvoiceEditorPage client={client} businessDate={date} mode='edit'/>}/>
      <Route path='/payments/:paymentId' element={<PaymentEditorPage client={client} businessDate={date} mode='edit'/>}/>
      <Route path='/payments/new' element={<PaymentEditorPage client={client} businessDate={date} mode='new'/>}/>
      <Route path='/master-data/:entityKey/:recordKey' element={<MasterDataEditorRoute client={client} mode='edit'/>}/>
      <Route path='/settings' element={<SettingsPage {...settingsProps}/>}/>
      <Route path='/system/backup' element={<BackupRecoveryPage {...settingsProps}/>}/>
      <Route path='/system/maintenance' element={<SystemMaintenancePage {...settingsProps}/>}/>
      <Route path='/export-defaults' element={<ExportDefaultsFixture/>}/>
      <Route path='*' element={<p>已返回列表</p>}/>
    </Routes></main>
  </UnsavedChangesProvider></ConfirmationProvider></PermissionAccessProvider>
</QueryClientProvider></MemoryRouter>);
`;
}
