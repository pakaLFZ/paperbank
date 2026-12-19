//! The reader's window: the bundled web app, told before any of its scripts run where each bank's server is and which
//! bank the reader chose last (`localStorage["paperbank.bank"]`, set by the bank switch in the top row).
//! Windows: no frame; the page draws the minimise, maximise and close buttons in its own top row (web/src/ui/WindowControls.tsx).
//! macOS: the title bar is laid over the page, so the traffic lights stand in the page's top row.

use crate::banks::Bank;
use crate::links;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;
use tauri::{AppHandle, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

/// Where macOS's traffic lights stand (tao's inset: x of the close button, y below which it ends), so their centres
/// sit on the 40 px top row's centre line, as the page's own buttons do, and the close button's centre is 20 px from the
/// left edge, at the centre of the window's rounded corner (web/src/ui/desktop.ts keeps 82 px clear).
#[cfg(target_os = "macos")]
const TRAFFIC_LIGHTS: (f64, f64) = (13.0, 22.0);

/// Windows opened so far: the first is "main", the others "reader-1", "reader-2", ... (capabilities/default.json).
static OPENED: AtomicUsize = AtomicUsize::new(0);

/// The script run before the page: the banks, the chosen bank's server, and on the first load only, the start address;
/// the app's first window with no start address goes back to the place the reader left (`paperbank.lastPlace`, kept by
/// web/src/ui/Navigator.tsx).
fn init_script(banks: &[Arc<Bank>], start: Option<&str>, first: bool) -> String {
    let list: Vec<serde_json::Value> = banks
        .iter()
        .map(|b| serde_json::json!({"key": b.key, "label": *b.label.lock().unwrap(), "kind": *b.kind.lock().unwrap(), "server": b.server(), "place": b.place.lock().unwrap().clone()}))
        .collect();
    let mut script = format!(
        "(function () {{ var banks = {}; var chosen = null; try {{ chosen = localStorage.getItem('paperbank.bank'); }} catch (e) {{}} \
         var bank = banks.find(function (b) {{ return b.key === chosen; }}) || banks[0]; \
         window.__PAPERBANK_BANKS__ = banks; window.__PAPERBANK_BANK__ = bank.key; window.__PAPERBANK_SERVER__ = bank.server; }})();",
        serde_json::Value::Array(list)
    );
    if start.is_none() && first {
        script.push_str(
            "if (window.top === window && !sessionStorage.getItem('pb.started')) { sessionStorage.setItem('pb.started', '1'); \
             var place = null; try { place = localStorage.getItem('paperbank.lastPlace'); } catch (e) {} \
             if (place && place.charAt(0) === '/' && place.charAt(1) !== '/') history.replaceState(null, '', place); }",
        );
    }
    if let Some(path) = start {
        let path = serde_json::to_string(path).unwrap_or_default();
        script.push_str(&format!(
            "if (window.top === window && !sessionStorage.getItem('pb.started')) {{ sessionStorage.setItem('pb.started', '1'); history.replaceState(null, '', {path}); }}"
        ));
    }
    script
}

/// Make a reader window, opening at `start` (a deep link's or a link's address) when given. Any number can be open; they
/// share the app's banks. The first stands in the middle of the screen, the others where the system puts a new window.
pub fn open(app: &AppHandle, banks: &[Arc<Bank>], start: Option<&str>) -> tauri::Result<WebviewWindow> {
    let n = OPENED.fetch_add(1, Ordering::SeqCst);
    let label = if n == 0 { "main".to_string() } else { format!("reader-{n}") };
    let on_nav = app.clone();
    let on_new = app.clone();
    let builder = WebviewWindowBuilder::new(app, label, WebviewUrl::App("index.html".into()))
        .title("paperbank")
        .inner_size(920.0, 620.0)
        .min_inner_size(400.0, 320.0)
        .initialization_script(init_script(banks, start, n == 0))
        .disable_drag_drop_handler()
        .on_navigation(move |url| {
            if links::in_app(url) {
                return true;
            }
            links::outside(&on_nav, url);
            false
        })
        .on_new_window(move |url, _features| links::new_window(&on_new, url));
    let builder = if n == 0 { builder.center() } else { builder };
    #[cfg(windows)]
    let builder = builder.decorations(false);
    #[cfg(target_os = "macos")]
    let builder = builder
        .title_bar_style(tauri::TitleBarStyle::Overlay)
        .hidden_title(true)
        .traffic_light_position(tauri::LogicalPosition::new(TRAFFIC_LIGHTS.0, TRAFFIC_LIGHTS.1));
    let window = builder.build()?;
    #[cfg(windows)]
    pinch_reaches_page(&window);
    Ok(window)
}

/// Windows: Tauri turns WebView2's pinch zoom off along with its zoom keys, and WebView2 then tells the page nothing of
/// a touchpad pinch. With pinch zoom on (the zoom keys still off), a pinch reaches the page as Ctrl + wheel, which the
/// reader takes as its zoom and the page holds back everywhere else (web/src/ui/desktop.ts), so the window never zooms.
#[cfg(windows)]
fn pinch_reaches_page(window: &WebviewWindow) {
    let _ = window.with_webview(|webview| unsafe {
        use webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2Settings5;
        use windows_core::Interface;
        let Ok(core) = webview.controller().CoreWebView2() else { return };
        let Ok(settings) = core.Settings() else { return };
        if let Ok(settings) = settings.cast::<ICoreWebView2Settings5>() {
            let _ = settings.SetIsPinchZoomEnabled(true);
        }
    });
}
