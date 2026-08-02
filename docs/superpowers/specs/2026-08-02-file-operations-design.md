# Pandown 文件操作优化设计（保存 / 关闭提示 / 自动保存 / 上次文件 / 多窗口）

- 日期：2026-08-02
- 状态：已批准（用户确认整体方案与四个默认项）
- 前置：`2026-07-28-pandown-editor-design.md`（编辑器总体设计，含"多文档走 Tauri 多窗口"与 `filePath / isDirty` 状态设想）

## 背景与问题

当前是单文档、单窗口编辑器，五处与"文件操作"相关的体验缺口：

1. **Ctrl+S 未绑定**：`App.tsx` 菜单"保存"只显示 `Ctrl+S` 标签，无 keydown 处理；菜单上 `Ctrl+O`、`Ctrl+W` 同样只是标签（`关闭` 甚至没有 action）。
2. **关闭无未保存检查**：`CustomTitleBar` 的 ✕ 按钮直接 `getCurrentWindow().close()`，无 dirty 跟踪、无确认。
3. **无自动保存**：无相关设置、无定时器。
4. **启动不恢复上次文件**：每次启动固定显示 `# Untitled\n\nStart writing…\n`，`settings.json` 中只有 `citationSettings`。
5. **打开/新建替换当前窗口**：菜单没有"新建"；打开文件直接覆盖当前文档；无多窗口支持（无 `WebviewWindow` 创建，能力文件只授权 `["main"]`）。

## 用户确认的关键决策

| 决策点 | 结论 |
|---|---|
| 打开→新窗口时文件对话框位置 | 在当前窗口弹框，选中后新窗口直接打开该文件（不重复弹框） |
| 关闭未保存提示样式 | 应用内自绘模态框 `UnsavedDialog`（保存 / 不保存 / 取消） |
| 自动保存默认 | 默认开启、间隔 60 秒；设置中可关闭、可调 15s/30s/1min/2min/5min；未命名文档跳过 |
| 启动恢复程度 | 重新打开上次文件（磁盘内容）；不恢复未保存内容/光标位置 |
| "未动的 start 文档"判定 | `!filePath && !isDirty`（内容仍为 start 文档且从未保存） |
| 多窗口实现 | JS `new WebviewWindow(...)` + URL query 传参；Rust 侧仅改能力文件 |

## 核心状态模型（`packages/app/src/components/Editor.tsx`）

- 抽出共享常量 `START_DOC = "# Untitled\n\nStart writing…\n"`（放 `lib/file-settings.ts`，App 与 Editor 共用）。
- 新增 `savedSnapshotRef: string`：文档初始、打开、保存、自动保存后，记录 `view.state.doc.toString()`。
- **实现要点（运行时发现）**：CodeMirror 会把 CRLF（`\r\n`）归一化为 LF（文档创建与 dispatch 插入都会）。因此快照必须取**归一化后的真实文档文本**（`view.state.doc.toString()`），而不是读入的原始字符串——否则打开 CRLF 文件会被误判为 dirty。`applyLoadedDocument` 在 dispatch 后读取视图文本作快照；启动恢复路径在视图创建后覆盖 `savedSnapshotRef`。
- `isDirty`（state）派生自现有 `updateListener`：`update.state.doc.toString() !== savedSnapshotRef.current`。启动 start 文档时快照即 start 内容，故未动则 `isDirty === false`。
- `isFreshStart = !filePath && !isDirty`。
- `handleSave` 改为返回 `Promise<boolean>`（写入成功返回 true；未命名文档弹另存框、用户取消返回 false），供关闭流程判断。
- 新增 prop `onDirtyChange(dirty: boolean)`：Editor 在 dirty 变化时上报，App 用 ref 保存，供关闭守卫在 `onCloseRequested` 时读取最新值。
- 打开/新建的多窗口决策整体下沉到 Editor：`openFile` 内部判断 `isFreshStart` 决定"当前窗口替换"还是"开新窗口"；新增 `newDocument()`（handle），内部同样判断后决定重置或开新窗口。Editor 已持有 view / filePath / dirty，是天然决策点；App 只负责把菜单与快捷键接到这两个 handle 上。

## 功能设计

### 1. Ctrl+S 及菜单快捷键接线（`App.tsx`）

- 新增 `useEffect`：`window.addEventListener("keydown", handler)`。
  - `Ctrl/Cmd+S` → `preventDefault()` + `editorRef.current?.saveFile()`。
  - `Ctrl/Cmd+O` → `preventDefault()` + `handleOpen()`（走多窗口逻辑）。
  - `Ctrl/Cmd+N` → `preventDefault()` + `handleNew()`（新菜单项）。
  - `Ctrl/Cmd+W` → `preventDefault()` + `requestClose()`（关闭守卫）。
- `menuGroups` 文件组新增"新建"（`Ctrl+N`）；"打开文件/保存/关闭"保留原标签；`关闭` 补上 `action: requestClose`。

### 2. 关闭守卫（每窗口生效，因每窗口跑同一 React app）

- `App.tsx` 注册：`getCurrentWindow().onCloseRequested(async (e) => { e.preventDefault(); await requestClose(); })`。
  - 已核实：`Window.close()` 会发出 `closeRequested` 事件且可被 `preventDefault` 拦截（`@tauri-apps/api` 2.11 window.d.ts）。
  - **实现要点（运行时发现）**：Tauri 的 `onCloseRequested` 包装器在 handler 执行后，若 handler **未**调 `preventDefault`，会自动调用 `window.destroy()`（需要 `core:window:allow-destroy` 权限）。因此守卫**始终** `preventDefault`，真正的关闭统一走 `destroy()`（不重新触发 closeRequested，天然无循环）。
- `requestClose()`：
  - 不 dirty → `await finishClose()`。
  - dirty → 打开 `UnsavedDialog`。
- `finishClose()`：`await` 写 `lastOpenedPath` 后调用 `getCurrentWindow().destroy()`（能力文件需含 `core:window:allow-destroy`）。
- ✕ 按钮（`CustomTitleBar` 现有 `getCurrentWindow().close()`）、Alt+F4、任务栏关闭、菜单"关闭"、Ctrl+W 全部汇入同一路径。
- `UnsavedDialog`（新组件，样式仿现有弹窗/CSS 变量）：标题"未保存的更改"，三按钮：
  - **保存** → `const ok = await editorRef.current?.saveFile()`；`ok` 为 true 才置 allow 标记并 `close()`。
  - **不保存** → 置 allow 标记并 `close()`。
  - **取消** → 仅关闭弹窗。

### 3. 自动保存

- 新 `lib/file-settings.ts`（仿 `citation-settings.ts`，store 文件同为 `settings.json`）：
  - 键 `fileSettings`：`{ autosaveEnabled: boolean, autosaveIntervalSec: number }`，默认 `{ true, 60 }`；`normalizeFileSettings` 兜底非法值。
  - 键 `lastOpenedPath`：string（见"启动恢复"）。
- `SettingsPanel` 新增"文件"区：自动保存开关 + 间隔下拉（15 / 30 / 60 / 120 / 300 秒），沿用引文设置的受控 + 防抖保存模式（App 统一加载/保存）。
- `Editor.tsx` 新增 `autosaveEnabled`、`autosaveIntervalSec` props；`useEffect` 定时器：
  - 仅 `autosaveEnabled && filePath && isDirty` 时执行 `write_file`，成功后更新 `savedSnapshotRef`、清 `isDirty`。
  - 未命名文档（无 `filePath`）跳过。
  - `StatusBar` 短暂显示"已保存 HH:MM"（瞬态提示，2 秒后消失）。

### 4. 启动恢复上次文件

- 写入时机（`Editor.tsx`）：打开、另存为成功后写入 `lastOpenedPath`；`requestClose()` 确认关闭前**再写一次**（保证"最后关闭的文件"），`await` 完成后才 `close()`。
- 读取时机（`App.tsx`）：仅 `getCurrentWindow().label === "main"` 的窗口执行（新开窗口 label 不同，天然跳过）：
  - 读 `lastOpenedPath` → `read_file`。
  - 成功 → `Editor` 以该内容 + 路径启动（新增 `initialFilePath` prop；Editor 挂载后经 `reloadDoc` + `setFilePath` 注入，避开 CodeMirror 一次性创建问题）。
  - 失败（文件被删等）→ 清除 `lastOpenedPath` 记录，回落 start 文档。

### 5. 多窗口（文件-打开 / 文件-新建）

**能力文件**（`src-tauri/capabilities/default.json`）：
- `windows: ["main"]` → `["*"]`（否则新窗口拿不到 dialog/store/log/os/process 等权限）。
- 新增 `core:webview:allow-create-webview-window`（已核实权限名存在于 tauri 2.11）。
- 新增 `core:window:allow-destroy`（关闭守卫的 `destroy()` 需要）。

**文件-打开**（`Editor.tsx` `openFile`）：
- `isFreshStart` → 现状行为：当前窗口弹 `open()` 对话框，选中后替换当前文档内容并 `setFilePath`。
- 否则 → 当前窗口弹 `open()` 对话框；选中后 `new WebviewWindow("doc-" + Date.now(), { url: <当前页面去掉 search 后拼接> + "?action=open&path=" + encodeURIComponent(path), title: "", width: 1200, height: 800, resizable: true, decorations: false, center: true })`。原窗口内容不变。
- 新窗口 `App` 启动分发：读 `window.location.search`，`action=open` → 直接 `read_file(path)` 加载到 `Editor`（不再弹框）。

**文件-新建**（`Editor.tsx` `newDocument`，App 接菜单 `Ctrl+N`）：
- `isFreshStart` → 当前窗口重置为 start 文档（内容已是则无操作）。
- 否则 → `new WebviewWindow` 无 query 参数（新窗口天然是新 start 文档）。

**启动分发总表**（`App.tsx` mount 时读 `window.location.search` + `label`）：

| 条件 | 行为 |
|---|---|
| `label === "main"` 且无 action | 恢复上次文件（失败回退 start） |
| `action=open&path=X` | 直接加载 X |
| 其余（新窗口无 action） | start 文档 |

- URL 用 `window.location` 拼绝对地址，避免相对 URL 在 dev（`http://localhost:1420`）与打包（app 协议）下的解析差异。
- 窗口 label 用时间戳保证唯一；与 `main` 不冲突。
- 每个新窗口自动继承全部行为（守卫/自动保存/快捷键），无需额外接线。

## 行尾（EOL）保留与状态栏切换（用户确认：保留原行尾 + 状态栏切换）

- 背景：CodeMirror 文档内部恒为 LF（创建与插入都会把 CRLF 归一化）。此前保存统一写 LF，会悄悄改写 CRLF 文件的字节（git 整文件 diff），并曾造成"打开即误判未保存"。
- 新 `lib/eol.ts` 纯函数：
  - `detectEol(text)`：含 `\r\n` → `"crlf"`，否则 `"lf"`。必须用**读入的原始字符串**检测（CM 归一化前）。
  - `convertEol(text, eol)`：写盘边界把 LF doc 转成目标行尾（`\n` ↔ `\r\n`）。
- Editor 状态：`fileEol`（`"lf" | "crlf"`，新建/新窗口默认 `"lf"`）+ `savedEolRef`（最近一次打开/保存时的 EOL）。
  - dirty 增加维度：`isDirty = doc !== snapshot || fileEol !== savedEolRef`（切换 EOL 意味着保存时字节会变，与 VS Code 一致标为已修改）。
  - 打开/恢复：`setFileEol(detectEol(原始内容))` + `savedEolRef` 同值 → CRLF 文件打开即干净。
  - 保存/自动保存：写 `convertEol(docText, fileEol)` → CRLF 文件保存后仍是 CRLF；成功后 `savedEolRef = fileEol`。
- `StatusBar` 右侧新增 `LF`/`CRLF` 按钮，点击切换（`handleToggleEol`）。
- pandoc 不受影响（reader 归一化行尾、writer 恒输出 LF）。

## 涉及文件

| 文件 | 改动 |
|---|---|
| `packages/app/src/lib/file-settings.ts` | 新增：`fileSettings` 默认/归一化/存取 + `lastOpenedPath` 存取 + `START_DOC` 常量 |
| `packages/app/src/components/UnsavedDialog.tsx` | 新增：关闭确认模态框 |
| `packages/app/src/components/Editor.tsx` | dirty/快照与 `onDirtyChange`、autosave 定时器、`initialFilePath`、`openFile` 多窗口决策、新增 `newDocument`、`handleSave` 返回 bool、lastOpenedPath 写入 |
| `packages/app/src/App.tsx` | 快捷键、关闭守卫、文件设置加载/保存、启动分发、菜单加"新建"（接 `newDocument`） |
| `packages/app/src/components/SettingsPanel.tsx` | "文件"区：自动保存开关 + 间隔下拉 |
| `packages/app/src/components/StatusBar.tsx` | "已保存"瞬态提示 |
| `src-tauri/capabilities/default.json` | scope `["*"]` + `core:webview:allow-create-webview-window` |
| `packages/app/src/components/CustomTitleBar.tsx` | 基本不动（✕ 已走 `close()`） |

## 测试与验证

- **单测（vitest + jsdom）**：
  - `file-settings`：`normalizeFileSettings` 非法值兜底、缺省值。
  - `Editor`：dirty 判定（改后 true、保存后 false）、`isFreshStart` 判定（start 未动 true；打开文件后 false）。
- **手动验证（`pnpm tauri:dev`）**：
  - Ctrl+S 保存；关闭未保存弹窗三按钮各路径；自动保存开关/间隔生效；启动恢复上次文件；打开/新建多窗口行为；新窗口内 Ctrl+S、关闭守卫仍生效。
  - 全部窗口关闭后 app 退出（Tauri 默认行为，实测确认）。
  - 新窗口 URL+query 在 dev 与 `pnpm tauri:build` 打包产物下都正确。

## 边界与风险

- 关闭时 `lastOpenedPath` 写入为异步：确认关闭路径中先 `await` 写 store 再 `close()`。
- 应用崩溃时记录停留在上次打开的文件（可接受）。
- 文件被外部删除：启动 `read_file` 失败 → 清除记录、回落 start 文档。
- 程序双开（再次启动 exe）：第二个实例同样恢复上次文件——可接受，不做 single-instance（可后续加）。
- 自动保存与手动保存共用 `write_file`，无原子写（现状如此，不扩大范围）。
- 新窗口在 `?action=open` 加载路径失败时：静默回落 start 文档并记录日志。

## 范围外（YAGNI）

- 最近文件列表、文件树/多标签、会话恢复（未保存内容 + 光标/滚动位置）、窗口位置/大小持久化、single-instance。
