//! The banks the window can show, one per device, each on a loopback port fixed for the app's life, and how each one
//! stands now. The page reads the states through `bank_states` and asks for another try through `bank_retry`; the
//! library itself is only ever reached through the bank's HTTP server.

use serde::Serialize;
use std::net::TcpListener;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;

#[derive(Clone, Debug, Serialize)]
#[serde(tag = "state", rename_all = "lowercase")]
pub enum State {
    /// An ssh device the app has not contacted: it waits until a window shows it or something needs it.
    Idle,
    Connecting,
    Updating { step: String },
    Installing { step: String },
    /// `old`: why the reader is still an older one, when it could not be moved to the app's version.
    Ready { reader: u64, old: Option<String> },
    /// `why` says which kind of failure it is (ssh.rs, Trouble; "" for a local library), `help` holds a command that helps, `again` whether the app tries again by itself.
    Failed { error: String, why: &'static str, help: Option<String>, again: bool },
}

pub struct Bank {
    /// The device's id in connection.json; never changes while the app runs.
    pub key: String,
    pub port: u16,
    /// The device's name as the user gave it ("" for the default name the page makes).
    pub label: Mutex<String>,
    /// "ssh" or "local".
    pub kind: Mutex<&'static str>,
    pub place: Mutex<String>,
    state: Mutex<State>,
    /// Whether a window shows this device now.
    shown: AtomicBool,
}

/// What the page is told about one bank.
#[derive(Serialize)]
pub struct View {
    key: String,
    label: String,
    kind: &'static str,
    server: String,
    place: String,
    #[serde(flatten)]
    state: State,
}

impl State {
    /// A failure that waits for the user.
    pub fn failed(error: impl Into<String>) -> State {
        State::Failed { error: error.into(), why: "", help: None, again: false }
    }
}

impl Bank {
    pub fn new(key: &str, label: &str, kind: &'static str) -> Result<Bank, String> {
        Ok(Bank {
            key: key.to_string(),
            port: free_port()?,
            label: Mutex::new(label.to_string()),
            kind: Mutex::new(kind),
            place: Mutex::new(String::new()),
            state: Mutex::new(State::Connecting),
            shown: AtomicBool::new(false),
        })
    }

    pub fn server(&self) -> String {
        format!("http://127.0.0.1:{}", self.port)
    }

    pub fn set(&self, state: State) {
        *self.state.lock().unwrap() = state;
    }

    pub fn show(&self, shown: bool) {
        self.shown.store(shown, Ordering::SeqCst);
    }

    pub fn in_use(&self) -> bool {
        self.shown.load(Ordering::SeqCst)
    }

    pub fn is_idle(&self) -> bool {
        matches!(*self.state.lock().unwrap(), State::Idle)
    }

    pub fn set_place(&self, place: String) {
        *self.place.lock().unwrap() = place;
    }

    pub fn name(&self, label: &str, kind: &'static str) {
        *self.label.lock().unwrap() = label.to_string();
        *self.kind.lock().unwrap() = kind;
    }

    pub fn view(&self) -> View {
        View {
            key: self.key.clone(),
            label: self.label.lock().unwrap().clone(),
            kind: *self.kind.lock().unwrap(),
            server: self.server(),
            place: self.place.lock().unwrap().clone(),
            state: self.state.lock().unwrap().clone(),
        }
    }
}

fn free_port() -> Result<u16, String> {
    let probe = TcpListener::bind("127.0.0.1:0").map_err(|e| format!("no free loopback port: {e}"))?;
    probe.local_addr().map(|a| a.port()).map_err(|e| e.to_string())
}
