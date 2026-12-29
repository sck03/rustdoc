use std::error::Error;
use std::path::{Path, PathBuf};

use tauri::{WebviewUrl, WebviewWindowBuilder};

use crate::runtime_paths::RuntimePaths;

pub(crate) fn open_main_window(
    app: &tauri::AppHandle,
    paths: &RuntimePaths,
) -> Result<(), Box<dyn Error>> {
    let url = if !cfg!(feature = "custom-protocol") {
        WebviewUrl::External(tauri::Url::parse(debug_startup_url())?)
    } else {
        WebviewUrl::App(release_startup_path().into())
    };

    WebviewWindowBuilder::new(app, "main", url)
        .on_navigation(allow_main_navigation)
        .on_download(crate::desktop_downloads::handle)
        .data_directory(webview_data_directory(&paths.data_root))
        .title(product_window_title())
        .inner_size(1440.0, 900.0)
        .min_inner_size(1180.0, 720.0)
        .background_color(tauri::webview::Color(244, 246, 249, 255))
        .visible(false)
        .build()?;

    #[cfg(windows)]
    crate::windows_prerequisites::schedule_after_startup(paths);

    Ok(())
}

fn debug_startup_url() -> &'static str {
    "http://127.0.0.1:5173/#/"
}

fn release_startup_path() -> &'static str {
    "index.html#/"
}

fn product_window_title() -> &'static str {
    env!("EXPORTDOCMANAGER_PRODUCT_NAME")
}

fn webview_data_directory(data_root: &Path) -> PathBuf {
    data_root.join("WebView")
}

pub(crate) fn allow_main_navigation(url: &tauri::Url) -> bool {
    if url.scheme() == "blob" {
        return tauri::Url::parse(url.path())
            .is_ok_and(|origin| origin.scheme() != "blob" && allow_main_navigation(&origin));
    }
    if cfg!(feature = "custom-protocol") {
        matches!(
            (url.scheme(), url.host_str()),
            ("tauri", Some("localhost")) | ("http" | "https", Some("tauri.localhost"))
        ) && url.port().is_none()
    } else {
        url.scheme() == "http" && url.host_str() == Some("127.0.0.1") && url.port() == Some(5173)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn external_pages_cannot_replace_the_privileged_main_window() {
        let nested =
            tauri::Url::parse(&format!("{}https://example.com", "blob:".repeat(10_000))).unwrap();
        assert!(matches!(nested.origin(), url::Origin::Opaque(_)));
        assert!(!allow_main_navigation(&nested));
        for value in [
            "https://example.com",
            "http://127.0.0.1:5188",
            "http://tauri.localhost.evil.example",
        ] {
            assert!(!allow_main_navigation(&tauri::Url::parse(value).unwrap()));
        }
        for value in [
            "blob:https://example.com/test",
            "blob:http://127.0.0.1:5188/test",
            "blob:null/test",
            "blob:blob:http://tauri.localhost/test",
        ] {
            assert!(!allow_main_navigation(&tauri::Url::parse(value).unwrap()));
        }
        let origin = if cfg!(feature = "custom-protocol") {
            "http://tauri.localhost"
        } else {
            "http://127.0.0.1:5173"
        };
        assert!(allow_main_navigation(
            &tauri::Url::parse(&format!(
                "blob:{origin}/00000000-0000-0000-0000-000000000001"
            ))
            .unwrap()
        ));
    }

    #[test]
    fn debug_startup_url_has_no_runtime_query() {
        assert_eq!(debug_startup_url(), "http://127.0.0.1:5173/#/");
        assert!(!debug_startup_url().contains("apiBaseUrl"));
        assert!(!debug_startup_url().contains("desktopAccessToken"));
    }

    #[test]
    fn release_startup_path_has_no_runtime_query() {
        assert_eq!(release_startup_path(), "index.html#/");
        assert!(!release_startup_path().contains("apiBaseUrl"));
        assert!(!release_startup_path().contains("desktopAccessToken"));
    }

    #[test]
    fn window_title_matches_compiled_product_edition() {
        let title = product_window_title();
        let expected = match env!("EXPORTDOCMANAGER_PRODUCT_EDITION") {
            "Document" => "外贸单证管理（单证版）",
            "Sales" => "外贸业务工作台（业务员版）",
            "Full" => "业务协同平台（Full 单机测试版）",
            "SingleWindow" => "单一窗口操作机",
            other => panic!("unexpected product edition: {other}"),
        };
        assert_eq!(title, expected);
    }

    #[test]
    fn webview_data_stays_under_runtime_data_root() {
        let data_root = PathBuf::from("D:/ExportDocManagerData");

        assert_eq!(
            webview_data_directory(&data_root),
            data_root.join("WebView")
        );
    }
}
