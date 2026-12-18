//! The system's own ssh (Windows OpenSSH, macOS's /usr/bin/ssh), run with the connection's key and nothing from
//! ~/.ssh/config (`-F none`), so the host's other forwards there never collide with the app's. Host keys are checked
//! against ~/.ssh/known_hosts as usual; BatchMode means nothing ever waits for a password or a question.

use crate::connection::Cloud as Connection;
use crate::process;
use std::process::{Child, Command, Stdio};

fn program(conn: &Connection) -> Command {
    process::command(conn.ssh.as_deref().unwrap_or("ssh"))
}

/// Options shared by every call, ending with the host.
fn options(conn: &Connection) -> Vec<String> {
    let pairs = [
        "BatchMode=yes",
        "IdentitiesOnly=yes",
        "ConnectTimeout=15",
        "ServerAliveInterval=30",
        "ServerAliveCountMax=3",
        "GSSAPIAuthentication=no",
        "LogLevel=ERROR",
    ];
    let mut args = vec!["-F".to_string(), "none".to_string(), "-i".to_string(), conn.key.clone()];
    for pair in pairs {
        args.push("-o".into());
        args.push(pair.into());
    }
    args.extend(["-l".to_string(), conn.user.clone(), conn.host.clone()]);
    args
}

/// Start or find the reader on the host; its port, read from the envelope `paperbank serve --ensure` prints.
pub fn ensure_serve(conn: &Connection) -> Result<u16, String> {
    let done = program(conn)
        .args(options(conn))
        .arg(format!("bash -lc '{}'", conn.serve))
        .output()
        .map_err(|e| format!("cannot run ssh: {e}. Install OpenSSH or set \"cloud\".\"ssh\" in connection.json."))?;
    let out = String::from_utf8_lossy(&done.stdout);
    if let Some(port) = served_port(&out) {
        return Ok(port);
    }
    let err = String::from_utf8_lossy(&done.stderr);
    Err(format!(
        "{}@{} did not start its paperbank reader.\n\n{}{}\nCheck the network (VPN), that \"ssh -i <key> {}@{}\" works in a terminal, and that \"{}\" runs there.",
        conn.user, conn.host, tail(&out), tail(&err), conn.user, conn.host, conn.serve
    ))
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

/// Forward `local` on this machine's loopback to the host's `remote` reader port, until killed.
pub fn forward(conn: &Connection, local: u16, remote: u16) -> std::io::Result<Child> {
    program(conn)
        .args(["-N", "-o", "ExitOnForwardFailure=yes", "-L"])
        .arg(format!("{local}:127.0.0.1:{remote}"))
        .args(options(conn))
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
}

#[cfg(test)]
mod tests {
    use super::served_port;

    #[test]
    fn port_is_read_past_login_output() {
        let text = "Welcome\n{\"ok\": true, \"command\": \"serve\", \"data\": {\"port\": 8890, \"state\": \"already-running\"}}\n";
        assert_eq!(served_port(text), Some(8890));
        assert_eq!(served_port("{\"ok\": false}"), None);
    }
}
