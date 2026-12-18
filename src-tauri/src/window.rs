//! The reader's window: the bundled web app, told before any of its scripts run where each bank's server is and which
//! bank the reader chose last (`localStorage["paperbank.bank"]`, set by the bank switch in the top row).
//! Windows: no frame; the page draws the minimise, maximise and close buttons in its own top row (web/src/ui/WindowControls.tsx).
//! macOS: the title bar is laid over the page, so the traffic lights stand in the page's top row.

use crate::banks::Bank;
use crate::links;
use tauri::{AppHandle, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

/// The script run before the page: the banks, the chosen bank's server, and on the first load only, the start address.
fn init_script(banks: &[&Bank], start: Option<&str>) -> String {
    let list: Vec<serde_json::Value> = banks
        .iter()
        .map(|b| serde_json::json!({"key": b.key, "label": b.label, "server": b.server(), "place": b.place.lock().unwrap().clone()}))
        .collect();
    let mut script = format!(
        "(function () {{ var banks = {}; var chosen = null; try {{ chosen = localStorage.getItem('paperbank.bank'); }} catch (e) {{}} \
         var bank = banks.find(function (b) {{ return b.key === chosen; }}) || banks[0]; \
         window.__PAPERBANK_BANKS__ = banks; window.__PAPERBANK_BANK__ = bank.key; window.__PAPERBANK_SERVER__ = bank.server; }})();",
        serde_json::Value::Array(list)
    );
    if let Some(path) = start {
        let path = serde_json::to_string(path).unwrap_or_default();
        script.push_str(&format!(
            "if (window.top === window && !sessionStorage.getItem('pb.started')) {{ sessionStorage.setItem('pb.started', '1'); history.replaceState(null, '', {path}); }}"
        ));
    }
    script
}

/// Make the main window, opening at `start` (a deep link's address) when given.
pub fn open(app: &AppHandle, banks: &[&Bank], start: Option<&str>) -> tauri::Result<WebviewWindow> {
    let on_nav = app.clone();
    let on_new = app.clone();
    let builder = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
        .title("paperbank")
        .inner_size(920.0, 620.0)
        .min_inner_size(400.0, 320.0)
        .center()
        .initialization_script(init_script(banks, start))
        .disable_drag_drop_handler()
        .on_navigation(move |url| {
            if links::in_app(url) {
                return true;
            }
            links::outside(&on_nav, url);
            false
        })
        .on_new_window(move |url, _features| links::new_window(&on_new, url));
    #[cfg(windows)]
    let builder = builder.decorations(false);
    #[cfg(target_os = "macos")]
    let builder = builder.title_bar_style(tauri::TitleBarStyle::Overlay).hidden_title(true);
    builder.build()
}
