//! The app's own paperbank, for a folder on this computer whose program is left at the default ("paperbank"): someone
//! who installed only the app gets every feature with nothing else to install. On first use the app fetches `uv`
//! (Astral's Python installer, one file) into its own folder, makes a Python 3.12 environment there and installs
//! `paperbank[pymupdf,cite]` from the GitHub source of the app's own version (falling back to `main` when that tag does
//! not exist yet); when the app's version changes the environment is brought to the new one. Nothing outside the app's
//! folder is touched: no system Python, no git, nothing on PATH.

use crate::process;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

pub const VERSION: &str = env!("CARGO_PKG_VERSION");
pub const SOURCE: &str = "https://github.com/pakaLFZ/paperbank/archive/refs";
const EXTRAS: &str = "pymupdf,cite";
static INSTALLING: Mutex<()> = Mutex::new(());

#[cfg(all(target_os = "macos", target_arch = "aarch64"))]
const UV_ARCHIVE: &str = "uv-aarch64-apple-darwin.tar.gz";
#[cfg(all(target_os = "macos", target_arch = "x86_64"))]
const UV_ARCHIVE: &str = "uv-x86_64-apple-darwin.tar.gz";
#[cfg(all(target_os = "linux", target_arch = "x86_64"))]
const UV_ARCHIVE: &str = "uv-x86_64-unknown-linux-gnu.tar.gz";
#[cfg(all(target_os = "linux", target_arch = "aarch64"))]
const UV_ARCHIVE: &str = "uv-aarch64-unknown-linux-gnu.tar.gz";
#[cfg(windows)]
const UV_ARCHIVE: &str = "uv-x86_64-pc-windows-msvc.zip";

#[cfg(windows)]
const IN_ENV: &str = "Scripts";
#[cfg(not(windows))]
const IN_ENV: &str = "bin";
#[cfg(windows)]
const EXE: &str = ".exe";
#[cfg(not(windows))]
const EXE: &str = "";

/// The program of the app's own paperbank under `folder` (the app's config folder), installed or brought to the app's
/// version first when needed; `step` hears what is being done, in words for the window.
pub fn ensure(folder: &Path, step: &dyn Fn(&str)) -> Result<PathBuf, String> {
    let _one = INSTALLING.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    let home = folder.join("runtime");
    let env = home.join("env");
    let program = env.join(IN_ENV).join(format!("paperbank{EXE}"));
    let marker = env.join("paperbank-app-version");
    if program.exists() && std::fs::read_to_string(&marker).map(|v| v.trim() == VERSION).unwrap_or(false) {
        return Ok(program);
    }
    std::fs::create_dir_all(&home).map_err(|e| format!("cannot make {}: {e}", home.display()))?;
    let uv = home.join("uv").join(format!("uv{EXE}"));
    if !uv.exists() {
        step("downloading the Python installer");
        fetch_uv(&home)?;
    }
    let python = env.join(IN_ENV).join(format!("python{EXE}"));
    if !python.exists() {
        step("setting up Python");
        run(&uv, &home, &["venv", "--seed", "--python", "3.12", &env.to_string_lossy()])?;
    }
    step("installing paperbank");
    let tagged = format!("paperbank[{EXTRAS}] @ {SOURCE}/tags/v{VERSION}.tar.gz");
    let installed = run(&uv, &home, &["pip", "install", "--python", &python.to_string_lossy(), "--upgrade", &tagged]);
    if installed.is_err() {
        let newest = format!("paperbank[{EXTRAS}] @ {SOURCE}/heads/main.tar.gz");
        run(&uv, &home, &["pip", "install", "--python", &python.to_string_lossy(), "--upgrade", &newest])?;
    }
    std::fs::write(&marker, VERSION).map_err(|e| format!("cannot write {}: {e}", marker.display()))?;
    Ok(program)
}

/// The same for a host without internet, made here to be sent there: `python` and `site` (the packages) in a new folder, for `build`, the platform as uv names it.
pub fn for_host(build: &str, step: &dyn Fn(&str)) -> Result<PathBuf, String> {
    let folder = std::env::temp_dir().join(format!("paperbank-for-host-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&folder);
    std::fs::create_dir_all(&folder).map_err(|e| format!("cannot make {}: {e}", folder.display()))?;
    step("the host has no internet, so the files are fetched here");
    fetch_uv(&folder)?;
    let uv = folder.join("uv").join(format!("uv{EXE}"));
    let machine = build.split('-').next().unwrap_or_default();
    let python = if build.contains("apple") { format!("cpython-3.12-macos-{machine}-none") } else { format!("cpython-3.12-linux-{machine}-gnu") };
    run(&uv, &folder, &["python", "install", "--no-bin", &python])?;
    let site = folder.join("site").to_string_lossy().into_owned();
    let into = ["pip", "install", "--target", &site, "--python-platform", build, "--python-version", "3.12"];
    let tagged = format!("paperbank[{EXTRAS}] @ {SOURCE}/tags/v{VERSION}.tar.gz");
    if run(&uv, &folder, &[&into[..], &[&tagged]].concat()).is_err() {
        let newest = format!("paperbank[{EXTRAS}] @ {SOURCE}/heads/main.tar.gz");
        run(&uv, &folder, &[&into[..], &[&newest]].concat())?;
    }
    Ok(folder)
}

fn fetch_uv(home: &Path) -> Result<(), String> {
    let archive = home.join(UV_ARCHIVE);
    let url = format!("https://github.com/astral-sh/uv/releases/latest/download/{UV_ARCHIVE}");
    let got = process::command("curl").args(["-fsSL", "--retry", "2", "-o"]).arg(&archive).arg(&url).output().map_err(|e| format!("cannot run curl: {e}"))?;
    if !got.status.success() {
        return Err(format!("could not download {url}: {}", String::from_utf8_lossy(&got.stderr).trim()));
    }
    let target = home.join("uv");
    std::fs::create_dir_all(&target).map_err(|e| e.to_string())?;
    let mut tar = process::command("tar");
    tar.arg("-xf").arg(&archive).arg("-C").arg(&target);
    if UV_ARCHIVE.ends_with(".tar.gz") {
        tar.arg("--strip-components=1");
    }
    let unpacked = tar.output().map_err(|e| format!("cannot run tar: {e}"))?;
    let _ = std::fs::remove_file(&archive);
    if !unpacked.status.success() {
        return Err(format!("could not unpack {UV_ARCHIVE}: {}", String::from_utf8_lossy(&unpacked.stderr).trim()));
    }
    Ok(())
}

fn run(uv: &Path, home: &Path, args: &[&str]) -> Result<(), String> {
    let done = process::command(&uv.to_string_lossy())
        .args(args)
        .env("UV_PYTHON_INSTALL_DIR", home.join("python"))
        .env("UV_PYTHON_PREFERENCE", "only-managed")
        .env("UV_NO_CACHE", "1")
        .env("UV_NO_CONFIG", "1")
        .output()
        .map_err(|e| format!("cannot run uv: {e}"))?;
    if done.status.success() {
        Ok(())
    } else {
        let said = String::from_utf8_lossy(&done.stderr);
        Err(format!("uv {} failed: {}", args.join(" "), said.lines().rev().take(6).collect::<Vec<_>>().into_iter().rev().collect::<Vec<_>>().join("\n")))
    }
}

#[cfg(test)]
mod tests {
    /// Installs for real into a temporary folder (network, about a minute): `cargo test -- --ignored install`.
    #[test]
    #[ignore]
    fn install_gives_a_paperbank_with_its_extras() {
        let folder = std::env::temp_dir().join(format!("paperbank-install-test-{}", std::process::id()));
        let program = super::ensure(&folder, &|step| eprintln!("{step}")).expect("install");
        let python = program.with_file_name(format!("python{}", super::EXE));
        let check = std::process::Command::new(python).args(["-c", "import paperbank, pymupdf, citeproc; print(paperbank.__file__)"]).output().unwrap();
        assert!(check.status.success(), "{}", String::from_utf8_lossy(&check.stderr));
        let again = super::ensure(&folder, &|step| panic!("nothing to do, but asked to {step}")).unwrap();
        assert_eq!(again, program);
    }
}
