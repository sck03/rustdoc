//! Authenticated application dispatch, separate from host lifecycle.
use super::*;
impl NativeService {
    pub(super) fn authenticated(
        &self,
        operation: Operation,
        parameters: &[(&str, String)],
        query: &[(&str, String)],
        body_value: Value,
        actor: &Actor,
        token: &str,
    ) -> Result<Value> {
        if let Some(result) = units::dispatch(
            &self.store,
            actor,
            operation,
            parameters,
            query,
            &body_value,
        ) {
            return result;
        }
        match operation {
            GET_PERSONAL_COMMAND_RECEIPT => personal::receipt(&self.store, actor, parameters),
            GET_PERSONAL_OVERVIEW => personal::overview(&self.store, actor),
            LIST_PERSONAL_NOTEBOOKS => personal::notebooks(&self.store, actor, query),
            LIST_PERSONAL_ITEMS => personal::list(&self.store, actor, query),
            SAVE_PERSONAL_ITEM | REMOVE_PERSONAL_ITEM => {
                personal::write(&self.store, actor, operation, &body_value)
            }
            LIST_INFORMATION
            | GET_INFORMATION_CATALOG
            | SAVE_INFORMATION_PREFERENCES
            | SET_ARTICLE_STATE
            | SAVE_INFORMATION_SOURCE
            | SAVE_MANUAL_INFORMATION
            | PREVIEW_INFORMATION_SOURCE
            | REFRESH_INFORMATION_SOURCE => {
                information::dispatch(self, actor, operation, query, &body_value)
            }
            operation if file_store::admin::OPERATIONS.contains(&operation) => {
                file_store::admin::handle(self, actor, operation, &body_value)
            }
            LOGOUT => {
                self.sessions.logout(token)?;
                Ok(json!({"success":true}))
            }
            CHANGE_OWN_PASSWORD => self
                .sessions
                .change_password(&self.store, token, &body_value),
            GET_CURRENT_USER => auth::user_dto_for(
                &self.store,
                &self.store.get("users", actor.id)?,
                &self.clock,
                actor,
            ),
            RENEW_SESSION => self.sessions.renew(&self.store, token, &self.clock),
            SWITCH_UNIT_CONTEXT => self.sessions.replace_context(
                &self.store,
                token,
                &self.clock,
                &records::text(&body_value, "contextId"),
            ),
            GET_PERSONNEL_OPTIONS => personnel_queries::options(&self.store, actor, query),
            LIST_PERSONNEL_REPORTING_OPTIONS => {
                personnel_organization::reporting_options(&self.store, actor, query)
            }
            LIST_PERSONNEL => personnel_queries::directory(&self.store, actor, &self.clock, query),
            GET_PERSONNEL => personnel_queries::read(&self.store, actor, records::id(parameters)?),
            LIST_PERSONNEL_ATTACHMENTS => {
                personnel_files::list(&self.store, actor, records::id(parameters)?, query)
            }
            GET_PERSONNEL_HISTORY => {
                personnel_queries::history(&self.store, actor, records::id(parameters)?, query)
            }
            GET_MEETING_ROOM_AVAILABILITY => {
                office_queries::availability(&self.store, actor, records::id(parameters)?, query)
            }
            GET_REPORT_TEMPLATE_FIELD_CATALOG => {
                auth::authorize(actor, "document.report-templates", "view")?;
                let kind = crate::engine::request_values::find(query, "reportType")
                    .unwrap_or("ExportDocument");
                report_templates::demand_type(actor, kind)?;
                serde_json::to_value(report_templates::fields(kind)?).map_err(Into::into)
            }
            LIST_JOBS => self.jobs.list(actor, query),
            CLEAR_FINISHED_JOBS => self.jobs.clear_finished(actor),
            LIST_DATABASE_BACKUPS => maintenance::list(&self.store, &self.paths, actor),
            CLEANUP_DATABASE_BACKUPS => {
                maintenance::cleanup(&self.store, &self.paths, actor, &body_value)
            }
            CREATE_DATABASE_BACKUP => {
                let (store, paths, actor) = (self.store.clone(), self.paths.clone(), actor.clone());
                self.jobs.start_backup(
                    &actor.clone(),
                    CREATE_DATABASE_BACKUP,
                    "DatabaseBackup",
                    "数据库备份",
                    move |_| {
                        let path = maintenance::create(&store, &paths, &actor)?;
                        tasks::TaskOutput::managed_file(path, "数据库备份已完成。".into())
                    },
                )
            }
            RESTORE_DATABASE_BACKUP => maintenance::restore(self, actor, &body_value),
            ANALYZE_INVOICE_PROFIT => {
                auth::authorize(actor, "document.invoices", "view")?;
                workflows::profit(&body_value)
            }
            GET_DASHBOARD => dashboard::query(&self.store, actor, &self.clock),
            GET_CRM_DASHBOARD => crm_dashboard::query(&self.store, actor, &self.clock),
            GET_SUPPLIER_ASSESSMENT_OVERVIEW => supplier_overview::query(&self.store, actor, query),
            GET_WORKLIST => worklist::query(&self.store, actor, &self.clock, query),
            LIST_QUERIED_INVOICES => invoice_query::list(&self.store, actor, query),
            REVIEW_INVOICE => {
                auth::authorize(actor, "document.invoices", "view")?;
                workflows::review(&body_value)
            }
            GET_MEETING_BOOKING_HISTORY
            | GET_OFFICE_SUPPLY_REQUEST_HISTORY
            | GET_OFFICE_STOCK_HISTORY => office_events::history(
                &self.store,
                actor,
                operation,
                records::id(parameters)?,
                query,
            ),
            LIST_INVOICE_STATUS_HISTORY => {
                let kind = "invoices";
                let resource = catalog::resource(kind).unwrap();
                auth::authorize(actor, resource.permission, "view")?;
                let id = records::id(parameters)?;
                let number = |key, default| -> Result<i64> {
                    let value = super::request_values::find(query, key).unwrap_or("");
                    if value.is_empty() {
                        return Ok(default);
                    }
                    value
                        .parse::<i64>()
                        .ok()
                        .filter(|n| *n > 0)
                        .ok_or_else(|| super::error::invalid("状态记录分页参数无效。"))
                };
                let limit = number("limit", 50)?;
                if limit > 200 {
                    return Err(super::error::invalid("状态记录每页最多 200 条。"));
                }
                let before = number("beforeId", i64::MAX)?;
                self.store.read_for(actor, operation, query, |tx, actor| {
                    let record = store::get(tx, kind, id)?;
                    if !auth::visible(actor, resource.permission, "view", &record) {
                        return Err(error(403, "没有读取历史的权限。"));
                    }
                    Ok(tx.invoice_status_history(id, Some(before), limit)?)
                })
            }
            GET_SETTINGS => settings::read(&self.store, actor),
            UPDATE_SETTINGS | VALIDATE_SETTINGS => {
                let response = settings::save(
                    &self.store,
                    &self.paths,
                    &self.protector,
                    actor,
                    operation,
                    &body_value,
                )?;
                #[cfg(feature = "exchange-rates")]
                let response = exchange::settings_saved(self, operation, response);
                Ok(response)
            }
            LIST_CUSTOM_OPTIONS | SAVE_CUSTOM_OPTION => {
                custom_options::handle(&self.store, actor, operation, parameters, &body_value)
            }
            LIST_UNITS => records::list(
                &self.store,
                actor,
                catalog::resource("units").unwrap(),
                operation,
                query,
                parameters,
            ),
            _ => {
                let resource = records::find(operation)
                    .ok_or_else(|| unsupported("此项原生操作尚未接入。"))?;
                records::handle(
                    &self.clock,
                    &self.store,
                    actor,
                    resource,
                    operation,
                    parameters,
                    query,
                    Some(body_value),
                )
            }
        }
    }
}
