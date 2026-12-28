//! The devices the app shows, any number, each a paperbank library: on an ssh host (`"kind": "ssh"`) or in a folder on
//! this machine (`"kind": "local"`). Read from `connection.json` in the app's config folder as `{"devices": [...]}`; a
//! file in the older form `{"cloud": {...}, "local": {...}}` is read as the two devices "cloud" and "local". A missing
//! file is written with one device, this computer's library ("local"); an ssh host is added in Settings, Devices. Every error names the file, so the fix is always "fill in this file".

use crate::ssh::Trouble;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

/// One ssh host holding a paperbank library: an alias of the user's ssh settings, or a host, user and key typed by hand.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Cloud {
    /// A Host of ~/.ssh/config, resolved again at each connect; empty for a host typed by hand.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub alias: String,
    /// The ssh host name, e.g. cluster.example.org.
    #[serde(default)]
    pub host: String,
    /// The login on that host.
    #[serde(default)]
    pub user: String,
    /// The private key file; a leading ~ is the home folder; empty for ssh's own keys and the agent.
    #[serde(default = "default_key")]
    pub key: String,
    /// A start command of the user's own, run on the host through `bash -lc` before the app looks for the library: it must print `paperbank serve --ensure`'s JSON envelope. The default starts nothing; the app does.
    #[serde(default = "default_serve")]
    pub serve: String,
    /// The library's folder on the host, as found at the last connection; empty before the first.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub root: String,
    /// The ssh program; plain `ssh` from PATH when absent (Windows OpenSSH, macOS's own).
    #[serde(default)]
    pub ssh: Option<String>,
}

impl Cloud {
    /// The device in one word: its alias, or user@host.
    pub fn place(&self) -> String {
        if !self.alias.is_empty() || self.host.is_empty() {
            return self.alias.clone();
        }
        format!("{}@{}", self.user, self.host)
    }
}

/// The library on this machine, served by a pip-installed paperbank.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Local {
    /// The data root; a leading ~ is the home folder.
    #[serde(default = "default_root")]
    pub root: String,
    /// The paperbank program (`pip install "paperbank[pymupdf,cite]"` puts it on PATH).
    #[serde(default = "default_program")]
    pub paperbank: String,
}

impl Default for Local {
    fn default() -> Self {
        Local { root: default_root(), paperbank: default_program() }
    }
}

/// Where a device's library is.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum Place {
    Ssh(Cloud),
    Local(Local),
}

/// One device: its id (fixed once made; the page keeps the chosen device and each device's place by it), the name the
/// user gave it ("" for the default name), and where its library is.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Device {
    pub id: String,
    #[serde(default)]
    pub name: String,
    #[serde(flatten)]
    pub place: Place,
}

impl Device {
    /// Whether both are the same but for the library found on the host, which needs no new connection.
    pub fn same(&self, other: &Device) -> bool {
        let mut theirs = other.clone();
        if let (Place::Ssh(mine), Place::Ssh(theirs)) = (&self.place, &mut theirs.place) {
            theirs.root = mine.root.clone();
        }
        *self == theirs
    }

    pub fn kind(&self) -> &'static str {
        match self.place {
            Place::Ssh(_) => "ssh",
            Place::Local(_) => "local",
        }
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Settings {
    pub devices: Vec<Device>,
}

impl Default for Settings {
    fn default() -> Self {
        Settings {
            devices: vec![Device { id: "local".into(), name: String::new(), place: Place::Local(Local::default()) }],
        }
    }
}

/// The older form of the file: one ssh host and this machine's library.
#[derive(Deserialize)]
struct Pair {
    #[serde(default)]
    cloud: Cloud,
    #[serde(default)]
    local: Local,
}

/// The settings from the file's words, in either form.
pub fn parse(text: &str) -> Result<Settings, String> {
    let value: serde_json::Value = serde_json::from_str(text).map_err(|e| e.to_string())?;
    if value.get("devices").is_some() {
        return serde_json::from_value(value).map_err(|e| e.to_string());
    }
    let pair: Pair = serde_json::from_value(value).map_err(|e| e.to_string())?;
    Ok(Settings {
        devices: vec![
            Device { id: "cloud".into(), name: String::new(), place: Place::Ssh(pair.cloud) },
            Device { id: "local".into(), name: String::new(), place: Place::Local(pair.local) },
        ],
    })
}

/// Settings fit to save: at least one device, each with an id of its own made of letters, digits, - and _.
pub fn check(settings: &Settings) -> Result<(), String> {
    if settings.devices.is_empty() {
        return Err("keep at least one device".into());
    }
    let mut seen = std::collections::HashSet::new();
    for device in &settings.devices {
        let fine = !device.id.is_empty() && device.id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_');
        if !fine || !seen.insert(device.id.clone()) {
            return Err(format!("each device needs an id of its own (letters, digits, - or _): {:?}", device.id));
        }
    }
    Ok(())
}

fn default_key() -> String {
    "~/.ssh/id_ed25519".into()
}
pub fn default_serve() -> String {
    "paperbank serve --ensure".into()
}
fn default_root() -> String {
    "~/Documents/paperbank".into()
}
fn default_program() -> String {
    "paperbank".into()
}

/// The app's config folder.
pub fn folder(app: &AppHandle) -> Result<PathBuf, String> {
    app.path().app_config_dir().map_err(|e| format!("no config folder for the app: {e}"))
}

/// The settings file: <app config dir>/connection.json.
pub fn file(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(folder(app)?.join("connection.json"))
}

/// The settings as the file holds them (paths with ~ unexpanded), a template written first when there is no file.
pub fn load_raw(app: &AppHandle) -> Result<Settings, String> {
    let path = file(app)?;
    if !path.exists() {
        write_template(&path)?;
    }
    let text = std::fs::read_to_string(&path).map_err(|e| format!("cannot read {}: {e}", path.display()))?;
    parse(&text).map_err(|e| format!("{} is not valid: {e}", path.display()))
}

/// Write the settings the Settings page gives.
pub fn save(app: &AppHandle, settings: &Settings) -> Result<(), String> {
    check(settings)?;
    let path = file(app)?;
    let text = serde_json::to_string_pretty(settings).map_err(|e| e.to_string())?;
    std::fs::write(&path, text).map_err(|e| format!("cannot write {}: {e}", path.display()))
}

/// Keep the library found on a device's host with the device.
pub fn keep_root(app: &AppHandle, id: &str, root: &str) -> Result<(), String> {
    let mut settings = load_raw(app)?;
    for device in &mut settings.devices {
        if let (true, Place::Ssh(cloud)) = (device.id == id, &mut device.place) {
            if cloud.root == root {
                return Ok(());
            }
            cloud.root = root.to_string();
        }
    }
    save(app, &settings)
}

/// A device whose host changed has not had its library found yet.
pub fn forget_moved_roots(before: &Settings, after: &mut Settings) {
    for device in &mut after.devices {
        let Place::Ssh(cloud) = &mut device.place else { continue };
        for was in &before.devices {
            if let (true, Place::Ssh(was)) = (was.id == device.id, &was.place) {
                if was.place() != cloud.place() && was.root == cloud.root {
                    cloud.root = String::new();
                }
            }
        }
    }
}

/// The settings ready to use: paths with ~ expanded. An unreadable file is an error naming it.
pub fn load(app: &AppHandle) -> Result<Settings, String> {
    let mut found = load_raw(app)?;
    for device in &mut found.devices {
        match &mut device.place {
            Place::Ssh(cloud) => *cloud = with_home(app, cloud.clone()),
            Place::Local(local) => local.root = expand_home(&local.root, app),
        }
    }
    Ok(found)
}

/// An ssh device as the page gives it, its key's ~ expanded.
pub fn with_home(app: &AppHandle, cloud: Cloud) -> Cloud {
    Cloud { key: expand_home(&cloud.key, app), ..cloud }
}

/// An ssh device's settings, checked: an alias, or host and user given and the key file, when one is named, present.
pub fn ssh_ready(cloud: &Cloud) -> Result<Cloud, Trouble> {
    if !cloud.alias.is_empty() {
        return Ok(cloud.clone());
    }
    if cloud.host.trim().is_empty() || cloud.user.trim().is_empty() {
        return Err(Trouble::new("login", ""));
    }
    if !cloud.key.is_empty() && !Path::new(&cloud.key).is_file() {
        return Err(Trouble::new("nokey", format!("No key file at {}.", cloud.key)));
    }
    Ok(cloud.clone())
}

/// Where a local device's server keeps its own files: the app's config folder for the first ("local"), a folder of its
/// own under devices/ for any other.
pub fn device_folder(app: &AppHandle, id: &str) -> Result<PathBuf, String> {
    let base = folder(app)?;
    Ok(if id == "local" { base } else { base.join("devices").join(id) })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_older_file_is_read_as_two_devices() {
        let read = parse(r#"{"cloud": {"host": "h.example.org", "user": "me"}, "local": {"root": "~/papers"}}"#).unwrap();
        assert_eq!(read.devices.len(), 2);
        assert_eq!(read.devices[0].id, "cloud");
        assert!(matches!(&read.devices[0].place, Place::Ssh(c) if c.host == "h.example.org" && c.key == "~/.ssh/id_ed25519"));
        assert!(matches!(&read.devices[1].place, Place::Local(l) if l.root == "~/papers" && l.paperbank == "paperbank"));
    }

    #[test]
    fn a_device_list_reads_and_writes_back_the_same() {
        let text = r#"{"devices": [{"id": "fornax", "name": "Fornax", "kind": "ssh", "host": "f", "user": "u"}, {"id": "lab", "kind": "local", "root": "D:/lab"}]}"#;
        let read = parse(text).unwrap();
        assert_eq!(read.devices[1].kind(), "local");
        assert_eq!(parse(&serde_json::to_string(&read).unwrap()).unwrap(), read);
        assert!(check(&read).is_ok());
    }

    #[test]
    fn a_device_may_be_an_alias_of_the_ssh_settings() {
        let read = parse(r#"{"devices": [{"id": "ssh-1", "kind": "ssh", "alias": "lab", "key": ""}, {"id": "x", "kind": "ssh", "host": "h", "user": "u"}]}"#).unwrap();
        assert!(matches!(&read.devices[0].place, Place::Ssh(c) if c.alias == "lab" && c.host.is_empty() && c.serve == "paperbank serve --ensure"));
        let written = serde_json::to_value(&read).unwrap();
        assert_eq!(written["devices"][0]["alias"], "lab");
        assert!(written["devices"][1].get("alias").is_none());
    }

    #[test]
    fn a_library_found_on_a_host_is_forgotten_with_the_host() {
        let before = parse(r#"{"devices": [{"id": "a", "kind": "ssh", "alias": "lab", "root": "/h/papers"}, {"id": "b", "kind": "ssh", "alias": "lab", "root": "/h/more"}]}"#).unwrap();
        let mut after = before.clone();
        if let Place::Ssh(cloud) = &mut after.devices[0].place {
            cloud.alias = "cluster".into();
        }
        forget_moved_roots(&before, &mut after);
        let roots: Vec<_> = after.devices.iter().map(|device| matches!(&device.place, Place::Ssh(cloud) if cloud.root.is_empty())).collect();
        assert_eq!(roots, [true, false]);
    }

    #[test]
    fn a_new_app_starts_with_this_computer_only() {
        let first = Settings::default();
        assert_eq!(first.devices.len(), 1);
        assert!(matches!(&first.devices[0].place, Place::Local(l) if l.paperbank == "paperbank"));
    }

    #[test]
    fn ids_must_be_their_own() {
        let mut two = Settings::default();
        two.devices.push(two.devices[0].clone());
        assert!(check(&two).is_err());
        assert!(check(&Settings { devices: vec![] }).is_err());
        assert!(parse(r#"{"devices": [{"id": "x", "kind": "ftp"}]}"#).is_err());
    }
}

fn write_template(path: &Path) -> Result<(), String> {
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir).map_err(|e| format!("cannot make {}: {e}", dir.display()))?;
    }
    let text = serde_json::to_string_pretty(&Settings::default()).map_err(|e| e.to_string())?;
    std::fs::write(path, text).map_err(|e| format!("cannot write {}: {e}", path.display()))
}

fn expand_home(path: &str, app: &AppHandle) -> String {
    match (path.strip_prefix("~/").or_else(|| path.strip_prefix("~\\")), app.path().home_dir()) {
        (Some(rest), Ok(home)) => home.join(rest).to_string_lossy().into_owned(),
        _ => path.to_string(),
    }
}
