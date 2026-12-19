//! paperbank desktop: the reader of a paperbank library in its own window, for two banks at once: Cloud, a library on an
//! ssh host (its `paperbank serve` forwarded here over ssh), and Local, a library on this machine (a local
//! `paperbank serve`). The window opens at once; each bank connects in the background on its own fixed loopback port,
//! and the page shows how each stands (`bank_states`), asks for another try (`bank_retry`) and reads and saves the
//! connection settings from its Settings page and its setup guide (`connection_get`, `connection_set`), and checks and
//! trusts the Cloud host's key for the guide (`host_key_known`, `host_key_scan`, `host_key_trust`). The library is reached
//! only through the servers' HTTP routes, as in a browser; commands are for the shell alone (spec/app/desktop.md).

mod banks;
mod connection;
mod hostkey;
mod links;
mod local;
mod process;
mod ssh;
mod tunnel;
mod window;

use banks::{Bank, State};
use local::LocalServer;
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Manager, RunEvent, WindowEvent};
use tauri_plugin_deep_link::DeepLinkExt;
use tunnel::Tunnel;

/// What the app holds while it runs.
struct Shell {
    cloud: Arc<Bank>,
    local: Arc<Bank>,
    tunnel: Mutex<Option<Arc<Tunnel>>>,
    server: Mutex<Option<Arc<LocalServer>>>,
}

#[tauri::command]
fn bank_states(shell: tauri::State<'_, Shell>) -> Vec<banks::View> {
    vec![shell.cloud.view(), shell.local.view()]
}

/// The settings file as it stands, for the Settings page's Device section.
#[tauri::command]
fn connection_get(app: AppHandle) -> Result<connection::Settings, String> {
    connection::load_raw(&app)
}

/// Save the Settings page's Device section and reconnect each bank whose settings changed.
#[tauri::command]
fn connection_set(app: AppHandle, settings: connection::Settings) -> Result<(), String> {
    let before = connection::load_raw(&app).unwrap_or_default();
    connection::save(&app, &settings)?;
    if before.cloud != settings.cloud {
        start_cloud(&app);
    }
    if before.local != settings.local {
        start_local(&app);
    }
    Ok(())
}

/// Whether ~/.ssh/known_hosts knows the Cloud host (the setup guide's Host key step).
#[tauri::command]
fn host_key_known(app: AppHandle, host: String) -> Result<bool, String> {
    hostkey::known(&app, &host)
}

/// The keys the host offers now, with fingerprints, for the user to check before trusting them.
#[tauri::command]
async fn host_key_scan(host: String) -> Result<Vec<hostkey::Offered>, String> {
    tauri::async_runtime::spawn_blocking(move || hostkey::scan(&host)).await.map_err(|e| e.to_string())?
}

/// Add exactly the lines the user was shown to ~/.ssh/known_hosts.
#[tauri::command]
fn host_key_trust(app: AppHandle, host: String, lines: Vec<String>) -> Result<(), String> {
    hostkey::trust(&app, &host, &lines)
}

#[tauri::command]
fn bank_retry(app: AppHandle, key: String) {
    match key.as_str() {
        "cloud" => start_cloud(&app),
        "local" => start_local(&app),
        _ => {}
    }
}

/// A new reader window (Ctrl+N, the reader's menu), at `path` or the Library.
#[tauri::command]
fn new_window(app: AppHandle, path: Option<String>) {
    open_window(&app, path);
}

/// Open one more reader window on the app's banks. It is built on the async runtime: building a window inside a
/// synchronous command or an event callback can hold up the event loop on Windows.
pub(crate) fn open_window(app: &AppHandle, start: Option<String>) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let (cloud, local) = {
            let shell = app.state::<Shell>();
            (Arc::clone(&shell.cloud), Arc::clone(&shell.local))
        };
        if let Ok(window) = window::open(&app, &[&*cloud, &*local], start.as_deref()) {
            let _ = window.set_focus();
        }
    });
}

fn start_cloud(app: &AppHandle) {
    let shell = app.state::<Shell>();
    let old = shell.tunnel.lock().unwrap().take();
    if let Some(old) = old {
        old.close();
    }
    shell.cloud.set(State::Connecting);
    match connection::load(app).and_then(|s| connection::cloud(app, &s)) {
        Ok(cloud) => *shell.tunnel.lock().unwrap() = Some(Tunnel::start(Arc::clone(&shell.cloud), cloud)),
        Err(error) => shell.cloud.set(State::Failed { error }),
    }
}

fn start_local(app: &AppHandle) {
    let shell = app.state::<Shell>();
    let old = shell.server.lock().unwrap().take();
    if let Some(old) = old {
        old.close();
    }
    shell.local.set(State::Connecting);
    match connection::load(app).and_then(|s| Ok((s, connection::folder(app)?))) {
        Ok((settings, folder)) => *shell.server.lock().unwrap() = Some(LocalServer::start(Arc::clone(&shell.local), settings.local, folder)),
        Err(error) => shell.local.set(State::Failed { error }),
    }
}

const NEW_WINDOW: &str = "new-window";

/// macOS's menu bar: the system's own menus, with New Window (Cmd+N) first in File.
#[cfg(target_os = "macos")]
fn menu_with_new_window(app: &AppHandle) -> tauri::Result<tauri::menu::Menu<tauri::Wry>> {
    use tauri::menu::{Menu, MenuItem, MenuItemKind};
    let menu = Menu::default(app)?;
    let item = MenuItem::with_id(app, NEW_WINDOW, "New Window", true, Some("CmdOrCtrl+N"))?;
    for entry in menu.items()? {
        if let MenuItemKind::Submenu(sub) = entry {
            if sub.text()? == "File" {
                sub.prepend(&item)?;
            }
        }
    }
    Ok(menu)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default();
    #[cfg(desktop)]
    {
        /* Starting paperbank again opens another window in this one app (they share its banks); a deep link instead goes to the window used last (the deep-link plugin). */
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            if argv.iter().any(|arg| arg.starts_with("paperbank:")) {
                links::front(app);
            } else {
                open_window(app, None);
            }
        }));
    }
    let app = builder
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![bank_states, bank_retry, connection_get, connection_set, host_key_known, host_key_scan, host_key_trust, new_window])
        .on_menu_event(|app, event| {
            if event.id() == NEW_WINDOW {
                open_window(app, None);
            }
        })
        .on_window_event(|window, event| {
            if let WindowEvent::Focused(true) = event {
                links::set_lead(window.label());
            }
        })
        .setup(|app| {
            let shell = Shell {
                cloud: Arc::new(Bank::new("cloud", "Cloud")?),
                local: Arc::new(Bank::new("local", "Local")?),
                tunnel: Mutex::new(None),
                server: Mutex::new(None),
            };
            app.manage(shell);
            let handle = app.handle().clone();
            start_cloud(&handle);
            start_local(&handle);
            #[cfg(any(windows, target_os = "linux"))]
            let _ = app.deep_link().register("paperbank");
            let start = app.deep_link().get_current().ok().flatten().and_then(|urls| urls.iter().find_map(links::deep_path));
            let deep = handle.clone();
            app.deep_link().on_open_url(move |event| {
                if let Some(path) = event.urls().iter().find_map(links::deep_path) {
                    links::go(&deep, &path);
                }
            });
            let (cloud, local) = {
                let shell = handle.state::<Shell>();
                (Arc::clone(&shell.cloud), Arc::clone(&shell.local))
            };
            links::set_lead(window::open(&handle, &[&*cloud, &*local], start.as_deref())?.label());
            #[cfg(target_os = "macos")]
            app.set_menu(menu_with_new_window(&handle)?)?;
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("paperbank could not start its window system");
    app.run(|app, event| {
        if let RunEvent::Exit = event {
            let shell = app.state::<Shell>();
            let tunnel = shell.tunnel.lock().unwrap().take();
            let server = shell.server.lock().unwrap().take();
            if let Some(tunnel) = tunnel {
                tunnel.close();
            }
            if let Some(server) = server {
                server.close();
            }
        }
    });
}
