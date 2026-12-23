// Editable report documents. All geometry is in millimetres at this authoring
// boundary; the shared model stores integer hundredths of a millimetre.
const sans = "Noto Sans CJK SC", serif = "Noto Serif CJK SC";
const mm = n => Math.round(n * 100);
const border = { color: "#000000", widthPx: 0.6, style: "Solid", top: true, right: true, bottom: true, left: true };
const noBorder = { ...border, widthPx: 0, style: "None" };
function document(reportType, landscape = false, font = sans) {
  return {
    version: 3, astKind: "ReportDocument", coordinateUnit: "hundredth-mm", contractVersion: "3.0", reportType,
    page: { size: "A4", orientation: landscape ? "Landscape" : "Portrait", widthHundredthMm: mm(landscape ? 297 : 210), heightHundredthMm: mm(landscape ? 210 : 297), marginTopHundredthMm: 1000, marginRightHundredthMm: 1000, marginBottomHundredthMm: 1000, marginLeftHundredthMm: 1000, fontFamily: font, fontSizePt: 9 },
    grid: { enabled: true, snap: true, sizeHundredthMm: 100 },
    layers: ["Header", "Body", "Footer", "Overlay"].map(role => ({ id: role.toLowerCase(), name: {Header:"页眉",Body:"主体",Footer:"页脚",Overlay:"覆盖层"}[role], role, visible: true, locked: false, print: { repeatOnEveryPage: role === "Header" || role === "Footer", keepTogether: role !== "Body", pinToPageBottom: false, minHeightHundredthMm: 0 }, elements: [] })),
  };
}
function element(id, type, x, y, w, h, value, size = 9, align = "Left", bold = false, font = sans) {
  return { id, label: id, type, xHundredthMm:mm(x), yHundredthMm:mm(y), widthHundredthMm:mm(w), heightHundredthMm:mm(Math.max(4,h)), rotationDeg:0, zIndex:0, visible:true, locked:false, outputEnabled:true,
    style: { fontFamily:font, fontSizePt:size, bold, align, verticalAlign:"Top", color:"#000000", backgroundColor:"#ffffff", borderColor:"#000000", borderWidthPx:0, borderStyle:"None", paddingHundredthMm:30 }, ...value };
}
const text = (id, value, x,y,w,h,size=9,align="Left",bold=false,font=sans) => element(id,"Text",x,y,w,h,{text:value},size,align,bold,font);
const field = (id, path, x,y,w,h,size=9,align="Left",bold=false,font=sans) => element(id,"Field",x,y,w,h,{fieldPath:path,fallbackText:""},size,align,bold,font);
const seal = (id,path,x,y,w,h) => element(id,"Image",x,y,w,h,{sourceKind:"Field",purpose:"Stamp",fieldPath:path,resourceId:"",altText:"",hideWhenSourceEmpty:true});
// y is the printed line position; the editor box follows the 4 mm contract.
const rule = (id,x,y,w) => ({...element(id,"Line",x,y-2,w,4,{direction:"Horizontal"}),style:{borderColor:"#000000",borderWidthPx:0.8,borderStyle:"Dashed"}});
function pageNumber(x=95,y=280) { return element("page-number","PageNumber",x,y,25,5,{format:"CurrentOfTotal",prefix:"",suffix:""},7,"Center"); }
function cell(id, value, span=1, options={}) {
  return { id, colSpan:span, rowSpan:1, contentKind:"Text", text:value, label:"", fieldPath:"", fallbackText:"", verticalText:false, checkboxOptions:[], style:{}, ...options };
}
const binding = (id,path,span=1,options={}) => cell(id,"",span,{contentKind:"Field",fieldPath:path,...options});
function grid(id,x,y,w,widths,rows,size=9,font=serif,lines=true) {
  const h = rows.reduce((sum,row)=>sum+row[0],0);
  return element(id,"Flow",x,y,w,h,{flowKind:"Grid",block:{ id:`${id}-block`,type:"Grid",title:"", columns:widths.map((n,i)=>({id:`${id}-c${i}`,widthPercent:n})), rows:rows.map(([height,cells],i)=>({id:`${id}-r${i}`,heightMm:height,cells})), border:lines?border:noBorder, defaultCellStyle:{fontSizePt:size,align:"Left",verticalAlign:"Middle",marginTopMm:0.6,marginBottomMm:0.6,marginLeftMm:1,marginRightMm:1}}},size,"Left",false,font);
}
const part = (kind,value) => ({kind,...(kind==="Field"?{fieldPath:value}:kind==="Text"?{text:value}:{})});
const F = value => part("Field",value), T = value => part("Text",value), NL = () => part("LineBreak");
function column(id,title,path,width,align="Left",parts=null) {
  return {id,title,fieldPath:path,widthMm:width,align,headerGroupSpan:1,contentKind:parts?"Composite":"Field", ...(parts?{content:parts.map((p,i)=>({id:`${id}-p${i}`,...p}))}:{})};
}
function table(id,x,y,w,columns,size=8,first=12,next=12) {
  return element(id,"Flow",x,y,w,190,{flowKind:"DetailTable",block:{id:`${id}-block`,type:"DetailTable",title:"",sourcePath:"Invoice.Items",repeatMode:"ScribanFor",columns,print:{repeatHeaderOnPageBreak:true,keepRowsTogether:true,firstPageRows:first,continuationPageRows:next},headerStyle:{fontSizePt:size,bold:true,align:"Center"},bodyStyle:{fontSizePt:size},border}},size);
}
function summary(table,cells,label="TOTAL:") {
  table.block.summaryRow={label,labelColumnSpan:1,style:{fontSizePt:7,bold:true},cells:Object.entries(cells).map(([columnId,fieldPath])=>({columnId,contentKind:"Field",fieldPath,text:""}))};
}
function customerFields(id, y, width) {
  const size = 8, nameHeight = 6;
  return [
    field(id, "Customer.CustomerNameEN", 15, y, width, nameHeight, size),
    field(`${id}-address`, "Customer.AddressEN", 15, y + nameHeight, width, 11, size),
  ];
}
function commercialHeader(d,title) {
  d.layers[0].elements=[
    field("company","Exporter.ExporterNameEN",15,16,180,7,12,"Center",true),
    field("company-address","Exporter.AddressEN",15,23,180,8,7,"Center"),
    text("title",title,15,33,180,7,11,"Center",true),
    text("to","TO: M/S",15,42,85,5,8),
    ...customerFields("customer", 47, 122),
    text("invoice-label","Invoice No.:",143,44,19,5,7,"Right"),field("invoice-no","Invoice.InvoiceNo",163,44,32,5,7,"Right"),
    text("contract-label","Contract No.:",143,50,19,5,7,"Right"),field("contract-no","Invoice.ContractNo",163,50,32,5,7,"Right"),
    text("date-label","Date:",143,56,19,5,7,"Right"),field("invoice-date","Invoice.InvoiceDate",163,56,32,5,7,"Right"),
  ];
  d.layers[2].elements=[pageNumber()];
  const final={id:"final",name:"末页签章",role:"Footer",visible:true,locked:false,print:{repeatOnEveryPage:false,keepTogether:true,pinToPageBottom:false,minHeightHundredthMm:0},elements:[seal("seal","doc_seal_path",122,232.5,56,35)]};
  d.layers.push(final);
}
function invoice() {
  const d=document("ExportDocument"); commercialHeader(d,"INVOICE");
  d.layers[0].elements.push(
    text("loading-label","From:",15,65,11,5,7),field("loading","Invoice.PortOfLoading",26,65,79,5,7),rule("loading-rule",26,70,79),
    text("destination-label","To:",105,65,10,5,7),field("destination","Invoice.PortOfDestination",115,65,80,5,7),rule("destination-rule",115,70,80),
    text("terms-label","Payment Terms:",15,71,21,5,7),field("terms","Invoice.PaymentTerms",36,71,69,5,7),rule("terms-rule",36,76,69),
    text("issuer-label","Issued by:",105,71,15,5,7),text("issuer","",120,71,75,5,7),rule("issuer-rule",120,76,75),
  );
  const t=table("invoice-items",15,78,180,[
    column("description","货品名称 / Description","item.StyleName",68,"Left",[F("item.StyleName"),NL(),F("item.PoNumber"),NL(),F("item.StyleNo")]),
    column("cartons","箱数\nCartons","item.Cartons",18,"Right",[F("item.Cartons"),F("item.CtnUnitEN")]),
    column("quantity","数量\nQuantity","item.Quantity",19,"Right",[F("item.Quantity"),F("item.UnitEN")]),
    column("price","单价\nUnit Price","item.UnitPrice",20,"Right",[F("Invoice.Currency"),F("item.UnitPrice")]),
    column("amount","金额\nAmount","item.TotalPrice",23,"Right",[F("Invoice.Currency"),F("item.TotalPrice")]),
  ],7);
  t.heightHundredthMm=mm(142);
  t.block.print.fillHeight=true;
  t.block.sideBand={title:"唛头 / Marks",widthMm:32,contentKind:"Field",text:"",fieldPath:"Invoice.ShippingMarks",firstPageOnly:true,style:{fontSizePt:7}};
  t.block.columns[0].omitEmptyLines=true;
  t.block.rowSeparators=false;
  t.block.bodyStyle.verticalAlign="Bottom";
  t.block.columns.forEach((column,index)=>{column.border={...border,left:index===0||index===4,right:index===4};});
  summary(t,{cartons:"total_by_ctn_unit",quantity:"total_by_qty_unit",amount:"Invoice.AdjustedTotalAmount"});
  t.block.adjustments={descriptionColumnId:"description",amountColumnId:"amount"};
  t.block.entryDescriptionColumnId="description";
  t.block.summaryRow.cells.find(cell=>cell.columnId==="amount").fieldFormat="Currency";
  t.block.summaryRow.style.marginTopMm=2.5;
  t.block.summaryRow.border={...border,style:"Dashed",widthPx:0.8,right:false,bottom:false,left:false};
  t.block.introRow={label:"",labelColumnSpan:4,style:{fontSizePt:7,align:"Right"},border:{...border,bottom:false},cells:[{columnId:"amount",contentKind:"Field",fieldPath:"Invoice.TradeTerms",text:""}]};
  d.layers[1].elements=[t];
  const final=d.layers.find(layer=>layer.id==="final");
  final.name="末页合计、条款与签章";
  final.print.followBody=true;
  final.elements=[
    element("special-terms","Flow",49,134,67,39,{label:"特殊条款（有内容时显示）",flowKind:"Conditional",block:{
      id:"special-terms-block",type:"Conditional",
      conditions:[{fieldPath:"Invoice.SpecialTerms",operator:"HasValue",value:""}],
      content:{kind:"Field",fieldPath:"Invoice.SpecialTerms",label:"Special Terms",text:"",fallbackText:""},
      style:{fontSizePt:7,align:"Left",marginTopMm:0,marginBottomMm:0,marginLeftMm:0,marginRightMm:0},
      border:noBorder,
    }},7),
    seal("seal","doc_seal_path",122,141.5,56,35),
  ];
  const labels={company:"公司名称", "company-address":"公司地址",customer:"客户名称","customer-address":"客户地址","invoice-no":"发票号码","contract-no":"合同号码","invoice-date":"发票日期",loading:"起运港",destination:"目的港",terms:"付款条件"};
  for(const layer of d.layers) for(const e of layer.elements) if(labels[e.id]) e.label=labels[e.id];
  return d;
}
function packing() {
  const d=document("ExportDocument"); commercialHeader(d,"PACKING LIST");
  const t=table("packing-items",15,65,180,[
    column("description","货品名称 / Description","item.StyleNo",50,"Left",[F("item.StyleName"),NL(),F("item.PoNumber"),NL(),F("item.StyleNo")]),
    column("cartons","箱数\nCartons","item.Cartons",18,"Right",[F("item.Cartons"),F("item.CtnUnitEN")]),
    column("quantity","数量\nQuantity","item.Quantity",22,"Right",[F("item.Quantity"),F("item.UnitEN")]),
    column("gross","毛重\nGross Weight","item.GWTotal",20,"Right",[F("item.GWTotal"),T("KGS")]),
    column("net","净重\nNet Weight","item.NWTotal",20,"Right",[F("item.NWTotal"),T("KGS")]),
    column("volume","体积\nMEAS.","item.Volume",18,"Right",[F("item.Volume"),T("CBM")]),
  ],6.5);
  t.heightHundredthMm=mm(155);
  t.block.print.fillHeight=true;
  t.block.sideBand={title:"唛头 / Marks",widthMm:32,contentKind:"Field",text:"",fieldPath:"Invoice.ShippingMarks",style:{fontSizePt:7}};
  t.block.columns[0].omitEmptyLines=true;
  t.block.sideBand.firstPageOnly=true;
  t.block.entryDescriptionColumnId="description";
  t.block.rowSeparators=false;
  t.block.columns.forEach((column,index)=>{column.border={...border,left:index===0,right:index===t.block.columns.length-1};});
  t.block.bodyStyle.verticalAlign="Bottom";
  summary(t,{cartons:"total_by_ctn_unit",quantity:"total_by_qty_unit",gross:"Invoice.TotalGrossWeight",net:"Invoice.TotalNetWeight",volume:"Invoice.TotalVolume"});
  t.block.summaryRow.style.marginTopMm=2.5;
  for(const cell of t.block.summaryRow.cells) if(["gross","net","volume"].includes(cell.columnId)) cell.suffix=cell.columnId==="volume"?"CBM":"KGS";
  t.block.summaryRow.border={...border,style:"Dashed",widthPx:0.8,right:false,bottom:false,left:false};
  d.layers.find(layer=>layer.id==="final").print.followBody=true;
  d.layers[1].elements=[t]; return d;
}
function contract() {
  const d=document("ExportDocument");
  d.layers[0].print.repeatOnEveryPage=false;
  d.layers[0].elements=[
    field("company","Exporter.ExporterNameEN",15,16,180,7,12,"Center",true),
    text("title","售货合同",15,25,180,7,11,"Center",true),
    text("buyer-label","买方 / Buyer:",15,35,90,5,8),
    ...customerFields("buyer", 41, 95),
    text("seller-label","卖方 / Seller:",15,60,95,5,8),
    field("seller","Exporter.ExporterNameEN",15,65,180,6,8),
    text("contract-label","合同号码 (Contract No.):",116,41,39,6,8),
    field("contract-no","Invoice.ContractNo",155,41,40,6,8,"Right"),
    text("date-label","日期 (Date):",116,57,35,5,8),
    field("date","Invoice.InvoiceDate",151,57,44,5,8,"Right"),
    text("agreement","双方同意按本合同所列条款由卖方出售，买方购进下列货物：\nThe sellers agree to sell and the Buyers agree to buy the under-mentioned commodities on the terms and conditions stated below:",15,76,180,10,7),
  ];
  const t=table("contract-items",15,88,180,[column("goods","Name of Commodity","item.StyleName",110),column("quantity","Quantity","item.Quantity",23,"Right",[F("item.Quantity"),F("item.UnitEN")]),column("price","Unit Price","item.UnitPrice",23,"Right",[F("Invoice.Currency"),F("item.UnitPrice")]),column("amount","Total Amount","item.TotalPrice",24,"Right",[F("Invoice.Currency"),F("item.TotalPrice")])],7,20,20);
  t.block.print.firstPageRows=24; t.block.print.continuationPageRows=40;
  t.heightHundredthMm=mm(40); summary(t,{quantity:"total_by_qty_unit",amount:"Invoice.TotalAmount"});
  t.block.summaryRow.cells.find(cell=>cell.columnId==="amount").fieldFormat="Currency";
  d.layers[1].elements=[t,
    grid("delivery",15,132,180,[20,25,25,30],[[10,[binding("shipment","Invoice.ShipmentDate",2,{label:"装运期限 / Time of shipment"}),cell("partial","装运港允许分批装运\nShipment quantity 5% more or less allowed",2)]],[10,[binding("loading","Invoice.PortOfLoading",2,{label:"装运港 / Port of loading"}),binding("destination","Invoice.PortOfDestination",2,{label:"目的港 / Port of destination"})]]],7,sans,false),
    grid("clauses",15,154,180,[100],[[32,[cell("delivery-insurance","(9)交货条件：FOB/CFR/CIF 若无另外规定均按照《国际贸易术语解释通则（ TNCOTERMS）1990》办理。\nTerms of delivery: FOB/CFR/CIF shall conform to 《INCOTERMS1990》unless otherwise agreed.\n(10)保 险：由卖方按发票总值的110%投保一切险加战争险，如买方欲增加其他险别或超过上述额度保险时须事先征得卖方同意，增加的保费由买方承担。\nInsurance: To be covered by the sellers for 110% of the total value against, all risks and war risks. Should the Buyers desire to cover for other risks besides the above mentioned or for an amount exceeding the above mentioned limit. The sellers’ approval must be obtained first and all additional premium charges incurred therewith shall be for buyers’ account.")]]],7,sans,false),
    grid("payment-terms",15,188,100,[100],[[9,[binding("payment","Invoice.PaymentTerms",1,{label:"(11)付款条件 / Terms of payment"})]]],7,sans,false),
    grid("signatures",15,227,180,[50,50],[[10,[cell("buyer-sign","买方签字：\nThe buyers' signature:"),cell("seller-sign","卖方签字：\nThe sellers' signature:")]]],7,sans,false),
  ];
  const contractTail = d.layers[1].elements.splice(1);
  d.layers[2].elements=[pageNumber()];
  d.layers.push({id:"seal-layer",name:"末页条款与签章",role:"Footer",visible:true,locked:false,print:{repeatOnEveryPage:false,keepTogether:true,pinToPageBottom:false,followBody:true,minHeightHundredthMm:0},elements:[...contractTail,seal("seal","doc_seal_path",122,196,56,35)]});
  return d;
}
function customs() {
  const d=document("ExportDocument",true,serif);
  d.page.marginTopHundredthMm=2400;
  d.layers[0].print.repeatOnEveryPage=false;
  d.layers[0].elements=[text("title","中华人民共和国海关出口货物报关单",10,11,277,7,12,"Center",true),text("pre-entry","预录入编号：",10,19,80,4,7),text("customs-no","海关编号：",95,19,85,4,7)];
  const declarationWidths=[49,94,41,82,34,68,76,103,49,76,77,50,35,103,100];
  const declarationTotal=declarationWidths.reduce((a,b)=>a+b,0);
  const declarationColumns=declarationWidths.map(n=>n/declarationTotal*100);
  d.layers[0].elements.push(grid("declaration-header",10,24,277,declarationColumns,[
    [9,[binding("exporter","Exporter.ExporterNameCN",5,{label:"境内发货人"}),cell("customs","出境关别",2),binding("export-date","Invoice.ShipmentDate",3,{label:"出口日期"}),cell("declare-date","申报日期",3),cell("record-no","备案号",2)]],
    [9,[binding("customer","Customer.CustomerNameEN",5,{label:"境外收货人"}),binding("mode","Invoice.TransportMode",2,{label:"运输方式"}),cell("vehicle","运输工具名称及航次号",3),cell("bill","提运单号",5)]],
    [9,[binding("producer","Exporter.ExporterNameCN",5,{label:"生产销售单位"}),binding("supervision","Invoice.SupervisionMode",2,{label:"监管方式"}),cell("tax","征免性质",3),cell("license","许可证号",5)]],
    [9,[binding("contract","Invoice.ContractNo",5,{label:"合同协议号"}),binding("trade-country","Invoice.DestinationCountry",2,{label:"贸易国(地区)"}),binding("destination","Invoice.DestinationCountry",3,{label:"运抵国(地区)"}),binding("port","Invoice.PortOfDestination",3,{label:"指运港"}),binding("loading","Invoice.PortOfLoading",2,{label:"离境口岸"})]],
    [9,[cell("package","包装种类",5),binding("cartons","Invoice.TotalCartons",1,{label:"件数"}),binding("gross","Invoice.TotalGrossWeight",1,{label:"毛重(千克)"}),binding("net","Invoice.TotalNetWeight",2,{label:"净重(千克)"}),binding("trade","Invoice.TradeTerms",1,{label:"成交方式"}),cell("freight","运费",2),cell("insurance","保费",2),cell("misc","杂费",1)]],
    [4,[cell("documents","随附单证",15)]],[6,[cell("marks","标记唛码及备注",15)]],
  ],6,serif));
  for (const row of d.layers[0].elements.at(-1).block.rows) {
    for (const cell of row.cells) if (cell.contentKind === "Field") { cell.labelPosition="Above"; cell.style.verticalAlign="Top"; }
  }
  d.layers[0].elements.push(field("exporter-credit","Exporter.CreditCode",29,24.3,55,2.4,6.5),field("producer-credit","Exporter.CreditCode",29,42.3,55,2.4,6.5));
  const cols=[column("index","项号","item.RowNumber",12,"Center"),column("hs","商品编号","item.HsCode",32),column("goods","商品名称及规格型号","item.StyleNameCN",90,"Left",[F("item.StyleNameCN"),NL(),F("item.FabricComposition"),T(" 品牌: "),F("item.Brand")]),column("quantity","数量及单位","item.Quantity",32,"Right",[F("item.Quantity"),F("item.UnitCN"),NL(),F("item.NWTotal"),T("千克")]),column("amount","单价/总价/币制","item.UnitPrice",35,"Right",[F("Invoice.Currency"),F("item.UnitPrice"),NL(),F("Invoice.Currency"),F("item.TotalPrice")]),column("origin-country","原产国(地区)","item.Origin",22,"Center",[T("中国")]),column("destination-country","最终目的国(地区)","item.Origin",27,"Center",[F("Invoice.DestinationCountry")]),column("origin","境内货源地","item.Origin",27,"Center"),column("exemption","征免","item.Origin",12,"Center",[T("")])];
  const itemSpans=[1,2,4,1,2,1,2,1,1]; let itemColumn=0;
  cols.forEach((col,i)=>{col.widthMm=declarationWidths.slice(itemColumn,itemColumn+itemSpans[i]).reduce((a,b)=>a+b,0)/declarationTotal*277;itemColumn+=itemSpans[i];});
  const t=table("customs-items",10,79,277,cols,6.5,6,15); t.heightHundredthMm=mm(70);
  d.layers[1].elements=[t];
  const declaration=grid("declaration",10,155,277,declarationColumns,[
    [4,[cell("relation-space","",2),cell("relation","特殊关系确认：",3),cell("price-space",""),cell("price","价格影响确认：",2),cell("royalty-space","",2),cell("royalty","支付特许权使用费确认：",2),cell("tax-space",""),cell("self-tax","自报自缴：",2)]],
    [5,[cell("agent","报关人员"),cell("agent-no","报关人员证号",2),cell("agent-space",""),cell("phone","电话"),cell("phone-space","",2),cell("liability","兹申明对以上内容承担如实申报、依法纳税责任",5),cell("customs-sign","海关批注及签章",3)]],
    [5,[cell("company","申报单位"),cell("company-space","",9),cell("signature","申报单位(签章)",2),cell("sign-space","",3)]],
  ],6.5,serif);
  declaration.block.rows.forEach((row,rowIndex)=>{let col=0;row.cells.forEach(c=>{c.style={bold:true,align:rowIndex===0||c.id==="signature"?"Center":"Left"};c.border={...border,top:rowIndex===0,bottom:rowIndex===0||rowIndex===2,left:col===0||(rowIndex>0&&col===12),right:col+c.colSpan===15};col+=c.colSpan;});});
  d.layers[2].elements=[declaration,text("brand-note","境外品牌(贴牌生产)\n出口货物不能确定在最终目的国（地区）享受优惠",46,175,235,11,7,"Left",false,serif),seal("customs-seal","customs_seal_path",154.2,157.5,61.6,35)];
  d.layers[2].print.followBody=true;
  d.layers[2].print.firstPageOnly=true;
  d.layers[3].elements=[pageNumber(247,18)];
  return d;
}
function payment(expense) {
  const d=document("PaymentVoucher",false,serif);
  d.layers[0].elements=[field("payer","Payment.PayerName",15,10,180,6,13,"Center",true),text("title",expense?"费用报销明细单":"付款单（费用支付专用）",15,18,180,7,14,"Center",false,serif),text("department-label",expense?"业务科别：":"部门：",15,29,25,5,9,"Left",false,serif),field("department","Payment.Department",40,29,77,5,9,"Left",false,serif)];
  if(expense){
    d.layers[0].elements.push(field("date","Payment.PaymentDate",145,29,50,5,9,"Right",false,serif));
    const names=["差旅费","业务招\n待费","电话费","办公费","修理费","运杂费","检验费","其他"];
    const fields=["TravelExpense","BusinessEntertainmentExpense","TelephoneExpense","OfficeExpense","RepairExpense","FreightMiscExpense","InspectionExpense","OtherExpense"];
    d.layers[1].elements=[grid("expense-grid",15,37,180,[10,...Array(8).fill(11.25)],[
      [18,[cell("diagonal","",1,{diagonalHeader:{direction:"Down",upperLeftText:"项目",lowerRightText:""}}),...names.map((s,i)=>cell(`heading-${i}`,s,1,{style:{bold:true,align:"Center"}}))]],
      [12,[cell("amount-label","金额",1,{style:{align:"Center"}}),...fields.map((s,i)=>binding(`expense-${i}`,`Payment.${s}`,1,{style:{align:"Center"}}))]],
      [18,[cell("attachments","附件\n(张)",1,{style:{align:"Center"}}),...fields.map((_,i)=>cell(`attachment-${i}`,""))]],
      [12,[cell("notes-label","备注",1,{style:{align:"Center"}}),binding("notes","Payment.Notes",8)]],
      [11,[binding("upper","cny_amount_upper",6,{label:"报销净额",border:{...border,right:false}}),binding("total","Payment.CNYAmount",3,{label:"小计: ￥",labelPosition:"Prefix",border:{...border,left:false}})]],
    ],10,serif),grid("expense-signatures",15,111,180,[35,35,30],[[7,[cell("applicant","报销人："),cell("supervisor","主管签字："),cell("approval","审批签字：")]]],10,serif,false)];
  } else {
    d.layers[1].elements=[grid("payment-grid",14,34,170,[12,9,16,13,24,11,15],[
      [15,[cell("purpose","用款事项",1,{rowSpan:5,verticalText:true,style:{align:"Center",bold:true}}),cell("project-label","项目"),binding("project","Payment.Project"),cell("invoice-label","出口发票号码"),binding("invoice","Payment.InvoiceNo"),cell("shipment-label","出货日期"),binding("shipment","Payment.ShipmentDate")]],
      [15,[cell("usd-label","美元"),binding("usd","Payment.USDAmount"),cell("cny-label","人民币(大写)"),binding("cny-upper","cny_amount_upper"),cell("small","(小写)"),binding("cny","Payment.CNYAmount",1,{label:"￥",labelPosition:"Prefix"})]],
      [10,[binding("payee","Payment.PayeeName",3,{label:"支付单位名称",border:{...border,bottom:false}}),cell("method","",3,{contentKind:"CheckboxGroup",fieldPath:"Payment.PaymentMethod",checkboxOptions:["支票","电汇","预付"].map((name,i)=>({id:`method-${i}`,label:name,value:name})),style:{align:"Center"}})]],
      [9,[binding("bank","Payment.BankName",3,{label:"开户行",border:{...border,top:false,bottom:false}}),binding("notes","Payment.Notes",3,{rowSpan:2,label:"备注"})]],
      [9,[binding("account","Payment.AccountNo",3,{label:"账号",border:{...border,top:false}})]],
    ],8.5,serif),grid("payment-signatures",14,98,170,[35,30,35],[[7,[cell("manager","业务经理签字："),cell("approval","审批："),cell("review","复核：")]]],9,serif,false)];
    d.layers[3].elements=[text("stub","②\n付\n款\n联",189,48,8,33,10,"Center",true,serif)];
  }
  return d;
}
function factoryPayment() {
  const d = document("PaymentVoucher", false, serif);
  const center = { align: "Center" };
  const labelStyle = { fontSizePt: 7.5, bold: false };
  const dataStyle = { fontSizePt: 8, bold: true };
  const openRows = { ...border, top: false, bottom: false };
  const goodsField = id => cell(id, "", 1, { style: center, border: openRows });
  const widths = [11.5,17,16.5,11.5,11.5,16,16];
  const left = index => 12 + 180 * widths.slice(0, index).reduce((sum, n) => sum + n, 0) / 100;
  const width = index => 180 * widths[index] / 100;
  const overlays = [];
  const checks = (id, path, options, span = 1, rowSpan = 1, cellBorder = border) => cell(id, "", span, {
    contentKind: "CheckboxGroup", fieldPath: path, rowSpan, style: center, border: cellBorder,
    checkboxOptions: options.map((label, i) => ({ id: `${id}-${i}`, label, value: label })),
  });
  const copy = (id, offset, stub) => {
    const e = [
      grid(`${id}-heading`, 12, 12 + offset, 180, [68,32], [[10, [
        binding("title", "Payment.FactoryPaymentTitle", 1, { style: { fontSizePt: 15, bold: true, align: "Right", marginRightMm: 0.4 } }),
        cell("subtitle", "（出口贸易专用）", 1, { style: { fontSizePt: 8, align: "Left", marginLeftMm: 0.4 } }),
      ]]], 8, serif, false),
      field(`${id}-date`, "Payment.PaymentDateText", 120, 24 + offset, 67, 6, 8, "Right", true, serif),
      grid(`${id}-grid`, 12, 32 + offset, 180, widths, [
        [11, [cell("department-label", "业务部门名称", 1, { style: center }), binding("department", "Payment.Department", 3, { style: { ...center, ...dataStyle } }), cell("method-label", "付款方式", 1, { style: center }), checks("method", "Payment.PaymentMethod", ["支票", "汇票", "电汇", "预付"], 2)]],
        [9, [cell("purpose", "用\n款\n事\n项", 1, { rowSpan: 6, style: center }), cell("goods-label", "货物名称", 1, { style: center }), cell("invoice-label", "出口发票号", 1, { style: center }), cell("quantity-label", "数量", 1, { style: center }), cell("country-label", "出运国别", 1, { style: center }), cell("trade-label", "贸易方式", 1, { style: center }), cell("rebate-label", "退税率", 1, { style: center })]],
        [9, [goodsField("goods-1"), binding("invoice", "Payment.InvoiceNo", 1, { rowSpan: 4, style: { ...center, ...dataStyle } }), goodsField("quantity-1"), binding("country", "Payment.ShipmentCountry", 1, { style: { ...center, ...dataStyle } }), cell("trade-body", "", 1, { rowSpan: 4, border: openRows }), cell("tax-body", "", 1, { rowSpan: 4, border: openRows })]],
        [9, [goodsField("goods-2"), goodsField("quantity-2"), cell("receipt-label", "收汇日期", 1, { style: center })]],
        [9, [goodsField("goods-3"), goodsField("quantity-3"), binding("receipt", "Payment.ReceiptDate", 1, { rowSpan: 2, style: { ...center, ...dataStyle } })]],
        [9, [goodsField("goods-4"), goodsField("quantity-4")]],
        [14, [cell("payee", "", 3), cell("bank", "", 3)]],
        [10, [cell("amount-label", "金额（价税合计）", 1, { style: { ...center, fontSizePt: 7, marginLeftMm: 0.3, marginRightMm: 0.3 } }), binding("amount-upper", "cny_amount_upper", 3, { style: dataStyle }), cell("amount", "", 3)]],
      ], 8, serif),
      grid(`${id}-signatures`, 12, 117 + offset, 180, [34,32,34], [[8, [cell("department-signature", "部门经理签字："), cell("review-signature", "复核："), cell("manager-signature", "总经理签字：")]]], 9, serif, false),
      text(`${id}-stub`, stub, 193, 53 + offset, 7, 40, 10, "Center", false, serif),
    ];
    const localOverlays = [];
    const conditionalGoods = (name, fieldPath, column, y, h, single) => {
      const value = element(`${id}-${name}`, "Flow", left(column), y + offset, width(column), h, {
        flowKind: "Conditional", block: { id: `${id}-${name}-block`, type: "Conditional",
          conditions: [{ fieldPath: "Payment.GoodsCount", operator: single ? "Equals" : "GreaterThan", value: "1", comparisonType: "Number" }],
          content: { kind: "Field", fieldPath, label: "", text: "", fallbackText: "" },
          style: { ...center, ...dataStyle, verticalAlign: "Middle", marginTopMm: 0.6, marginBottomMm: 0.6, marginLeftMm: 1, marginRightMm: 1 }, border: noBorder,
        },
      }, 8, "Center", true, serif);
      value.label = `${single ? "单项居中" : "多项逐行"} · ${column === 1 ? "品名" : "数量"}`;
      localOverlays.push(value);
    };
    for (const [column, member] of [[1, "GoodsName"], [3, "QuantityText"]]) {
      conditionalGoods(`single-${member}`, `Payment.Goods1.${member}`, column, 52, 36, true);
      for (let i = 1; i <= 4; i++) conditionalGoods(`row-${i}-${member}`, `Payment.Goods${i}.${member}`, column, 52 + (i-1)*9, 9, false);
    }
    localOverlays.push(
      grid(`${id}-trade-options`, left(5), 52 + offset, width(5), [100], [
        [18, [checks("trade-top", "Payment.TradeMethod", ["L/C", "T/T"], 1, 1, noBorder)]],
        [18, [checks("trade-bottom", "Payment.TradeMethod", ["D/P", "远期"], 1, 1, noBorder)]],
      ], 8, serif, false),
      grid(`${id}-tax-options`, left(6), 52 + offset, width(6), [100], [
        [12, [checks("tax-top", "Payment.TaxRebateRate", ["13%", "10%"], 1, 1, noBorder)]],
        [12, [checks("tax-middle", "Payment.TaxRebateRate", ["9%", "6%"], 1, 1, noBorder)]],
        [12, [checks("tax-bottom", "Payment.TaxRebateRate", ["0%", "其他"], 1, 1, noBorder)]],
      ], 8, serif, false),
      grid(`${id}-payee-details`, left(1), 88 + offset, left(4) - left(1), [28,72], [
        [14, [cell("payee-label", "货源单位名称：", 1, { style: labelStyle }), binding("payee-name", "Payment.PayeeName", 1, { style: { ...dataStyle, marginTopMm: 3.1, marginBottomMm: 3.1 } })]],
      ], 8, serif, false),
      grid(`${id}-bank-details`, left(4), 88 + offset, width(4) + width(5) + width(6), [28,72], [
        [9, [cell("bank-label", "开户银行帐号：", 1, { rowSpan: 2, style: labelStyle }), binding("bank-name", "Payment.BankName", 1, { style: dataStyle })]],
        [5, [binding("bank-account", "Payment.AccountNo", 1, { style: dataStyle })]],
      ], 8, serif, false),
      grid(`${id}-amount-details`, left(4), 102 + offset, width(4) + width(5) + width(6), [16,84], [
        [10, [cell("amount-prefix", "小写：", 1, { style: labelStyle }), binding("amount-value", "Payment.CNYAmount", 1, { label: "￥", labelPosition: "Prefix", style: dataStyle })]],
      ], 8, serif, false),
    );
    overlays.push(...localOverlays);
    // Cell identities remain unique when both editable copies share one document.
    const labels = ["付款单标题与用途", "付款日期", "工厂付款内容", "签字", id === "finance" ? "财务付款联" : "核算联"];
    e.forEach((element, index) => { element.label = labels[index]; });
    for (const element of [...e, ...localOverlays]) if (element.block?.rows) for (const row of element.block.rows) for (const cell of row.cells) {
      cell.id = `${id}-${cell.id}`;
      for (const option of cell.checkboxOptions) option.id = `${id}-${option.id}`;
    }
    return e;
  };
  d.layers[1].elements = [...copy("finance", 0, "②\n财\n务\n付\n款"), ...copy("accounting", 140, "③\n核\n算")];
  d.layers[3].elements = overlays;
  return d;
}

export function approvalSheetDesign() {
  const d = document("OaApproval");
  const ink = "#000000";
  d.page.fontSizePt = 10;
  d.page.marginLeftHundredthMm = d.page.marginRightHundredthMm = 1500;
  const color = e => ({ ...e, style: { ...e.style, color: ink } });
  d.layers[0].elements = [
    color(field("oa-company","Oa.CompanyName",15,10,120,7,10)),
    color(text("oa-system","OA / 审批记录",140,10,55,7,9,"Right")),
    {...rule("oa-heading-rule",15,21,180),style:{borderColor:ink,borderWidthPx:0.6,borderStyle:"Solid"}},
    color(field("oa-title","Oa.FormName",30,26,150,11,19,"Center",true)),
    color(text("oa-subtitle","流程审批通过后的系统记录",45,38,120,6,8,"Center")),
  ];
  d.layers[0].designHeightHundredthMm = 4600;
  let y = 46;
  const blocks = [];
  const add = (id,widths,rows,size=10,gap=0) => {
    y += gap;
    const e = grid(id,15,y,180,widths,rows,size,sans);
    e.block.growToContent = true;
    e.block.border = {...border,color:ink,widthPx:0.6};
    e.block.defaultCellStyle = {fontSizePt:size,color:ink,align:"Left",verticalAlign:"Top",marginTopMm:2,marginBottomMm:2,marginLeftMm:2.5,marginRightMm:2.5};
    blocks.push(e); y += rows.reduce((n,row)=>n+row[0],0);
    return e;
  };
  const label = (id,name) => cell(id,name,1,{style:{bold:true}});
  const section = (id,title) => add(id,[100],[[8,[cell(id+"-text",title,1,{style:{bold:true}})]]],10,4);
  add("oa-reference",[100],[[9,[binding("reference","Oa.Reference")]]],9);
  section("oa-applicant-heading","一、申请人信息");
  add("oa-applicant",[13,20,13,21,10,23],[
    [9,[label("name-label","申请人"),binding("name","Oa.ApplicantName"),label("department-label","所属部门"),binding("department","Oa.DepartmentName"),label("number-label","工号"),binding("number","Oa.EmployeeNumber")]],
    [9,[label("job-label","职位"),binding("job","Oa.JobTitle",2),label("submitted-label","提交时间"),binding("submitted","Oa.SubmittedAt",2)]],
  ],9);
  section("oa-request-heading","二、申请事项");
  add("oa-request",[15,85],[
    [10,[label("subject-label","事项标题"),binding("subject","Oa.Title")]],
    [13,[label("summary-label","申请摘要"),binding("summary","Oa.Summary")]],
    [24,[label("reason-label","申请内容"),binding("reason","Oa.Reason")]],
    [13,[label("attachments-label","附件索引"),binding("attachments","Oa.Attachments")]],
  ],9.5);
  add("oa-approvals",[100],[[44,[binding("approvals","Oa.Approvals",1,{label:"三、流程节点与审批记录"})]]],9,4);
  add("oa-result",[100],[[12,[binding("approval-result","Oa.ApprovalResult",1,{style:{align:"Center",bold:true}})]]],9,4);
  d.layers[1].elements = blocks;
  d.layers[2].elements = [
    {...rule("oa-footer-rule",15,277,180),style:{borderColor:ink,borderWidthPx:0.6,borderStyle:"Solid"}},
    color(field("oa-page-reference","Oa.Reference",15,279,145,5,7)),
    color(field("oa-generated","Oa.GeneratedAt",15,286,145,5,7)),
    color(pageNumber(170,283)),
  ];
  d.layers[2].designHeightHundredthMm = 2200;
  for (const layer of d.layers) for (const element of layer.elements) {
    element.style = { ...element.style, color: ink, backgroundColor: "#ffffff", borderColor: ink };
  }
  return d;
}
export function defaultReportDesigns() {
  return [
    ["Templates/Export/invoice_template.dtpl",invoice()],
    ["Templates/Export/packing_list_template.dtpl",packing()],
    ["Templates/Export/contract_template.dtpl",contract()],
    ["Templates/Export/customs_declaration_template.dtpl",customs()],
    ["Templates/Internal/payment_voucher_template.dtpl",payment(false)],
    ["Templates/Internal/expense_reimbursement_template.dtpl",payment(true)],
    ["Templates/Internal/factory_payment_template.dtpl",factoryPayment()],
  ].map(([path, design]) => {
    const bodyTop = Math.min(...design.layers.filter(layer => layer.role === "Body").flatMap(layer => layer.elements.map(element => element.yHundredthMm)));
    for (const layer of design.layers) {
      if (layer.role === "Header") layer.designHeightHundredthMm = Number.isFinite(bodyTop) ? bodyTop : 1800;
      if (layer.role === "Footer") layer.designHeightHundredthMm = layer.elements.length ? design.page.heightHundredthMm - Math.min(...layer.elements.map(element => element.yHundredthMm)) : 0;
    }
    return [path, design];
  });
}
