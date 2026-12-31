#[cfg(test)]
extern crate self as export_doc_domain;
#[cfg(test)]
#[path = "../../../tests/ReportTemplateFixtures/designer_fixture.rs"]
pub(crate) mod test_design_fixture;

pub use export_doc_contracts::{contracts, generated_api, report_batches};
pub mod access_scope;
pub mod announcement;
pub mod approval;
pub mod approval_conditions;
pub mod approval_graph;
pub mod approval_policy;
pub mod backup_plan;
pub mod business_calendar;
pub mod business_date;
pub mod crm;
pub mod designer;
pub mod document_output;
pub mod document_text;
pub mod hs;
pub mod hs_import;
pub mod identity;
pub mod import_columns;
pub mod invoice;
pub mod invoice_adjustments;
pub mod invoice_calculation;
pub mod invoice_columns;
pub mod invoice_print_rows;
pub mod invoice_profit;
pub mod invoice_query;
pub mod invoice_review;
pub mod oa;
pub mod oa_form;
pub mod organization;
pub mod packing;
pub mod party;
pub mod payment;
pub mod permissions;
pub mod personal;
pub mod personnel_organization;
pub mod record_validation;
pub mod report_template_format;
pub mod sales;
pub mod supplier;
pub mod template;
pub mod template_lifecycle;
pub mod units;

pub mod letter_of_credit;

pub mod general_request;
pub mod number;
pub mod retention;
pub mod single_window;
