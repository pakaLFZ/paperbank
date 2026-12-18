//! Where an address goes: the reader's own pages stay in the window, everything else opens in the system browser,
//! and a deep link (paperbank://read/<id>?page=N&note=ID) becomes the reader's address.

use std::sync::Mutex;
use tauri::webview::NewWindowResponse;
use tauri::{AppHandle, Manager, WebviewWindow, Wry};
use tauri_plugin_opener::OpenerExt;
use url::Url;

/// The page's own origin (http://tauri.localhost on Windows, tauri://localhost on macOS), the dev server, and pages
/// with no address of their own.
pub fn in_app(url: &Url) -> bool {
    matches!(url.scheme(), "tauri" | "about" | "data" | "blob")
        || url.host_str() == Some("tauri.localhost")
        || (cfg!(dev) && url.host_str() == Some("localhost") && url.port() == Some(5173))
}

/// The reader's address for an in-app URL: its path and query.
pub fn app_path(url: &Url) -> String {
    match url.query() {
        Some(query) => format!("{}?{}", url.path(), query),
        None => url.path().to_string(),
    }
}

/// The reader's address for a deep link: paperbank://read/<id>?page=3 is /read/<id>?page=3.
pub fn deep_path(url: &Url) -> Option<String> {
    if url.scheme() != "paperbank" {
        return None;
    }
    let mut path = format!("/{}{}", url.host_str().unwrap_or(""), url.path());
    if path.len() > 1 && path.ends_with('/') {
        path.pop();
    }
    if let Some(query) = url.query() {
        path = format!("{path}?{query}");
    }
    Some(path)
}

/// The window the reader used last: a deep link goes there.
static LEAD: Mutex<String> = Mutex::new(String::new());

pub fn set_lead(label: &str) {
    *LEAD.lock().unwrap() = label.to_string();
}

/// The window used last, or any open one when it has closed.
fn lead(app: &AppHandle) -> Option<WebviewWindow> {
    let label = LEAD.lock().unwrap().clone();
    app.get_webview_window(&label).or_else(|| app.webview_windows().into_values().next())
}

/// Show a reader address in the window used last and bring it to the front.
pub fn go(app: &AppHandle, path: &str) {
    if let Some(window) = lead(app) {
        let target = serde_json::to_string(path).unwrap_or_else(|_| "\"/\"".into());
        let _ = window.eval(format!("window.__PAPERBANK_GO__ && window.__PAPERBANK_GO__({target})"));
        front(app);
    }
}

/// Unminimise and focus the window used last (a deep link, an agent's open).
pub fn front(app: &AppHandle) {
    if let Some(window) = lead(app) {
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

/// Open an address outside the app, in the system's browser.
pub fn outside(app: &AppHandle, url: &Url) {
    if matches!(url.scheme(), "http" | "https" | "mailto") {
        let _ = app.opener().open_url(url.as_str(), None::<&str>);
    }
}

/// window.open, target=_blank and a middle click: a print preview (blob:) opens its own window, a reader page opens in a
/// new reader window, and any other address goes to the browser.
pub fn new_window(app: &AppHandle, url: Url) -> NewWindowResponse<Wry> {
    if url.scheme() == "blob" {
        return NewWindowResponse::Allow;
    }
    if in_app(&url) {
        crate::open_window(app, Some(app_path(&url)));
    } else {
        outside(app, &url);
    }
    NewWindowResponse::Deny
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn deep_links_become_reader_addresses() {
        let link = Url::parse("paperbank://read/3fa9c1?page=4&note=0a1b2c3d4e5f").unwrap();
        assert_eq!(deep_path(&link).as_deref(), Some("/read/3fa9c1?page=4&note=0a1b2c3d4e5f"));
        assert_eq!(deep_path(&Url::parse("paperbank://notes").unwrap()).as_deref(), Some("/notes"));
        assert_eq!(deep_path(&Url::parse("https://example.org").unwrap()), None);
    }

    #[test]
    fn only_the_app_origin_stays_in_the_window() {
        assert!(in_app(&Url::parse("http://tauri.localhost/read/abc").unwrap()));
        assert!(in_app(&Url::parse("tauri://localhost/").unwrap()));
        assert!(!in_app(&Url::parse("https://doi.org/10.1/x").unwrap()));
        assert!(!in_app(&Url::parse("http://127.0.0.1:8890/pdf/abc").unwrap()));
    }
}
