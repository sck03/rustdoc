//! Customer and supplier files use the same parsing, validation and single-use preview flow.
use super::{
    NativeService, auth, catalog,
    error::{Result, invalid, unavailable},
    import_previews,
    records::text,
    store::{self, Actor},
};
use crate::{contracts, generated_api::*, operation, paths::valid_file_name};
use export_doc_domain::party;
use serde_json::{Value, json};
use std::collections::{BTreeMap, BTreeSet};
#[cfg(test)]
mod tests;

pub const OPERATIONS: &[Operation] = &[
    PREVIEW_CRM_CUSTOMER_IMPORT,
    IMPORT_CRM_CUSTOMERS,
    EXPORT_CRM_CUSTOMERS,
    PREVIEW_SUPPLIER_IMPORT,
    IMPORT_SUPPLIERS,
    EXPORT_SUPPLIERS,
];
pub const UPLOADS: &[Operation] = &[PREVIEW_CRM_CUSTOMER_IMPORT, PREVIEW_SUPPLIER_IMPORT];
pub const EXPORTS: &[Operation] = &[EXPORT_CRM_CUSTOMERS, EXPORT_SUPPLIERS];
fn check() -> std::result::Result<(), String> {
    operation::check().map_err(|cause| cause.to_string())
}
fn supplier(operation: Operation) -> bool {
    [PREVIEW_SUPPLIER_IMPORT, IMPORT_SUPPLIERS, EXPORT_SUPPLIERS].contains(&operation)
}
fn kind(supplier: bool) -> &'static str {
    if supplier {
        "suppliers"
    } else {
        "crm-customers"
    }
}
fn contact_kind(supplier: bool) -> &'static str {
    if supplier {
        "supplier-contacts"
    } else {
        "crm-contacts"
    }
}
fn relation(supplier: bool) -> &'static str {
    if supplier {
        "supplierCompanyId"
    } else {
        "crmCustomerId"
    }
}
fn existing_names(
    tx: &export_doc_storage::Connection,
    actor: &Actor,
    kind: &str,
    permission: &str,
    rows: &[Value],
) -> Result<BTreeSet<String>> {
    let candidates: BTreeSet<_> = rows
        .iter()
        .map(|row| store::normalize(&text(row, "name")))
        .collect();
    Ok(tx
        .existing_party_names(
            kind,
            &auth::data_scope(actor, permission, "view"),
            &candidates.into_iter().collect::<Vec<_>>(),
        )?
        .into_iter()
        .collect())
}
fn authorize_contact(actor: &Actor, supplier: bool, row: &Value) -> Result<()> {
    if row["error"] == "" && row["isDuplicate"] != true && row["contactName"] != "" {
        let contacts = catalog::resource(contact_kind(supplier)).unwrap();
        auth::authorize(actor, contacts.permission, "create")?;
        auth::authorize(actor, contacts.permission, "set-primary")?;
    }
    Ok(())
}
/// Invalid rows never reserve a name; preview and commit use the same rule.
fn accept_row(row: &mut Value, names: &mut BTreeSet<String>) -> bool {
    let key = store::normalize(&text(row, "name"));
    let valid = row["error"] == "" && !key.is_empty();
    let duplicate = valid && !names.insert(key);
    row["isDuplicate"] = json!(duplicate);
    valid && !duplicate
}
pub fn upload(
    service: &NativeService,
    actor: &Actor,
    operation: Operation,
    name: &str,
    bytes: &[u8],
) -> Result<Value> {
    if !valid_file_name(name) {
        return Err(invalid("导入文件名无效。"));
    }
    let supplier = supplier(operation);
    let table = export_doc_excel::read_table_data(bytes, name, 5000, &check).map_err(invalid)?;
    let mut rows = party::map_rows(&table.rows, supplier, table.first_row, table.first_column)
        .map_err(invalid)?;
    let resource = catalog::resource(kind(supplier)).unwrap();
    service.store.read_for(actor, operation, &[], |tx, actor| {
        let mut names = existing_names(tx, actor, resource.key, resource.permission, &rows)?;
        for row in &mut rows {
            operation::check()?;
            accept_row(row, &mut names);
            authorize_contact(actor, supplier, row)?;
        }
        Ok(())
    })?;
    let prepared = import_previews::prepare(resource.key, &rows)?;
    let identity = service
        .store
        .transaction_for(actor, operation, &[], |tx, actor| {
            for row in &rows {
                authorize_contact(actor, supplier, row)?;
            }
            import_previews::save_prepared(tx, actor, &service.clock, &prepared)
        })?;
    Ok(
        json!({"totalRows":rows.len(),"validRows":rows.iter().filter(|row| row["error"] == "" && row["isDuplicate"] != true).count(),
        "duplicateRows":rows.iter().filter(|row| row["isDuplicate"] == true).count(),"rows":rows,"previewId":identity}),
    )
}
fn import(
    service: &NativeService,
    actor: &Actor,
    operation: Operation,
    body: &Value,
) -> Result<Value> {
    let supplier = supplier(operation);
    let resource = catalog::resource(kind(supplier)).unwrap();
    let contacts = catalog::resource(contact_kind(supplier)).unwrap();
    service.store.transaction_for(actor, operation, &[], |tx, actor| {
        let rows = import_previews::consume(tx,actor,&service.clock,resource.key,&text(body,"previewId"))?;
        let mut names = existing_names(tx,actor,resource.key,resource.permission,&rows)?;
        let (mut created,mut contact_count,mut skipped) = (0,0,0);
        for row in rows {
            operation::check()?;
            // Header conflicts cannot be reconstructed from the normalized preview.
            if row["error"] != "" { skipped += 1; continue; }
            let mut row = party::normalize(&row,supplier);
            if !accept_row(&mut row, &mut names) { skipped += 1; continue; }
            authorize_contact(actor, supplier, &row)?;
            let mut party = contracts::initial(contracts::schema(resource.schema));
            for key in ["name","countryRegion","website","status","notes","source","category","mainProducts"] {
                if let Some(value) = row.get(key) { party[key] = value.clone(); }
            }
            let party = store::save(tx,resource.key,0,party,None,actor,"create")?;
            created += 1;
            if row["contactName"] != "" {
                let mut contact = contracts::initial(contracts::schema(contacts.schema));
                contact[relation(supplier)] = party["id"].clone();
                for (from,to) in [("contactName","name"),("contactTitle","title"),("contactEmail","email"),("contactPhone","phone")] { contact[to] = row[from].clone(); }
                contact["isPrimary"] = json!(true);
                store::save(tx,contacts.key,0,contact,None,actor,"create")?;
                contact_count += 1;
            }
        }
        Ok(if supplier { json!({"createdSuppliers":created,"createdContacts":contact_count,"skippedRows":skipped}) }
            else { json!({"createdCustomers":created,"createdContacts":contact_count,"skippedDuplicates":skipped}) })
    })
}
fn export(
    service: &NativeService,
    actor: &Actor,
    operation: Operation,
    query: &[(&str, String)],
) -> Result<Vec<u8>> {
    let supplier = supplier(operation);
    let resource = catalog::resource(kind(supplier)).unwrap();
    let read = |key: &str| crate::engine::request_values::find(query, key).unwrap_or("");
    let keyword = store::normalize(read("keyword"));
    let rows = service
        .store
        .read_for(actor, operation, query, |tx, actor| {
            let filters = if read("status").is_empty() {
                vec![]
            } else {
                vec![("status", read("status").to_owned())]
            };
            let fields = [
                "name",
                "countryRegion",
                "website",
                "source",
                "notes",
                "category",
                "mainProducts",
            ];
            let selection = |offset, limit| export_doc_storage::GenericQuery {
                kind: resource.key,
                scope: auth::data_scope(actor, resource.permission, "export"),
                filters: &filters,
                keyword: &keyword,
                offset,
                limit,
                ..Default::default()
            };
            let count = tx
                .query_record_fields(&selection(i64::MAX, 1), &fields, true)?
                .0;
            if count > 10_000 {
                return Err(invalid("当前筛选超过 10000 条，请缩小范围后导出。"));
            }
            let mut rows = Vec::with_capacity(count as usize);
            while rows.len() < (count as usize) {
                operation::check()?;
                let page = tx
                    .query_record_fields(&selection(rows.len() as i64, 2000), &fields, false)?
                    .1;
                if page.is_empty() {
                    return Err(unavailable("导出结果在读取中缺失。"));
                }
                rows.extend(page);
            }
            rows.sort_by_key(|row| text(row, "name"));
            let contact_resource = catalog::resource(contact_kind(supplier)).unwrap();
            let ids = rows
                .iter()
                .filter_map(|row| row["id"].as_i64())
                .collect::<Vec<_>>();
            let mut contacts = vec![];
            for chunk in ids.chunks(1000) {
                operation::check()?;
                contacts.extend(tx.export_primary_contacts(
                    contact_resource.key,
                    &auth::data_scope(actor, contact_resource.permission, "view"),
                    relation(supplier),
                    chunk,
                )?);
            }
            let mut primary_contacts = BTreeMap::new();
            for contact in &contacts {
                if let Some(id) = contact["parentId"].as_i64() {
                    primary_contacts.entry(id).or_insert(contact);
                }
            }
            for row in &mut rows {
                operation::check()?;
                let contact = row["id"].as_i64().and_then(|id| primary_contacts.get(&id));
                for (from, to) in [
                    ("name", "contactName"),
                    ("title", "contactTitle"),
                    ("email", "contactEmail"),
                    ("phone", "contactPhone"),
                    ("instantMessaging", "instantMessaging"),
                ] {
                    row[to] = contact
                        .map(|row| json!(text(row, from)))
                        .unwrap_or(json!(""));
                }
            }
            Ok(rows)
        })?;
    let mut columns = if supplier {
        vec![
            ("name", "供应商名称"),
            ("countryRegion", "国家/地区"),
            ("category", "分类"),
            ("website", "网站"),
            ("status", "状态"),
            ("mainProducts", "主要产品"),
            ("notes", "备注"),
        ]
    } else {
        vec![
            ("name", "客户名称"),
            ("countryRegion", "国家/地区"),
            ("website", "网站"),
            ("status", "状态"),
            ("source", "来源"),
            ("notes", "备注"),
        ]
    };
    columns.extend([
        (
            "contactName",
            if supplier {
                "联系人"
            } else {
                "主要联系人"
            },
        ),
        ("contactTitle", "职位"),
        ("contactEmail", "邮箱"),
        ("contactPhone", "电话"),
    ]);
    if !supplier {
        columns.push(("instantMessaging", "即时通讯"));
    }
    export_doc_excel::table(&columns, &rows, &check).map_err(unavailable)
}
pub fn handle(
    service: &NativeService,
    actor: &Actor,
    operation: Operation,
    query: &[(&str, String)],
    body: &Value,
) -> Result<Vec<u8>> {
    if EXPORTS.contains(&operation) {
        export(service, actor, operation, query)
    } else if UPLOADS.contains(&operation) {
        Err(invalid("请选择要上传的导入文件。"))
    } else {
        serde_json::to_vec(&import(service, actor, operation, body)?).map_err(Into::into)
    }
}
