//! Owned by the fixture, after its clients and database handles in drop order.
use export_doc_engine::paths::{ensure_safe_absolute, nonce};
use std::{
    fs,
    path::{Path, PathBuf},
};

pub struct TestRoot(PathBuf);

impl TestRoot {
    pub fn new() -> Self {
        let workspace = Path::new(env!("CARGO_MANIFEST_DIR"))
            .ancestors()
            .nth(2)
            .unwrap();
        let parent = workspace.join(".codex-runtime/native-tests");
        let path = parent.join(nonce().unwrap());
        ensure_safe_absolute(&path).unwrap();
        fs::create_dir_all(parent).unwrap();
        // Never adopt an existing directory, even if a test ID collides.
        fs::create_dir(&path).unwrap();
        Self(path)
    }

    fn remove(&self) -> Result<(), String> {
        ensure_safe_absolute(&self.0)?;
        if self.join(".git").try_exists().map_err(|e| e.to_string())? {
            return Err("refusing to remove Git workspace".into());
        }
        match fs::remove_dir_all(&self.0) {
            Err(error) if error.kind() != std::io::ErrorKind::NotFound => Err(error.to_string()),
            _ => Ok(()),
        }
    }
}

impl std::ops::Deref for TestRoot {
    type Target = Path;
    fn deref(&self) -> &Path {
        &self.0
    }
}

impl Drop for TestRoot {
    fn drop(&mut self) {
        if let Err(error) = self.remove() {
            let message = format!("test cleanup {}: {error}", self.display());
            if std::thread::panicking() {
                eprintln!("{message}");
            } else {
                panic!("{message}");
            }
        }
    }
}
