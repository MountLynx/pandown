use std::process::Command;

#[tauri::command]
pub fn check_pandoc() -> Result<bool, String> {
    let output = Command::new("pandoc")
        .arg("--version")
        .output()
        .map_err(|e| format!("Failed to run pandoc: {}", e))?;
    Ok(output.status.success())
}
