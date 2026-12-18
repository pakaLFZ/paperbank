//! Child processes the app starts (ssh, paperbank serve): no console window on Windows, and stopped with every
//! process they started (pip's paperbank.exe is a launcher with python as its child).

use std::process::{Child, Command, Stdio};

/// A command with no stdin and, on Windows, no console window of its own.
pub fn command(program: &str) -> Command {
    let mut command = Command::new(program);
    command.stdin(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    command
}

/// Stop a child and everything it started, then reap it.
pub fn stop(child: &mut Child) {
    #[cfg(windows)]
    {
        let _ = command("taskkill").args(["/F", "/T", "/PID", &child.id().to_string()]).stdout(Stdio::null()).stderr(Stdio::null()).status();
    }
    let _ = child.kill();
    let _ = child.wait();
}
