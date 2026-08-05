# CodeMirror 搜索面板样式美化 实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 纯 CSS 美化 `@codemirror/search` 搜索面板，使其与应用浅色主题（design tokens）一致。

**Architecture:** 仅修改 `packages/app/src/styles/editor.css`，新增「CodeMirror 搜索面板」小节。所有选择器带 `.cm-editor` 前缀提高特异性——CM 的 base theme 是运行时注入的 `<style>`（在打包 CSS 之后），同优先级规则会被其覆盖。无 TS/逻辑改动，无新增测试（纯样式，验证方式为构建 + 手动目检）。

**Tech Stack:** CSS custom properties（`--bg-surface-muted` / `--accent` / `--border-default` / `--text-*`），CodeMirror 6 base theme 特异性规则。

**前置（已完成）：** `packages/editor/src/editor.ts` 已安装 `search({ top: true })` + `searchKeymap`（2026-08-05 提交 `ec44137` 前已完成，含回归测试）。

---

### Task 1: editor.css 新增搜索面板样式

**Files:**
- Modify: `packages/app/src/styles/editor.css`（在 `/* ── WYSIWYG decoration classes ── */` 小节之前插入）

- [x] **Step 1: 在 editor.css 插入完整 CSS 块**

在 `packages/app/src/styles/editor.css` 第 706 行（`/* ── Status Bar ──` 小节末尾、`/* ── WYSIWYG decoration classes ──` 注释之前）插入：

```css
/* ── CodeMirror Search Panel ────────────────────────── */

.cm-editor .cm-panel.cm-search {
  background: var(--bg-surface-muted);
  border-bottom: 1px solid var(--border-default);
  padding: 8px 12px;
  position: relative;
}

.cm-editor .cm-search {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
}

/* <br> 在 flex 中占满整行，强制查找行与替换行分行 */
.cm-editor .cm-search br {
  flex-basis: 100%;
  height: 0;
}

.cm-editor .cm-search input.cm-textfield {
  background: var(--bg-surface);
  border: 1px solid var(--border-default);
  border-radius: 6px;
  padding: 5px 10px;
  font-size: 12.5px;
  color: var(--text-heading);
  outline: none;
  transition: border-color 0.1s ease, box-shadow 0.1s ease;
}

.cm-editor .cm-search input.cm-textfield:focus {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px rgba(26, 111, 181, 0.15);
}

.cm-editor .cm-search input.cm-textfield::placeholder {
  color: var(--text-secondary);
}

/* 查找框自适应宽度；右边距避开右上角关闭按钮 */
.cm-editor .cm-search input[name="search"] {
  flex: 1 1 180px;
  min-width: 140px;
  margin-right: 24px;
}

.cm-editor .cm-search input[name="replace"] {
  flex: 1 0 120px;
}

.cm-editor .cm-search button.cm-button {
  background: transparent;
  border: none;
  border-radius: 4px;
  padding: 3px 10px;
  font-size: 12px;
  color: var(--text-secondary);
  cursor: pointer;
  transition: background 0.1s ease, color 0.1s ease;
}

.cm-editor .cm-search button.cm-button:hover {
  background: var(--bg-hover);
  color: var(--text-heading);
}

.cm-editor .cm-search button[name="close"] {
  position: absolute;
  top: 4px;
  right: 8px;
  background: transparent;
  border: none;
  font-size: 14px;
  line-height: 1;
  color: var(--text-secondary);
  cursor: pointer;
}

.cm-editor .cm-search button[name="close"]:hover {
  color: var(--text-heading);
}

.cm-editor .cm-search label {
  font-size: 11px;
  color: var(--text-secondary);
}

.cm-editor .cm-search input[type="checkbox"] {
  accent-color: var(--accent);
  margin-right: 2px;
}

/* 匹配高亮：需高于 base theme 的 `.cm-editor.light .cm-searchMatch` (0,3,0)，
   故使用 `.cm-editor .cm-content .cm-line .cm-searchMatch` (0,4,0) */
.cm-editor .cm-content .cm-line .cm-searchMatch {
  background: #FFE58A66;
}

.cm-editor .cm-content .cm-line .cm-searchMatch-selected {
  background: #FFD66680;
}
```

- [x] **Step 2: 构建验证**

Run: `pnpm build`
Expected: vite build 成功，无 CSS 报错（CSS 会被正常打包进产物）。

- [x] **Step 3: 类型检查 + 测试（回归确认）**

Run: `pnpm typecheck && pnpm test`
Expected: 全部通过。注意 app 包存在一个**既有** unhandled error（`ExportDialog` 在 jsdom 下 Tauri `invoke` 拒绝，与本次改动无关，改动前已存在）。

- [ ] **Step 4: 手动目检**

Run: `pnpm dev`，浏览器打开编辑器 → 按 Ctrl+F：
- 面板出现在编辑器顶部：浅灰底（`--bg-surface-muted`）、底部 1px 分隔线、8px 内边距
- 查找框：白底圆角边框，聚焦时 accent 蓝边框 + 浅蓝光晕；占位符浅灰
- 按钮（next/prev/all/replace）：hover 有浅灰背景
- 替换行换行显示在查找行下方
- 输入词后：匹配项为柔和浅金高亮，当前匹配为橙色
- 右上角 × 可关闭，不与查找框重叠

- [x] **Step 5: 提交**

```bash
git add packages/app/src/styles/editor.css
git commit -m "style(app): theme CodeMirror search panel to match app chrome"
```
