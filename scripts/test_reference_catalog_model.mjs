import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const workspace = path.join(repoRoot, ".codex-runtime", "reference-catalog-model-tests");
const entry = path.join(workspace, "entry.ts");
const bundle = path.join(workspace, "bundle.mjs");
fs.rmSync(workspace, { recursive: true, force: true });
fs.mkdirSync(workspace, { recursive: true });
const modelPath = path.join(repoRoot, "apps", "export-doc-web", "src", "features", "single-window", "referenceCatalogModel.ts").replaceAll("\\", "/");
fs.writeFileSync(entry, `import * as model from ${JSON.stringify(modelPath)}; globalThis.__model = model;`, "utf8");
const esbuild = require(path.join(repoRoot, "apps", "export-doc-web", "node_modules", "esbuild"));
await esbuild.build({ entryPoints: [entry], outfile: bundle, bundle: true, format: "esm", platform: "node", logLevel: "silent" });
await import(pathToFileURL(bundle).href);

const m = globalThis.__model;
const assert = (condition, message) => { if (!condition) throw new Error(message); };

assert(JSON.stringify(m.normalizeAliases([" China ", "china", "中国", ""])) === JSON.stringify(["China", "中国"]), "alias normalization");
assert(JSON.stringify(m.parsePastedTableRows("A\tB\r\nC\tD\r\n")) === JSON.stringify([["A", "B"], ["C", "D"]]), "pasted table parsing");

const catalog = m.normalizeCatalog({
  countries: [
    { code: "CN", englishName: "China", chineseName: "中国", aliases: ["PRC"] },
    { code: "cn", englishName: "", chineseName: "中华人民共和国", aliases: ["China"] },
  ],
  currencies: [
    { code: "156", acdCode: "CNY", alphaCode: "CNY", aliases: [] },
    { code: "840", acdCode: "cny", alphaCode: "USD", aliases: [] },
  ],
});
const errors = m.validateCatalog(catalog);
assert(errors.some((item) => item.includes("COO国家/地区代码存在重复值")), "country duplicate validation");
assert(errors.some((item) => item.includes("ACD海关币制码存在重复值")), "ACD currency duplicate validation");
assert(errors.some((item) => item.includes("ACD海关币制码须为空或 3 位数字")), "wrong currency column rejected");
assert(m.validateCatalog(m.normalizeCatalog({currencies:[{code:"044",acdCode:"",alphaCode:"BSD",aliases:[]}],acdTradeModes:[{code:"0110",name:"一般贸易",description:"",aliases:[]}]})).length===0,"leading zeroes and optional ACD codes preserved");
assert(m.validateCatalog(m.normalizeCatalog({acdTradeModes:[{code:"110",name:"一般贸易",description:"",aliases:[]}]})).some(item=>item.includes("4 位数字")),"lost trade mode leading zero rejected");
const automatic = m.buildExcelImportRequest("currencies",{name:"currencies.xlsx"},"","1","2",{});
assert(!Object.hasOwn(automatic,"acdCodeColumn"),"absent mapping stays automatic");
const explicit = m.buildExcelImportRequest("currencies",{name:"currencies.xlsx"},"","1","2",{code:"3",alphaCode:"4",acdCode:""});
assert(explicit.codeColumn===3 && explicit.alphaCodeColumn===4 && explicit.acdCodeColumn===0,"explicit unmapped optional column remains zero");
const zero = m.buildExcelImportRequest("currencies",{name:"currencies.xlsx"},"","1","2",{acdCode:"0",aliases:""});
assert(zero.acdCodeColumn===0 && zero.aliasesColumn===0,"zero and blank explicitly skip automatic column detection");
assert(m.readPositiveInteger("2x",1)===1,"row number requires full integer");

const countriesPage = m.catalogPages.find((page) => page.key === "countries");
const deduplicated = m.deduplicatePageRows(catalog.countries, countriesPage);
assert(deduplicated.length === 1, "duplicate rows merged");
assert(deduplicated[0].chineseName === "中国", "existing non-empty field preserved");
assert(JSON.stringify(deduplicated[0].aliases) === JSON.stringify(["PRC", "China"]), "aliases merged");

const currencyPage = m.catalogPages.find((page) => page.key === "currencies");
const existingCurrencies = [{code:"036",acdCode:"601",alphaCode:"AUD",aliases:["澳元"]}];
const importedCurrencies = [
  {code:"036",acdCode:"",alphaCode:"AUD",aliases:[]},
  {code:"044",acdCode:"",alphaCode:"BSD",aliases:[]},
];
const appended = m.mergeCatalogImportRows(existingCurrencies, importedCurrencies, currencyPage, "append");
assert(appended.rows.length===2 && appended.mergedCount===1,"append merges existing codes and adds new codes");
assert(appended.rows[0].acdCode==="601" && appended.rows[1].acdCode==="","append preserves confirmed ACD code and leaves new currency unmapped");
assert(JSON.stringify(appended.rows[0].aliases)==='["澳元"]',"append preserves existing aliases");
const replaced = m.mergeCatalogImportRows(existingCurrencies, importedCurrencies, currencyPage, "replace");
assert(replaced.rows.length===2 && replaced.mergedCount===0,"replace uses only imported rows");
assert(replaced.rows.every(row=>row.acdCode===""),"replace keeps omitted ACD fields blank instead of restoring built-in or alpha codes");
assert(m.validateCatalog(m.normalizeCatalog({currencies:appended.rows})).length===0,"appended two-column currencies are valid");
assert(m.validateCatalog(m.normalizeCatalog({currencies:replaced.rows})).length===0,"replaced two-column currencies are valid");
assert(existingCurrencies[0].acdCode==="601" && importedCurrencies[0].acdCode==="","import application does not change source drafts");

process.stdout.write("reference catalog model tests passed\n");
