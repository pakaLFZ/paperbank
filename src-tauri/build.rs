fn main() {
    let version = std::env::var("CARGO_PKG_VERSION").unwrap();
    for (file, line) in [("../src/paperbank/__init__.py", format!("__version__ = \"{version}\"")), ("tauri.conf.json", format!("\"version\": \"{version}\""))] {
        println!("cargo:rerun-if-changed={file}");
        assert!(std::fs::read_to_string(file).unwrap().contains(&line), "{file} does not say {line}, the version in Cargo.toml");
    }
    tauri_build::build()
}
