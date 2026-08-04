# Pandown Git 配套功能设计（单文件版本管理 + 编辑区行级 diff 提示）

- 日期：2026-08-04
- 状态：已批准（用户确认整体方案与全部决策项）
- 前置：`2026-08-02-file-operations-design.md`（文件操作：`filePath` 状态、保存/自动保存、多窗口模型）

## 背景与问题

当前是单文档、多窗口编辑器，没有 git 版本管理能力。用户需要针对**当前打开的这个文件**做单文件 git 操作：

1. 向上级目录逐个查找 git 仓库（git 的 `rev-parse --show-toplevel` 原生行为就是逐级向上），找到则跟踪该文件。
2. 找不到仓库 → 可选在文件**同级目录** `git init` 创建仓库。
3. 找到仓库但文件未跟踪 → 可选暂存（stage）、提交（commit）。
4. 已跟踪文件有修改时同样提供暂存/提交。
5. 编辑区行号区域显示行级 diff 提示（修改蓝 / 新增绿 / 删除位置红线）。
6. **所有操作都是对该文件单一文件进行 git 操作**，不触碰仓库内其他文件。

## 用户确认的关键决策

| 决策点 | 结论 |
|---|---|
| 操作入口 | 左侧边栏新增 Git 标签（`SidebarRail` 第三个按钮），打开 Git 面板 |
| 面板交互 | 状态 + 动作按钮：面板显示检测结果（仓库位置、跟踪状态），按状态提供动作按钮，每步可选 |
| 检测时机 | 打开文件后自动检测；保存后自动刷新 |
| 已跟踪且有修改 | 同样提供暂存 + 提交（同一流程覆盖所有状态） |
| 提交信息 | 预填「Update 文件名.md」（首次提交「Add 文件名.md」），可修改 |
| 实现方案 | Rust 命令层 shell 出真实 git 二进制（复用 pandoc 集成模式） |
| 行级 diff | 未跟踪文件**无提示**；文件被跟踪（git add）后才启动提示 |

## 核心状态模型

### `GitStatus`（Rust 序列化 → TS）

```ts
interface GitStatus {
  gitAvailable: boolean;   // git 二进制是否可用（git --version）
  repo: string | null;     // 找到的仓库根路径（rev-parse --show-toplevel），未找到为 null
  hasCommits: boolean;     // 仓库是否已有 HEAD（git rev-parse --verify HEAD）
  tracked: boolean;        // 文件是否已被跟踪（git ls-files --error-unmatch）
  staged: boolean;         // 是否有已暂存内容（git diff --cached --quiet -- <file> 非零）
  modified: boolean;       // 工作区相对暂存区是否有修改（git diff --quiet -- <file> 非零）
  ignored: boolean;        // 是否被 .gitignore 忽略（git check-ignore -q <file>）
}
```

### 前端状态（`useGit.ts`）

- 输入：当前 `filePath`（`Editor.tsx` 提供）+ 刷新信号（打开/保存后由 Editor 通知）。
- 输出：`status: GitStatus | null`（null = 无路径新文档）、`diffRanges: DiffRange[]`、`error: string | null`、动作方法 `initRepo()` / `stageFile()` / `commitFile(message)`。
- 状态变更条件：
  - `filePath` 变化（打开/新建/另存为）→ 重新检测。
  - 保存成功 → 重新检测（文件内容变了，状态可能变）。
  - 任何 git 动作成功 → 重新检测。

### 行级 diff 数据（`DiffRange`）

```ts
type DiffLineType = "modified" | "added" | "deleted";
interface DiffRange {
  line: number;   // 当前文件中的行号（1-based）
  type: DiffLineType;
}
```

- 未跟踪 / 无仓库 / git 不可用 / 新文档无路径 → `[]`（无标记）。
- 已跟踪且仓库有 HEAD → 解析 `git diff --no-color --unified=0 HEAD -- <file>`。
- 已跟踪但仓库无 HEAD（init 后只 add 未 commit）→ 解析 `git diff --no-color --unified=0 -- <file>`（对比暂存区）。

## 功能设计

### 1. Rust 命令层（`src-tauri/src/commands/git.rs`）

复用 `preview.rs` 的外部二进制模式（`Command::new("git")` + `crate::commands::suppress_console`）。所有命令接受绝对 `file_path`，`current_dir` 设为文件所在目录（git 自动向上查找仓库，无需手动逐级遍历）。失败统一返回 git 的 stderr 文本（如未配置 user.name/email）。

| 命令 | 实现 | 返回 |
|---|---|---|
| `check_git()` | `git --version` | `bool` |
| `git_status(file_path)` | `rev-parse --show-toplevel`（找仓库，cwd=文件目录）→ `rev-parse --verify HEAD`（有无 commit）→ `ls-files --error-unmatch -- <file>`（是否跟踪）→ `diff --cached --quiet -- <file>`（是否已暂存）→ `diff --quiet -- <file>`（是否有未暂存修改）→ `check-ignore -q <file>`（是否被忽略） | `GitStatus` |
| `git_init(file_path)` | 在文件**同级目录** `git init` | 仓库路径 |
| `git_add(file_path)` | `git add -- <file>`（只暂存这一个文件） | — |
| `git_commit(file_path, message)` | 未跟踪则先 `git add -- <file>`；`git commit -m <msg> -- <file>`（`-- <file>` 保证只提交这一个文件，不碰其他已暂存内容） | — |
| `git_diff(file_path)` | 已跟踪且有 HEAD：`git diff --no-color --unified=0 HEAD -- <file>`；已跟踪无 HEAD：`git diff --no-color --unified=0 -- <file>`；未跟踪：空串 | diff 文本 |

> `git init` 与 `git_status` 的「无仓库」判定需区分：`rev-parse` 失败可能是「非 git 目录」也可能是「git 不可用」——先 `check_git` 再走检测链，前端据此显示不同提示。

### 2. 前端组件

**`SidebarRail.tsx`**：`SidebarPanel` 类型加 `"git"`；新增第三个按钮（lucide `GitBranch` 图标，title「Git」）。`App.tsx` 接线：`activeSidebar` 状态、渲染 `GitPanel`。

**`GitPanel.tsx`**（新组件，侧边栏面板，样式沿用现有面板 CSS 变量）：

| 状态 | 面板显示 | 动作按钮 |
|---|---|---|
| git 不可用 | 「未检测到 git 命令」 | — |
| 无路径新文档 | 「请先保存文件」 | — |
| 无仓库 | 「上级目录无 git 仓库」 | 「在此目录创建仓库」（= `git_init`） |
| 仓库存在，文件被忽略 | 仓库路径 + 「文件被 .gitignore 忽略」 | — |
| 仓库存在，未跟踪 | 仓库路径 + 「未跟踪」 | 「跟踪文件」（= `git_add`）、「提交」（首次） |
| 仓库存在，已跟踪无改动 | 仓库路径 + 「无待提交更改」 | — |
| 仓库存在，已跟踪有改动 | 仓库路径 + 「已暂存 / 有修改」 | 「暂存」（= `git_add`，若未暂存）、「提交」 |

- **提交交互**：点「提交」→ 面板内展开内联输入框，预填 `Update <basename>`（首次提交预填 `Add <basename>`），确认后调 `git_commit`；成功后收起输入框并刷新状态。
- **结果反馈**：操作成功后面板顶部短暂显示成功提示；失败显示 git 原始错误（stderr），如「请先配置 git 用户信息（user.name / user.email）」。
- 刷新按钮：面板标题栏提供手动刷新（兜底）。

### 3. 编辑区行级 diff 提示（`packages/editor/src/diff/`）

editor 包新增两个模块（无 React/Tauri 依赖，符合层规则）：

- **`parse-unified-diff.ts`**：纯函数 `parseUnifiedDiff(text: string): DiffRange[]`，解析 `--unified=0` 输出。
  - `--unified=0` 保证 hunk 内只有 `-`/`+` 行、无上下文行，位置映射极简。逐 hunk、逐行扫描，维护 `newPos`（当前文件行号，hunk 起始为 `@@` 头的 `+c` 值）：
    - `-` 行（删除块）：记录 pending 删除计数；删除块后紧跟 `+` 块时两者配对 → 前 `min(删, 增)` 个 `+` 行标**修改（蓝）**，多余 `+` 行标**新增（绿）**，多余 `-` 行按纯删除处理。
    - 纯 `+` 块（无配对 `-`）：全部标**新增（绿）**，`newPos` 前进。
    - 纯 `-` 块（无配对 `+`）：删除，标记位置 = 当前 `newPos`（该行在 `-` 块后被跳过，即删除起始处）；超出文件末尾则钳到末行。
    - `+` 行每处理一条 `newPos` 前进 1。
  - 空串/非 diff 输入 → `[]`。
- **`diff-gutter.ts`**：CodeMirror 扩展 `diffGutterExtension(ranges: DiffRange[])`。
  - 行号 gutter 用 `lineNumberMarker` facet 对 `line` 加标记 class（`pd-diff-modified` / `pd-diff-added`）；删除标记在目标行的行号槽顶部画红色横条（class `pd-diff-deleted`）。
  - `EditorView` 用 `reconfigure` 更新 ranges（编辑器持有当前 ranges 状态）。
- **颜色**：CSS 变量（沿用 `--selection-highlight` 做法）`--diff-added`（绿）/ `--diff-modified`（蓝）/ `--diff-deleted`（红），样式放 `packages/app/src/styles/editor.css`。

**数据流**：`useGit` 刷新时 → `git_diff` → `parseUnifiedDiff` → 传给 `Editor.tsx` → editor 重配扩展。刷新时机与状态检测相同（打开/保存后），**不做 per-keystroke diff**（符合 roadmap 性能约束）。

### 4. 交互细节与边界

- **操作前保存**：点击任何 git 动作前，若文档 dirty 先触发保存（复用现有 `saveFile`），成功后再执行 git 命令。
- **单文件语义**：所有 git 命令都带 `-- <file>`（或 `git add -- <file>`）限定路径；`git commit -- <file>` 只提交该文件的改动，即使仓库其他文件已被外部暂存也不受影响。
- 新文档（无路径）不显示 Git 面板任何操作。
- 文件被删除（磁盘上不存在）→ 检测返回「文件不存在」提示，不提供操作。

## 涉及文件

| 文件 | 改动 |
|---|---|
| `src-tauri/src/commands/git.rs` | 新增：`check_git` / `git_status` / `git_init` / `git_add` / `git_commit` / `git_diff` + 单元测试 |
| `src-tauri/src/commands/mod.rs` | 注册 `pub mod git` |
| `src-tauri/src/lib.rs` | `invoke_handler` 注册 6 个命令 |
| `packages/editor/src/diff/parse-unified-diff.ts` | 新增：纯函数 diff 解析 + 单测 |
| `packages/editor/src/diff/diff-gutter.ts` | 新增：CodeMirror gutter 扩展 |
| `packages/editor/src/index.ts` | 导出新模块 |
| `packages/app/src/components/GitPanel.tsx` | 新增：侧边栏 Git 面板 |
| `packages/app/src/components/SidebarRail.tsx` | `SidebarPanel` 加 `"git"` + 新按钮 |
| `packages/app/src/components/Editor.tsx` | 保存成功/打开后通知 git 刷新；接收 diff ranges 传入 editor |
| `packages/app/src/lib/use-git.ts` | 新增：状态检测 + diff 拉取 + 动作编排 hook |
| `packages/app/src/App.tsx` | SidebarRail 接线、GitPanel 渲染、useGit 实例化 |
| `packages/app/src/styles/editor.css` | diff 标记颜色变量 + gutter 标记样式 |

## 测试与验证

- **Rust 单测**（temp 目录建真实 git 仓库，同 `preview.rs` tests 风格）：
  - `git_status` 各状态组合：无仓库 / 已跟踪干净 / 未跟踪 / 有暂存 / 有未暂存修改 / 被忽略 / 无 HEAD。
  - `git_diff`：修改/新增/删除 diff 文本正确；未跟踪返回空串。
  - `git_commit` 单文件语义：暂存另一个文件后提交当前文件，验证另一文件未被提交。
- **vitest + jsdom**：
  - `parse-unified-diff`：修改（`-`+`+` 配对）/ 纯新增 / 纯删除 / 删除在末尾 / 空输出 / 多 hunk。
  - `GitPanel`：各状态渲染与按钮可用性（用 mock 的 useGit）。
- **手动验证（`pnpm tauri:dev`）**：侧边栏 Git 标签打开/关闭；真实目录下创建仓库 → 跟踪 → 修改 → 暂存 → 提交全流程；gutter 蓝/绿/红标记随保存刷新；未跟踪文件无标记；无 git 环境提示。
- **验证命令**：`pnpm test` + `pnpm typecheck` + `cargo check`。

## 边界与风险

- git 二进制缺失：面板只显示提示，其余功能不崩溃。
- 仓库无 commit 时 `git diff HEAD` 会报错（ambiguous argument）——检测 `hasCommits` 后走 index 对比分支，不报错。
- 提交失败（未配置 user.name/email）→ 原样显示 git stderr。
- 文件在仓库外（如把 `$HOME` 某文件保存到 `/tmp`）→ 找不到仓库，提供「在此目录创建仓库」。
- 被 `.gitignore` 忽略的文件 `git add` 会失败——面板直接不提供跟踪按钮并提示，不越权改 `.gitignore`。
- diff 标记在分屏预览/导出中不显示（仅编辑器行号区）。
- Windows 上 git 路径含空格等 → 全部走 `Command` 参数数组，无 shell 拼接，天然安全。

## 范围外（YAGNI）

- diff 内容弹窗/大图预览、逐字（word-level）diff
- 分支管理、历史（log）浏览、回滚/checkout、撤销提交
- 暂存区与工作区分别着色
- 修改 `.gitignore`、`.gitattributes` 等仓库配置文件
- 多文件/整个仓库的批量 git 操作
- 自动提交、自动创建仓库（都需用户点按钮确认）
