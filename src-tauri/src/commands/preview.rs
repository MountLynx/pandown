use std::io::Write;
use std::process::{Command, Stdio};

use tauri::Manager;

/// style_name 来自 CSL href（可能来自网络），拒绝空/`.`/`..`/路径分隔符，防止目录逃逸。
fn is_safe_style_name(style_name: &str) -> bool {
    !style_name.is_empty()
        && style_name != "."
        && style_name != ".."
        && !style_name.contains('/')
        && !style_name.contains('\\')
        && !style_name.contains("..")
}

/// 在 dir 中查找 <style_name>.csl；先精确匹配，再大小写不敏感匹配完整文件名。
fn find_csl_in_dir(dir: &std::path::Path, style_name: &str) -> Option<std::path::PathBuf> {
    let entries: Vec<std::path::PathBuf> = std::fs::read_dir(dir)
        .ok()?
        .filter_map(Result::ok)
        .map(|entry| entry.path())
        .collect();
    // 精确匹配：文件名与 <style_name>.csl 字符串完全一致
    // （不能用 is_file() 判断，Windows 文件系统大小写不敏感会让错误大小写命中）
    let exact_name = format!("{}.csl", style_name);
    if let Some(path) = entries.iter().find(|path| {
        path.is_file()
            && path.file_name().and_then(|name| name.to_str()) == Some(exact_name.as_str())
    }) {
        return Some(path.clone());
    }
    // 大小写不敏感：完整文件名（小写）等于 <style_name>.csl
    let wanted = format!("{}.csl", style_name.to_lowercase());
    std::fs::read_dir(dir)
        .ok()?
        .filter_map(Result::ok)
        .map(|entry| entry.path())
        .find(|path| {
            path.is_file()
                && path
                    .file_name()
                    .and_then(|name| name.to_str())
                    .map(|name| name.to_lowercase() == wanted)
                    .unwrap_or(false)
        })
}

/// 把完整父样式写入 cache_dir/<style_name>.csl，返回路径。
fn write_csl_cache_to(
    cache_dir: &std::path::Path,
    style_name: &str,
    content: &str,
) -> Result<std::path::PathBuf, String> {
    std::fs::create_dir_all(cache_dir)
        .map_err(|e| format!("Failed to create csl cache dir: {}", e))?;
    let path = cache_dir.join(format!("{}.csl", style_name));
    std::fs::write(&path, content)
        .map_err(|e| format!("Failed to write csl cache file: {}", e))?;
    Ok(path)
}

#[tauri::command]
pub fn pandoc_to_html(
    markdown: String,
    css: Option<String>,
    bibliography: Option<String>,
    csl: Option<String>,
) -> Result<String, String> {
    let mut cmd = Command::new("pandoc");
    crate::commands::suppress_console(&mut cmd);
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

/// 解析 appData/csl-cache 目录路径。
fn csl_cache_dir(app: &tauri::AppHandle) -> Result<std::path::PathBuf, String> {
    app.path()
        .app_data_dir()
        .map(|dir| dir.join("csl-cache"))
        .map_err(|e| format!("Failed to resolve app data dir: {}", e))
}

/// 按「用户样式目录 → appData/csl-cache」查找现成的父样式文件。
/// 未命中返回 None；styles_dir 为 None 时跳过第一步。
#[tauri::command]
pub fn locate_csl(
    app: tauri::AppHandle,
    style_name: String,
    styles_dir: Option<String>,
) -> Result<Option<String>, String> {
    if !is_safe_style_name(&style_name) {
        return Ok(None);
    }
    if let Some(dir) = styles_dir {
        if let Some(path) = find_csl_in_dir(std::path::Path::new(&dir), &style_name) {
            return Ok(Some(path.to_string_lossy().to_string()));
        }
    }
    let cache = csl_cache_dir(&app)?;
    let path = cache.join(format!("{}.csl", style_name));
    if path.is_file() {
        Ok(Some(path.to_string_lossy().to_string()))
    } else {
        Ok(None)
    }
}

/// 把解析后的完整父样式写入 appData/csl-cache/<style_name>.csl，返回路径。
#[tauri::command]
pub fn write_csl_cache(
    app: tauri::AppHandle,
    style_name: String,
    content: String,
) -> Result<String, String> {
    if !is_safe_style_name(&style_name) {
        return Err("Invalid style name".into());
    }
    let cache = csl_cache_dir(&app)?;
    let path = write_csl_cache_to(&cache, &style_name, &content)?;
    Ok(path.to_string_lossy().to_string())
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

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn temp_dir(tag: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "pandown-csl-test-{}-{}",
            tag,
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn finds_exact_csl_in_dir() {
        let dir = temp_dir("exact");
        fs::write(dir.join("elsevier-harvard.csl"), "<style/>").unwrap();
        assert_eq!(
            find_csl_in_dir(&dir, "elsevier-harvard"),
            Some(dir.join("elsevier-harvard.csl"))
        );
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn matches_style_name_case_insensitively() {
        let dir = temp_dir("case");
        fs::write(dir.join("Elsevier-Harvard.CSL"), "<style/>").unwrap();
        assert_eq!(
            find_csl_in_dir(&dir, "elsevier-harvard"),
            Some(dir.join("Elsevier-Harvard.CSL"))
        );
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn ignores_non_csl_files_in_fallback() {
        let dir = temp_dir("ext");
        fs::write(dir.join("elsevier-harvard.xml"), "<style/>").unwrap();
        assert_eq!(find_csl_in_dir(&dir, "elsevier-harvard"), None);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn rejects_unsafe_style_names() {
        assert!(is_safe_style_name("elsevier-harvard"));
        assert!(!is_safe_style_name(""));
        assert!(!is_safe_style_name(".."));
        assert!(!is_safe_style_name("../x"));
        assert!(!is_safe_style_name("..\\x"));
        assert!(!is_safe_style_name("a/b"));
    }

    #[test]
    fn returns_none_when_style_absent() {
        let dir = temp_dir("absent");
        fs::write(dir.join("other.csl"), "<style/>").unwrap();
        assert_eq!(find_csl_in_dir(&dir, "elsevier-harvard"), None);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn returns_none_when_dir_missing() {
        let dir = temp_dir("nodir");
        assert_eq!(find_csl_in_dir(&dir.join("nope"), "elsevier-harvard"), None);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn writes_and_overwrites_csl_cache_file() {
        let dir = temp_dir("write");
        let path =
            write_csl_cache_to(&dir, "elsevier-harvard", "<style/>FULL</style>").unwrap();
        assert_eq!(path, dir.join("elsevier-harvard.csl"));
        assert_eq!(
            fs::read_to_string(&path).unwrap(),
            "<style/>FULL</style>"
        );
        write_csl_cache_to(&dir, "elsevier-harvard", "v2").unwrap();
        assert_eq!(fs::read_to_string(&path).unwrap(), "v2");
        let _ = fs::remove_dir_all(&dir);
    }
}
