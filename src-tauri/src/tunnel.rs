//! An ssh device: the reader on its host, reached through ssh on the bank's loopback port, which never changes while the app runs, so the page's server address stays valid. A connection that drops is made again: at once when it had lasted, then after pauses that grow, and only while a window shows the device, since some hosts bar an address that connects too often. What only the user can settle (a host key, a refused key, setting paperbank up) waits for the user.

use crate::banks::{Bank, State};
use crate::connection::Cloud;
use crate::process;
use crate::ssh::{Host, Trouble, SHARED};
use std::io::{Read, Write};
use std::net::TcpStream;
use std::process::Child;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Condvar, Mutex};
use std::time::{Duration, Instant};

const REACH: Duration = Duration::from_secs(20);
const LOOK: Duration = Duration::from_secs(2);
const LOOKS_PER_PING: u32 = 5;
const MISSES: u32 = 3;
const FIRST_PAUSE: Duration = Duration::from_secs(5);
const LONGEST_PAUSE: Duration = Duration::from_secs(120);
/// A connection that lasted this long is made again at once.
const LASTED: Duration = Duration::from_secs(60);

pub struct Tunnel {
    bank: Arc<Bank>,
    conn: Cloud,
    /// The ssh that holds the connection.
    link: Mutex<Option<Child>>,
    closing: AtomicBool,
    /// The user said yes to setting paperbank up, or updating it, on the host.
    setting_up: AtomicBool,
    /// Whether this run of the app has already asked the host's paperbank to update itself.
    updated: AtomicBool,
    woken: Mutex<bool>,
    wake: Condvar,
}

impl Tunnel {
    /// Connect in the background and keep the connection up until `close`.
    pub fn start(bank: Arc<Bank>, conn: Cloud) -> Arc<Tunnel> {
        bank.set_place(if conn.alias.is_empty() { format!("{}@{}", conn.user, conn.host) } else { conn.alias.clone() });
        let tunnel = Arc::new(Tunnel {
            bank,
            conn,
            link: Mutex::new(None),
            closing: AtomicBool::new(false),
            setting_up: AtomicBool::new(false),
            updated: AtomicBool::new(false),
            woken: Mutex::new(false),
            wake: Condvar::new(),
        });
        let keeper = Arc::clone(&tunnel);
        std::thread::spawn(move || keeper.keep());
        tunnel
    }

    fn keep(&self) {
        let mut pause = FIRST_PAUSE;
        while !self.closed() {
            self.tell(State::Connecting);
            let trouble = match self.connect() {
                Ok(reader) => {
                    let since = Instant::now();
                    self.tell(State::Ready { reader, old: reader < READER_NEEDED });
                    let asked = self.watch();
                    if asked {
                        continue;
                    }
                    self.hang_up();
                    if since.elapsed() > LASTED {
                        pause = FIRST_PAUSE;
                        if self.bank.in_use() {
                            continue;
                        }
                    }
                    Trouble::new("network", "The connection was lost.")
                }
                Err(trouble) => trouble,
            };
            if trouble.why != "missing" {
                self.hang_up();
            }
            let again = trouble.may_pass();
            self.tell(State::Failed { error: trouble.error, why: trouble.why, help: trouble.help, again });
            self.rest(if again { Some(pause) } else { None });
            pause = (pause * 2).min(LONGEST_PAUSE);
        }
        self.hang_up();
    }

    fn connect(&self) -> Result<u64, Trouble> {
        let host = Host::new(&self.conn, &self.bank.port.to_string())?;
        if SHARED && self.ended() {
            *self.link.lock().unwrap() = Some(host.open()?);
            host.opened(&|| self.ended())?;
        }
        let asked = self.setting_up.swap(false, Ordering::SeqCst);
        if asked {
            self.tell(State::Installing { step: "looking at what is there".into() });
            host.set_up(&|step| self.tell(State::Installing { step: step.to_string() }))?;
            self.tell(State::Connecting);
        }
        let reader = self.reach(&host)?;
        if reader < READER_NEEDED && (asked || self.conn.alias.is_empty()) && !self.updated.swap(true, Ordering::SeqCst) {
            self.tell(State::Updating);
            match host.update() {
                Ok(()) => {
                    if !SHARED {
                        self.hang_up();
                    }
                    return self.reach(&host);
                }
                Err(error) => eprintln!("{error}"),
            }
        }
        Ok(reader)
    }

    /// The reader started or found and answering on the bank's port; its version.
    fn reach(&self, host: &Host) -> Result<u64, Trouble> {
        let remote = host.ensure_serve()?;
        if let Some(child) = host.forward(self.bank.port, remote)? {
            *self.link.lock().unwrap() = Some(child);
        }
        let deadline = Instant::now() + REACH;
        while Instant::now() < deadline {
            if self.ended() {
                return Err(Trouble::new("network", "The ssh connection ended as it began."));
            }
            if let Some(reader) = ping(self.bank.port) {
                return Ok(reader);
            }
            std::thread::sleep(Duration::from_millis(300));
        }
        Err(Trouble::new("serve", format!("The reader on the host did not answer through ssh in {} s.", REACH.as_secs())))
    }

    /// Stay until the connection or the reader behind it is gone, or the user asks for something; true when asked.
    fn watch(&self) -> bool {
        let mut looks = 0;
        let mut misses = 0;
        loop {
            if self.wait(LOOK) {
                return true;
            }
            if self.closed() || self.ended() {
                return false;
            }
            looks += 1;
            if looks % LOOKS_PER_PING == 0 {
                misses = if ping(self.bank.port).is_some() { 0 } else { misses + 1 };
                if misses == MISSES {
                    return false;
                }
            }
        }
    }

    /// Wait after a failure: until the user asks, or until the pause is over and a window shows the device.
    fn rest(&self, pause: Option<Duration>) {
        let since = Instant::now();
        while !self.closed() && !self.wait(Duration::from_secs(1)) {
            if pause.is_some_and(|pause| since.elapsed() >= pause) && self.bank.in_use() {
                return;
            }
        }
    }

    /// True when woken before `time` is over.
    fn wait(&self, time: Duration) -> bool {
        let woken = self.woken.lock().unwrap();
        let (mut woken, _) = self.wake.wait_timeout_while(woken, time, |woken| !*woken).unwrap();
        std::mem::take(&mut *woken)
    }

    fn call(&self) {
        *self.woken.lock().unwrap() = true;
        self.wake.notify_all();
    }

    /// Set paperbank up on the host, or update it there, as the user agreed to.
    pub fn set_up(&self) {
        self.setting_up.store(true, Ordering::SeqCst);
        self.call();
    }

    fn closed(&self) -> bool {
        self.closing.load(Ordering::SeqCst)
    }

    fn tell(&self, state: State) {
        if !self.closed() {
            self.bank.set(state);
        }
    }

    fn ended(&self) -> bool {
        if self.closed() {
            return true;
        }
        match self.link.lock().unwrap().as_mut() {
            Some(child) => !matches!(child.try_wait(), Ok(None)),
            None => true,
        }
    }

    fn hang_up(&self) {
        if let Some(mut child) = self.link.lock().unwrap().take() {
            process::stop(&mut child);
        }
    }

    /// End the connection and stop keeping it (the app quits, or a retry replaces this tunnel).
    pub fn close(&self) {
        self.closing.store(true, Ordering::SeqCst);
        self.call();
        self.hang_up();
    }
}

/// The reader version (`READER_VERSION` in src/paperbank/serve.py) this app's pages need. An older reader on a host typed by hand is updated once per run of the app; on a host from the ssh settings the window asks first.
pub const READER_NEEDED: u64 = 6;

/// The reader version from `GET /api/ping` on a loopback port, or None when no paperbank answers there.
pub fn ping(port: u16) -> Option<u64> {
    let address = ([127, 0, 0, 1], port).into();
    let mut stream = TcpStream::connect_timeout(&address, Duration::from_secs(2)).ok()?;
    stream.set_read_timeout(Some(Duration::from_secs(4))).ok()?;
    stream.write_all(b"GET /api/ping HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n").ok()?;
    let mut answer = String::new();
    stream.read_to_string(&mut answer).ok()?;
    let body = answer.split("\r\n\r\n").nth(1)?;
    let value: serde_json::Value = serde_json::from_str(body.trim()).ok()?;
    if value.get("service")?.as_str()? != "paperbank" {
        return None;
    }
    Some(value.get("reader").and_then(|r| r.as_u64()).unwrap_or(0))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn until(bank: &Bank, wanted: &str, seconds: u64) -> serde_json::Value {
        let deadline = Instant::now() + Duration::from_secs(seconds);
        let mut before = String::new();
        loop {
            let state = serde_json::to_value(bank.view()).unwrap();
            if state.to_string() != before {
                before = state.to_string();
                eprintln!("{before}");
            }
            if state["state"] == wanted {
                return state;
            }
            assert!(Instant::now() < deadline, "not {wanted} in {seconds} s: {state}");
            std::thread::sleep(Duration::from_millis(50));
        }
    }

    /// Against a real host with no paperbank for the user: `PAPERBANK_TEST_ALIAS=<alias> PAPERBANK_TEST_SSH=<ssh program> cargo test -- --ignored --nocapture real_host`.
    #[test]
    #[ignore]
    fn a_real_host_is_set_up_dropped_and_found_again() {
        let conn = Cloud {
            alias: std::env::var("PAPERBANK_TEST_ALIAS").expect("PAPERBANK_TEST_ALIAS"),
            ssh: std::env::var("PAPERBANK_TEST_SSH").ok(),
            serve: "paperbank serve --ensure".into(),
            ..Cloud::default()
        };
        let bank = Arc::new(Bank::new("test", "", "ssh").unwrap());
        bank.show(true);
        let tunnel = Tunnel::start(Arc::clone(&bank), conn);
        assert_eq!(until(&bank, "failed", 60)["why"], "missing");
        tunnel.set_up();
        until(&bank, "installing", 5);
        assert_eq!(until(&bank, "ready", 300)["old"], false);
        assert_eq!(ping(bank.port), Some(READER_NEEDED));
        tunnel.hang_up();
        assert_eq!(until(&bank, "failed", 10)["again"], true);
        assert_eq!(ping(bank.port), None);
        until(&bank, "ready", 40);
        assert_eq!(ping(bank.port), Some(READER_NEEDED));
        tunnel.close();
        crate::ssh::tidy();
    }
}
