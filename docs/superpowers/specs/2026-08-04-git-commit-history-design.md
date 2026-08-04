# Git 面板 commit 历史展示设计

- 日期：2026-08-04
- 状态：已批准（用户确认交互深度为列表纯展示、位置为面板下方分区、方案为 Rust 结构化命令）
- 前置：`2026-08-04-git-companion-design.md`（git 配套功能，已实现：Rust git 命令层 / useGit / GitPanel / diff gutter）

## 背景与问题

Git 侧边栏面板目前只显示当前文件的状态（仓库位置、跟踪/暂存/修改）并提供动作按钮，无法看到该文件的历史提交记录。用户需要「展示该文件之前的 commit 记录」——纯展示列表，不可交互。

原 git 配套 spec 的「范围外（YAGNI）」曾包含「历史（log）浏览」，本次为范围扩展：仅实现**列表展示**，不包含 diff 详情、回滚、分页等。

## 用户确认的关键决策

| 决策点 | 结论 |
|---|---|
| 交互深度 | 列表纯展示（短 hash + 提交信息 + 相对时间），不可点击 |
| 展示位置 | Git 面板 body 底部「历史」分区（分隔线 + 标题），状态/动作区保持现状 |
| 实现方案 | Rust 命令 `git_log` 返回结构化 `CommitInfo[]`（serde 序列化），useGit 并行拉取 |
| 数据范围 | 仅该文件的提交（`git log -- <file>`），另一个文件的提交不出现 |
| 刷新时机 | 与现有状态检测一致：打开/保存后自动刷新；git 动作成功后也刷新 |
| 条数限制 | 固定最近 20 条，不做加载更多 |

## 功能设计

### 1. Rust 命令层：`git_log`（`src-tauri/src/commands/git.rs` 扩展）

```rust
#[derive(serde::Serialize, Clone)]
pub struct CommitInfo {
    pub hash: String,     // 短 hash（%h，7 位）
    pub author: String,   // 作者名（%an）
    pub date: String,     // 相对时间（%ar，如 "2 hours ago"）
    pub subject: String,  // 提交信息单行（%s）
}

#[tauri::command]
pub fn git_log(file_path: String, limit: Option<usize>) -> Result<Vec<CommitInfo>, String>
```

- 实现：`git log --format=%h%x1f%an%x1f%ar%x1f%s -n <limit> -- <file>`（cwd = 文件所在目录，复用 `run_git`，`suppress_console` 由 run_git 保证）。
- 解析：stdout 逐行 split `\x1f`（unit separator），4 段分别映射到 CommitInfo；`%s` 为单行化 subject 不含换行，格式稳定。
- `limit` 默认 20；前端固定传 20。
- 边界（全部返回空数组，不报错）：
  - git 不可用 / 文件不存在 / 不在仓库内（`rev-parse --is-inside-work-tree` 失败）
  - 文件未跟踪（`ls-files --error-unmatch` 失败——git log 对未跟踪文件无输出）
  - 仓库无该文件的提交

### 2. 前端数据流（`packages/app/src/lib/use-git.ts` 扩展）

- 新增 `GitCommit` TS 类型（与 Rust `CommitInfo` camelCase 序列化一致：hash/author/date/subject）。
- `useGit` 新增状态 `commits: GitCommit[] | null`；`refresh` 改为 `Promise.all` **三连并行**（git_status + git_diff + git_log），沿用现有 `refreshIdRef` 竞态防护（过期请求丢弃）。
- 刷新时机不变：`filePath`/`refreshSignal` 变化自动刷新；`runAction` 成功后刷新（提交后历史列表第一条立即更新）。

### 3. GitPanel 历史分区（`packages/app/src/components/GitPanel.tsx` 扩展）

- 在 body 底部：当 `status?.repo` 存在时渲染「历史」区域（`.pandown-git-history`：分隔线 + 「历史」标题 + 列表）。
- 列表项（`.pandown-git-history-item`）：`hash`（等宽字体，次要色，居左）+ `subject`（主行）+ `date` 相对时间（**subject 下方第二行**，次要色）。
- 作者**不展示**（单用户写作工具，信息价值低——YAGNI）。
- 列表为空（未跟踪 / 无提交）→ 显示「暂无提交记录」提示；无仓库 → 整个区域隐藏。
- 纯展示：列表项不是按钮，无点击行为。
- 样式：`.pandown-git-*` 延续既有面板样式（`packages/app/src/styles/editor.css` 追加）。

### 4. 涉及文件

| 文件 | 改动 |
|---|---|
| `src-tauri/src/commands/git.rs` | 新增 `CommitInfo` + `git_log` 命令 + 集成测试；lib.rs 注册 |
| `packages/app/src/lib/use-git.ts` | `GitCommit` 类型 + `commits` 状态 + 三连并行拉取 |
| `packages/app/src/lib/use-git.test.ts` | commits 拉取 / 竞态相关测试 |
| `packages/app/src/components/GitPanel.tsx` | 历史分区渲染 |
| `packages/app/src/components/GitPanel.test.tsx` | 列表/空列表/隐藏条件测试 |
| `packages/app/src/styles/editor.css` | 历史分区样式 |

### 5. 测试与验证

- **Rust 集成测试**（temp 仓库 + 真实 git，沿用 setup_repo 助手）：
  - 同一文件多次 commit → 按时间倒序返回全部记录，字段正确（hash/author/date/subject 非空）
  - **另一个文件的提交不出现**（单文件过滤验证：commit A 文件 1，commit B 文件 2 → git_log(文件1) 只有 A）
  - 未跟踪文件 → 空数组；无仓库 → 空数组
  - limit 生效（10 次提交 + limit 5 → 5 条）
- **vitest + jsdom**：
  - useGit：commits 随 refresh 拉取；竞态下过期 commits 被丢弃
  - GitPanel：有 repo + 有 commits → 渲染列表；有 repo + 空 → 「暂无提交记录」；无 repo → 无历史区域
- **手动验证（`pnpm tauri:dev`）**：打开有历史的文件 → 历史分区显示最近 20 条；提交新版本 → 列表第一条更新；未跟踪文件 → 「暂无提交记录」。
- **验证命令**：`pnpm test` + `pnpm typecheck` + `cargo test` + `cargo check`。

### 6. 边界与风险

- `%ar` 相对时间是 git 英文输出（如 "2 hours ago"），不本地化——可接受。
- subject 可能含 `%` 等字符：`--format` 中 `%s` 是 git 转义后输出，无注入风险；`\x1f` 在常规提交信息中不会出现（控制字符）。
- 大仓库性能：`git log -- <file>` 对单文件路径过滤，输出仅 20 行，开销与现有 git_status 同量级；刷新仅在打开/保存/动作后，无 per-keystroke 调用。
- 文件重命名历史（`--follow`）：不做，仅展示当前路径下的提交——YAGNI，如需要后续单独评估。

## 范围外（YAGNI）

- 点击 commit 展开该次提交的 diff 详情
- 恢复到某版本（checkout 回滚）、撤销提交
- 作者/分支过滤、搜索
- 加载更多分页（固定 20 条）
- 文件重命名历史跟踪（`--follow`）
