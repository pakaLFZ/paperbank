//! The system's own ssh (Windows OpenSSH, macOS's /usr/bin/ssh) to one device's host. What the user's ssh settings say about an alias comes through ssh_hosts.rs; ssh itself runs with `-F none`, so the user's own forwards never collide with the app's. BatchMode means nothing ever waits for a password or a question. On macOS and Linux one connection carries everything (ControlMaster); Windows OpenSSH cannot share one, so there each step is a login of its own.

use crate::banks::State;
use crate::connection::Cloud;
use crate::ssh_hosts::{self, Resolved};
use crate::{install, process};
use std::fs::File;
use std::io::{BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::OnceLock;
use std::time::{Duration, Instant};

pub const SHARED: bool = cfg!(not(windows));
const LOGIN: Duration = Duration::from_secs(60);
const ANSWER: Duration = Duration::from_secs(60);
const OWN: [&str; 7] = [
    "BatchMode=yes",
    "StrictHostKeyChecking=yes",
    "ConnectTimeout=15",
    "ServerAliveInterval=15",
    "ServerAliveCountMax=3",
    "GSSAPIAuthentication=no",
    "LogLevel=ERROR",
];
/// Where host_setup.sh puts the host's paperbank; a paperbank the user has on PATH goes first.
const WITH_OURS: &str = "PATH=\"$PATH:$HOME/.local/share/paperbank/env/bin\"";
const SETUP: &str = include_str!("host_setup.sh");
/// paperbank's self-update (src/paperbank/selfupdate.py), carried in the app so a paperbank too old to have it is updated too.
const SELF_UPDATE: &str = include_str!("../../src/paperbank/selfupdate.py");

/// Why a device is not connected, as the page words it (web/src/ui/BankGate.tsx).
#[derive(Clone, Debug, PartialEq)]
pub struct Trouble {
    /// ssh, login, nokey, network, key, hostkey, changed, missing, offline or serve.
    pub why: &'static str,
    pub error: String,
    /// A command that helps.
    pub help: Option<String>,
}

impl Trouble {
    pub fn new(why: &'static str, error: impl Into<String>) -> Trouble {
        Trouble { why, error: error.into(), help: None }
    }

    /// Whether trying again can help without the user doing anything.
    pub fn may_pass(&self) -> bool {
        self.why == "network"
    }
}

impl From<Trouble> for State {
    fn from(trouble: Trouble) -> State {
        let again = trouble.may_pass();
        State::Failed { error: trouble.error, why: trouble.why, help: trouble.help, again }
    }
}

/// A device's host as its settings stand now: an alias is asked of ssh each time, a host typed by hand is taken as it is.
pub fn resolve(conn: &Cloud) -> Result<Resolved, String> {
    let program = program(conn);
    if !conn.alias.is_empty() {
        return ssh_hosts::resolve(&program, &conn.alias, None);
    }
    let mut extra = Vec::new();
    if !conn.key.is_empty() {
        extra.push(("identityfile".to_string(), conn.key.clone()));
        extra.push(("identitiesonly".to_string(), "yes".to_string()));
    }
    Ok(Resolved {
        alias: conn.host.clone(),
        user: conn.user.clone(),
        hostname: conn.host.clone(),
        port: 22,
        keys: if conn.key.is_empty() { Vec::new() } else { vec![conn.key.clone()] },
        extra,
        jump: None,
    })
}

pub fn program(conn: &Cloud) -> String {
    conn.ssh.clone().unwrap_or("ssh".to_string())
}

pub struct Host {
    program: String,
    serve: String,
    at: Resolved,
    socket: PathBuf,
}

impl Host {
    /// `name` tells this device's connection from the others'.
    pub fn new(conn: &Cloud, name: &str) -> Result<Host, Trouble> {
        let at = resolve(conn).map_err(|error| Trouble::new("ssh", error))?;
        Ok(Host { program: program(conn), serve: conn.serve.clone(), at, socket: sockets().join(name) })
    }

    fn login(&self) -> Command {
        let mut command = process::command(&self.program);
        command.args(["-F", "none"]).args(ssh_hosts::options(&self.at));
        for option in OWN {
            command.args(["-o", option]);
        }
        command
    }

    /// ssh over the open connection, which never makes one of its own when that is gone.
    fn over(&self) -> Command {
        if !SHARED {
            return self.login();
        }
        let mut command = process::command(&self.program);
        command.args(["-F", "none", "-o", "ProxyCommand=false", "-o", "LogLevel=ERROR", "-S"]).arg(&self.socket);
        command
    }

    fn said(&self) -> PathBuf {
        self.socket.with_extension("log")
    }

    /// Log in once and keep the connection for the rest. The caller holds the child, so closing the app can end a login that hangs.
    pub fn open(&self) -> Result<Child, Trouble> {
        let _ = std::fs::remove_file(&self.socket);
        let log = File::create(self.said()).map_err(|e| Trouble::new("ssh", format!("cannot write {}: {e}", self.said().display())))?;
        self.login()
            .args(["-M", "-N", "-S"])
            .arg(&self.socket)
            .arg(&self.at.alias)
            .stdout(Stdio::null())
            .stderr(log)
            .spawn()
            .map_err(|e| cannot_run(&self.program, e))
    }

    /// Wait until the login is through; `ended` says when the ssh of `open` has stopped.
    pub fn opened(&self, ended: &dyn Fn() -> bool) -> Result<(), Trouble> {
        let deadline = Instant::now() + LOGIN;
        while Instant::now() < deadline {
            if ended() {
                return Err(self.refused(&std::fs::read_to_string(self.said()).unwrap_or_default()));
            }
            if self.socket.exists() {
                return Ok(());
            }
            std::thread::sleep(Duration::from_millis(100));
        }
        Err(Trouble::new("network", format!("{} did not finish the login in {} s.", self.at.alias, LOGIN.as_secs())))
    }

    /// What ssh's own words mean.
    fn refused(&self, said: &str) -> Trouble {
        let why = why(said);
        let help = if why == "key" { ssh_hosts::unlock_command(&self.at) } else { None };
        Trouble { why, error: if said.trim().is_empty() { format!("ssh to {} ended without a word.", self.at.alias) } else { tail(said) }, help }
    }

    /// Start or find the reader on the host; its port. A reader busy with a paper it has just opened can miss its own `serve --ensure`, which then takes the port for another service's: that is asked again.
    pub fn ensure_serve(&self) -> Result<u16, Trouble> {
        for _ in 0..3 {
            match self.ask_serve() {
                Err(trouble) if trouble.error.contains("\"port_taken\"") => std::thread::sleep(Duration::from_secs(3)),
                answer => return answer,
            }
        }
        self.ask_serve()
    }

    /// The port in the envelope `paperbank serve --ensure` prints on the host.
    fn ask_serve(&self) -> Result<u16, Trouble> {
        let mut child = self
            .over()
            .arg(&self.at.alias)
            .arg(format!("bash -lc '{WITH_OURS}; {}'", self.serve))
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|e| cannot_run(&self.program, e))?;
        let deadline = Instant::now() + ANSWER;
        while matches!(child.try_wait(), Ok(None)) {
            if Instant::now() > deadline {
                process::stop(&mut child);
                return Err(Trouble::new("serve", format!("\"{}\" gave no answer on {} in {} s.", self.serve, self.at.alias, ANSWER.as_secs())));
            }
            std::thread::sleep(Duration::from_millis(50));
        }
        let done = child.wait_with_output().map_err(|e| Trouble::new("serve", e.to_string()))?;
        let out = String::from_utf8_lossy(&done.stdout);
        let err = String::from_utf8_lossy(&done.stderr);
        if let Some(port) = served_port(&out) {
            return Ok(port);
        }
        if done.status.code() == Some(255) {
            return Err(self.refused(&err));
        }
        let missing = done.status.code() == Some(127) || out.contains("\"no_config\"");
        Err(Trouble::new(if missing { "missing" } else { "serve" }, format!("{}{}", tail(&out), tail(&err))))
    }

    /// Forward `local` on this machine's loopback to the host's `remote` reader port: on the open connection, or, where none is shared, by an ssh of its own that is handed back.
    pub fn forward(&self, local: u16, remote: u16) -> Result<Option<Child>, Trouble> {
        let ports = format!("{local}:127.0.0.1:{remote}");
        if !SHARED {
            let child = self
                .login()
                .args(["-N", "-o", "ExitOnForwardFailure=yes", "-L", &ports, &self.at.alias])
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .spawn()
                .map_err(|e| cannot_run(&self.program, e))?;
            return Ok(Some(child));
        }
        let done = self.over().args(["-O", "forward", "-L", &ports, &self.at.alias]).output().map_err(|e| cannot_run(&self.program, e))?;
        if done.status.success() {
            return Ok(None);
        }
        Err(Trouble::new("network", format!("ssh could not forward a port to {}: {}", self.at.alias, tail(&String::from_utf8_lossy(&done.stderr)))))
    }

    /// Put paperbank into the home folder on the host, or bring the one the app put there to this app's version (a paperbank of the user's own is left as it is); `step` hears what is being done.
    pub fn set_up(&self, step: &dyn Fn(&str)) -> Result<(), Trouble> {
        let Some(build) = self.run_setup(step)? else { return Ok(()) };
        let offline = |error: String| Trouble::new("offline", error);
        let folder = install::for_host(&build, step).map_err(offline)?;
        let sent = self.send(&folder, step);
        let _ = std::fs::remove_dir_all(&folder);
        sent.map_err(offline)?;
        match self.run_setup(step)? {
            None => Ok(()),
            Some(_) => Err(offline("The files sent to the host were not found there.".into())),
        }
    }

    /// `python` and `site` of a folder here into the host's ~/.local/share/paperbank/sent, packed on the way.
    fn send(&self, folder: &Path, step: &dyn Fn(&str)) -> Result<(), String> {
        let mut pack = process::command("tar")
            .args(["-czf", "-", "-C"])
            .arg(folder)
            .args(["python", "site"])
            .env("COPYFILE_DISABLE", "1")
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|e| format!("cannot run tar: {e}"))?;
        let unpack = "bash -c 'to=$HOME/.local/share/paperbank; rm -rf $to/new $to/sent; mkdir -p $to/new && tar -xzf - -C $to/new && mv $to/new $to/sent'";
        let mut there = self
            .over()
            .args([&self.at.alias, unpack])
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|e| format!("cannot run ssh: {e}"))?;
        let mut from = pack.stdout.take().ok_or("no output from tar")?;
        let mut to = there.stdin.take().ok_or("no input to ssh")?;
        let mut block = vec![0; 1 << 20];
        let mut sent = 0;
        loop {
            let read = from.read(&mut block).map_err(|e| e.to_string())?;
            if read == 0 || to.write_all(&block[..read]).is_err() {
                break;
            }
            sent += read;
            step(&format!("sending the files over ssh, {} MB so far", sent >> 20));
        }
        drop(to);
        let packed = pack.wait().map_err(|e| e.to_string())?;
        let done = there.wait_with_output().map_err(|e| e.to_string())?;
        if packed.success() && done.status.success() {
            return Ok(());
        }
        Err(format!("The files could not be sent to {}: {}", self.at.alias, tail(&String::from_utf8_lossy(&done.stderr))))
    }

    /// Run host_setup.sh; a host without internet answers with its platform, for the files to be sent.
    fn run_setup(&self, step: &dyn Fn(&str)) -> Result<Option<String>, Trouble> {
        let script = format!("VERSION={}\nSOURCE={}\n{WITH_OURS}\n{SETUP}", install::VERSION, install::SOURCE).replace('\r', "");
        let mut child = self
            .over()
            .args([&self.at.alias, "bash -ls"])
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|e| cannot_run(&self.program, e))?;
        let mut input = child.stdin.take().expect("stdin is piped");
        input.write_all(script.as_bytes()).map_err(|e| Trouble::new("network", e.to_string()))?;
        drop(input);
        let mut errors = child.stderr.take().expect("stderr is piped");
        let words = std::thread::spawn(move || {
            let mut words = String::new();
            let _ = errors.read_to_string(&mut words);
            words
        });
        let mut told = String::new();
        let mut done = false;
        let mut cannot = String::new();
        for line in BufReader::new(child.stdout.take().expect("stdout is piped")).lines().map_while(Result::ok) {
            if let Some(what) = line.strip_prefix("paperbank-step ") {
                step(what);
            } else if let Some(what) = line.strip_prefix("paperbank-cannot ") {
                cannot = what.to_string();
            } else if line == "paperbank-done" {
                done = true;
            } else {
                told.push_str(&line);
                told.push('\n');
            }
        }
        let _ = child.wait();
        let words = words.join().unwrap_or_default();
        if let Some(system) = cannot.strip_prefix("platform ") {
            return Err(Trouble::new("serve", format!("paperbank cannot be set up from here on {system}. Install it there by hand (pip install), then reconnect.")));
        }
        if let Some(build) = cannot.strip_prefix("internet ") {
            return Ok(Some(build.to_string()));
        }
        if !done {
            return Err(Trouble::new("serve", format!("Setting up paperbank on {} stopped:\n{}{}", self.at.alias, tail(&told), tail(&words))));
        }
        Ok(None)
    }

    /// Update the host's own paperbank to the newest on GitHub and restart its reader: the self-update script is piped to the Python that runs it (read from the first line of the program the start command names). Its JSON envelope is the answer; a refusal comes back as its words.
    pub fn update(&self) -> Result<(), String> {
        let program = self.serve.split_whitespace().next().unwrap_or("paperbank");
        let remote = format!("bash -lc '{WITH_OURS}; p=$(command -v {program}) && py=$(sed -n \"1s/^#!//p\" \"$(readlink -f \"$p\")\") && exec $py - --restart'");
        let mut child = self
            .over()
            .arg(&self.at.alias)
            .arg(remote)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|e| format!("cannot run ssh: {e}"))?;
        child.stdin.take().ok_or("no stdin for ssh")?.write_all(SELF_UPDATE.as_bytes()).map_err(|e| e.to_string())?;
        let done = child.wait_with_output().map_err(|e| e.to_string())?;
        let out = String::from_utf8_lossy(&done.stdout).to_string();
        let last = out.lines().rev().find(|line| line.trim_start().starts_with('{')).unwrap_or("");
        let value: serde_json::Value = serde_json::from_str(last)
            .map_err(|_| format!("paperbank update on {} printed no answer: {}", self.at.alias, tail(&String::from_utf8_lossy(&done.stderr))))?;
        if value.get("ok").and_then(|ok| ok.as_bool()) == Some(true) {
            return Ok(());
        }
        let error = value.get("error").cloned().unwrap_or_default();
        Err(format!(
            "paperbank on {} could not update itself: needs {}; {}",
            self.at.alias,
            error.get("missing").and_then(|m| m.as_str()).unwrap_or("?"),
            error.get("fix").and_then(|f| f.as_str()).unwrap_or("")
        ))
    }
}

/// The folder of this run's connection sockets, for this user alone; short, since a socket's path may have about 100 letters.
fn sockets() -> &'static PathBuf {
    static FOLDER: OnceLock<PathBuf> = OnceLock::new();
    FOLDER.get_or_init(|| {
        let mut n = 0;
        loop {
            let folder = std::env::temp_dir().join(format!("pb-{}-{n}", std::process::id()));
            #[cfg_attr(windows, allow(unused_mut))]
            let mut maker = std::fs::DirBuilder::new();
            #[cfg(unix)]
            std::os::unix::fs::DirBuilderExt::mode(&mut maker, 0o700);
            if maker.create(&folder).is_ok() || n > 100 {
                return folder;
            }
            n += 1;
        }
    })
}

/// Remove the sockets' folder as the app quits.
pub fn tidy() {
    let _ = std::fs::remove_dir_all(sockets());
}

fn cannot_run(program: &str, error: std::io::Error) -> Trouble {
    Trouble::new("ssh", format!("cannot run {program}: {error}. Install OpenSSH, or choose this device's ssh program in its connection settings."))
}

fn why(said: &str) -> &'static str {
    if said.contains("IDENTIFICATION HAS CHANGED") {
        "changed"
    } else if said.contains("Host key verification failed") || said.contains("host key is known") {
        "hostkey"
    } else if said.contains("Permission denied") || said.contains("Too many authentication failures") {
        "key"
    } else {
        "network"
    }
}

/// The port in the last line that is serve's JSON envelope, past whatever the login shell printed.
pub fn served_port(text: &str) -> Option<u16> {
    text.lines().rev().find_map(|line| {
        let value: serde_json::Value = serde_json::from_str(line.trim()).ok()?;
        if value.get("ok")?.as_bool()? {
            value.get("data")?.get("port")?.as_u64().map(|p| p as u16)
        } else {
            None
        }
    })
}

fn tail(text: &str) -> String {
    let lines: Vec<&str> = text.lines().filter(|l| !l.trim().is_empty()).collect();
    let start = lines.len().saturating_sub(6);
    lines[start..].iter().map(|l| format!("{l}\n")).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn port_is_read_past_login_output() {
        let text = "Welcome\n{\"ok\": true, \"command\": \"serve\", \"data\": {\"port\": 8890, \"state\": \"already-running\"}}\n";
        assert_eq!(served_port(text), Some(8890));
        assert_eq!(served_port("{\"ok\": false}"), None);
    }

    #[test]
    fn ssh_s_words_say_what_is_wrong() {
        assert_eq!(why("No ED25519 host key is known for lab and you have requested strict checking.\nHost key verification failed."), "hostkey");
        assert_eq!(why("@ WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED! @\nHost key verification failed."), "changed");
        assert_eq!(why("me@lab: Permission denied (publickey)."), "key");
        assert_eq!(why("ssh: connect to host lab port 22: Operation timed out"), "network");
        assert!(Trouble::new("network", "").may_pass() && !Trouble::new("key", "").may_pass());
    }

    #[test]
    fn a_typed_host_uses_its_key_alone_or_ssh_s_own() {
        let mut typed = Cloud { host: "lab.example.org".into(), user: "me".into(), key: "/k".into(), ..Cloud::default() };
        let with = ssh_hosts::options(&resolve(&typed).unwrap()).join(" ");
        assert!(with.contains("identityfile=/k") && with.contains("identitiesonly=yes") && with.contains("user=me"));
        typed.key = String::new();
        assert!(!ssh_hosts::options(&resolve(&typed).unwrap()).join(" ").contains("identit"));
    }

    #[cfg(unix)]
    #[test]
    fn the_connection_s_socket_is_the_user_s_alone_and_short() {
        use std::os::unix::fs::PermissionsExt;
        assert_eq!(std::fs::metadata(sockets()).unwrap().permissions().mode() & 0o777, 0o700);
        assert!(sockets().join("65535").as_os_str().len() + 17 < 104);
    }
}
