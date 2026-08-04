# Git 配套功能（单文件版本管理 + 编辑区行级 diff）Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为 Pandown 增加针对当前文件的单文件 git 版本管理（侧边栏 Git 面板：检测仓库/跟踪/暂存/提交/创建仓库），并在编辑区行号 gutter 显示行级 diff 标记（修改蓝 / 新增绿 / 删除位置红线）。

**Architecture:** Rust 命令层 `src-tauri/src/commands/git.rs` shell 出真实 git 二进制（复用 `preview.rs` 的 pandoc 模式 + `suppress_console`），6 个命令：`check_git` / `git_status` / `git_init` / `git_add` / `git_commit` / `git_diff`。前端 app 层 `use-git.ts` 编排状态（打开/保存后自动刷新），`GitPanel.tsx` 呈现状态 + 动作按钮；`packages/editor/src/diff/` 提供纯函数 diff 解析（`parse-unified-diff.ts`）与 CodeMirror gutter 扩展（`diff-gutter.ts`），`Editor.tsx` 用 Compartment 就地重配。**与 spec 的一处偏差**：`parseUnifiedDiff` 需要 `totalLines` 参数做「删除钳到末行」，该值只有编辑器知道（`view.state.doc.lines`），因此解析调用放在 `Editor.tsx` 而非 useGit——useGit 只传原始 diff 文本。

**Tech Stack:** Rust (tauri 2 command + std::process), TypeScript strict + explicit `.ts` imports, CodeMirror 6 (`StateField`/`StateEffect`/`GutterMarker`/`gutter`/`lineNumberMarkers`), React 19, vitest + jsdom, lucide-react。

**前置**：测试需要机器上装有 git 二进制（本机已具备；Rust 测试用 temp 目录建真实仓库）。

---

## 文件结构

| 文件 | 职责 |
|---|---|
| `src-tauri/src/commands/git.rs` (新建) | 6 个 git 命令 + `GitStatus` 序列化结构 + `#[cfg(test)]` 集成测试 |
| `src-tauri/src/commands/mod.rs` (修改) | `pub mod git;` |
| `src-tauri/src/lib.rs` (修改) | `invoke_handler` 注册 6 命令 |
| `packages/editor/src/diff/parse-unified-diff.ts` (新建) | 纯函数解析 `--unified=0` diff → `DiffRange[]` |
| `packages/editor/src/diff/parse-unified-diff.test.ts` (新建) | 解析单测 |
| `packages/editor/src/diff/diff-gutter.ts` (新建) | StateField + `gutter()` 扩展，渲染蓝/绿/红标记 |
| `packages/editor/src/index.ts` (修改) | 导出 `parseUnifiedDiff` / `DiffRange` / `DiffLineType` / `diffGutterExtension` |
| `packages/app/src/components/Editor.tsx` (修改) | `diffText` / `onPathChange` / `onFileSaved` props + diff Compartment |
| `packages/app/src/lib/use-git.ts` (新建) | 状态检测 + 动作编排 hook |
| `packages/app/src/lib/use-git.test.ts` (新建) | hook 单测 |
| `packages/app/src/components/GitPanel.tsx` (新建) | 侧边栏 Git 面板（纯展示组件） |
| `packages/app/src/components/GitPanel.test.tsx` (新建) | 面板单测 |
| `packages/app/src/components/SidebarRail.tsx` (修改) | `SidebarPanel` 加 `"git"` + 第三个按钮 |
| `packages/app/src/App.tsx` (修改) | useGit 实例化、GitPanel 渲染、保存信号接线 |
| `packages/app/src/styles/editor.css` (修改) | `--diff-*` 颜色变量 + gutter 标记样式 |

**约定**：Tauri v2 命令参数 JS 侧 camelCase（`filePath`）自动映射 Rust 侧 snake_case（`file_path`）。TS 导入一律显式 `.ts`/`.tsx` 扩展名。

---

### Task 1: Rust 检测命令（check_git / git_status）

**Files:**
- Create: `src-tauri/src/commands/git.rs`
- Modify: `src-tauri/src/commands/mod.rs`
- Modify: `src-tauri/src/lib.rs`

- [ ] **Step 1: 注册模块并写测试（函数先以 `todo!()` 占位，保证可编译）**

`src-tauri/src/commands/mod.rs` 现有内容为 `pub mod file; pub mod export; pub mod preview;`，在其后加一行 `pub mod git;`。

创建 `src-tauri/src/commands/git.rs`：

```rust
use std::path::Path;
use std::process::{Command, Stdio};

#[derive(serde::Serialize, Clone)]
pub struct GitStatus {
    pub git_available: bool,
    pub repo: Option<String>,
    pub has_commits: bool,
    pub tracked: bool,
    pub staged: bool,
    pub modified: bool,
    pub ignored: bool,
}

#[tauri::command]
pub fn check_git() -> bool {
    todo!()
}

#[tauri::command]
pub fn git_status(file_path: String) -> Result<GitStatus, String> {
    todo!()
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
}
```

- [ ] **Step 2: 运行测试确认失败（`todo!()` 恐慌 / 函数缺失）**

Run: `cd src-tauri && cargo test`
Expected: `git_status`/`check_git` 相关测试 FAIL（panic: not implemented）；`git_add`/`git_commit` 测试因函数未定义而编译失败（下一任务实现）。

- [ ] **Step 3: 实现 git.rs 检测命令**

在 `src-tauri/src/commands/git.rs` 中把 `todo!()` 替换为：

```rust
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
    Command::new("git")
        .arg("--version")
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
```

> 语义说明：`git diff --cached --quiet -- <file>` 退出码 1 = 该文件有已暂存差异；`git diff --quiet -- <file>` 退出码 1 = 工作区相对暂存区有修改；`git check-ignore -q -- <file>` 退出 0 = 被忽略（已跟踪文件永远不被视为 ignored）。

- [ ] **Step 4: 运行测试确认通过**

Run: `cd src-tauri && cargo test`
Expected: `check_git_finds_binary` / `status_reports_no_repo_for_plain_dir` / `status_reports_untracked_then_staged_then_clean` / `status_detects_ignored_file` 全部 PASS（`git_add`/`git_commit` 相关测试仍编译失败，属预期，Task 2 实现）。

- [ ] **Step 5: 注册命令到 lib.rs**

`src-tauri/src/lib.rs` 的 `invoke_handler` 中，在 `commands::file::write_file,` 之前加入：

```rust
            commands::git::check_git,
            commands::git::git_status,
```

- [ ] **Step 6: Commit**

```bash
git add src-tauri/src/commands/git.rs src-tauri/src/commands/mod.rs src-tauri/src/lib.rs
git commit -m "feat(git): rust git status & availability commands with tests"
```

---

### Task 2: Rust 写命令（git_init / git_add / git_commit）

**Files:**
- Modify: `src-tauri/src/commands/git.rs`

- [ ] **Step 1: 在 git.rs 测试模块追加测试**

在 `mod tests` 内（`status_detects_ignored_file` 测试之后）追加：

```rust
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
```

- [ ] **Step 2: 运行测试确认失败**

Run: `cd src-tauri && cargo test`
Expected: 编译失败（`git_init` / `git_add` / `git_commit` 未定义）。

- [ ] **Step 3: 实现三个写命令**

在 `git_status` 函数之后追加：

```rust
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
```

- [ ] **Step 4: 运行测试确认通过**

Run: `cd src-tauri && cargo test`
Expected: 全部 PASS（含 `init_creates_repo_in_file_dir` / `commit_is_single_file_only`）。

- [ ] **Step 5: 注册命令到 lib.rs**

`src-tauri/src/lib.rs` 的 `invoke_handler` 中，在 `commands::git::git_status,` 之后追加：

```rust
            commands::git::git_init,
            commands::git::git_add,
            commands::git::git_commit,
```

- [ ] **Step 6: Commit**

```bash
git add src-tauri/src/commands/git.rs src-tauri/src/lib.rs
git commit -m "feat(git): rust git init/add/commit commands with single-file commit test"
```

---

### Task 3: Rust git_diff 命令

**Files:**
- Modify: `src-tauri/src/commands/git.rs`

- [ ] **Step 1: 在 git.rs 测试模块追加测试**

在 `mod tests` 内追加：

```rust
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
```

- [ ] **Step 2: 运行测试确认失败**

Run: `cd src-tauri && cargo test`
Expected: 编译失败（`git_diff` 未定义）。

- [ ] **Step 3: 实现 git_diff**

在 `git_commit` 函数之后追加：

```rust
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
```

- [ ] **Step 4: 运行测试确认通过**

Run: `cd src-tauri && cargo test`
Expected: 全部 PASS。

- [ ] **Step 5: 注册命令到 lib.rs**

`src-tauri/src/lib.rs` 的 `invoke_handler` 中，在 `commands::git::git_commit,` 之后追加：

```rust
            commands::git::git_diff,
```

- [ ] **Step 6: Commit**

```bash
git add src-tauri/src/commands/git.rs src-tauri/src/lib.rs
git commit -m "feat(git): rust git_diff command returning unified=0 diff text"
```

---

### Task 4: Rust 全量验证

**Files:** 无（只跑命令）

- [ ] **Step 1: cargo test 全绿**

Run: `cd src-tauri && cargo test`
Expected: 全部测试 PASS（6 个 git 测试 + 既有 preview.rs 测试）。

- [ ] **Step 2: cargo check**

Run: `cd src-tauri && cargo check`
Expected: 无错误、无警告（`cargo check` 与 TS typecheck 相互独立，都要过）。

---

### Task 5: 编辑包 diff 解析纯函数（TDD）

**Files:**
- Create: `packages/editor/src/diff/parse-unified-diff.ts`
- Create: `packages/editor/src/diff/parse-unified-diff.test.ts`

- [ ] **Step 1: 写失败测试**

创建 `packages/editor/src/diff/parse-unified-diff.test.ts`：

```ts
import { describe, expect, it } from "vitest";
import { parseUnifiedDiff } from "./parse-unified-diff.ts";

describe("parseUnifiedDiff", () => {
  it("maps paired -/+ lines to modified", () => {
    const diff = [
      "diff --git a/test.md b/test.md",
      "index 5af6c96..9f65f15 100644",
      "--- a/test.md",
      "+++ b/test.md",
      "@@ -1,2 +1,2 @@",
      "-old line 1",
      "-old line 2",
      "+new line 1",
      "+new line 2",
    ].join("\n");
    expect(parseUnifiedDiff(diff, 10)).toEqual([
      { line: 1, type: "modified" },
      { line: 2, type: "modified" },
    ]);
  });

  it("maps pure additions to added", () => {
    const diff = [
      "@@ -0,0 +3,2 @@",
      "+added line 1",
      "+added line 2",
    ].join("\n");
    expect(parseUnifiedDiff(diff, 10)).toEqual([
      { line: 3, type: "added" },
      { line: 4, type: "added" },
    ]);
  });

  it("maps pure deletions to a single deleted marker at the deletion position", () => {
    // 真实 git 锚点：`+4,0` = 删除块之前的行数（删第 5 行），真实位置 = 4 + 1
    const diff = [
      "@@ -5,3 +4,0 @@",
      "-deleted 1",
      "-deleted 2",
      "-deleted 3",
    ].join("\n");
    expect(parseUnifiedDiff(diff, 10)).toEqual([{ line: 5, type: "deleted" }]);
  });

  it("clamps an end-of-file deletion to the last line", () => {
    const diff = [
      "@@ -11,2 +9,0 @@",
      "-deleted 1",
      "-deleted 2",
    ].join("\n");
    expect(parseUnifiedDiff(diff, 9)).toEqual([{ line: 9, type: "deleted" }]);
    expect(parseUnifiedDiff(diff, 8)).toEqual([{ line: 8, type: "deleted" }]);
  });

  it("handles an unbalanced hunk (fewer additions than deletions)", () => {
    const diff = [
      "@@ -1,3 +1,1 @@",
      "-old a",
      "-old b",
      "-old c",
      "+new a",
    ].join("\n");
    expect(parseUnifiedDiff(diff, 10)).toEqual([
      { line: 1, type: "modified" },
      { line: 2, type: "deleted" },
    ]);
  });

  it("parses multiple hunks in order", () => {
    const diff = [
      "@@ -1,1 +1,1 @@",
      "-a",
      "+A",
      "@@ -10,2 +9,0 @@",
      "-x",
      "-y",
    ].join("\n");
    expect(parseUnifiedDiff(diff, 20)).toEqual([
      { line: 1, type: "modified" },
      { line: 10, type: "deleted" },
    ]);
  });

  it("ignores '\\ No newline at end of file' markers", () => {
    const diff = [
      "@@ -1,1 +1,2 @@",
      "-a",
      "+b",
      "+c",
      "\\ No newline at end of file",
    ].join("\n");
    expect(parseUnifiedDiff(diff, 10)).toEqual([
      { line: 1, type: "modified" },
      { line: 2, type: "added" },
    ]);
  });

  it("returns [] for empty or non-diff input", () => {
    expect(parseUnifiedDiff("", 10)).toEqual([]);
    expect(parseUnifiedDiff("not a diff at all", 10)).toEqual([]);
  });
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `cd packages/editor && pnpm vitest run --environment jsdom src/diff/parse-unified-diff.test.ts`
Expected: FAIL（模块不存在）。

- [ ] **Step 3: 实现 parseUnifiedDiff**

创建 `packages/editor/src/diff/parse-unified-diff.ts`：

```ts
export type DiffLineType = "added" | "modified" | "deleted";

/** 当前文件中的行号（1-based）+ 标记类型。 */
export interface DiffRange {
  line: number;
  type: DiffLineType;
}

const HUNK_RE = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;

/**
 * 解析 `git diff --no-color --unified=0` 输出为行级标记。
 *
 * `--unified=0` 保证 hunk 内只有 `-`/`+` 行、无上下文行。逐 hunk 逐行扫描，
 * 维护 newPos（当前文件行号，hunk 起始为 `@@` 头的 `+c`）：
 * - `-` 行累积 pendingDeletions；其后的 `+` 行先消费 pending（→ 修改），
 *   剩余 `+` 行 → 新增；
 * - hunk 结束时残留的 `-` 行 → 删除标记。位置规则（经真实 git 输出验证）：
 *   纯删除 hunk 的 `+c` 锚点是**删除块之前的行数**（如删第 5 行 → `@@ -5 +4,0 @@`），
 *   真实位置 = 锚点 + 1；有新增行的 hunk 里残留删除的位置 = 当前 newPos。
 *   超出文件末尾钳到末行。
 * - 空行跳过（git diff 输出总以 `\n` 结尾，split 会产生末尾空串，不能当
 *   上下文行推进 newPos）。
 */
export function parseUnifiedDiff(text: string, totalLines: number): DiffRange[] {
  const ranges: DiffRange[] = [];
  let inHunk = false;
  let newPos = 1;
  let pendingDeletions = 0;
  let hunkHadAdditions = false;

  const flushDeletions = () => {
    if (pendingDeletions > 0) {
      const position = hunkHadAdditions ? newPos : newPos + 1;
      const line = Math.min(Math.max(position, 1), Math.max(totalLines, 1));
      ranges.push({ line, type: "deleted" });
      pendingDeletions = 0;
    }
  };

  for (const rawLine of text.split("\n")) {
    if (rawLine === "") continue; // 跳过末尾空行（git diff 输出总以 \n 结尾）
    const header = HUNK_RE.exec(rawLine);
    if (header) {
      flushDeletions();
      inHunk = true;
      newPos = Number(header[3]);
      hunkHadAdditions = false;
      continue;
    }
    if (!inHunk) continue; // diff 头部行（diff --git / index / --- / +++）
    if (rawLine.startsWith("+")) {
      hunkHadAdditions = true;
      if (pendingDeletions > 0) {
        ranges.push({ line: newPos, type: "modified" });
        pendingDeletions--;
      } else {
        ranges.push({ line: newPos, type: "added" });
      }
      newPos++;
    } else if (rawLine.startsWith("-")) {
      pendingDeletions++;
    } else if (rawLine.startsWith("\\")) {
      // "\ No newline at end of file" — 忽略
    } else {
      // 上下文行（--unified=0 下不应出现）：推进位置
      newPos++;
    }
  }
  flushDeletions();
  return ranges;
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `cd packages/editor && pnpm vitest run --environment jsdom src/diff/parse-unified-diff.test.ts`
Expected: 8 个测试全部 PASS。

- [ ] **Step 5: Commit**

```bash
git add packages/editor/src/diff/parse-unified-diff.ts packages/editor/src/diff/parse-unified-diff.test.ts
git commit -m "feat(editor): parse unified=0 git diff into line-level ranges"
```

---

### Task 6: 编辑包 diff gutter 扩展 + 导出

**Files:**
- Create: `packages/editor/src/diff/diff-gutter.ts`
- Modify: `packages/editor/src/index.ts`

- [ ] **Step 1: 实现 diff-gutter.ts**

创建 `packages/editor/src/diff/diff-gutter.ts`（无 React/Tauri 依赖，符合层规则）：

```ts
import {
  RangeSet,
  StateEffect,
  StateField,
  type Extension,
  type Range,
  type Text,
} from "@codemirror/state";
import { GutterMarker, gutter, type ViewUpdate } from "@codemirror/view";
import type { DiffLineType, DiffRange } from "./parse-unified-diff.ts";

/** 更新 diff 标记集合的 effect（随 Compartment reconfigure 应用）。 */
export const setDiffRanges = StateEffect.define<readonly DiffRange[]>();

class DiffGutterMarker extends GutterMarker {
  constructor(readonly type: DiffLineType) {
    super();
  }

  eq(other: DiffGutterMarker): boolean {
    return other.type === this.type;
  }

  toDOM() {
    const span = document.createElement("span");
    span.className = `pd-diff-${this.type}`;
    return span;
  }
}

function buildMarkers(
  doc: Text,
  ranges: readonly DiffRange[],
): RangeSet<GutterMarker> {
  const markers: Range<GutterMarker>[] = [];
  for (const r of ranges) {
    if (r.line < 1 || r.line > doc.lines) continue;
    const from = doc.line(r.line).from;
    markers.push(new DiffGutterMarker(r.type).range(from, from));
  }
  return RangeSet.of(markers, true);
}

const diffMarkersField = StateField.define<RangeSet<GutterMarker>>({
  create: () => RangeSet.empty,
  update(markers, tr) {
    let next = markers.map(tr.changes);
    for (const effect of tr.effects) {
      if (effect.is(setDiffRanges)) {
        next = buildMarkers(tr.state.doc, effect.value);
      }
    }
    return next;
  },
});

/**
 * 行号区域 diff 提示扩展：新增一条窄 gutter（.cm-pandown-diff-gutter），
 * 已跟踪文件的改动行显示彩色标记（修改蓝 / 新增绿 / 删除位置红线）。
 * 通过 Compartment reconfigure 传入新 ranges 即可更新，不重建 EditorView。
 */
export function diffGutterExtension(ranges: readonly DiffRange[]): Extension {
  return [
    diffMarkersField,
    setDiffRanges.of(ranges),
    gutter({
      class: "cm-pandown-diff-gutter",
      markers: (view) => view.state.field(diffMarkersField),
      lineMarkerChange: (update: ViewUpdate) =>
        update.docChanged ||
        update.effects.some((effect) => effect.is(setDiffRanges)),
      initialSpacer: () => new DiffGutterMarker("added"),
    }),
  ];
}
```

- [ ] **Step 2: 更新 index.ts 导出**

在 `packages/editor/src/index.ts` 的「Main editor factory」一节之前追加：

```ts
// Diff gutter（git 行级 diff 提示）
export {
  parseUnifiedDiff,
  type DiffLineType,
  type DiffRange,
} from "./diff/parse-unified-diff.ts";
export { diffGutterExtension, setDiffRanges } from "./diff/diff-gutter.ts";
```

- [ ] **Step 3: typecheck**

Run: `cd packages/editor && pnpm typecheck`
Expected: 无错误。

- [ ] **Step 4: Commit**

```bash
git add packages/editor/src/diff/diff-gutter.ts packages/editor/src/index.ts
git commit -m "feat(editor): line-number diff gutter extension with state field"
```

---

### Task 7: Editor.tsx 接线（diffText / onPathChange / onFileSaved + diff Compartment）

**Files:**
- Modify: `packages/app/src/components/Editor.tsx`

- [ ] **Step 1: 加 props 与 refs**

`EditorProps` 接口（`packages/app/src/components/Editor.tsx:35-69` 区域）追加三个可选 prop：

```ts
  /** git diff 原始文本（--unified=0，来自 git_diff 命令）；null 表示不显示 diff 标记。 */
  diffText?: string | null;
  /** 报告当前文件的完整路径（打开/新建/另存为后变化），供 git 面板使用。 */
  onPathChange?: (path: string | null) => void;
  /** 保存/自动保存成功后通知（git 状态需要随之刷新）。 */
  onFileSaved?: () => void;
```

组件解构（第 85 行）追加默认值 `diffText = null`，并把三个新 prop 加入解构列表。

在 `onDirtyChangeRef` 赋值（第 117-118 行）之后追加 ref 同步（沿用同一「ref 镜像回调」模式）：

```ts
  const onPathChangeRef = useRef(onPathChange);
  onPathChangeRef.current = onPathChange;
  const onFileSavedRef = useRef(onFileSaved);
  onFileSavedRef.current = onFileSaved;
```

- [ ] **Step 2: 加 diff Compartment 并在扩展数组注册**

在 `focusModeCompartmentRef` 声明（第 94 行）之后追加：

```ts
  const diffCompartmentRef = useRef(new Compartment());
```

在扩展数组（第 366 行 `focusModeCompartmentRef.current.of(pandownFocusMode(focusMode)),` 之后）追加：

```ts
          diffCompartmentRef.current.of([]),
```

- [ ] **Step 3: 加 diff 重配 effect**

在 `focusMode` 重配 effect（第 413-420 行）之后追加：

```ts
  // git diff 标记：diffText 为 null/空 → 移除扩展；否则解析并重配 gutter。
  // 解析在这里做是因为「删除钳到末行」需要 doc.lines（编辑器才知道）。
  useEffect(() => {
    if (!view) return;
    if (!diffText) {
      view.dispatch({
        effects: diffCompartmentRef.current.reconfigure([]),
      });
      return;
    }
    const ranges = parseUnifiedDiff(diffText, view.state.doc.lines);
    view.dispatch({
      effects: diffCompartmentRef.current.reconfigure(
        diffGutterExtension(ranges),
      ),
    });
  }, [view, diffText]);
```

在文件顶部 `@pandown/editor` 的 import（第 4-11 行）中加入 `diffGutterExtension, parseUnifiedDiff`。

- [ ] **Step 4: 路径上报（onPathChange）**

- `applyLoadedDocument`（第 238 行 `notifyFilePath(path);` 之后）追加：`onPathChangeRef.current?.(path);`
- `handleSave` 另存为分支（第 307 行 `notifyFilePath(path);` 之后）追加：`onPathChangeRef.current?.(path);`
- `handleNew` 重置分支（第 289 行 `notifyFilePath(null);` 之后）追加：`onPathChangeRef.current?.(null);`
- 启动恢复 effect（第 422-425 行）改为：

```ts
  // Notify the parent of a startup-restored file path.
  useEffect(() => {
    if (initialFilePath) {
      notifyFilePath(initialFilePath);
      onPathChangeRef.current?.(initialFilePath);
    }
  }, [initialFilePath, notifyFilePath]);
```

- [ ] **Step 5: 保存信号（onFileSaved）**

- `handleSave` 成功路径（第 312 行 `showSavedHint(...)` 之后）追加：`onFileSavedRef.current?.();`
- 自动保存 `.then`（第 439 行 `showSavedHint(...)` 之后）追加：`onFileSavedRef.current?.();`

- [ ] **Step 6: typecheck + 既有测试**

Run: `cd packages/app && pnpm typecheck && pnpm vitest run --environment jsdom src/components/Editor.test.tsx`
Expected: typecheck 无错误；Editor.test.tsx 全部 PASS（新 props 均为可选，不破坏既有断言）。

- [ ] **Step 7: Commit**

```bash
git add packages/app/src/components/Editor.tsx
git commit -m "feat(app): wire diffText/onPathChange/onFileSaved into Editor"
```

---

### Task 8: useGit hook（TDD）

**Files:**
- Create: `packages/app/src/lib/use-git.ts`
- Create: `packages/app/src/lib/use-git.test.ts`

- [ ] **Step 1: 写失败测试**

创建 `packages/app/src/lib/use-git.test.ts`：

```ts
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useGit, type GitStatus } from "./use-git.ts";

const mockInvoke = vi.fn();

vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => mockInvoke(...args),
}));

const repoStatus: GitStatus = {
  gitAvailable: true,
  repo: "C:\\repo",
  hasCommits: true,
  tracked: true,
  staged: false,
  modified: true,
  ignored: false,
};

describe("useGit", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("no path → null status and no git calls", async () => {
    const { result } = renderHook(() => useGit(null, 0));
    await waitFor(() => expect(mockInvoke).not.toHaveBeenCalled());
    expect(result.current.status).toBeNull();
    expect(result.current.diffText).toBeNull();
  });

  it("with path → fetches status and diff", async () => {
    mockInvoke.mockImplementation((cmd: string) => {
      if (cmd === "git_status") return Promise.resolve(repoStatus);
      if (cmd === "git_diff") return Promise.resolve("@@ -1,1 +1,1 @@\n");
      return Promise.resolve(undefined);
    });
    const { result } = renderHook(() => useGit("C:\\docs\\a.md", 0));
    await waitFor(() => expect(result.current.status).toEqual(repoStatus));
    expect(result.current.diffText).toBe("@@ -1,1 +1,1 @@\n");
    expect(mockInvoke).toHaveBeenCalledWith("git_status", {
      filePath: "C:\\docs\\a.md",
    });
  });

  it("shows error when git_status rejects", async () => {
    mockInvoke.mockRejectedValue("File not found: C:\\docs\\a.md");
    const { result } = renderHook(() => useGit("C:\\docs\\a.md", 0));
    await waitFor(() =>
      expect(result.current.error).toBe("File not found: C:\\docs\\a.md"),
    );
    expect(result.current.status).toBeNull();
  });

  it("re-fetches when refreshSignal changes", async () => {
    mockInvoke.mockResolvedValue(repoStatus);
    const { result, rerender } = renderHook(
      ({ path, signal }: { path: string | null; signal: number }) =>
        useGit(path, signal),
      { initialProps: { path: "C:\\a.md", signal: 0 } },
    );
    await waitFor(() => expect(result.current.status).toEqual(repoStatus));
    const callsBefore = mockInvoke.mock.calls.length;
    rerender({ path: "C:\\a.md", signal: 1 });
    await waitFor(() =>
      expect(mockInvoke.mock.calls.length).toBeGreaterThan(callsBefore),
    );
  });
});
```

> 注：`vi.mock` 工厂引用顶层 `mockInvoke` 是仓库既有模式（同 `Editor.test.tsx`），vitest 会处理提升顺序。

- [ ] **Step 2: 运行测试确认失败**

Run: `cd packages/app && pnpm vitest run --environment jsdom src/lib/use-git.test.ts`
Expected: FAIL（模块不存在）。

- [ ] **Step 3: 实现 use-git.ts**

创建 `packages/app/src/lib/use-git.ts`：

```ts
import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

export interface GitStatus {
  gitAvailable: boolean;
  repo: string | null;
  hasCommits: boolean;
  tracked: boolean;
  staged: boolean;
  modified: boolean;
  ignored: boolean;
}

/**
 * Git 配套功能状态编排：检测（打开/保存后自动刷新）+ 单文件 git 动作。
 * 只针对 filePath 这一个文件操作；无路径（未保存新文档）时状态为 null。
 */
export function useGit(filePath: string | null, refreshSignal: number) {
  const [status, setStatus] = useState<GitStatus | null>(null);
  const [diffText, setDiffText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);
  const successTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showSuccess = useCallback((message: string) => {
    setSuccess(message);
    if (successTimerRef.current) clearTimeout(successTimerRef.current);
    successTimerRef.current = setTimeout(() => setSuccess(null), 3000);
  }, []);

  const refresh = useCallback(async (path: string | null) => {
    if (!path) {
      setStatus(null);
      setDiffText(null);
      setError(null);
      return;
    }
    try {
      const [nextStatus, nextDiff] = await Promise.all([
        invoke<GitStatus>("git_status", { filePath: path }),
        invoke<string>("git_diff", { filePath: path }),
      ]);
      setStatus(nextStatus);
      setDiffText(nextDiff);
      setError(null);
    } catch (e) {
      setStatus(null);
      setDiffText(null);
      setError(typeof e === "string" ? e : String(e));
    }
  }, []);

  // 文件变化（打开/新建/另存为）与保存后自动刷新
  useEffect(() => {
    void refresh(filePath);
  }, [filePath, refreshSignal, refresh]);

  const runAction = useCallback(
    async (action: () => Promise<unknown>, message: string) => {
      setBusy(true);
      setError(null);
      try {
        await action();
        await refresh(filePath);
        showSuccess(message);
      } catch (e) {
        setError(typeof e === "string" ? e : String(e));
      } finally {
        setBusy(false);
      }
    },
    [filePath, refresh, showSuccess],
  );

  const initRepo = useCallback(
    () => runAction(() => invoke("git_init", { filePath }), "已创建仓库"),
    [runAction, filePath],
  );

  const stageFile = useCallback(
    () => runAction(() => invoke("git_add", { filePath }), "已暂存"),
    [runAction, filePath],
  );

  const commitFile = useCallback(
    (message: string) =>
      runAction(() => invoke("git_commit", { filePath, message }), "已提交"),
    [runAction, filePath],
  );

  /** 手动刷新（面板刷新按钮）。 */
  const refreshNow = useCallback(() => void refresh(filePath), [refresh, filePath]);

  return {
    status,
    diffText,
    error,
    busy,
    success,
    refreshNow,
    initRepo,
    stageFile,
    commitFile,
  };
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `cd packages/app && pnpm vitest run --environment jsdom src/lib/use-git.test.ts`
Expected: 4 个测试全部 PASS。

- [ ] **Step 5: Commit**

```bash
git add packages/app/src/lib/use-git.ts packages/app/src/lib/use-git.test.ts
git commit -m "feat(app): git status/diff orchestration hook with auto refresh"
```

---

### Task 9: GitPanel 组件（TDD）

**Files:**
- Create: `packages/app/src/components/GitPanel.tsx`
- Create: `packages/app/src/components/GitPanel.test.tsx`

- [ ] **Step 1: 写失败测试**

创建 `packages/app/src/components/GitPanel.test.tsx`：

```tsx
import { cleanup, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GitPanel } from "./GitPanel.tsx";
import type { GitStatus } from "../lib/use-git.ts";

const baseStatus: GitStatus = {
  gitAvailable: true,
  repo: "C:\\repo",
  hasCommits: true,
  tracked: false,
  staged: false,
  modified: false,
  ignored: false,
};

function renderPanel(props: Partial<Parameters<typeof GitPanel>[0]> = {}) {
  const onInitRepo = vi.fn();
  const onStage = vi.fn();
  const onCommit = vi.fn();
  const onRefresh = vi.fn();
  render(
    <GitPanel
      filePath="C:\\docs\\note.md"
      status={baseStatus}
      busy={false}
      error={null}
      success={null}
      onInitRepo={onInitRepo}
      onStage={onStage}
      onCommit={onCommit}
      onRefresh={onRefresh}
      {...props}
    />,
  );
  return { onInitRepo, onStage, onCommit, onRefresh };
}

describe("GitPanel", () => {
  afterEach(cleanup);

  it("prompts to save when there is no file path", () => {
    renderPanel({ filePath: null });
    expect(screen.getByText("请先保存文件")).toBeInTheDocument();
  });

  it("shows a hint when git is unavailable", () => {
    renderPanel({
      status: { ...baseStatus, gitAvailable: false, repo: null },
    });
    expect(screen.getByText("未检测到 git 命令")).toBeInTheDocument();
  });

  it("offers repo creation when no repo is found", () => {
    const { onInitRepo } = renderPanel({ status: { ...baseStatus, repo: null } });
    const button = screen.getByRole("button", { name: "在此目录创建仓库" });
    button.click();
    expect(onInitRepo).toHaveBeenCalled();
  });

  it("shows an ignore hint with no actions for ignored files", () => {
    renderPanel({ status: { ...baseStatus, ignored: true } });
    expect(screen.getByText(/忽略/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "跟踪文件" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "提交" })).not.toBeInTheDocument();
  });

  it("shows track + commit for untracked files and prefills 'Add <name>'", () => {
    const { onStage, onCommit } = renderPanel();
    screen.getByRole("button", { name: "跟踪文件" }).click();
    expect(onStage).toHaveBeenCalled();

    screen.getByRole("button", { name: "提交" }).click();
    const input = screen.getByLabelText("提交信息") as HTMLInputElement;
    expect(input.value).toBe("Add note.md");
    screen.getByRole("button", { name: "确认提交" }).click();
    expect(onCommit).toHaveBeenCalledWith("Add note.md");
  });

  it("shows nothing to commit for tracked clean files", () => {
    renderPanel({
      status: { ...baseStatus, tracked: true },
    });
    expect(screen.getByText("无待提交更改")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "暂存" })).not.toBeInTheDocument();
  });

  it("shows stage + commit for tracked modified files and prefills 'Update <name>'", () => {
    const { onStage, onCommit } = renderPanel({
      status: { ...baseStatus, tracked: true, modified: true },
    });
    screen.getByRole("button", { name: "暂存" }).click();
    expect(onStage).toHaveBeenCalled();

    screen.getByRole("button", { name: "提交" }).click();
    const input = screen.getByLabelText("提交信息") as HTMLInputElement;
    expect(input.value).toBe("Update note.md");
    screen.getByRole("button", { name: "确认提交" }).click();
    expect(onCommit).toHaveBeenCalledWith("Update note.md");
  });

  it("displays error and success messages", () => {
    renderPanel({ error: "commit failed", success: "已暂存" });
    expect(screen.getByText("commit failed")).toBeInTheDocument();
    expect(screen.getByText("已暂存")).toBeInTheDocument();
  });

  it("cancel in the commit form does not commit", () => {
    const { onCommit } = renderPanel({ status: { ...baseStatus, tracked: true, modified: true } });
    screen.getByRole("button", { name: "提交" }).click();
    screen.getByRole("button", { name: "取消" }).click();
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("disables action buttons while busy", () => {
    renderPanel({ status: { ...baseStatus, repo: null }, busy: true });
    expect(
      (screen.getByRole("button", { name: "在此目录创建仓库" }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `cd packages/app && pnpm vitest run --environment jsdom src/components/GitPanel.test.tsx`
Expected: FAIL（模块不存在）。

- [ ] **Step 3: 实现 GitPanel**

创建 `packages/app/src/components/GitPanel.tsx`：

```tsx
import { useState } from "react";
import { GitBranch, RefreshCw } from "lucide-react";
import type { GitStatus } from "../lib/use-git.ts";

interface GitPanelProps {
  filePath: string | null;
  status: GitStatus | null;
  busy: boolean;
  error: string | null;
  success: string | null;
  onInitRepo: () => void;
  onStage: () => void;
  onCommit: (message: string) => void;
  onRefresh: () => void;
}

function basename(path: string): string {
  return path.split(/[/\\]/).pop() || path;
}

/**
 * 侧边栏 Git 面板：显示单文件 git 状态，按状态提供动作按钮
 * （创建仓库 / 跟踪 / 暂存 / 提交），提交信息预填可修改。
 */
export function GitPanel({
  filePath,
  status,
  busy,
  error,
  success,
  onInitRepo,
  onStage,
  onCommit,
  onRefresh,
}: GitPanelProps) {
  const [composing, setComposing] = useState(false);
  const [message, setMessage] = useState("");

  const name = filePath ? basename(filePath) : "";
  const openCommit = () => {
    const prefix = status?.tracked ? "Update" : "Add";
    setMessage(`${prefix} ${name}`);
    setComposing(true);
  };

  const confirmCommit = () => {
    onCommit(message.trim());
    setComposing(false);
  };

  const changeText =
    status && status.staged && status.modified
      ? "已暂存，有未暂存修改"
      : status && status.staged
        ? "已暂存"
        : "有未暂存修改";

  return (
    <aside className="pandown-git-panel" role="complementary" aria-label="Git">
      <header className="pandown-git-header">
        <span className="pandown-git-title">
          <GitBranch size={14} />
          Git
        </span>
        <button
          type="button"
          className="pandown-git-refresh"
          title="刷新"
          aria-label="刷新"
          disabled={busy}
          onClick={onRefresh}
        >
          <RefreshCw size={14} />
        </button>
      </header>

      {success && <div className="pandown-git-success">{success}</div>}
      {error && <div className="pandown-git-error">{error}</div>}

      <div className="pandown-git-body">
        {!filePath ? (
          <p className="pandown-git-hint">请先保存文件</p>
        ) : !status ? (
          busy ? (
            <p className="pandown-git-hint">检测中…</p>
          ) : null
        ) : !status.gitAvailable ? (
          <p className="pandown-git-hint">未检测到 git 命令</p>
        ) : !status.repo ? (
          <>
            <p className="pandown-git-hint">上级目录无 git 仓库</p>
            <button
              type="button"
              className="pandown-git-action"
              disabled={busy}
              onClick={onInitRepo}
            >
              在此目录创建仓库
            </button>
          </>
        ) : (
          <>
            <p className="pandown-git-repo" title={status.repo}>
              仓库：{basename(status.repo)}
            </p>
            {status.ignored ? (
              <p className="pandown-git-hint">
                文件被 .gitignore 忽略，需先修改 .gitignore
              </p>
            ) : !status.tracked ? (
              <>
                <p className="pandown-git-hint">未跟踪</p>
                <button
                  type="button"
                  className="pandown-git-action"
                  disabled={busy}
                  onClick={onStage}
                >
                  跟踪文件
                </button>
                <button
                  type="button"
                  className="pandown-git-action"
                  disabled={busy}
                  onClick={openCommit}
                >
                  提交
                </button>
              </>
            ) : !status.staged && !status.modified ? (
              <p className="pandown-git-hint">无待提交更改</p>
            ) : (
              <>
                <p className="pandown-git-hint">{changeText}</p>
                <button
                  type="button"
                  className="pandown-git-action"
                  disabled={busy}
                  onClick={onStage}
                >
                  暂存
                </button>
                <button
                  type="button"
                  className="pandown-git-action"
                  disabled={busy}
                  onClick={openCommit}
                >
                  提交
                </button>
              </>
            )}
            {composing && (
              <div className="pandown-git-commit-form">
                <input
                  className="pandown-git-commit-input"
                  value={message}
                  onChange={(event) => setMessage(event.target.value)}
                  placeholder="提交信息"
                  aria-label="提交信息"
                />
                <div className="pandown-git-commit-actions">
                  <button
                    type="button"
                    className="pandown-git-action"
                    disabled={busy || !message.trim()}
                    onClick={confirmCommit}
                  >
                    确认提交
                  </button>
                  <button
                    type="button"
                    className="pandown-git-action"
                    disabled={busy}
                    onClick={() => setComposing(false)}
                  >
                    取消
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </aside>
  );
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `cd packages/app && pnpm vitest run --environment jsdom src/components/GitPanel.test.tsx`
Expected: 10 个测试全部 PASS。

- [ ] **Step 5: typecheck**

Run: `cd packages/app && pnpm typecheck`
Expected: 无错误。

- [ ] **Step 6: Commit**

```bash
git add packages/app/src/components/GitPanel.tsx packages/app/src/components/GitPanel.test.tsx
git commit -m "feat(app): git panel sidebar component with status-driven actions"
```

---

### Task 10: SidebarRail + App.tsx 接线

**Files:**
- Modify: `packages/app/src/components/SidebarRail.tsx`
- Modify: `packages/app/src/App.tsx`

- [ ] **Step 1: SidebarRail 加 git 标签**

`packages/app/src/components/SidebarRail.tsx`：

- 第 1 行 import 改为：`import { BookOpen, GitBranch, List } from "lucide-react";`
- 第 3 行类型改为：`export type SidebarPanel = "outline" | "citation" | "git";`
- 在引文按钮（第 34 行 `</button>`）之后追加：

```tsx
      <button
        type="button"
        className={`pandown-rail-button ${active === "git" ? "active" : ""}`}
        title="Git"
        aria-label="Git"
        aria-pressed={active === "git"}
        onClick={() => onSelect("git")}
      >
        <GitBranch size={18} />
      </button>
```

- [ ] **Step 2: App.tsx 接线**

`packages/app/src/App.tsx` 改动：

1. **import**（第 18 行 `CitationPanel` import 之后）：

```tsx
import { GitPanel } from "./components/GitPanel.tsx";
import { useGit } from "./lib/use-git.ts";
```

2. **state**（`dirtyRef` 声明之后）：

```tsx
  const [gitPath, setGitPath] = useState<string | null>(null);
  const [gitSaveTick, setGitSaveTick] = useState(0);
```

3. **hook 实例化**（`citationRenderer` useMemo 之后）：

```tsx
  const git = useGit(gitPath, gitSaveTick);
```

4. **保存前置 + 动作包装**（**放在 `useGit` 实例化之后**——原计划的「handleToggleFocusMode 之后」在真实文件中位于 useGit 声明之前，handler 的 useCallback 依赖 `[ensureSaved, git]` 会触发 TS2448/TS2454 暂存死区错误；实施时已修正为 hook 之后，此处同步）：

```tsx
  // git 动作前确保磁盘内容最新（dirty 才保存；无路径时面板已禁用动作）
  const ensureSaved = useCallback(async () => {
    if (!dirtyRef.current) return true;
    return (await editorRef.current?.saveFile()) ?? false;
  }, []);

  const handleGitInitRepo = useCallback(async () => {
    if (!(await ensureSaved())) return;
    await git.initRepo();
  }, [ensureSaved, git]);

  const handleGitStage = useCallback(async () => {
    if (!(await ensureSaved())) return;
    await git.stageFile();
  }, [ensureSaved, git]);

  const handleGitCommit = useCallback(
    async (message: string) => {
      if (!(await ensureSaved())) return;
      await git.commitFile(message);
    },
    [ensureSaved, git],
  );
```

5. **Editor props**（`editorRef={editorRef as any}` 之前）追加：

```tsx
              diffText={git.diffText}
              onPathChange={setGitPath}
              onFileSaved={() => setGitSaveTick((tick) => tick + 1)}
```

6. **侧边栏渲染**（第 461-476 行）改为：

```tsx
        {activeSidebar === "outline" ? (
          <Outline
            headings={headings}
            onJumpTo={(pos) => editorRef.current?.jumpTo(pos)}
          />
        ) : activeSidebar === "git" ? (
          <GitPanel
            filePath={gitPath}
            status={git.status}
            busy={git.busy}
            error={git.error}
            success={git.success}
            onInitRepo={() => void handleGitInitRepo()}
            onStage={() => void handleGitStage()}
            onCommit={(message) => void handleGitCommit(message)}
            onRefresh={git.refreshNow}
          />
        ) : (
          <CitationPanel
            entries={citationEntries}
            databases={citationDatabases}
            activeDatabase={citationDatabases[0]?.path ?? ""}
            documentContent={docText}
            loading={citationLoading}
            onInsert={handleInsertCitation}
            onRefresh={handleRefreshCitations}
          />
        )}
```

> `git` 对象在 `useGit` 每次渲染返回新引用——`handleGitInitRepo` 等的 useCallback 依赖 `git`，App 重渲染会重建这些 handler，无副作用（GitPanel 不缓存）。若 typecheck 报 lint 无问题但性能敏感，可把 `git` 拆开解构后分别依赖（非必须）。

- [ ] **Step 3: typecheck**

Run: `cd packages/app && pnpm typecheck`
Expected: 无错误。

- [ ] **Step 4: 既有测试回归**

Run: `cd packages/app && pnpm test`
Expected: 全部 PASS（App.tsx 无直接测试；Editor/StatusBar/GitPanel/useGit 等测试全绿）。

- [ ] **Step 5: Commit**

```bash
git add packages/app/src/components/SidebarRail.tsx packages/app/src/App.tsx
git commit -m "feat(app): git sidebar tab and App wiring with save-before-action"
```

---

### Task 11: editor.css diff 标记 + GitPanel 面板样式

**Files:**
- Modify: `packages/app/src/styles/editor.css`

> 审查补充：Task 9 的 GitPanel 使用了 `.pandown-git-*` 类，原计划只有 diff gutter 样式——本任务同时补上面板样式（参照 `editor.css` 中 `.pandown-citation-*` 的既有风格），否则 Task 10 接线后面板无样式。

- [ ] **Step 1: 加颜色变量**

在 `:root` 块的 `--selection-highlight: #d4e2f5;`（第 45 行）之后追加：

```css

  /* Git diff 标记色：编辑区行号 gutter（修改蓝 / 新增绿 / 删除位置红线） */
  --diff-added: #2da44e;
  --diff-modified: #1a6fb5;
  --diff-deleted: #cf222e;
```

- [ ] **Step 2: 加 diff gutter 标记样式 + GitPanel 面板样式**

在文件末尾追加：

```css
/* ── Git diff gutter（编辑区行级 diff 提示） ────────── */

.cm-pandown-diff-gutter {
  width: 6px;
}
.cm-pandown-diff-gutter .cm-gutterElement {
  position: relative;
  padding: 0;
}
.pd-diff-added,
.pd-diff-modified {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  width: 3px;
}
.pd-diff-added {
  background: var(--diff-added);
}
.pd-diff-modified {
  background: var(--diff-modified);
}
/* 删除位置：目标行号槽顶部画红线 */
.pd-diff-deleted {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 2px;
  background: var(--diff-deleted);
}

/* ── Git 面板（侧边栏） ──────────────────────────── */

.pandown-git-panel {
  width: var(--sidebar-width);
  min-width: var(--sidebar-width);
  height: 100%;
  display: flex;
  flex-direction: column;
  background: var(--bg-surface);
  border-right: 1px solid var(--border-default);
  overflow-y: auto;
}
.pandown-git-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 12px;
  border-bottom: 1px solid var(--border-subtle);
}
.pandown-git-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 600;
  color: var(--text-heading);
}
.pandown-git-refresh {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: none;
  background: transparent;
  color: var(--text-secondary);
  cursor: pointer;
  padding: 4px;
  border-radius: 4px;
}
.pandown-git-refresh:hover:not(:disabled) {
  background: var(--bg-hover);
}
.pandown-git-refresh:disabled {
  opacity: 0.5;
  cursor: default;
}
.pandown-git-success {
  margin: 8px 12px 0;
  padding: 6px 10px;
  border-radius: 4px;
  background: rgba(45, 164, 78, 0.12);
  color: var(--diff-added);
  font-size: 12px;
}
.pandown-git-error {
  margin: 8px 12px 0;
  padding: 6px 10px;
  border-radius: 4px;
  background: rgba(207, 34, 46, 0.08);
  color: var(--diff-deleted);
  font-size: 12px;
  word-break: break-all;
}
.pandown-git-body {
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-size: 12px;
}
.pandown-git-hint {
  margin: 0;
  color: var(--text-secondary);
}
.pandown-git-repo {
  margin: 0;
  color: var(--text-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pandown-git-action {
  border: 1px solid var(--border-default);
  background: var(--bg-surface);
  color: var(--text-heading);
  border-radius: 4px;
  padding: 5px 10px;
  font-size: 12px;
  cursor: pointer;
  text-align: left;
}
.pandown-git-action:hover:not(:disabled) {
  background: var(--bg-hover);
}
.pandown-git-action:disabled {
  opacity: 0.5;
  cursor: default;
}
.pandown-git-commit-form {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 4px;
}
.pandown-git-commit-input {
  border: 1px solid var(--border-default);
  border-radius: 4px;
  padding: 5px 8px;
  font-size: 12px;
  font-family: var(--font-sans);
  color: var(--text-heading);
  background: var(--bg-surface);
}
.pandown-git-commit-input:focus {
  outline: none;
  border-color: var(--accent);
}
.pandown-git-commit-actions {
  display: flex;
  gap: 8px;
}
```

- [ ] **Step 3: Commit**

```bash
git add packages/app/src/styles/editor.css
git commit -m "feat(app): diff gutter marker styles and git panel styles"
```

---

### Task 12: 全量验证

**Files:** 无（只跑命令）

- [ ] **Step 1: TS 全量测试**

Run: `pnpm test`
Expected: 全部包测试 PASS（含新增 parse-unified-diff / useGit / GitPanel 测试）。

- [ ] **Step 2: TS 全量 typecheck**

Run: `pnpm typecheck`
Expected: 无错误。

- [ ] **Step 3: Rust 验证**

Run: `cd src-tauri && cargo test && cargo check`
Expected: 全部 PASS、无警告。

- [ ] **Step 4: 手动验证（`pnpm tauri:dev`）**

按 spec「测试与验证」清单逐项确认：

1. 侧边栏出现 Git 标签（GitBranch 图标），点击切换面板。
2. 打开一个位于 git 仓库内的 md 文件 → 面板显示仓库路径 + 状态；行号区域出现 diff 标记（无改动时无标记）。
3. 未跟踪文件 → 面板「未跟踪」+「跟踪文件」按钮；行号区域**无** diff 标记。
4. 点「跟踪文件」→ 状态变「已暂存」；修改文件保存后 → 「有未暂存修改」；gutter 出现蓝/绿标记。
5. 删除几行保存 → 删除位置行号槽顶部出现红线。
6. 点「提交」→ 输入框预填 `Update <文件名>`，确认提交 → 「无待提交更改」，gutter 标记消失。
7. 无仓库目录（如桌面临时文件）→ 面板「上级目录无 git 仓库」+「在此目录创建仓库」；点击后该目录出现 `.git`，文件变未跟踪。
8. 新文档（未保存）→ 「请先保存文件」。
9. gutter 列位置：确认在行号左侧或右侧可读（如与行号重叠、宽度异常，调整 `.cm-pandown-diff-gutter` 宽度或扩展注册顺序）。

- [ ] **Step 5: 更新 roadmap（可选但推荐）**

在 `docs/roadmap.md` 的「基线能力（0.1.x）」文件区补一行：

```md
- **Git**：侧边栏 Git 面板（单文件跟踪/暂存/提交/创建仓库）+ 编辑区行级 diff 提示（修改蓝/新增绿/删除位置红线），打开/保存后自动检测
```

提交：`git commit -m "docs(roadmap): record git companion baseline capability"`

---

## 自审记录（已核对）

- **Spec 覆盖**：Rust 6 命令（Task 1-3）、GitStatus 序列化（Task 1）、useGit 打开/保存自动刷新（Task 8 + Task 7 的 onFileSaved/onPathChange）、GitPanel 各状态按钮与提交预填（Task 9）、未跟踪无标记（Task 3 git_diff 空串 + Task 7 空扩展）、gutter 蓝/绿/红（Task 6 + Task 11）、忽略文件提示（Task 1 ignored + Task 9）、git 不可用提示（Task 1 gitAvailable + Task 9）、单文件语义（Task 2 `commit -- <file>` 测试）、YAGNI 项均未实现。
- **偏差**：`parseUnifiedDiff` 在 Editor.tsx 调用（需 `doc.lines` 做删除钳位），useGit 只传原始 diff 文本——已在文件结构表与 Task 7 注明。
- **类型一致性**：`GitStatus` 字段在 Rust（snake_case 序列化）与 TS（camelCase，`invoke` 返回即反序列化结果）一致；`DiffRange { line, type }` 在 parse/diff-gutter/Editor 三处同名；`setDiffRanges` effect 在 Task 6 定义、Task 7 经 Compartment 使用；useGit 返回值 `{ status, diffText, error, busy, success, refreshNow, initRepo, stageFile, commitFile }` 与 GitPanel props 一一对应。
- **占位符扫描**：全部代码步骤含完整实现，无 TBD/TODO。
