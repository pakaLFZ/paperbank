//! Local: a library on this machine, served by the pip-installed paperbank (`paperbank serve`) on the bank's loopback
//! port. Its own config file (local-config.json in the app's config folder) names the data root, so it never touches a
//! paperbank config the user keeps for the command line. The root is made with `paperbank init` the first time.

use crate::agent_door;
use crate::banks::{Bank, State};
use crate::install;
use crate::connection::Local;
use crate::process;
use crate::tunnel::ping;
use std::fs::File;
use std::path::{Path, PathBuf};
use std::process::{Child, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

const REACH: Duration = Duration::from_secs(30);

pub struct LocalServer {
    bank: Arc<Bank>,
    local: Local,
    folder: PathBuf,
    child: Mutex<Option<Child>>,
    closing: AtomicBool,
}

impl LocalServer {
    /// Start the server in the background and start it again whenever it stops, until `close`.
    pub fn start(bank: Arc<Bank>, local: Local, folder: PathBuf) -> Arc<LocalServer> {
        bank.set_place(local.root.clone());
        let server = Arc::new(LocalServer { bank, local, folder, child: Mutex::new(None), closing: AtomicBool::new(false) });
        let keeper = Arc::clone(&server);
        std::thread::spawn(move || keeper.keep());
        server
    }

    fn keep(&self) {
        while !self.closing.load(Ordering::SeqCst) {
            let stopped = match self.child.lock().unwrap().as_mut() {
                Some(child) => !matches!(child.try_wait(), Ok(None)),
                None => true,
            };
            if stopped {
                self.bank.set(State::Connecting);
                match self.launch() {
                    Ok(reader) => self.bank.set(State::Ready { reader, old: false }),
                    Err(error) => {
                        self.bank.set(State::failed(error));
                        return;
                    }
                }
            }
            std::thread::sleep(Duration::from_secs(2));
        }
    }

    fn config(&self) -> Result<PathBuf, String> {
        let path = self.folder.join("local-config.json");
        if !path.exists() {
            let config = serde_json::json!({"root": self.local.root, "engine": "pymupdf", "fallback_engine": null, "mailto": null});
            std::fs::create_dir_all(&self.folder).map_err(|e| e.to_string())?;
            std::fs::write(&path, serde_json::to_string_pretty(&config).unwrap_or_default()).map_err(|e| format!("cannot write {}: {e}", path.display()))?;
        }
        Ok(path)
    }

    /// The paperbank to run: the one the device names, or the app's own (install.rs) when it names the default.
    fn program(&self) -> Result<String, String> {
        if self.local.paperbank != "paperbank" {
            return Ok(self.local.paperbank.clone());
        }
        let report = |step: &str| self.bank.set(State::Installing { step: step.to_string() });
        let program = install::ensure(&self.folder, &report)?;
        self.bank.set(State::Connecting);
        Ok(program.to_string_lossy().to_string())
    }

    fn launch(&self) -> Result<u64, String> {
        let config = self.config()?;
        let program = self.program()?;
        if self.bank.key == "local" {
            agent_door::open(agent_door::Door {
                app: "paperbank",
                run: vec![PathBuf::from(&program)],
                env: vec![("PAPERBANK_CONFIG", config.clone())],
                kept: self.folder.clone(),
            });
        }
        if !Path::new(&self.local.root).join("library").is_dir() {
            let made = process::command(&program)
                .args(["init", "--root", &self.local.root])
                .env("PAPERBANK_CONFIG", &config)
                .output()
                .map_err(|e| self.missing(e))?;
            if !made.status.success() {
                return Err(format!("paperbank init --root {} failed:\n{}", self.local.root, String::from_utf8_lossy(&made.stdout)));
            }
        }
        let log_path = self.folder.join("local-serve.log");
        let log = File::create(&log_path).map_err(|e| e.to_string())?;
        let mut child = process::command(&program)
            .args(["serve", "--port", &self.bank.port.to_string()])
            .env("PAPERBANK_CONFIG", &config)
            .stdout(Stdio::from(log.try_clone().map_err(|e| e.to_string())?))
            .stderr(Stdio::from(log))
            .spawn()
            .map_err(|e| self.missing(e))?;
        let deadline = Instant::now() + REACH;
        while Instant::now() < deadline {
            if let Ok(Some(status)) = child.try_wait() {
                let said = std::fs::read_to_string(&log_path).unwrap_or_default();
                return Err(format!("paperbank serve stopped at once ({status}):\n{}", said.lines().rev().take(8).collect::<Vec<_>>().into_iter().rev().collect::<Vec<_>>().join("\n")));
            }
            if let Some(reader) = ping(self.bank.port) {
                *self.child.lock().unwrap() = Some(child);
                return Ok(reader);
            }
            std::thread::sleep(Duration::from_millis(300));
        }
        process::stop(&mut child);
        Err(format!("paperbank serve did not answer in {} s; its log is {}", REACH.as_secs(), log_path.display()))
    }

    fn missing(&self, error: std::io::Error) -> String {
        format!(
            "cannot run \"{}\" ({error}). Set this device's paperbank program in Settings, Devices to its full path, or to \"paperbank\" for the app's own.",
            self.local.paperbank
        )
    }

    /// Stop the server and stop keeping it (the app quits, or a retry replaces it).
    pub fn close(&self) {
        self.closing.store(true, Ordering::SeqCst);
        if let Some(mut child) = self.child.lock().unwrap().take() {
            process::stop(&mut child);
        }
    }
}
