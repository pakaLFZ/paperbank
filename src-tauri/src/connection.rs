//! The two banks the app shows: Cloud, a library on an ssh host, and Local, a library on this machine.
//! Read from `connection.json` in the app's config folder; a missing file is written as a template, and every error
//! names the file, so the fix is always "fill in this file".

use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

/// One ssh host holding a paperbank library.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Cloud {
    /// The ssh host name, e.g. cluster.example.org.
    #[serde(default)]
    pub host: String,
    /// The login on that host.
    #[serde(default)]
    pub user: String,
    /// The private key file; a leading ~ is the home folder.
    #[serde(default = "default_key")]
    pub key: String,
    /// Run on the host through `bash -lc`; it must print `paperbank serve --ensure`'s JSON envelope.
    #[serde(default = "default_serve")]
    pub serve: String,
    /// The ssh program; plain `ssh` from PATH when absent (Windows OpenSSH, macOS's own).
    #[serde(default)]
    pub ssh: Option<String>,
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

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Settings {
    #[serde(default)]
    pub cloud: Cloud,
    #[serde(default)]
    pub local: Local,
}

fn default_key() -> String {
    "~/.ssh/id_ed25519".into()
}
fn default_serve() -> String {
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
    serde_json::from_str(&text).map_err(|e| format!("{} is not valid: {e}", path.display()))
}

/// Write the settings the Settings page gives.
pub fn save(app: &AppHandle, settings: &Settings) -> Result<(), String> {
    let path = file(app)?;
    let text = serde_json::to_string_pretty(settings).map_err(|e| e.to_string())?;
    std::fs::write(&path, text).map_err(|e| format!("cannot write {}: {e}", path.display()))
}

/// The settings ready to use: paths with ~ expanded. An unreadable file is an error naming it.
pub fn load(app: &AppHandle) -> Result<Settings, String> {
    let mut found = load_raw(app)?;
    found.cloud.key = expand_home(&found.cloud.key, app);
    found.local.root = expand_home(&found.local.root, app);
    Ok(found)
}

/// The cloud settings, checked: host and user given, key file present.
pub fn cloud(app: &AppHandle, settings: &Settings) -> Result<Cloud, String> {
    let path = file(app)?;
    let cloud = settings.cloud.clone();
    if cloud.host.trim().is_empty() || cloud.user.trim().is_empty() {
        return Err(format!("Fill in \"cloud\": host, user and key of your paperbank library's ssh host in\n{}\nthen press Retry.", path.display()));
    }
    if !Path::new(&cloud.key).is_file() {
        return Err(format!("No key file at {}.\nSet \"cloud\".\"key\" in\n{}\nthen press Retry.", cloud.key, path.display()));
    }
    Ok(cloud)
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
