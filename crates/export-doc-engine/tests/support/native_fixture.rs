// Shared across integration targets; each target uses only its relevant workflows.
#![allow(dead_code)]
#[path = "client.rs"]
mod client;
pub use client::ApiClient;
#[path = "test_root.rs"]
mod test_root;
use test_root::TestRoot;

use export_doc_engine::{
    contracts,
    engine::NativeService,
    generated_api::*,
    paths::{RuntimePaths, nonce},
};
use serde_json::{Value, json};
use std::{fs, path::PathBuf};

pub struct Fixture {
    pub client: Option<ApiClient>,
    pub paths: RuntimePaths,
    pub root: TestRoot,
}
impl Fixture {
    pub fn new() -> Self {
        Self::edition("Full")
    }
    /// Restart persistence checks with a new authenticated administrator session.
    pub fn restart(&mut self, edition: &str) {
        self.client = Some(
            self.client
                .take()
                .unwrap()
                .restart(edition)
                .unwrap()
                .login("admin".into(), String::new())
                .unwrap()
                .0,
        );
    }
    pub fn edition(edition: &str) -> Self {
        Self::isolated().start(edition)
    }
    pub fn for_reports() -> Self {
        let mut fixture = Self::isolated();
        fixture.paths.font_path = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("../../Resources/Fonts/OpenSource/NotoSansCJKsc-Regular.otf")
            .canonicalize()
            .unwrap();
        fixture.start("Full")
    }
    pub fn isolated() -> Self {
        let root = TestRoot::new();
        fs::create_dir(root.join("Cache")).unwrap();
        fs::create_dir(root.join("Logs")).unwrap();
        let paths = RuntimePaths {
            disk_space: std::sync::Arc::new(export_doc_engine::temporary_space::Budget::new(
                root.join("Cache"),
            )),
            app_root: root.to_path_buf(),
            data_root: root.to_path_buf(),
            cache_root: root.join("Cache"),
            log_root: root.join("Logs"),
            font_path: root.join("NotoSansCJKsc-Regular.otf"),
            file_storage_roots: Default::default(),
        };
        Self {
            root,
            paths,
            client: None,
        }
    }
    fn start(mut self, edition: &str) -> Self {
        let client = ApiClient::native_edition(self.paths.clone(), Default::default(), edition)
            .unwrap()
            .login("admin".into(), String::new())
            .unwrap()
            .0;
        self.client = Some(client);
        self
    }
    pub fn run_contract(self, exercise: impl FnOnce(&NativeService, &str)) {
        self.client().run_contract(|service, token| {
            exercise(service, token);
            service.close().unwrap();
        });
    }
    pub fn client(&self) -> &ApiClient {
        self.client.as_ref().unwrap()
    }
    pub fn request(&self, op: Operation, id: Option<i64>, body: Option<Value>) -> Value {
        self.client()
            .json(
                op,
                &id.map(|id| vec![("id", id.to_string())])
                    .unwrap_or_default(),
                &[],
                body,
            )
            .unwrap_or_else(|error| panic!("{}: {error}", op.id))
    }
    pub fn create(&self, op: Operation, body: Value) -> Value {
        self.request(
            op,
            None,
            Some(contracts::overlay(contracts::object(op.id, true), &body)),
        )
    }
    pub fn employee(&self) -> Value {
        self.create(CREATE_PERSONNEL,json!({"requestKey":nonce().unwrap(),"employeeNumber":format!("EMP-{}",&nonce().unwrap()[..8]),"departmentId":"GENERAL","jobTitle":"业务助理","employmentType":"FullTime","hireDate":"2026-09-01","profile":{"fullName":"测试人员"},"onProbation":true}))
    }
}
