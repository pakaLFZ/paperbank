//! The banks the window can show, each on a loopback port fixed for the app's life, and how each one stands now.
//! The page reads the states through `bank_states` and asks for another try through `bank_retry`; the library itself is
//! only ever reached through the bank's HTTP server.

use serde::Serialize;
use std::net::TcpListener;
use std::sync::Mutex;

#[derive(Clone, Debug, Serialize)]
#[serde(tag = "state", rename_all = "lowercase")]
pub enum State {
    Connecting,
    Ready { reader: u64 },
    Failed { error: String },
}

pub struct Bank {
    pub key: &'static str,
    pub label: &'static str,
    pub port: u16,
    pub place: Mutex<String>,
    state: Mutex<State>,
}

/// What the page is told about one bank.
#[derive(Serialize)]
pub struct View {
    key: &'static str,
    label: &'static str,
    server: String,
    place: String,
    #[serde(flatten)]
    state: State,
}

impl Bank {
    pub fn new(key: &'static str, label: &'static str) -> Result<Bank, String> {
        Ok(Bank { key, label, port: free_port()?, place: Mutex::new(String::new()), state: Mutex::new(State::Connecting) })
    }

    pub fn server(&self) -> String {
        format!("http://127.0.0.1:{}", self.port)
    }

    pub fn set(&self, state: State) {
        *self.state.lock().unwrap() = state;
    }

    pub fn set_place(&self, place: String) {
        *self.place.lock().unwrap() = place;
    }

    pub fn view(&self) -> View {
        View { key: self.key, label: self.label, server: self.server(), place: self.place.lock().unwrap().clone(), state: self.state.lock().unwrap().clone() }
    }
}

fn free_port() -> Result<u16, String> {
    let probe = TcpListener::bind("127.0.0.1:0").map_err(|e| format!("no free loopback port: {e}"))?;
    probe.local_addr().map(|a| a.port()).map_err(|e| e.to_string())
}
