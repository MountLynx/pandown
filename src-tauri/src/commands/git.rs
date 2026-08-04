use std::path::Path;
use std::process::{Command, Stdio};

/// 字段名须与前端 packages/app/src/lib/use-git.ts 的 GitStatus 接口 camelCase 一致。
#[derive(serde::Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct GitStatus {
    pub git_available: bool,
    pub repo: Option<String>,
    pub has_commits: bool,
    pub tracked: bool,
    pub staged: bool,
    pub modified: bool,
    pub ignored: bool,
}

/// 在文件所在目录以 git 运行 args，返回完整 Output。cwd 设为文件父目录后，
/// git 的 rev-parse 等命令会天然逐级向上查找仓库（即「向上级目录查询」）。
fn run_git(file_path: &str, args: &[&str]) -> Result<std::process::Output, String> {
    let dir = Path::new(file_path)
        .parent()
        .ok_or_else(|| format!("Invalid file path: {}", file_path))?;
    let mut cmd = Command::new("git");
    crate::commands::suppress_console(&mut cmd);
    cmd.args(args).current_dir(dir);
    cmd.stdout(Stdio::piped()).stderr(Stdio::piped());
    cmd.output()
        .map_err(|e| format!("Failed to run git: {}", e))
}

/// git 命令是否成功退出。
fn git_success(file_path: &str, args: &[&str]) -> bool {
    run_git(file_path, args)
        .map(|out| out.status.success())
        .unwrap_or(false)
}

/// git diff --quiet 系列：退出码 0=无差异，1=有差异，>1=错误。
fn git_diff_has_changes(file_path: &str, args: &[&str]) -> bool {
    run_git(file_path, args)
        .map(|out| out.status.code() == Some(1))
        .unwrap_or(false)
}

#[tauri::command]
pub fn check_git() -> bool {
    let mut cmd = Command::new("git");
    crate::commands::suppress_console(&mut cmd);
    cmd.arg("--version")
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .map(|status| status.success())
        .unwrap_or(false)
}

#[tauri::command]
pub fn git_status(file_path: String) -> Result<GitStatus, String> {
    if !Path::new(&file_path).is_file() {
        return Err(format!("File not found: {}", file_path));
    }
    if !check_git() {
        return Ok(GitStatus {
            git_available: false,
            repo: None,
            has_commits: false,
            tracked: false,
            staged: false,
            modified: false,
            ignored: false,
        });
    }
    let repo = run_git(&file_path, &["rev-parse", "--show-toplevel"])
        .ok()
        .filter(|out| out.status.success())
        .map(|out| String::from_utf8_lossy(&out.stdout).trim().to_string());
    let Some(repo) = repo else {
        // 非 git 目录：其余字段全 false
        return Ok(GitStatus {
            git_available: true,
            repo: None,
            has_commits: false,
            tracked: false,
            staged: false,
            modified: false,
            ignored: false,
        });
    };
    let has_commits = git_success(&file_path, &["rev-parse", "--verify", "HEAD"]);
    let tracked = git_success(&file_path, &["ls-files", "--error-unmatch", "--", file_path.as_str()]);
    let staged = git_diff_has_changes(&file_path, &["diff", "--cached", "--quiet", "--", file_path.as_str()]);
    let modified = git_diff_has_changes(&file_path, &["diff", "--quiet", "--", file_path.as_str()]);
    let ignored = git_success(&file_path, &["check-ignore", "-q", "--", file_path.as_str()]);
    Ok(GitStatus {
        git_available: true,
        repo: Some(repo),
        has_commits,
        tracked,
        staged,
        modified,
        ignored,
    })
}

#[tauri::command]
pub fn git_init(file_path: String) -> Result<String, String> {
    let dir = Path::new(&file_path)
        .parent()
        .ok_or_else(|| format!("Invalid file path: {}", file_path))?;
    let mut cmd = Command::new("git");
    crate::commands::suppress_console(&mut cmd);
    cmd.arg("init").current_dir(dir);
    let out = cmd
        .output()
        .map_err(|e| format!("Failed to run git: {}", e))?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
    }
    Ok(dir.to_string_lossy().to_string())
}

#[tauri::command]
pub fn git_add(file_path: String) -> Result<(), String> {
    let out = run_git(&file_path, &["add", "--", file_path.as_str()])?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
    }
    Ok(())
}

/// 单文件提交：`git commit -m <msg> -- <file>` 只提交该文件的改动，不碰
/// 其他已暂存内容。未跟踪文件先 `git add -- <file>`（`git commit -- <path>`
/// 要求文件已被 git 认知）。
#[tauri::command]
pub fn git_commit(file_path: String, message: String) -> Result<(), String> {
    if !git_success(&file_path, &["ls-files", "--error-unmatch", "--", file_path.as_str()]) {
        git_add(file_path.clone())?;
    }
    let out = run_git(&file_path, &["commit", "-m", message.as_str(), "--", file_path.as_str()])?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
    }
    Ok(())
}

/// 行级 diff 文本（前端解析用）：已跟踪且仓库有 HEAD → 对比 HEAD；
/// 已跟踪无 HEAD（init 后只 add 未 commit）→ 对比暂存区（`git diff` 不带
/// --cached 即工作区 vs 暂存区）；未跟踪 / 无仓库 / git 不可用 → 空串
/// （未跟踪文件不显示 diff 标记）。
#[tauri::command]
pub fn git_diff(file_path: String) -> Result<String, String> {
    if !check_git() || !Path::new(&file_path).is_file() {
        return Ok(String::new());
    }
    if !git_success(&file_path, &["rev-parse", "--is-inside-work-tree"]) {
        return Ok(String::new());
    }
    if !git_success(&file_path, &["ls-files", "--error-unmatch", "--", file_path.as_str()]) {
        return Ok(String::new());
    }
    let has_head = git_success(&file_path, &["rev-parse", "--verify", "HEAD"]);
    let mut args = vec!["diff", "--no-color", "--unified=0"];
    if has_head {
        args.push("HEAD");
    }
    args.extend(["--", file_path.as_str()]);
    let out = run_git(&file_path, &args)?;
    if !out.status.success() {
        return Ok(String::new());
    }
    Ok(String::from_utf8_lossy(&out.stdout).to_string())
}

#[derive(serde::Serialize, Clone, PartialEq, Debug)]
pub struct CommitInfo {
    pub hash: String,    // 短 hash（%h）
    pub author: String,  // 作者名（%an）
    pub date: String,    // 相对时间（%ar，如 "2 hours ago"）
    pub subject: String, // 提交信息单行（%s）
}

/// 单文件 commit 历史（最近 limit 条，默认 20）。`-- <file>` 保证只返回该
/// 文件的提交；未跟踪 / 无仓库 / git 不可用 / 文件不存在 → 空数组。
/// `%x1f`（unit separator）分隔字段，`%s` 为单行 subject 不含换行。
#[tauri::command]
pub fn git_log(file_path: String, limit: Option<usize>) -> Result<Vec<CommitInfo>, String> {
    let limit = limit.unwrap_or(20);
    if !check_git() || !Path::new(&file_path).is_file() {
        return Ok(Vec::new());
    }
    if !git_success(&file_path, &["rev-parse", "--is-inside-work-tree"]) {
        return Ok(Vec::new());
    }
    if !git_success(&file_path, &["ls-files", "--error-unmatch", "--", file_path.as_str()]) {
        return Ok(Vec::new());
    }
    let limit_str = limit.to_string();
    let args = [
        "log",
        "--format=%h%x1f%an%x1f%ar%x1f%s",
        "-n",
        limit_str.as_str(),
        "--",
        file_path.as_str(),
    ];
    let out = run_git(&file_path, &args)?;
    if !out.status.success() {
        return Ok(Vec::new());
    }
    let mut commits = Vec::new();
    for line in String::from_utf8_lossy(&out.stdout).lines() {
        if line.is_empty() {
            continue;
        }
        let parts: Vec<&str> = line.split('\x1f').collect();
        if parts.len() == 4 {
            commits.push(CommitInfo {
                hash: parts[0].to_string(),
                author: parts[1].to_string(),
                date: parts[2].to_string(),
                subject: parts[3].to_string(),
            });
        }
    }
    Ok(commits)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::path::PathBuf;

    fn temp_dir(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "pandown-git-test-{}-{}",
            tag,
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn run_in(dir: &std::path::Path, args: &[&str]) -> std::process::Output {
        Command::new("git")
            .args(args)
            .current_dir(dir)
            .output()
            .unwrap()
    }

    /// 建一个已配置身份的空仓库，返回仓库目录。
    fn setup_repo(tag: &str) -> PathBuf {
        let dir = temp_dir(tag);
        let out = run_in(&dir, &["init"]);
        assert!(
            out.status.success(),
            "git init failed: {}",
            String::from_utf8_lossy(&out.stderr)
        );
        for (key, value) in [
            ("user.name", "Pandown Test"),
            ("user.email", "test@pandown.local"),
            ("commit.gpgsign", "false"),
            ("core.autocrlf", "false"),
        ] {
            let out = run_in(&dir, &["config", key, value]);
            assert!(out.status.success());
        }
        dir
    }

    fn write_file(dir: &std::path::Path, name: &str, content: &str) -> String {
        let path = dir.join(name);
        fs::write(&path, content).unwrap();
        path.to_string_lossy().to_string()
    }

    #[test]
    fn check_git_finds_binary() {
        assert!(check_git());
    }

    #[test]
    fn status_reports_no_repo_for_plain_dir() {
        let dir = temp_dir("plain");
        let file = write_file(&dir, "a.md", "hello");
        let status = git_status(file).unwrap();
        assert!(status.git_available);
        assert_eq!(status.repo, None);
        assert!(!status.tracked);
        assert!(!status.staged);
        assert!(!status.modified);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn status_reports_untracked_then_staged_then_clean() {
        let dir = setup_repo("progress");
        let file = write_file(&dir, "a.md", "v1\n");

        // 未跟踪
        let status = git_status(file.clone()).unwrap();
        assert!(status.repo.is_some());
        assert!(!status.tracked);
        assert!(!status.staged);
        assert!(!status.modified);
        assert!(!status.has_commits);

        // git add 后：已跟踪 + 已暂存（无 HEAD 时 diff --cached 对比空树）
        git_add(file.clone()).unwrap();
        let status = git_status(file.clone()).unwrap();
        assert!(status.tracked);
        assert!(status.staged);
        assert!(!status.modified);

        // 提交后：干净、有 HEAD
        git_commit(file.clone(), "first".to_string()).unwrap();
        let status = git_status(file.clone()).unwrap();
        assert!(status.has_commits);
        assert!(status.tracked);
        assert!(!status.staged);
        assert!(!status.modified);

        // 修改文件（未暂存）
        fs::write(dir.join("a.md"), "v2\n").unwrap();
        let status = git_status(file.clone()).unwrap();
        assert!(status.modified);
        assert!(!status.staged);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn status_detects_ignored_file() {
        let dir = setup_repo("ignored");
        write_file(&dir, ".gitignore", "a.md\n");
        let file = write_file(&dir, "a.md", "secret");
        let status = git_status(file.clone()).unwrap();
        assert!(status.repo.is_some());
        assert!(status.ignored);
        assert!(!status.tracked);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn init_creates_repo_in_file_dir() {
        let dir = temp_dir("init");
        let file = write_file(&dir, "a.md", "x");
        let repo = git_init(file.clone()).unwrap();
        assert_eq!(Path::new(&repo), dir.as_path());
        assert!(dir.join(".git").is_dir());
        let status = git_status(file).unwrap();
        assert!(status.repo.is_some());
        assert!(!status.tracked);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn commit_is_single_file_only() {
        let dir = setup_repo("single-file");
        let a = write_file(&dir, "a.md", "a1\n");
        let b = write_file(&dir, "b.md", "b1\n");
        git_add(a.clone()).unwrap();
        git_add(b.clone()).unwrap();
        // 只提交 a.md —— b.md 必须保持已暂存、未提交
        git_commit(a.clone(), "only a".to_string()).unwrap();

        // a.md 已提交：无暂存差异 → diff --cached --quiet 退出 0 → git_success true
        assert!(git_success(&a, &["diff", "--cached", "--quiet", "--", "a.md"]));
        // b.md 仍暂存 → 退出 1 → git_success false
        assert!(!git_success(&b, &["diff", "--cached", "--quiet", "--", "b.md"]));

        let log = run_in(&dir, &["show", "--name-only", "--format=", "HEAD"]);
        let names = String::from_utf8_lossy(&log.stdout);
        assert!(names.contains("a.md"));
        assert!(!names.contains("b.md"));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn commit_auto_adds_untracked_file() {
        let dir = setup_repo("auto-add");
        let file = write_file(&dir, "a.md", "v1\n");
        // 不先 git_add：直接提交未跟踪文件，git_commit 应自动暂存再提交
        git_commit(file.clone(), "first".to_string()).unwrap();

        assert!(git_success(&file, &["ls-files", "--error-unmatch", "--", "a.md"]));
        let status = git_status(file).unwrap();
        assert!(status.has_commits);
        assert!(status.tracked);
        assert!(!status.staged);
        assert!(!status.modified);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn git_diff_empty_when_untracked_or_no_repo() {
        let dir = setup_repo("diff-untracked");
        let file = write_file(&dir, "a.md", "v1\n");
        assert_eq!(git_diff(file.clone()).unwrap(), "");
        let _ = fs::remove_dir_all(&dir);

        let plain = temp_dir("diff-plain");
        let file2 = write_file(&plain, "b.md", "x");
        assert_eq!(git_diff(file2).unwrap(), "");
        let _ = fs::remove_dir_all(&plain);
    }

    #[test]
    fn git_diff_reports_changes_vs_head() {
        let dir = setup_repo("diff-head");
        let file = write_file(&dir, "a.md", "line1\nline2\n");
        git_add(file.clone()).unwrap();
        git_commit(file.clone(), "first".to_string()).unwrap();

        fs::write(dir.join("a.md"), "line1\nline2 changed\nline3\n").unwrap();
        let diff = git_diff(file.clone()).unwrap();
        assert!(diff.contains("@@"));
        assert!(diff.contains("-line2"));
        assert!(diff.contains("+line2 changed"));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn git_diff_vs_index_when_no_head() {
        let dir = setup_repo("diff-no-head");
        let file = write_file(&dir, "a.md", "v1\n");
        // 只 add 不 commit：无 HEAD，diff 应对比暂存区（工作区 vs index）
        git_add(file.clone()).unwrap();

        fs::write(dir.join("a.md"), "v2\n").unwrap();
        let diff = git_diff(file.clone()).unwrap();
        assert!(diff.contains("@@"));
        assert!(diff.contains("-v1"));
        assert!(diff.contains("+v2"));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn git_log_returns_file_commits_newest_first() {
        let dir = setup_repo("log-order");
        let file = write_file(&dir, "a.md", "v1\n");
        git_add(file.clone()).unwrap();
        git_commit(file.clone(), "first commit".to_string()).unwrap();
        fs::write(dir.join("a.md"), "v2\n").unwrap();
        git_commit(file.clone(), "second commit".to_string()).unwrap();

        let log = git_log(file.clone(), Some(20)).unwrap();
        assert_eq!(log.len(), 2);
        assert_eq!(log[0].subject, "second commit");
        assert_eq!(log[1].subject, "first commit");
        assert!(!log[0].hash.is_empty());
        assert!(!log[0].author.is_empty());
        assert!(!log[0].date.is_empty());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn git_log_filters_by_single_file() {
        let dir = setup_repo("log-filter");
        let a = write_file(&dir, "a.md", "a1\n");
        let b = write_file(&dir, "b.md", "b1\n");
        git_add(a.clone()).unwrap();
        git_commit(a.clone(), "commit a".to_string()).unwrap();
        git_add(b.clone()).unwrap();
        git_commit(b.clone(), "commit b".to_string()).unwrap();

        let log_a = git_log(a.clone(), Some(20)).unwrap();
        assert_eq!(log_a.len(), 1);
        assert_eq!(log_a[0].subject, "commit a");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn git_log_empty_for_untracked_or_no_repo() {
        let dir = setup_repo("log-empty");
        let file = write_file(&dir, "a.md", "x");
        // 未跟踪
        assert_eq!(git_log(file.clone(), Some(20)).unwrap(), Vec::new());
        let _ = fs::remove_dir_all(&dir);

        let plain = temp_dir("log-plain");
        let file2 = write_file(&plain, "b.md", "x");
        assert_eq!(git_log(file2, Some(20)).unwrap(), Vec::new());
        let _ = fs::remove_dir_all(&plain);
    }

    #[test]
    fn git_log_respects_limit_and_default() {
        let dir = setup_repo("log-limit");
        let file = write_file(&dir, "a.md", "v0\n");
        for i in 1..=5 {
            fs::write(dir.join("a.md"), format!("v{}\n", i)).unwrap();
            git_commit(file.clone(), format!("commit {}", i)).unwrap();
        }
        let limited = git_log(file.clone(), Some(3)).unwrap();
        assert_eq!(limited.len(), 3);
        assert_eq!(limited[0].subject, "commit 5");

        // 不传 limit → 默认 20
        let full = git_log(file.clone(), None).unwrap();
        assert_eq!(full.len(), 5);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn git_log_handles_special_subject_and_author() {
        let dir = setup_repo("log-special");
        let file = write_file(&dir, "a.md", "v1\n");
        git_add(file.clone()).unwrap();
        // author 带空格（repo 配置为 "Pandown Test"）+ subject 含 % 与中文
        git_commit(file.clone(), "subject with % percent 中文".to_string()).unwrap();

        let log = git_log(file.clone(), Some(20)).unwrap();
        assert_eq!(log.len(), 1);
        assert_eq!(log[0].subject, "subject with % percent 中文");
        assert_eq!(log[0].author, "Pandown Test");
        let _ = fs::remove_dir_all(&dir);
    }
}
