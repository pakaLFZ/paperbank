//! The keys of an ssh device's host in the user's known_hosts: the hop whose key is not known yet (the host itself, or a jump host before it), the key it offers now with its fingerprint, and adding exactly the lines the user was shown. A key that changed is never replaced from here (spec/app/desktop.md).

use crate::connection::Cloud;
use crate::ssh_hosts::{self, Resolved};
use crate::{process, ssh};
use serde::Serialize;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::Stdio;

/// One key a host offers: the known_hosts line, the name ssh knows the host by, the key's type and its SHA256 fingerprint.
#[derive(Serialize)]
pub struct Offered {
    line: String,
    name: String,
    kind: String,
    fingerprint: String,
}

/// The files ssh looks the host's key up in: those the settings name, else ssh's own; the first takes new keys.
fn known_hosts(host: &Resolved, home: &Path) -> Vec<PathBuf> {
    let named = host.extra.iter().find(|(key, _)| key == "userknownhostsfile").map(|(_, files)| files.as_str()).unwrap_or("~/.ssh/known_hosts ~/.ssh/known_hosts2");
    let mut files = Vec::new();
    for file in named.split_whitespace() {
        files.push(match file.strip_prefix("~/") {
            Some(rest) => home.join(rest),
            None => PathBuf::from(file),
        });
    }
    files
}

fn known(host: &Resolved, home: &Path) -> Result<bool, String> {
    let mut files = known_hosts(host, home);
    files.push(PathBuf::from("/etc/ssh/ssh_known_hosts"));
    for file in files {
        if !file.is_file() {
            continue;
        }
        let found = process::command("ssh-keygen")
            .arg("-F")
            .arg(host.host_key_name())
            .arg("-f")
            .arg(&file)
            .output()
            .map_err(|e| format!("cannot run ssh-keygen: {e}"))?;
        if found.status.success() && !found.stdout.is_empty() {
            return Ok(true);
        }
    }
    Ok(false)
}

/// The first host on the way whose key is not known, counted from this computer; None when all are.
fn stranger<'a>(host: &'a Resolved, home: &Path) -> Result<Option<&'a Resolved>, String> {
    if let Some(jump) = &host.jump {
        if let Some(found) = stranger(jump, home)? {
            return Ok(Some(found));
        }
    }
    Ok(if known(host, home)? { None } else { Some(host) })
}

/// The key offered now by the first host on the way that this computer does not know: ssh itself fetches it, by the settings it would log in with, into a file of its own, and logs in nowhere. Nothing when every host is known.
pub fn scan(conn: &Cloud, home: &Path) -> Result<Vec<Offered>, String> {
    let host = ssh::resolve(conn)?;
    let Some(new) = stranger(&host, home)? else { return Ok(Vec::new()) };
    let name = checked(&new.host_key_name())?;
    let shown = std::env::temp_dir().join(format!("host-key-{}", std::process::id()));
    let _ = std::fs::remove_file(&shown);
    let into = format!("UserKnownHostsFile=\"{}\"", shown.display());
    let mut command = process::command(&ssh::program(conn));
    command.args(["-F", "none", "-o", &into]);
    for option in ["GlobalKnownHostsFile=none", "StrictHostKeyChecking=accept-new", "HashKnownHosts=no", "UpdateHostKeys=no", "PreferredAuthentications=none", "BatchMode=yes", "ConnectTimeout=15", "LogLevel=ERROR"] {
        command.args(["-o", option]);
    }
    let asked = command.args(ssh_hosts::options(new)).args([&new.alias, "true"]).output().map_err(|e| format!("cannot run ssh: {e}"))?;
    let text = std::fs::read_to_string(&shown).unwrap_or_default();
    let _ = std::fs::remove_file(&shown);
    let mut offered = Vec::new();
    for line in text.lines() {
        let words: Vec<&str> = line.split_whitespace().collect();
        if words.len() >= 3 && words[0] == name {
            offered.push(Offered { line: words[..3].join(" "), name: name.clone(), kind: words[1].to_string(), fingerprint: fingerprint(line)? });
        }
    }
    if offered.is_empty() {
        return Err(format!("{name} gave no host key.\n{}", String::from_utf8_lossy(&asked.stderr).trim()));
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

/// Add the lines the user was shown to the known_hosts file ssh reads first for that host. Refused when the host is known already: a changed key is fixed by removing its old line by hand, never replaced from here.
pub fn trust(conn: &Cloud, home: &Path, lines: &[String]) -> Result<(), String> {
    let host = ssh::resolve(conn)?;
    let new = stranger(&host, home)?.ok_or("The host's key is known already. If it changed, remove its old line with ssh-keygen -R.")?;
    let name = checked(&new.host_key_name())?;
    let mut text = String::new();
    for line in lines {
        let words: Vec<&str> = line.split_whitespace().collect();
        if words.len() != 3 || words[0] != name || line.contains('\n') {
            return Err(format!("not a host key line for {name}: {line}"));
        }
        text.push_str(line.trim());
        text.push('\n');
    }
    let file = known_hosts(new, home).into_iter().next().ok_or("no known_hosts file")?;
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
fn checked(host: &str) -> Result<String, String> {
    let host = host.trim();
    if host.is_empty() || host.starts_with('-') || host.chars().any(|c| c.is_whitespace()) {
        return Err(format!("\"{host}\" is not a host name. Fill in Host first."));
    }
    Ok(host.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    const KEY: &str = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIFh2v0m1c0m9k3q0pXc3jz0r1sJb8r9m1C0dW5m0Yk2a";

    #[test]
    fn only_a_host_name_reaches_ssh() {
        assert_eq!(checked(" fornax.example.org ").as_deref(), Ok("fornax.example.org"));
        assert!(checked("-oProxyCommand=x").is_err());
        assert!(checked("a b").is_err());
        assert!(checked("").is_err());
    }

    #[test]
    fn only_shown_lines_of_a_new_host_are_added() {
        let home = std::env::temp_dir().join(format!("paperbank-hostkey-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&home);
        let conn = Cloud { host: "lab.invalid".into(), user: "me".into(), ..Cloud::default() };
        assert!(trust(&conn, &home, &[format!("other.invalid {KEY}")]).is_err());
        trust(&conn, &home, &[format!("lab.invalid {KEY}")]).unwrap();
        assert_eq!(std::fs::read_to_string(home.join(".ssh/known_hosts")).unwrap(), format!("lab.invalid {KEY}\n"));
        assert!(trust(&conn, &home, &[format!("lab.invalid {KEY}")]).unwrap_err().contains("known already"));
    }

    #[test]
    fn a_jump_host_is_met_before_the_host_behind_it() {
        let home = std::env::temp_dir().join(format!("paperbank-hops-{}", std::process::id()));
        let named = |name: &str| Resolved { alias: name.into(), hostname: name.into(), port: 22, ..Resolved::default() };
        let host = Resolved { jump: Some(Box::new(named("jump.invalid"))), ..named("inner.invalid") };
        assert_eq!(stranger(&host, &home).unwrap().unwrap().alias, "jump.invalid");
        std::fs::create_dir_all(home.join(".ssh")).unwrap();
        std::fs::write(home.join(".ssh/known_hosts"), format!("jump.invalid {KEY}\n")).unwrap();
        assert_eq!(stranger(&host, &home).unwrap().unwrap().alias, "inner.invalid");
    }
}
