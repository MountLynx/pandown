use std::path::PathBuf;
use std::process::Command;

#[derive(serde::Serialize, serde::Deserialize)]
pub struct ExportProfile {
    pub id: String,
    pub label: String,
    pub format: String,
    pub extension: String,
    pub options: Vec<String>,
    pub template: Option<String>,
    pub csl: Option<String>,
}

#[tauri::command]
pub fn check_pandoc() -> Result<bool, String> {
    let mut cmd = Command::new("pandoc");
    crate::commands::suppress_console(&mut cmd);
    let output = cmd
        .arg("--version")
        .output()
        .map_err(|e| format!("Failed to run pandoc: {}", e))?;
    Ok(output.status.success())
}

#[tauri::command]
pub fn export_document(
    markdown: String,
    profile: ExportProfile,
    output_path: String,
    working_dir: Option<String>,
    bibliography: Option<String>,
    csl: Option<String>,
) -> Result<String, String> {
    // Create temp file for markdown
    let tmp_dir = std::env::temp_dir().join("pandown");
    std::fs::create_dir_all(&tmp_dir)
        .map_err(|e| format!("Failed to create temp dir: {}", e))?;

    let tmp_path = tmp_dir.join("export.md");
    std::fs::write(&tmp_path, &markdown)
        .map_err(|e| format!("Failed to write temp file: {}", e))?;

    let mut cmd = Command::new("pandoc");
    crate::commands::suppress_console(&mut cmd);
    cmd.arg(&tmp_path)
        .args(["-f", "markdown+superscript+subscript"])
        .args(["-t", &profile.format])
        .args(["-o", &output_path]);

    if let Some(ref dir) = working_dir {
        cmd.current_dir(PathBuf::from(dir));
    }

    if let Some(ref template) = profile.template {
        cmd.args(["--reference-doc", template]);
    }

    if let Some(ref bib) = bibliography {
        cmd.args([
            "--citeproc",
            "--bibliography",
            bib,
            "--metadata=link-citations:true",
        ]);
    } else if csl.is_some() || profile.csl.is_some() {
        // citeproc without a bibliography still applies for documents that
        // embed `references:` in YAML metadata; otherwise --csl would be inert.
        cmd.arg("--citeproc");
    }

    if let Some(ref csl_path) = csl {
        cmd.args(["--csl", csl_path]);
    } else if let Some(ref profile_csl) = profile.csl {
        cmd.args(["--csl", profile_csl]);
    }

    for opt in &profile.options {
        cmd.arg(opt);
    }

    let output = cmd
        .output()
        .map_err(|e| format!("Failed to run pandoc: {}", e))?;

    // Cleanup temp file
    let _ = std::fs::remove_file(&tmp_path);

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("Pandoc error: {}", stderr));
    }

    Ok(output_path)
}

#[tauri::command]
pub fn default_export_profiles() -> Result<Vec<ExportProfile>, String> {
    Ok(vec![
        ExportProfile {
            id: "html-academic".into(),
            label: "HTML (Academic)".into(),
            format: "html5".into(),
            extension: ".html".into(),
            options: vec!["--standalone".into(), "--mathjax".into()],
            template: None,
            csl: None,
        },
        ExportProfile {
            id: "docx-default".into(),
            label: "Word (DOCX)".into(),
            format: "docx".into(),
            extension: ".docx".into(),
            options: vec![],
            template: None,
            csl: None,
        },
        ExportProfile {
            id: "pdf-latex".into(),
            label: "PDF (LaTeX)".into(),
            format: "pdf".into(),
            extension: ".pdf".into(),
            options: vec!["--pdf-engine=xelatex".into()],
            template: None,
            csl: None,
        },
        ExportProfile {
            id: "latex".into(),
            label: "LaTeX".into(),
            format: "latex".into(),
            extension: ".tex".into(),
            options: vec!["--standalone".into()],
            template: None,
            csl: None,
        },
    ])
}
