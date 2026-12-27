//! paperbank desktop: the reader of paperbank libraries in its own windows, for any number of devices at once (Settings,
//! Devices): a library on an ssh host (its `paperbank serve` forwarded here over ssh) or a library in a folder on this
//! machine (a local `paperbank serve`). The window opens at once; each device's bank connects in the background on its own fixed loopback port,
//! and the page shows how each stands (`bank_states`), asks for another try (`bank_retry`) and reads and saves the
//! connection settings from its Settings page and its setup guide (`connection_get`, `connection_set`), says which device each window shows (`bank_use`), lists the hosts of the user's ssh settings (`ssh_hosts_found`), sets paperbank up on a host once the user agreed (`bank_set_up`), and shows and
//! trusts a new host's key (`host_key_scan`, `host_key_trust`). The library is reached
//! only through the servers' HTTP routes, as in a browser; commands are for the shell alone (spec/app/desktop.md).

mod agent_door;
#[cfg(target_os = "macos")]
mod agent_menu;
mod install;
mod banks;
mod connection;
mod hostkey;
mod links;
mod local;
mod process;
mod ssh;
mod ssh_hosts;
mod tunnel;
mod window;

use banks::{Bank, State};
use connection::{Cloud, Device, Place};
use local::LocalServer;
use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Manager, RunEvent, WindowEvent};
use tauri_plugin_deep_link::DeepLinkExt;
use tunnel::Tunnel;

/// One device while the app runs: its bank, the settings it was started with, and its ssh forward or local server.
struct Running {
    bank: Arc<Bank>,
    device: Option<Device>,
    tunnel: Option<Arc<Tunnel>>,
    server: Option<Arc<LocalServer>>,
}

impl Running {
    fn stop(&mut self) {
        if let Some(tunnel) = self.tunnel.take() {
            tunnel.close();
        }
        if let Some(server) = self.server.take() {
            server.close();
        }
    }
}

/// What the app holds while it runs: the devices, in the order connection.json lists them.
struct Shell {
    devices: Mutex<Vec<Running>>,
    /// The device each window shows, by the window's label.
    shown: Mutex<HashMap<String, String>>,
}

fn banks_of(app: &AppHandle) -> Vec<Arc<Bank>> {
    app.state::<Shell>().devices.lock().unwrap().iter().map(|running| Arc::clone(&running.bank)).collect()
}

#[tauri::command]
fn bank_states(app: AppHandle) -> Vec<banks::View> {
    banks_of(&app).iter().map(|bank| bank.view()).collect()
}

/// The settings file as it stands, for the Settings page's Device section.
#[tauri::command]
fn connection_get(app: AppHandle) -> Result<connection::Settings, String> {
    connection::load_raw(&app)
}

/// Save the Settings page's Devices section: a device added is started, one removed is stopped, one changed is
/// reconnected; the others are left as they are.
#[tauri::command]
fn connection_set(app: AppHandle, settings: connection::Settings) -> Result<(), String> {
    connection::save(&app, &settings)?;
    sync_devices(&app, false);
    Ok(())
}

/// The hosts of the user's ssh settings that no device uses yet, read from the files; nothing is contacted.
#[tauri::command]
fn ssh_hosts_found(app: AppHandle) -> Result<Vec<String>, String> {
    let mut found = ssh_hosts::config_file().map(|file| ssh_hosts::list(&file)).unwrap_or_default();
    for device in connection::load_raw(&app)?.devices {
        if let Place::Ssh(cloud) = device.place {
            found.retain(|alias| *alias != cloud.alias && *alias != cloud.host);
        }
    }
    Ok(found)
}

/// The key offered now by the device's host, or by the jump host before it, when this computer does not know it yet; for the user to check before trusting it.
#[tauri::command]
async fn host_key_scan(app: AppHandle, place: Cloud) -> Result<Vec<hostkey::Offered>, String> {
    let home = app.path().home_dir().map_err(|e| e.to_string())?;
    let place = connection::with_home(&app, place);
    tauri::async_runtime::spawn_blocking(move || hostkey::scan(&place, &home)).await.map_err(|e| e.to_string())?
}

/// Add exactly the lines the user was shown to known_hosts.
#[tauri::command]
async fn host_key_trust(app: AppHandle, place: Cloud, lines: Vec<String>) -> Result<(), String> {
    let home = app.path().home_dir().map_err(|e| e.to_string())?;
    let place = connection::with_home(&app, place);
    tauri::async_runtime::spawn_blocking(move || hostkey::trust(&place, &home, &lines)).await.map_err(|e| e.to_string())?
}

/// The window shows this device now: a device in a window is connected again by itself when its connection drops.
#[tauri::command]
fn bank_use(window: tauri::WebviewWindow, key: String) {
    let app = window.app_handle();
    app.state::<Shell>().shown.lock().unwrap().insert(window.label().to_string(), key);
    mark_shown(app);
}

fn mark_shown(app: &AppHandle) {
    let shell = app.state::<Shell>();
    let shown = shell.shown.lock().unwrap().clone();
    for running in shell.devices.lock().unwrap().iter() {
        running.bank.show(shown.values().any(|key| *key == running.bank.key));
    }
}

/// The user agreed to set paperbank up, or to update it, on the device's host.
#[tauri::command]
fn bank_set_up(app: AppHandle, key: String) {
    for running in app.state::<Shell>().devices.lock().unwrap().iter() {
        if let (true, Some(tunnel)) = (running.bank.key == key, &running.tunnel) {
            tunnel.set_up();
        }
    }
}

#[tauri::command]
fn bank_retry(app: AppHandle, key: String) {
    let settings = connection::load(&app);
    let shell = app.state::<Shell>();
    let mut devices = shell.devices.lock().unwrap();
    if let Some(running) = devices.iter_mut().find(|running| running.bank.key == key) {
        match &settings {
            Ok(found) => match found.devices.iter().find(|device| device.id == key) {
                Some(device) => start(&app, running, device.clone()),
                None => running.bank.set(State::failed("This device is no longer in Settings, Devices.")),
            },
            Err(error) => running.bank.set(State::failed(error.clone())),
        }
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
        let banks = banks_of(&app);
        if let Ok(window) = window::open(&app, &banks, start.as_deref()) {
            let _ = window.set_focus();
        }
    });
}

/// (Re)connect one device with these settings.
fn start(app: &AppHandle, running: &mut Running, device: Device) {
    running.stop();
    running.bank.name(&device.name, device.kind());
    running.bank.set(State::Connecting);
    match &device.place {
        Place::Ssh(cloud) => match connection::ssh_ready(cloud) {
            Ok(cloud) => running.tunnel = Some(Tunnel::start(Arc::clone(&running.bank), cloud)),
            Err(trouble) => running.bank.set(trouble.into()),
        },
        Place::Local(local) => match connection::device_folder(app, &device.id) {
            Ok(folder) => running.server = Some(LocalServer::start(Arc::clone(&running.bank), local.clone(), folder)),
            Err(error) => running.bank.set(State::failed(error)),
        },
    }
    running.device = Some(device);
}

/// Bring the running devices in line with connection.json: start the new ones, stop the removed ones, reconnect the
/// changed ones (all of them when `all`). Each device keeps its bank, and so its loopback port, for the app's life.
fn sync_devices(app: &AppHandle, all: bool) {
    let shell = app.state::<Shell>();
    let mut devices = shell.devices.lock().unwrap();
    let settings = match connection::load(app) {
        Ok(found) => found,
        Err(error) => {
            for running in devices.iter() {
                running.bank.set(State::failed(error.clone()));
            }
            if devices.is_empty() {
                if let Ok(bank) = Bank::new("local", "", "local") {
                    bank.set(State::failed(error));
                    devices.push(Running { bank: Arc::new(bank), device: None, tunnel: None, server: None });
                }
            }
            return;
        }
    };
    let mut kept: Vec<Running> = Vec::new();
    let mut old: Vec<Running> = std::mem::take(&mut *devices);
    for device in settings.devices {
        let mut running = match old.iter().position(|running| running.bank.key == device.id) {
            Some(index) => old.remove(index),
            None => match Bank::new(&device.id, &device.name, device.kind()) {
                Ok(bank) => Running { bank: Arc::new(bank), device: None, tunnel: None, server: None },
                Err(_) => continue,
            },
        };
        if all || running.device.as_ref() != Some(&device) {
            start(app, &mut running, device);
        }
        kept.push(running);
    }
    for mut gone in old {
        gone.stop();
    }
    *devices = kept;
    drop(devices);
    mark_shown(app);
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
        .invoke_handler(tauri::generate_handler![bank_states, bank_retry, connection_get, connection_set, bank_use, bank_set_up, ssh_hosts_found, host_key_scan, host_key_trust, new_window])
        .on_menu_event(|app, event| {
            if event.id() == NEW_WINDOW {
                open_window(app, None);
            }
        })
        .on_window_event(|window, event| {
            if let WindowEvent::Focused(true) = event {
                links::set_lead(window.label());
            }
            if let WindowEvent::Destroyed = event {
                window.state::<Shell>().shown.lock().unwrap().remove(window.label());
                mark_shown(window.app_handle());
            }
        })
        .setup(|app| {
            app.manage(Shell { devices: Mutex::new(Vec::new()), shown: Mutex::new(HashMap::new()) });
            let handle = app.handle().clone();
            sync_devices(&handle, true);
            #[cfg(any(windows, target_os = "linux"))]
            let _ = app.deep_link().register("paperbank");
            let start = app.deep_link().get_current().ok().flatten().and_then(|urls| urls.iter().find_map(links::deep_path));
            let deep = handle.clone();
            app.deep_link().on_open_url(move |event| {
                if let Some(path) = event.urls().iter().find_map(links::deep_path) {
                    links::go(&deep, &path);
                }
            });
            links::set_lead(window::open(&handle, &banks_of(&handle), start.as_deref())?.label());
            #[cfg(target_os = "macos")]
            {
                app.set_menu(menu_with_new_window(&handle)?)?;
                agent_menu::add(&handle, "paperbank", 2)?;
            }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("paperbank could not start its window system");
    app.run(|app, event| {
        if let RunEvent::Exit = event {
            let shell = app.state::<Shell>();
            for running in shell.devices.lock().unwrap().iter_mut() {
                running.stop();
            }
            ssh::tidy();
        }
    });
}
