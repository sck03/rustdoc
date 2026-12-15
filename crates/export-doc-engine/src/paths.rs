mod managed;
pub use managed::{managed_relative_directory, resolve_managed_relative};

use std::{
    fs,
    io::Write,
    path::{Component, Path, PathBuf},
};
use unicode_normalization::UnicodeNormalization;
mod temporary;
pub use temporary::anonymous_file;

/// Total and caller-available bytes from the same volume sample.
pub fn disk_space(path: &Path) -> std::io::Result<(u64, u64)> {
    let stats = fs4::statvfs(path)?;
    Ok((stats.total_space(), stats.available_space()))
}
mod containment;
pub(crate) use containment::overlaps;
mod volume;
pub(crate) use volume::identity as volume_identity;

pub const SQLITE_DATABASE_RELATIVE_PATH: &str = "Database/exportdoc-native.db";

#[derive(Clone)]
pub struct RuntimePaths {
    pub disk_space: std::sync::Arc<crate::temporary_space::Budget>,
    pub app_root: PathBuf,
    pub data_root: PathBuf,
    pub log_root: PathBuf,
    pub cache_root: PathBuf,
    pub font_path: PathBuf,
    pub file_storage_roots: std::collections::BTreeMap<String, PathBuf>,
}

impl RuntimePaths {
    /// The composition root registers existing mount points; web clients only
    /// select these stable names and cannot introduce arbitrary host paths.
    pub fn register_file_storage_root(&mut self, name: &str, path: PathBuf) -> Result<(), String> {
        if name.is_empty()
            || name.len() > 64
            || !name
                .bytes()
                .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'-' | b'_'))
            || self.file_storage_roots.contains_key(name)
        {
            return Err("文件存储位置编号无效或重复。".into());
        }
        ensure_safe_absolute(&path)?;
        if !path.is_dir()
            || containment::overlaps(&path, &self.data_root)?
            || containment::overlaps(&path, &self.app_root)?
        {
            return Err("独立文件存储必须是程序和数据目录之外的现有目录。".into());
        }
        for existing in self.file_storage_roots.values() {
            if containment::overlaps(existing, &path)? {
                return Err("登记位置不能相同或相互包含，请为各用途提供独立目录。".into());
            }
        }
        self.file_storage_roots.insert(name.into(), path);
        Ok(())
    }
    pub fn sqlite_database_path(&self) -> PathBuf {
        self.data_root.join(SQLITE_DATABASE_RELATIVE_PATH)
    }

    pub fn server(app_root: &Path, data_root: &Path) -> Result<Self, String> {
        ensure_safe_absolute(app_root)?;
        ensure_safe_absolute(data_root)?;
        if !app_root.is_dir() {
            return Err("AppRoot 必须是现有程序目录。".into());
        }
        let log_root = data_root.join("Logs");
        let cache_root = data_root.join("Cache").join("Native");
        for path in [data_root, &log_root, &cache_root] {
            ensure_safe_absolute(path)?;
            fs::create_dir_all(path).map_err(|error| error.to_string())?;
            ensure_safe_absolute(path)?;
        }
        let probe = cache_root.join(format!("write-probe-{}", nonce()?));
        drop(
            fs::OpenOptions::new()
                .create_new(true)
                .write(true)
                .open(&probe)
                .map_err(|error| format!("数据目录不可写：{error}"))?,
        );
        fs::remove_file(probe).map_err(|error| error.to_string())?;
        let font_path = app_root
            .join("Resources")
            .join("Fonts")
            .join("OpenSource")
            .join("NotoSansCJKsc-Regular.otf");
        ensure_safe_absolute(&font_path)?;
        Ok(Self {
            disk_space: std::sync::Arc::new(crate::temporary_space::Budget::new(
                cache_root.clone(),
            )),
            app_root: app_root.to_path_buf(),
            data_root: data_root.to_path_buf(),
            log_root,
            cache_root,
            font_path,
            file_storage_roots: Default::default(),
        })
    }
    pub fn pdfium_path(&self) -> PathBuf {
        self.app_root
            .join("Resources")
            .join("Pdf")
            .join(if cfg!(windows) {
                "pdfium.dll"
            } else if cfg!(target_os = "macos") {
                "libpdfium.dylib"
            } else {
                "libpdfium.so"
            })
    }
}

pub fn nonce() -> Result<String, String> {
    let mut bytes = [0u8; 16];
    getrandom::fill(&mut bytes).map_err(|error| format!("无法生成安全随机数：{error}"))?;
    Ok(hex(&bytes))
}
pub(crate) fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

pub fn ensure_safe_absolute(path: &Path) -> Result<(), String> {
    if !path.is_absolute()
        || path
            .components()
            .any(|part| matches!(part, Component::ParentDir | Component::CurDir))
    {
        return Err("路径必须是没有跳转段的绝对路径。".into());
    }
    if path.parent().is_none() {
        return Err("不能使用磁盘根目录。".into());
    }
    let mut current = PathBuf::new();
    for component in path.components() {
        current.push(component);
        if matches!(component, Component::Prefix(_)) {
            continue;
        }
        match fs::symlink_metadata(&current) {
            Ok(metadata) => {
                let mut link = metadata.file_type().is_symlink();
                #[cfg(windows)]
                {
                    use std::os::windows::fs::MetadataExt;
                    link |= metadata.file_attributes() & 0x400 != 0;
                }
                if link {
                    return Err(format!("不允许符号链接或联接点：{}", current.display()));
                }
            }
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
            Err(error) => return Err(format!("无法检查路径 {}：{error}", current.display())),
        }
    }
    Ok(())
}

pub fn valid_file_name(name: &str) -> bool {
    if name.is_empty()
        || name.chars().count() > 180
        || name.len() > 255
        || name.encode_utf16().count() > 255
        || name.ends_with(['.', ' '])
        || name.nfc().collect::<String>() != name
        || name
            .chars()
            .any(|ch| ch.is_control() || "<>:\"/\\|?*".contains(ch))
    {
        return false;
    }
    let stem = name.split('.').next().unwrap_or("").to_ascii_uppercase();
    !matches!(
        stem.as_str(),
        "CON" | "PRN" | "AUX" | "NUL" | "CONIN$" | "CONOUT$"
    ) && !(stem.starts_with("COM") || stem.starts_with("LPT"))
        .then(|| &stem[3..])
        .is_some_and(|end| {
            ["1", "2", "3", "4", "5", "6", "7", "8", "9", "¹", "²", "³"].contains(&end)
        })
}

pub fn suggested_pdf_name(invoice_no: &str) -> String {
    suggested_file_name(invoice_no, ".pdf")
}

/// Normalize a suggested basename; the extension is supplied by the output adapter.
pub fn suggested_file_name(value: &str, extension: &str) -> String {
    let mut name = String::new();
    for ch in value
        .nfc()
        .map(|ch| {
            if ch.is_control() || "<>:\"/\\|?*".contains(ch) {
                '_'
            } else {
                ch
            }
        })
        .take(120)
    {
        // UTF-8 also bounds UTF-16 here; reserve four bytes for the extension.
        if name.len() + ch.len_utf8() + extension.len() > 255 {
            break;
        }
        name.push(ch);
    }
    let name = format!("{}{extension}", name.trim_end_matches(['.', ' ']));
    if valid_file_name(&name) {
        name
    } else {
        format!("Invoice{extension}")
    }
}

/// The caller must obtain this destination from an explicit file dialog or CLI
/// argument. Never falls back to a default export directory.
pub fn save_pdf(path: &Path, bytes: &[u8]) -> Result<(), String> {
    ensure_safe_absolute(path)?;
    let name = path
        .file_name()
        .and_then(|value| value.to_str())
        .ok_or("文件名不是有效 Unicode。")?;
    if !valid_file_name(name)
        || !path
            .extension()
            .is_some_and(|extension| extension.eq_ignore_ascii_case("pdf"))
    {
        return Err("请选择合法的 .pdf 文件名。".into());
    }
    if !bytes.starts_with(b"%PDF-") {
        return Err("后端结果不是有效的 PDF 文件。".into());
    }
    atomic_write(path, bytes)
}

pub fn atomic_write(path: &Path, bytes: &[u8]) -> Result<(), String> {
    atomic_write_with(path, |output| {
        output.write_all(bytes).map_err(|error| error.to_string())
    })
}

/// Publish a completely written file; cancellation or IO failure leaves the destination intact.
pub fn atomic_write_with(
    path: &Path,
    write: impl FnOnce(&mut fs::File) -> Result<(), String>,
) -> Result<(), String> {
    atomic_write_checked(path, write, || Ok(()))
}

/// Revalidate authorization/cancellation after flushing and immediately before publication.
pub(crate) fn atomic_write_checked(
    path: &Path,
    write: impl FnOnce(&mut fs::File) -> Result<(), String>,
    before_publish: impl FnOnce() -> Result<(), String>,
) -> Result<(), String> {
    ensure_safe_absolute(path)?;
    let parent = path.parent().ok_or("目标文件没有父目录。")?;
    if !parent.is_dir() {
        return Err("目标目录不存在。".into());
    }
    let temporary = parent.join(format!(".native-write-{}.tmp", nonce()?));
    let result = (|| {
        let mut output = fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&temporary)
            .map_err(|error| error.to_string())?;
        write(&mut output)?;
        output.sync_all().map_err(|error| error.to_string())?;
        drop(output);
        ensure_safe_absolute(path)?;
        before_publish()?;
        fs::rename(&temporary, path).map_err(|error| format!("写入目标失败，原文件已保留：{error}"))
    })();
    if result.is_err() {
        let _ = fs::remove_file(&temporary);
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn failed_streaming_export_preserves_the_destination_and_cleans_temporary_files() {
        let root = Path::new(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .unwrap()
            .parent()
            .unwrap()
            .join(".codex-runtime")
            .join("atomic-export-tests")
            .join(nonce().unwrap());
        fs::create_dir_all(&root).unwrap();
        let target = root.join("selected-file.bin");
        fs::write(&target, b"original").unwrap();
        let result = atomic_write_with(&target, |output| {
            output.write_all(b"partial output").unwrap();
            Err("cancelled or failed source".into())
        });
        assert!(result.is_err());
        assert_eq!(fs::read(&target).unwrap(), b"original");
        assert_eq!(fs::read_dir(&root).unwrap().count(), 1);
        atomic_write_with(&target, |output| {
            output
                .write_all(b"complete output")
                .map_err(|error| error.to_string())
        })
        .unwrap();
        assert_eq!(fs::read(&target).unwrap(), b"complete output");
        fs::remove_file(target).unwrap();
        fs::remove_dir(root).unwrap();
    }
    #[test]
    fn cancelled_publication_preserves_existing_file() {
        let root = crate::engine::test_support::ScratchDirectory::new();
        let target = root.0.join("Cache/selected.bin");
        fs::write(&target, b"original").unwrap();
        let scope = crate::operation::OperationScope::new(std::time::Duration::from_secs(30));
        let result = scope.run(|| {
            atomic_write_checked(
                &target,
                |output| {
                    output.write_all(b"complete new output").unwrap();
                    scope.cancel();
                    Ok(())
                },
                || crate::operation::check().map_err(|error| error.message),
            )
        });
        assert!(result.is_err());
        assert_eq!(fs::read(&target).unwrap(), b"original");
        assert_eq!(fs::read_dir(target.parent().unwrap()).unwrap().count(), 1);
    }
    #[test]
    fn export_names_are_portable_and_normalized() {
        for name in [
            "CON.pdf",
            "NUL",
            "COM1.pdf",
            "LPT¹.pdf",
            "a:b.pdf",
            "end.pdf ",
            "bad?.pdf",
            "e\u{301}.pdf",
        ] {
            assert!(!valid_file_name(name), "{name}");
        }
        assert!(valid_file_name("发票-é.pdf"));
        assert!(valid_file_name(&format!("{}.dtpl", "汉".repeat(83))));
        assert!(!valid_file_name(&format!("{}.dtpl", "汉".repeat(84))));
        assert!(valid_file_name(&format!("{}.pdf", "😀".repeat(62))));
        assert!(!valid_file_name(&format!("{}.pdf", "😀".repeat(63))));
        assert_eq!(suggested_pdf_name("客户/2026:001"), "客户_2026_001.pdf");
        assert_eq!(
            suggested_pdf_name(&"汉".repeat(120)),
            format!("{}.pdf", "汉".repeat(83))
        );
    }
    #[test]
    fn relative_and_parent_paths_are_rejected() {
        assert!(ensure_safe_absolute(Path::new("../out.pdf")).is_err());
    }
}
