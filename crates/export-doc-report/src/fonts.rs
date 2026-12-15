//! Controlled font metrics for report layout.
//!
//! The report templates are restricted to the three bundled Noto CJK files.
//! Measuring those real faces avoids the previous per-character estimate while
//! keeping browser preview and Rust PDF output on the same approved resources.
use crate::{Result, error::unavailable};
use harfrust::{Buffer, Font, ShapeOptions, ShaperFont};
use std::{
    cell::RefCell,
    collections::HashMap,
    marker::PhantomData,
    path::{Path, PathBuf},
    rc::Rc,
    sync::{Arc, Mutex, OnceLock},
};

const FONT_FILES: [(FaceKey, &str); 3] = [
    (FaceKey::SansRegular, "NotoSansCJKsc-Regular.otf"),
    (FaceKey::SansBold, "NotoSansCJKsc-Bold.otf"),
    (FaceKey::SerifRegular, "NotoSerifCJKsc-Regular.otf"),
];

#[derive(Clone, Copy, Debug, Eq, Hash, PartialEq)]
enum FaceKey {
    SansRegular,
    SansBold,
    SerifRegular,
}

struct FaceData {
    font: Font,
    widths: Mutex<Widths>,
}

// Two bounded generations per face. A rollover retains the previous hot set.
#[derive(Default)]
struct Widths {
    recent: HashMap<String, f32>,
    previous: HashMap<String, f32>,
}
impl Widths {
    fn get(&self, text: &str) -> Option<f32> {
        self.recent
            .get(text)
            .or_else(|| self.previous.get(text))
            .copied()
    }
    fn insert(&mut self, text: &str, width: f32) {
        if self.recent.len() >= 8192 / (2 * FONT_FILES.len()) {
            self.previous.clear();
            std::mem::swap(&mut self.previous, &mut self.recent);
        }
        self.recent.insert(text.to_owned(), width);
    }
}

struct FontSet {
    faces: HashMap<FaceKey, FaceData>,
    resolver: usvg::FontdbResolver,
}

/// Owned by one runtime. Loading is lazy; all its requests/jobs share the same
/// immutable faces, SVG database and bounded measurement cache.
pub struct Fonts {
    root: PathBuf,
    loaded: OnceLock<std::result::Result<Arc<FontSet>, String>>,
}

thread_local! {
    // Only the current synchronous layout owns this binding. No filesystem
    // paths or default runtime are cached globally or retained after the scope.
    static ACTIVE_FONTS: RefCell<Option<Arc<FontSet>>> = const { RefCell::new(None) };
}

#[must_use = "Keep the guard alive for the entire synchronous layout"]
pub struct FontScope {
    previous: Option<Arc<FontSet>>,
    _thread: PhantomData<Rc<()>>,
}
impl Drop for FontScope {
    fn drop(&mut self) {
        ACTIVE_FONTS.with(|active| *active.borrow_mut() = self.previous.take());
    }
}

impl Fonts {
    pub fn new(path: &Path) -> Self {
        Self {
            root: path.parent().unwrap_or(path).to_path_buf(),
            loaded: OnceLock::new(),
        }
    }

    fn load(&self) -> Result<Arc<FontSet>> {
        self.loaded
            .get_or_init(|| load_faces(&self.root).map(Arc::new))
            .as_ref()
            .cloned()
            .map_err(|error| unavailable(error.clone()))
    }

    /// Scope a synchronous layout. The guard is thread-bound and must not span
    /// an await. Nested callers are restored even when the layout unwinds.
    pub fn enter(&self) -> Result<FontScope> {
        let fonts = self.load()?;
        Ok(FontScope {
            previous: ACTIVE_FONTS.with(|active| active.replace(Some(fonts))),
            _thread: PhantomData,
        })
    }

    pub(crate) fn parse_svg(&self, svg: &usvg::roxmltree::Document<'_>) -> Result<usvg::Tree> {
        let fonts = self.load()?;
        let options = usvg::Options {
            font_family: "Noto Sans CJK SC".into(),
            ..Default::default()
        };
        let resolvers = usvg::Resolvers {
            font: &fonts.resolver,
            image_href: usvg::ImageHrefResolver {
                resolve_string: Box::new(|_, _, _| None),
                ..Default::default()
            },
        };
        usvg::Tree::from_xmltree(svg, &options, &resolvers)
            .map_err(|e| crate::error::invalid(format!("报表布局无效：{e}")))
    }
}

fn load_faces(root: &Path) -> std::result::Result<FontSet, String> {
    let mut database = usvg::fontdb::Database::new();
    let mut faces = HashMap::new();
    for (key, file) in FONT_FILES {
        let path = root.join(file);
        let data = std::fs::read(&path)
            .map_err(|error| format!("无法读取随包报表字体 {}:{error}", path.display()))?;
        let data: Arc<dyn AsRef<[u8]> + Send + Sync> = Arc::new(data);
        let font = Font::new(data.clone(), 0)
            .filter(|font| font.metrics().units_per_em > 0)
            .ok_or_else(|| format!("随包报表字体 {} 无法解析。", path.display()))?;
        database.load_font_source(usvg::fontdb::Source::Binary(data));
        faces.insert(
            key,
            FaceData {
                font,
                widths: Mutex::default(),
            },
        );
    }
    Ok(FontSet {
        faces,
        resolver: usvg::FontdbResolver::new(move || database),
    })
}

fn with_face<T>(key: FaceKey, action: impl FnOnce(&FaceData) -> Result<T>) -> Result<T> {
    let fonts = ACTIVE_FONTS
        .with(|active| active.borrow().clone())
        .ok_or_else(|| unavailable("报表字体尚未初始化,无法进行受控测量。"))?;
    let data = fonts
        .faces
        .get(&key)
        .ok_or_else(|| unavailable("报表字体未随包提供。"))?;
    action(data)
}

/// Width of `text` in millimetres using the approved face selected by family
/// and weight. `size_mm` is the em size; invalid/unknown family falls back to
/// the bundled Sans Regular, matching the renderer's documented fallback.
pub fn text_width_mm(text: &str, family: &str, bold: bool, size_mm: f32) -> Result<f32> {
    if text.is_empty() || size_mm <= 0. {
        return Ok(0.);
    }
    let key = face_key(family, bold);
    with_face(key, |data| {
        // Cache normalized widths, independent of font size. Only short strings
        // are retained and the bounded cache is replaced with the governed fonts.
        let cacheable = text.len() <= 512;
        if cacheable
            && let Ok(cache) = data.widths.lock()
            && let Some(width) = cache.get(text)
        {
            return Ok(width * size_mm);
        }
        let units_per_em = data.font.metrics().units_per_em as f32;
        let mut buffer = Buffer::new();
        buffer.push_str(text);
        buffer.guess_segment_properties();
        harfrust::shape(
            &ShaperFont::new(&data.font),
            &mut buffer,
            ShapeOptions::new(),
        )
        .map_err(|_| unavailable("报表文字整形失败，请检查字体与文本。"))?;
        let width_units: i64 = buffer
            .glyph_positions()
            .iter()
            .map(|position| i64::from(position.x_advance))
            .sum();
        let width = width_units as f32 / units_per_em;
        if cacheable && let Ok(mut cache) = data.widths.lock() {
            cache.insert(text, width);
        }
        Ok(width * size_mm)
    })
}

fn face_key(family: &str, bold: bool) -> FaceKey {
    if family.eq_ignore_ascii_case("Noto Serif CJK SC") {
        FaceKey::SerifRegular
    } else if bold {
        FaceKey::SansBold
    } else {
        FaceKey::SansRegular
    }
}

#[cfg(test)]
#[path = "../tests/fixtures/font_widths.rs"]
mod width_tests;
#[cfg(test)]
mod tests {
    use super::*;
    use std::{sync::mpsc, time::Duration};

    fn fonts() -> Fonts {
        Fonts::new(
            &PathBuf::from(env!("CARGO_MANIFEST_DIR"))
                .join("../../Resources/Fonts/OpenSource/NotoSansCJKsc-Regular.otf"),
        )
    }

    #[test]
    fn concurrent_runtimes_cannot_replace_each_others_fonts() {
        let good = fonts();
        assert!(
            good.loaded.get().is_none(),
            "startup must not load unused report resources"
        );
        let missing =
            Fonts::new(&PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("Cargo.toml/font.otf"));
        let (ready_tx, ready_rx) = mpsc::channel();
        let (changed_tx, changed_rx) = mpsc::channel();
        std::thread::scope(|threads| {
            let good = &good;
            threads.spawn(move || {
                let _scope = good.enter().unwrap();
                let width = text_width_mm("并发 Invoice", "Noto Sans CJK SC", false, 4.).unwrap();
                assert!(width > 0.);
                ready_tx.send(()).unwrap();
                changed_rx.recv_timeout(Duration::from_secs(30)).unwrap();
                assert_eq!(
                    text_width_mm("并发 Invoice", "Noto Sans CJK SC", false, 4.).unwrap(),
                    width
                );
                assert!(Arc::ptr_eq(&good.load().unwrap(), &good.load().unwrap()));
            });
            threads.spawn(move || {
                ready_rx.recv_timeout(Duration::from_secs(30)).unwrap();
                assert!(missing.enter().is_err());
                assert!(missing.load().is_err());
                assert!(
                    text_width_mm("no inherited runtime", "Noto Sans CJK SC", false, 4.).is_err()
                );
                changed_tx.send(()).unwrap();
            });
        });
        assert!(ACTIVE_FONTS.with(|active| active.borrow().is_none()));
    }

    #[test]
    fn nested_scope_restores_the_caller_on_unwind_and_releases_the_binding() {
        let outer = fonts();
        let inner = fonts();
        {
            let _outer = outer.enter().unwrap();
            let first = ACTIVE_FONTS.with(|active| active.borrow().clone().unwrap());
            let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                let _inner = inner.enter().unwrap();
                assert!(
                    !ACTIVE_FONTS
                        .with(|active| Arc::ptr_eq(active.borrow().as_ref().unwrap(), &first))
                );
                panic!("test layout failure");
            }));
            assert!(result.is_err());
            assert!(
                ACTIVE_FONTS.with(|active| Arc::ptr_eq(active.borrow().as_ref().unwrap(), &first))
            );
        }
        assert!(ACTIVE_FONTS.with(|active| active.borrow().is_none()));
    }
}
