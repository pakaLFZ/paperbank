//! paperbank desktop: the reader of paperbank libraries in its own windows, for any number of devices at once (Settings,
//! Devices): a library on an ssh host (its `paperbank serve` forwarded here over ssh) or a library in a folder on this
//! machine (a local `paperbank serve`). The window opens at once; the device it shows connects in the background, each device on its own fixed loopback port,
//! and the page shows how each stands (`bank_states`), asks for another try (`bank_retry`) and reads and saves the
//! connection settings from its Settings page and its setup guide (`connection_get`, `connection_set`), says which device each window shows (`bank_use`), lists the hosts of the user's ssh settings (`ssh_hosts_found`), and shows and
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
use std::path::PathBuf;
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

    /// Take these settings: a library on this computer starts, an ssh device waits for `contact`.
    fn start(&mut self, device: Device, folder: &Folder) {
        self.stop();
        self.bank.name(&device.name, device.kind());
        match &device.place {
            Place::Ssh(cloud) => {
                self.bank.set_place(cloud.place());
                self.bank.set(State::Idle);
            }
            Place::Local(local) => {
                self.bank.set(State::Connecting);
                match folder(&device.id) {
                    Ok(folder) => self.server = Some(LocalServer::start(Arc::clone(&self.bank), local.clone(), folder)),
                    Err(error) => self.bank.set(State::failed(error)),
                }
            }
        }
        self.device = Some(device);
    }

    /// Connect an ssh device: the user picked it, needs something of it, or pressed Reconnect. `keep` hears which library its host served.
    fn contact(&mut self, keep: &Keep) {
        let Some(Device { place: Place::Ssh(cloud), .. }) = &self.device else { return };
        self.bank.set(State::Connecting);
        match connection::ssh_ready(cloud) {
            Ok(cloud) => {
                let (keep, id) = (Arc::clone(keep), self.bank.key.clone());
                self.tunnel = Some(Tunnel::start(Arc::clone(&self.bank), cloud, Box::new(move |root| keep(&id, root))));
            }
            Err(trouble) => self.bank.set(trouble.into()),
        }
    }
}

/// Keeps the library a host served with its device: the device's id, the library's folder.
type Keep = Arc<dyn Fn(&str, &str) + Send + Sync>;

fn keeper(app: &AppHandle) -> Keep {
    let app = app.clone();
    Arc::new(move |id, root| {
        if let Err(error) = connection::keep_root(&app, id, root) {
            eprintln!("{error}");
        }
    })
}

/// Where a local device's server keeps its files, by the device's id.
type Folder<'a> = dyn Fn(&str) -> Result<PathBuf, String> + 'a;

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

/// Save the Settings page's Devices section: one removed is stopped, one changed is reconnected if a window shows it; an ssh device added or changed otherwise waits until it is picked.
#[tauri::command]
fn connection_set(app: AppHandle, mut settings: connection::Settings) -> Result<(), String> {
    connection::forget_moved_roots(&connection::load_raw(&app)?, &mut settings);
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

/// The window shows this device now: it is contacted if it was not yet, and connected again by itself when its connection drops. No other ssh device is contacted by itself.
#[tauri::command]
fn bank_use(window: tauri::WebviewWindow, key: String) {
    let app = window.app_handle();
    app.state::<Shell>().shown.lock().unwrap().insert(window.label().to_string(), key);
    mark_shown(app);
}

fn mark_shown(app: &AppHandle) {
    let shell = app.state::<Shell>();
    let shown: Vec<String> = shell.shown.lock().unwrap().values().cloned().collect();
    show(&mut shell.devices.lock().unwrap(), &shown, &keeper(app));
}

#[tauri::command]
fn bank_retry(app: AppHandle, key: String) {
    let settings = connection::load(&app);
    let shell = app.state::<Shell>();
    let mut devices = shell.devices.lock().unwrap();
    if let Some(running) = devices.iter_mut().find(|running| running.bank.key == key) {
        match &settings {
            Ok(found) => match found.devices.iter().find(|device| device.id == key) {
                Some(device) => {
                    running.start(device.clone(), &|id| connection::device_folder(&app, id));
                    running.contact(&keeper(&app));
                }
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

/// Bring the running devices in line with connection.json, then contact the ones a window shows.
fn sync_devices(app: &AppHandle, all: bool) {
    let shell = app.state::<Shell>();
    let mut devices = shell.devices.lock().unwrap();
    match connection::load(app) {
        Ok(settings) => fit(&mut devices, settings, all, &|id| connection::device_folder(app, id)),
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
    }
    drop(devices);
    mark_shown(app);
}

/// Take in the new devices, stop the removed ones, start the changed ones anew (all of them when `all`). Each device keeps its bank, and so its loopback port, for the app's life.
fn fit(devices: &mut Vec<Running>, settings: connection::Settings, all: bool, folder: &Folder) {
    let mut kept: Vec<Running> = Vec::new();
    let mut old: Vec<Running> = std::mem::take(devices);
    for device in settings.devices {
        let mut running = match old.iter().position(|running| running.bank.key == device.id) {
            Some(index) => old.remove(index),
            None => match Bank::new(&device.id, &device.name, device.kind()) {
                Ok(bank) => Running { bank: Arc::new(bank), device: None, tunnel: None, server: None },
                Err(_) => continue,
            },
        };
        if all || !running.device.as_ref().is_some_and(|was| was.same(&device)) {
            running.start(device, folder);
        }
        kept.push(running);
    }
    for mut gone in old {
        gone.stop();
    }
    *devices = kept;
}

/// Mark the devices the windows show, and contact those of them that were not contacted yet.
fn show(devices: &mut [Running], shown: &[String], keep: &Keep) {
    for running in devices {
        let here = shown.contains(&running.bank.key);
        running.bank.show(here);
        if here && running.bank.is_idle() {
            running.contact(keep);
        }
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
        .invoke_handler(tauri::generate_handler![bank_states, bank_retry, connection_get, connection_set, bank_use, ssh_hosts_found, host_key_scan, host_key_trust, new_window])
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

#[cfg(all(test, unix))]
mod tests {
    use super::*;
    use std::os::unix::fs::PermissionsExt;
    use std::time::{Duration, Instant};

    /// Every call of the stand-in ssh, as `<alias> login` or `<alias> asked` (ssh -G, which contacts nothing).
    fn calls(folder: &std::path::Path) -> Vec<String> {
        std::fs::read_to_string(folder.join("calls")).unwrap_or_default().lines().map(str::to_string).collect()
    }

    fn logins(folder: &std::path::Path, alias: &str) -> usize {
        calls(folder).iter().filter(|call| **call == format!("{alias} login")).count()
    }

    fn until_failed(running: &Running) {
        let deadline = Instant::now() + Duration::from_secs(20);
        while serde_json::to_value(running.bank.view()).unwrap()["state"] != "failed" {
            assert!(Instant::now() < deadline);
            std::thread::sleep(Duration::from_millis(20));
        }
    }

    #[test]
    fn a_start_contacts_only_the_chosen_device_and_a_switch_the_second_once() {
        let folder = std::env::temp_dir().join(format!("paperbank-one-device-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&folder);
        std::fs::create_dir_all(&folder).unwrap();
        let ssh = folder.join("ssh");
        let script = format!("#!/bin/sh\nfor last; do :; done\ncase \" $* \" in *\" -G \"*) echo \"$last asked\" >> {0}/calls; echo hostname $last; exit 0;; esac\necho \"$last login\" >> {0}/calls\necho Network is unreachable >&2\nexit 255\n", folder.display());
        std::fs::write(&ssh, script).unwrap();
        std::fs::set_permissions(&ssh, std::fs::Permissions::from_mode(0o755)).unwrap();
        let mut settings = connection::Settings { devices: Vec::new() };
        for name in ["one", "two", "three"] {
            let cloud = Cloud { alias: name.into(), ssh: Some(ssh.to_string_lossy().into_owned()), ..Cloud::default() };
            settings.devices.push(Device { id: name.into(), name: String::new(), place: Place::Ssh(cloud) });
        }
        let nobody: Keep = Arc::new(|_, _| ());
        let no_folder = |_: &str| Err("no local device here".to_string());
        let mut devices = Vec::new();

        fit(&mut devices, settings.clone(), true, &no_folder);
        std::thread::sleep(Duration::from_millis(500));
        assert!(calls(&folder).is_empty());

        show(&mut devices, &["one".to_string()], &nobody);
        until_failed(&devices[0]);
        assert_eq!(logins(&folder, "one"), 1);
        let other = serde_json::to_value(devices[1].bank.view()).unwrap();
        assert_eq!((&other["state"], &other["place"]), (&"idle".into(), &"two".into()));

        show(&mut devices, &["two".to_string()], &nobody);
        until_failed(&devices[1]);
        assert_eq!(logins(&folder, "two"), 1);

        settings.devices[2].name = "renamed".into();
        fit(&mut devices, settings, false, &no_folder);
        show(&mut devices, &["two".to_string()], &nobody);
        std::thread::sleep(Duration::from_millis(7500));
        assert_eq!(logins(&folder, "one"), 1, "a device no window shows is not tried again");
        assert_eq!(logins(&folder, "two"), 2, "the one shown is, after its pause");
        assert!(calls(&folder).iter().all(|call| !call.starts_with("three")));
        for running in &mut devices {
            running.stop();
        }
    }
}
