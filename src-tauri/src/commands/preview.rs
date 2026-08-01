use std::io::Write;
use std::process::{Command, Stdio};

#[tauri::command]
pub fn pandoc_to_html(
    markdown: String,
    css: Option<String>,
    bibliography: Option<String>,
    csl: Option<String>,
) -> Result<String, String> {
    let mut cmd = Command::new("pandoc");
    cmd.args([
        "-f", "markdown+superscript+subscript",
        "-t", "html5",
        "--standalone",
        "--mathjax",
        "--quiet",
    ]);

    if let Some(ref bib) = bibliography {
        cmd.args([
            "--citeproc",
            "--bibliography",
            bib,
            "--metadata=link-citations:true",
        ]);
    } else if csl.is_some() {
        // citeproc without a bibliography still applies for documents that
        // embed `references:` in YAML metadata; otherwise --csl would be inert.
        cmd.arg("--citeproc");
    }
    if let Some(ref csl_path) = csl {
        cmd.args(["--csl", csl_path]);
    }

    let mut child = cmd
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Failed to start pandoc: {}", e))?;

    if let Some(ref mut stdin) = child.stdin {
        stdin
            .write_all(markdown.as_bytes())
            .map_err(|e| format!("Failed to write to pandoc stdin: {}", e))?;
    }

    let output = child
        .wait_with_output()
        .map_err(|e| format!("Failed to wait on pandoc: {}", e))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("Pandoc error: {}", stderr));
    }

    let html = String::from_utf8_lossy(&output.stdout).to_string();

    // Inject custom CSS if provided
    let final_html = if let Some(css_content) = css {
        html.replace(
            "</head>",
            &format!("<style>{}</style></head>", css_content),
        )
    } else {
        html
    };

    Ok(final_html)
}

#[tauri::command]
pub fn pandoc_to_html_default(markdown: String) -> Result<String, String> {
    let default_css = r#"
body {
    max-width: 780px;
    margin: 0 auto;
    padding: 24px;
    font-family: "Noto Sans SC", "Noto Sans", sans-serif;
    font-size: 16px;
    line-height: 1.65;
    color: #333;
}
h1 { font-size: 2em; font-weight: 700; margin-top: 1.5em; }
h2 { font-size: 1.5em; font-weight: 700; margin-top: 1.2em; }
h3 { font-size: 1.25em; font-weight: 700; margin-top: 1em; }
blockquote {
    border-left: 3px solid #ddd;
    padding-left: 12px;
    color: #555;
    margin: 1em 0;
}
table {
    border-collapse: collapse;
    width: 100%;
    margin: 1em 0;
}
th, td {
    border: 1px solid #ddd;
    padding: 8px 12px;
    text-align: left;
}
th { background: #f5f5f5; font-weight: 600; }
pre {
    background: #f5f5f5;
    padding: 12px 16px;
    border-radius: 4px;
    overflow-x: auto;
}
code {
    font-family: "JetBrains Mono", monospace;
    font-size: 0.9em;
}
img { max-width: 100%; }
sup { font-size: 0.8em; vertical-align: super; }
sub { font-size: 0.8em; vertical-align: sub; }
"#;
    pandoc_to_html(markdown, Some(default_css.to_string()), None, None)
}
