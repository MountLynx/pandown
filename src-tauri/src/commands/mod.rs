pub mod file;
pub mod export;
pub mod git;
pub mod preview;

/// Windows: prevent a spawned console binary (pandoc.exe) from opening a new
/// terminal window. Release builds are GUI-subsystem processes
/// (`windows_subsystem = "windows"`), so without `CREATE_NO_WINDOW` every
/// pandoc invocation spawns a console host (visible window + startup latency).
#[cfg(windows)]
pub fn suppress_console(cmd: &mut std::process::Command) {
    use std::os::windows::process::CommandExt;
    cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
}

#[cfg(not(windows))]
pub fn suppress_console(_cmd: &mut std::process::Command) {}
