# Git 面板 commit 历史展示 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在 Git 侧边栏面板底部新增「历史」分区，以纯展示列表显示当前文件的最近 20 条 commit（短 hash / 提交信息 / 相对时间）。

**Architecture:** Rust 命令层 `src-tauri/src/commands/git.rs` 新增 `git_log(file_path, limit)`：`git log --format=%h%x1f%an%x1f%ar%x1f%s -n <limit> -- <file>`，`%x1f` 分隔符解析为 `CommitInfo[]`（serde camelCase 序列化，字段均为单词无需 rename）。`useGit` 的 refresh 改为 status + diff + log 三连并行拉取（沿用 refreshIdRef 竞态防护）；`GitPanel` 接收 `commits` prop 渲染底部历史分区；App.tsx 传 `git.commits ?? []`。

**Tech Stack:** Rust (tauri 2 command + std::process), TypeScript strict + 显式 `.ts` 扩展名, React 19, vitest + jsdom, lucide-react。

**前置**：`git_log` 依赖既有 `run_git` / `git_success` / `check_git` 助手与测试助手（temp_dir / run_in / setup_repo / write_file），均已在 `src-tauri/src/commands/git.rs` 存在（git 配套功能 Task 1-3 落地）。测试需要真实 git 二进制（本机具备）。

---

## 文件结构

| 文件 | 职责 |
|---|---|
| `src-tauri/src/commands/git.rs` (修改) | 新增 `CommitInfo` 结构 + `git_log` 命令 + 4 个集成测试 |
| `src-tauri/src/lib.rs` (修改) | 注册 `commands::git::git_log` |
| `packages/app/src/lib/use-git.ts` (修改) | `GitCommit` 类型 + `commits` 状态 + 三连并行拉取 + 返回 |
| `packages/app/src/lib/use-git.test.ts` (修改) | 既有测试补 git_log mock + 新增 commits 断言 |
| `packages/app/src/components/GitPanel.tsx` (修改) | `commits` prop + 历史分区渲染 |
| `packages/app/src/components/GitPanel.test.tsx` (修改) | 列表/空列表/隐藏条件测试 |
| `packages/app/src/App.tsx` (修改) | 传 `commits={git.commits ?? []}` |
| `packages/app/src/styles/editor.css` (修改) | `.pandown-git-history-*` 样式 |

**约定**：Tauri v2 参数 JS 侧 camelCase（`filePath`/`limit`）自动映射 Rust snake_case；`limit: Option<usize>` 在 JS 传 `limit: 20`。TS 导入一律显式 `.ts`/`.tsx` 扩展名。

---

### Task 1: Rust `git_log` 命令（TDD）

**Files:**
- Modify: `src-tauri/src/commands/git.rs`

- [x] **Step 1: 写失败测试**

在 `src-tauri/src/commands/git.rs` 的 `mod tests` 内（现有最后一个测试之后）追加：

```rust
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
```

> 注：`git_commit` 对已跟踪文件直接 `git commit -m <msg> -- <file>`，无需每次先 add（测试中连续修改同一文件再 commit 即可）。

- [x] **Step 2: 运行测试确认失败**

Run: `cd src-tauri && cargo test`
Expected: 编译失败（`git_log` 未定义）。

- [x] **Step 3: 实现 git_log**

在 `git_diff` 函数之后追加：

```rust
#[derive(serde::Serialize, Clone)]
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
```

> 注意：`limit_str` 必须先绑定再进数组（`&limit.to_string()` 临时值会在语句结束即释放，borrow 会报错）。

- [x] **Step 4: 运行测试确认通过**

Run: `cd src-tauri && cargo test`
Expected: 全部 PASS（原 10 个 git 测试 + 新 4 个 + preview.rs 7 个 = 21）。

- [x] **Step 5: 注册命令到 lib.rs**

`src-tauri/src/lib.rs` 的 `invoke_handler` 中，在 `commands::git::git_diff,` 之后追加：

```rust
            commands::git::git_log,
```

- [x] **Step 6: Commit**

```bash
git add src-tauri/src/commands/git.rs src-tauri/src/lib.rs
git commit -m "feat(git): rust git_log command returning single-file commit history"
```

---

### Task 2: Rust 全量验证

**Files:** 无（只跑命令）

- [x] **Step 1: cargo test 全绿**

Run: `cd src-tauri && cargo test`
Expected: 21/21 PASS。

- [x] **Step 2: cargo check**

Run: `cd src-tauri && cargo check`
Expected: 无错误、无警告。

---

### Task 3: useGit 增加 commits 状态（TDD）

**Files:**
- Modify: `packages/app/src/lib/use-git.ts`
- Modify: `packages/app/src/lib/use-git.test.ts`

- [x] **Step 1: 更新既有测试（git_log mock + commits 断言）**

`packages/app/src/lib/use-git.test.ts` 改动：

1. 顶部追加类型 import：`import { useGit, type GitCommit, type GitStatus } from "./use-git.ts";`

2. 追加测试数据：

```ts
const repoCommits: GitCommit[] = [
  { hash: "abc1234", author: "Mount", date: "2 hours ago", subject: "second commit" },
  { hash: "def5678", author: "Mount", date: "2 days ago", subject: "first commit" },
];
```

3. "with path → fetches status and diff" 测试的 mockImplementation 加 git_log 分支，并追加断言：

```ts
  it("with path → fetches status, diff and commits", async () => {
    mockInvoke.mockImplementation((cmd: string) => {
      if (cmd === "git_status") return Promise.resolve(repoStatus);
      if (cmd === "git_diff") return Promise.resolve("@@ -1,1 +1,1 @@\n");
      if (cmd === "git_log") return Promise.resolve(repoCommits);
      return Promise.resolve(undefined);
    });
    const { result } = renderHook(() => useGit("C:\\docs\\a.md", 0));
    await waitFor(() => expect(result.current.status).toEqual(repoStatus));
    expect(result.current.diffText).toBe("@@ -1,1 +1,1 @@\n");
    expect(result.current.commits).toEqual(repoCommits);
    expect(mockInvoke).toHaveBeenCalledWith("git_log", {
      filePath: "C:\\docs\\a.md",
      limit: 20,
    });
  });
```

4. "shows error when git_status rejects" 测试追加断言：`expect(result.current.commits).toBeNull();`

5. "re-fetches when refreshSignal changes" 测试的 `mockResolvedValue(repoStatus)` 改为 per-command mockImplementation（git_log 返回 repoCommits），避免 GitStatus 对象被当 diff/commits 使用：

```ts
    mockInvoke.mockImplementation((cmd: string) => {
      if (cmd === "git_status") return Promise.resolve(repoStatus);
      if (cmd === "git_diff") return Promise.resolve("");
      if (cmd === "git_log") return Promise.resolve(repoCommits);
      return Promise.resolve(undefined);
    });
```

6. "no path → null status and no git calls" 测试追加：`expect(result.current.commits).toBeNull();`

7. 竞态测试（"stale-response race"）：mockImplementation 的 git_status 首次返回可控 promise、git_log 返回 repoCommits；最终断言追加 `expect(result.current.commits).toEqual(repoCommits);`（B 的 commits 不被 A 覆盖）。

> 注意：竞态测试里 A 路径的 git_status 挂起时，Promise.all 意味着 A 的 git_diff/git_log 也挂起——mockImplementation 需对 A 的**三个命令**都返回受控 promise（或至少保证 A 组整体晚于 B 组 resolve）。简化做法：A 的 git_status 返回挂起 promise，A 的 git_diff/git_log 直接 resolve（Promise.all 仍等 git_status）；resolve A 的 git_status 后 A 组完成，但 refreshId 已过期 → 全部丢弃。

- [x] **Step 2: 运行测试确认失败**

Run: `cd packages/app && pnpm vitest run --environment jsdom src/lib/use-git.test.ts`
Expected: FAIL（`commits` 不存在于 hook 返回值）。

- [x] **Step 3: 实现 commits 状态**

`packages/app/src/lib/use-git.ts` 改动：

1. 类型：

```ts
export interface GitCommit {
  hash: string;
  author: string;
  date: string;
  subject: string;
}
```

2. 状态（`success` 声明之后）：

```ts
  const [commits, setCommits] = useState<GitCommit[] | null>(null);
```

3. `refresh` 改为三连并行（含无路径与错误分支的 commits 清理）：

```ts
  const refresh = useCallback(async (path: string | null) => {
    const id = ++refreshIdRef.current;
    if (!path) {
      setStatus(null);
      setDiffText(null);
      setCommits(null);
      setError(null);
      return;
    }
    try {
      const [nextStatus, nextDiff, nextCommits] = await Promise.all([
        invoke<GitStatus>("git_status", { filePath: path }),
        invoke<string>("git_diff", { filePath: path }),
        invoke<GitCommit[]>("git_log", { filePath: path, limit: 20 }),
      ]);
      if (id !== refreshIdRef.current) return; // 过期请求：丢弃
      setStatus(nextStatus);
      setDiffText(nextDiff);
      setCommits(nextCommits);
      setError(null);
    } catch (e) {
      if (id !== refreshIdRef.current) return;
      setStatus(null);
      setDiffText(null);
      setCommits(null);
      setError(typeof e === "string" ? e : String(e));
    }
  }, []);
```

4. 返回值追加：

```ts
    commits,
```

- [x] **Step 4: 运行测试确认通过**

Run: `cd packages/app && pnpm vitest run --environment jsdom src/lib/use-git.test.ts`
Expected: 全部 PASS（原 7 + 调整后断言）。

- [x] **Step 5: typecheck + 回归**

Run: `cd packages/app && pnpm typecheck && pnpm test`
Expected: typecheck 干净；app 套件 207/207（无新增测试数变化，均为既有测试修改）。

- [x] **Step 6: Commit**

```bash
git add packages/app/src/lib/use-git.ts packages/app/src/lib/use-git.test.ts
git commit -m "feat(app): fetch commit history in useGit parallel refresh"
```

---

### Task 4: GitPanel 历史分区（TDD）

**Files:**
- Modify: `packages/app/src/components/GitPanel.tsx`
- Modify: `packages/app/src/components/GitPanel.test.tsx`

- [x] **Step 1: 写失败测试**

`packages/app/src/components/GitPanel.test.tsx` 改动：

1. import 追加：`import type { GitCommit } from "../lib/use-git.ts";`

2. `renderPanel` 默认 props 追加 `commits: []`（组件 prop 默认值也会兜底，双保险）：

```tsx
      commits={[]}
```

3. 追加测试数据与 3 个新测试（describe 内）：

```tsx
const repoCommits: GitCommit[] = [
  { hash: "abc1234", author: "Mount", date: "2 hours ago", subject: "second commit" },
  { hash: "def5678", author: "Mount", date: "2 days ago", subject: "first commit" },
];
```

```tsx
  it("renders commit history list when a repo exists", () => {
    renderPanel({ commits: repoCommits });
    expect(screen.getByText("历史")).toBeInTheDocument();
    expect(screen.getByText("second commit")).toBeInTheDocument();
    expect(screen.getByText("first commit")).toBeInTheDocument();
    expect(screen.getByText("abc1234")).toBeInTheDocument();
    expect(screen.getByText("2 hours ago")).toBeInTheDocument();
  });

  it("shows an empty hint when the repo has no commits for the file", () => {
    renderPanel({ commits: [] });
    expect(screen.getByText("历史")).toBeInTheDocument();
    expect(screen.getByText("暂无提交记录")).toBeInTheDocument();
  });

  it("hides the history section when no repo is found", () => {
    renderPanel({ status: { ...baseStatus, repo: null }, commits: repoCommits });
    expect(screen.queryByText("历史")).not.toBeInTheDocument();
  });
```

- [x] **Step 2: 运行测试确认失败**

Run: `cd packages/app && pnpm vitest run --environment jsdom src/components/GitPanel.test.tsx`
Expected: FAIL（`commits` prop 不存在）。

- [x] **Step 3: 实现历史分区**

`packages/app/src/components/GitPanel.tsx` 改动：

1. import 追加：`import type { GitCommit, GitStatus } from "../lib/use-git.ts";`（原为 `import type { GitStatus } ...`）

2. props 接口追加：

```ts
  /** 当前文件的 commit 历史（最近 20 条）；无 repo 时为 []。 */
  commits: GitCommit[];
```

3. 解构追加默认值：`commits = []`

4. 在 body 最内层 `<>...</>` 块（仓库存在分支，commit form 之后）追加历史分区：

```tsx
            {composing && (
              <div className="pandown-git-commit-form">
                ...
              </div>
            )}
            <div className="pandown-git-history">
              <p className="pandown-git-history-title">历史</p>
              {commits.length === 0 ? (
                <p className="pandown-git-hint">暂无提交记录</p>
              ) : (
                <ul className="pandown-git-history-list">
                  {commits.map((commit) => (
                    <li key={commit.hash} className="pandown-git-history-item">
                      <span className="pandown-git-history-subject">
                        {commit.subject}
                      </span>
                      <span className="pandown-git-history-meta">
                        <code className="pandown-git-history-hash">
                          {commit.hash}
                        </code>
                        <span>{commit.date}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
```

> 历史分区位于仓库存在分支内部，无 repo 时整个分支不渲染 → 隐藏条件天然满足。

- [x] **Step 4: 运行测试确认通过**

Run: `cd packages/app && pnpm vitest run --environment jsdom src/components/GitPanel.test.tsx`
Expected: 全部 PASS（原 17 + 新 3 = 20）。

- [x] **Step 5: typecheck**

Run: `cd packages/app && pnpm typecheck`
Expected: 无错误。

- [x] **Step 6: Commit**

```bash
git add packages/app/src/components/GitPanel.tsx packages/app/src/components/GitPanel.test.tsx
git commit -m "feat(app): commit history section in git panel"
```

---

### Task 5: App.tsx 接线 + CSS 样式

**Files:**
- Modify: `packages/app/src/App.tsx`
- Modify: `packages/app/src/styles/editor.css`

- [x] **Step 1: App.tsx 传 commits prop**

`packages/app/src/App.tsx` 的 GitPanel 渲染处（`onRefresh={git.refreshNow}` 之后）追加：

```tsx
            commits={git.commits ?? []}
```

- [x] **Step 2: editor.css 追加历史分区样式**

`packages/app/src/styles/editor.css` 文件末尾（`.pandown-git-commit-actions` 块之后）追加：

```css
/* Git 历史分区 */
.pandown-git-history {
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px solid var(--border-subtle);
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.pandown-git-history-title {
  margin: 0;
  font-size: 12px;
  font-weight: 600;
  color: var(--text-secondary);
}
.pandown-git-history-list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.pandown-git-history-item {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 4px 6px;
  border-radius: 4px;
  background: var(--bg-surface-muted);
}
.pandown-git-history-subject {
  font-size: 12px;
  color: var(--text-heading);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pandown-git-history-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 11px;
  color: var(--text-secondary);
}
.pandown-git-history-hash {
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--text-secondary);
}
```

- [x] **Step 3: typecheck + 回归**

Run: `cd packages/app && pnpm typecheck && pnpm test`
Expected: typecheck 干净；207/207 + 新 3 = 210 全部 PASS。

- [x] **Step 4: Commit**

```bash
git add packages/app/src/App.tsx packages/app/src/styles/editor.css
git commit -m "feat(app): wire commit history prop and styles"
```

---

### Task 6: 全量验证

**Files:** 无（只跑命令）

- [x] **Step 1: TS 全量测试**

Run: `pnpm test`
Expected: 全部包 PASS（app 210 / editor 102 / grammar 5；editor-react passWithNoTests）。

- [x] **Step 2: TS 全量 typecheck**

Run: `pnpm typecheck`
Expected: 无错误。

- [x] **Step 3: Rust 验证**

Run: `cd src-tauri && cargo test && cargo check`
Expected: 21/21 PASS、无警告。

- [x] **Step 4: 手动验证（`pnpm tauri:dev`）**

1. 打开位于 git 仓库内、有多次提交的文件 → Git 面板底部「历史」显示最近 20 条：短 hash（等宽）+ 提交信息 + 相对时间
2. 修改并提交新版本 → 历史列表第一条立即更新为新提交
3. 未跟踪文件 → 历史分区显示「暂无提交记录」
4. 无仓库目录 → 无历史分区

- [x] **Step 5: 更新 roadmap（可选但推荐）**

`docs/roadmap.md` 的 Git 基线能力一行追加历史展示描述：

```md
- **Git**：侧边栏 Git 面板（单文件跟踪/暂存/提交/创建仓库 + **commit 历史列表**）+
  编辑区行级 diff 提示（修改蓝/新增绿/删除位置红线），打开/保存后自动检测
```

提交：`git commit -m "docs(roadmap): record commit history baseline capability"`

---

## 自审记录（已核对）

- **Spec 覆盖**：git_log 命令 + 空数组边界（Task 1）；useGit 三连并行 + 竞态（Task 3）；GitPanel 历史分区 + 空列表提示 + 无仓库隐藏（Task 4）；App 传参 + CSS（Task 5）；测试与验证（Task 1/3/4/6）；YAGNI 项（diff 详情/回滚/分页/--follow）均未实现。
- **类型一致性**：Rust `CommitInfo { hash, author, date, subject }`（单字段单词，camelCase 序列化无需 rename）↔ TS `GitCommit` 同名同型；`git_log(file_path, limit: Option<usize>)` ↔ JS `invoke("git_log", { filePath, limit: 20 })`；`commits: GitCommit[]` prop 在 GitPanel 接口、App 传参、useGit 返回值三处一致。
- **占位符扫描**：全部步骤含完整代码，无 TBD/TODO。
