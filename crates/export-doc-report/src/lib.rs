//! Report data, physical layout and PDF encoding. This crate has no database,
//! authentication, HTTP, GUI or browser dependency.
pub mod approval;
mod archive;
mod builtin;
mod canvas;
mod data;
mod document;
mod error;
mod fonts;
mod layout;
pub mod packing;
#[cfg(test)]
#[path = "../../../tests/ReportTemplateFixtures/designer_fixture.rs"]
pub(crate) mod test_design_fixture;

pub use archive::{DocumentArchive, zip_documents};
pub use builtin::{BUILTINS, Builtin, render_builtin};
pub use data::{RasterImage, ReportData, chinese_money, english_money};
pub use document::{Document, DocumentBudget, Page, pdf_document};
pub use error::{Error, ErrorKind, Result};
pub use fonts::{FontScope, Fonts};
pub use layout::{pages, render_design};
