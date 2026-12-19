//! The system's own ssh (Windows OpenSSH, macOS's /usr/bin/ssh), run with the connection's key and nothing from
//! ~/.ssh/config (`-F none`), so the host's other forwards there never collide with the app's. Host keys are checked
//! against ~/.ssh/known_hosts as usual; BatchMode means nothing ever waits for a password or a question.

use crate::connection::Cloud as Connection;
use crate::process;
use std::process::{Child, Command, Stdio};

fn program_of(conn: &Connection) -> Command {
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
    let done = program_of(conn)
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

/// paperbank's self-update (src/paperbank/selfupdate.py), carried in the app so a paperbank too old to have it is updated too.
const SELF_UPDATE: &str = include_str!("../../src/paperbank/selfupdate.py");

/// Update paperbank on the host to the newest on GitHub and restart its reader: the self-update script is piped to the
/// Python that runs the host's paperbank (read from the first line of the program the start command names). Its JSON
/// envelope is the answer; a refusal comes back as its words.
pub fn update(conn: &Connection) -> Result<String, String> {
    use std::io::Write;
    let program = conn.serve.split_whitespace().next().unwrap_or("paperbank");
    let remote = format!(
        "bash -lc 'p=$(command -v {program}) && py=$(sed -n \"1s/^#!//p\" \"$(readlink -f \"$p\")\") && exec $py - --restart'"
    );
    let mut child = program_of(conn)
        .args(options(conn))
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
    let value: serde_json::Value = serde_json::from_str(last).map_err(|_| {
        format!("paperbank update on {} printed no answer: {}", conn.host, tail(&String::from_utf8_lossy(&done.stderr)))
    })?;
    if value.get("ok").and_then(|ok| ok.as_bool()) == Some(true) {
        Ok(value.get("data").map(|data| data.to_string()).unwrap_or_default())
    } else {
        let error = value.get("error").cloned().unwrap_or_default();
        Err(format!(
            "paperbank on {} could not update itself: needs {}; {}",
            conn.host,
            error.get("missing").and_then(|m| m.as_str()).unwrap_or("?"),
            error.get("fix").and_then(|f| f.as_str()).unwrap_or("")
        ))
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

/// Forward `local` on this machine's loopback to the host's `remote` reader port, until killed.
pub fn forward(conn: &Connection, local: u16, remote: u16) -> std::io::Result<Child> {
    program_of(conn)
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
