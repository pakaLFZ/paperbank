//! The Cloud host's key in ~/.ssh/known_hosts, for the setup guide's Host key step: whether it is known, the keys the
//! host offers now with their fingerprints, and adding exactly the lines the user was shown. A key that changed is
//! never replaced from here (spec/app/desktop.md).

use crate::process;
use serde::Serialize;
use std::io::Write;
use std::path::PathBuf;
use std::process::Stdio;
use tauri::{AppHandle, Manager};

/// One key the host offers: the known_hosts line, its type and its SHA256 fingerprint.
#[derive(Serialize)]
pub struct Offered {
    line: String,
    kind: String,
    fingerprint: String,
}

fn known_hosts(app: &AppHandle) -> Result<PathBuf, String> {
    let home = app.path().home_dir().map_err(|e| format!("no home folder: {e}"))?;
    Ok(home.join(".ssh").join("known_hosts"))
}

/// Whether ~/.ssh/known_hosts holds a key for the host.
pub fn known(app: &AppHandle, host: &str) -> Result<bool, String> {
    let file = known_hosts(app)?;
    if !file.is_file() {
        return Ok(false);
    }
    let found = process::command("ssh-keygen")
        .arg("-F")
        .arg(host)
        .arg("-f")
        .arg(&file)
        .output()
        .map_err(|e| format!("cannot run ssh-keygen: {e}"))?;
    Ok(found.status.success() && !found.stdout.is_empty())
}

/// The keys the host offers now (`ssh-keyscan`), each with its fingerprint (`ssh-keygen -lf -`).
pub fn scan(host: &str) -> Result<Vec<Offered>, String> {
    let host = checked(host)?;
    let scanned = process::command("ssh-keyscan")
        .args(["-T", "10", "-t", "ed25519,ecdsa,rsa", host])
        .output()
        .map_err(|e| format!("cannot run ssh-keyscan: {e}"))?;
    let mut offered = Vec::new();
    for line in String::from_utf8_lossy(&scanned.stdout).lines() {
        let line = line.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let kind = line.split_whitespace().nth(1).unwrap_or("").to_string();
        offered.push(Offered { line: line.to_string(), kind, fingerprint: fingerprint(line)? });
    }
    if offered.is_empty() {
        return Err(format!("{host} offered no host key on port 22. Check the network (VPN) and the host name."));
    }
    Ok(offered)
}

fn fingerprint(line: &str) -> Result<String, String> {
    let mut child = process::command("ssh-keygen")
        .args(["-l", "-E", "sha256", "-f", "-"])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| format!("cannot run ssh-keygen: {e}"))?;
    child.stdin.take().map(|mut input| input.write_all(format!("{line}\n").as_bytes()));
    let done = child.wait_with_output().map_err(|e| e.to_string())?;
    let text = String::from_utf8_lossy(&done.stdout);
    text.split_whitespace().nth(1).map(str::to_string).ok_or_else(|| "ssh-keygen gave no fingerprint".into())
}

/// Add the lines the user was shown to ~/.ssh/known_hosts. Refused when the host is known already: a changed key is
/// fixed by removing its old line by hand, never replaced from here.
pub fn trust(app: &AppHandle, host: &str, lines: &[String]) -> Result<(), String> {
    let host = checked(host)?;
    let file = known_hosts(app)?;
    if known(app, host)? {
        return Err(format!("{} already holds a key for {host}. If the host's key changed, remove its line with: ssh-keygen -R {host}", file.display()));
    }
    let mut text = String::new();
    for line in lines {
        let mut words = line.split_whitespace();
        if words.next() != Some(host) || words.count() != 2 {
            return Err(format!("not a host key line for {host}: {line}"));
        }
        text.push_str(line.trim());
        text.push('\n');
    }
    if let Some(dir) = file.parent() {
        std::fs::create_dir_all(dir).map_err(|e| format!("cannot make {}: {e}", dir.display()))?;
    }
    let mut out = std::fs::OpenOptions::new().create(true).append(true).open(&file).map_err(|e| format!("cannot open {}: {e}", file.display()))?;
    let ends_open = std::fs::read(&file).map(|bytes| bytes.last().is_some_and(|b| *b != b'\n')).unwrap_or(false);
    if ends_open {
        text.insert(0, '\n');
    }
    out.write_all(text.as_bytes()).map_err(|e| format!("cannot write {}: {e}", file.display()))
}

/// A host name or address only: no spaces, no leading dash (it would be read as an option).
fn checked(host: &str) -> Result<&str, String> {
    let host = host.trim();
    if host.is_empty() || host.starts_with('-') || host.chars().any(|c| c.is_whitespace()) {
        return Err(format!("\"{host}\" is not a host name. Fill in Host first."));
    }
    Ok(host)
}

#[cfg(test)]
mod tests {
    use super::checked;

    #[test]
    fn only_a_host_name_reaches_ssh_keyscan() {
        assert_eq!(checked(" fornax.example.org "), Ok("fornax.example.org"));
        assert!(checked("-oProxyCommand=x").is_err());
        assert!(checked("a b").is_err());
        assert!(checked("").is_err());
    }
}
