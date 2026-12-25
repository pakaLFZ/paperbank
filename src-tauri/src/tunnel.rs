//! Cloud: the reader on the ssh host, reached through one ssh port forward on the bank's loopback port, which never
//! changes while the app runs, so the page's server address stays valid. A forward that drops is made again.

use crate::banks::{Bank, State};
use crate::connection::Cloud;
use crate::{process, ssh};
use std::io::{Read, Write};
use std::net::TcpStream;
use std::process::Child;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

const REACH: Duration = Duration::from_secs(20);

pub struct Tunnel {
    bank: Arc<Bank>,
    conn: Cloud,
    child: Mutex<Option<Child>>,
    closing: AtomicBool,
    /// Whether this run of the app has already asked the host's paperbank to update itself.
    updated: AtomicBool,
}

impl Tunnel {
    /// Connect in the background and keep the forward up until `close`.
    pub fn start(bank: Arc<Bank>, conn: Cloud) -> Arc<Tunnel> {
        bank.set_place(format!("{}@{}", conn.user, conn.host));
        let tunnel = Arc::new(Tunnel { bank, conn, child: Mutex::new(None), closing: AtomicBool::new(false), updated: AtomicBool::new(false) });
        let keeper = Arc::clone(&tunnel);
        std::thread::spawn(move || keeper.keep());
        tunnel
    }

    fn keep(&self) {
        let mut failed_once = false;
        while !self.closing.load(Ordering::SeqCst) {
            let dropped = match self.child.lock().unwrap().as_mut() {
                Some(child) => !matches!(child.try_wait(), Ok(None)),
                None => true,
            };
            if dropped {
                self.bank.set(State::Connecting);
                match self.connect() {
                    Ok(reader) => {
                        failed_once = false;
                        self.bank.set(State::Ready { reader });
                    }
                    Err(error) => {
                        self.bank.set(State::Failed { error });
                        if failed_once {
                            return;
                        }
                        failed_once = true;
                    }
                }
            }
            std::thread::sleep(Duration::from_secs(2));
        }
    }

    fn connect(&self) -> Result<u64, String> {
        let remote = ssh::ensure_serve(&self.conn)?;
        let mut child = ssh::forward(&self.conn, self.bank.port, remote).map_err(|e| format!("cannot run ssh: {e}"))?;
        let deadline = Instant::now() + REACH;
        while Instant::now() < deadline {
            if let Ok(Some(status)) = child.try_wait() {
                return Err(format!("the ssh forward to {} ended at once ({status}).", self.conn.host));
            }
            if let Some(reader) = ping(self.bank.port) {
                *self.child.lock().unwrap() = Some(child);
                if reader < READER_NEEDED && !self.updated.swap(true, Ordering::SeqCst) {
                    self.bank.set(State::Updating);
                    match ssh::update(&self.conn) {
                        Ok(_) => {
                            if let Some(mut old) = self.child.lock().unwrap().take() {
                                process::stop(&mut old);
                            }
                            return self.connect();
                        }
                        Err(error) => eprintln!("{error}"),
                    }
                }
                return Ok(reader);
            }
            std::thread::sleep(Duration::from_millis(300));
        }
        process::stop(&mut child);
        Err(format!("the reader on {} did not answer through the forward in {} s.", self.conn.host, REACH.as_secs()))
    }

    /// End the forward and stop keeping it (the app quits, or a retry replaces this tunnel).
    pub fn close(&self) {
        self.closing.store(true, Ordering::SeqCst);
        if let Some(mut child) = self.child.lock().unwrap().take() {
            process::stop(&mut child);
        }
    }
}

/// The reader version (`READER_VERSION` in src/paperbank/serve.py) this app's pages need; an older reader on an ssh host
/// is updated once per run of the app (ssh::update), then connected to again.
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
