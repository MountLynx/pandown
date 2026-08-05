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

### Task 2: VS Code 式可折叠替换框（replace toggle）

用户实测反馈：`<br>` 在 flex 容器中未强制换行（Chromium 不可靠），replace 排进第一行；要求默认收起替换框、对齐 VS Code 检索框 UX。

**Files:**
- Create: `packages/editor/src/replace-toggle.ts`
- Test: `packages/editor/src/replace-toggle.test.ts`
- Modify: `packages/editor/src/editor.ts`（注册 `replaceToggleExtension` + `Alt-r` 绑定）
- Modify: `packages/app/src/styles/editor.css`（替换行收起/展开 + chevron 样式 + padding 调整）

- [x] **Step 1: 写失败测试** `packages/editor/src/replace-toggle.test.ts`

```ts
import { describe, it, expect } from "vitest";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { closeSearchPanel, openSearchPanel } from "@codemirror/search";
import { pandownEditor } from "./editor.ts";

function createView(doc = "hello world") {
  const div = document.createElement("div");
  document.body.append(div);
  const view = new EditorView({
    parent: div,
    state: EditorState.create({ doc, extensions: [pandownEditor()] }),
  });
  return view;
}

function panelEl(view: EditorView): HTMLElement {
  const panel = view.dom.querySelector(".cm-panel.cm-search");
  if (!panel) throw new Error("search panel not open");
  return panel as HTMLElement;
}

describe("pandownEditor replace toggle", () => {
  it("injects a chevron toggle into the search panel, collapsed by default", () => {
    const view = createView();
    openSearchPanel(view);
    const panel = panelEl(view);
    expect(panel.querySelector(".cm-pandown-replace-toggle")).not.toBeNull();
    expect(panel.classList.contains("cm-pandown-replace-open")).toBe(false);
    view.destroy();
  });

  it("clicking the toggle expands the replace row and focuses the replace field", () => {
    const view = createView();
    openSearchPanel(view);
    const panel = panelEl(view);
    const toggle = panel.querySelector<HTMLButtonElement>(
      ".cm-pandown-replace-toggle",
    )!;
    toggle.click();
    expect(panel.classList.contains("cm-pandown-replace-open")).toBe(true);
    expect(document.activeElement).toBe(
      panel.querySelector('input[name="replace"]'),
    );
    view.destroy();
  });

  it("clicking again collapses and refocuses the search field", () => {
    const view = createView();
    openSearchPanel(view);
    const panel = panelEl(view);
    const toggle = panel.querySelector<HTMLButtonElement>(
      ".cm-pandown-replace-toggle",
    )!;
    toggle.click();
    toggle.click();
    expect(panel.classList.contains("cm-pandown-replace-open")).toBe(false);
    expect(document.activeElement).toBe(
      panel.querySelector('input[name="search"]'),
    );
    view.destroy();
  });

  it("reopening the panel starts collapsed with a fresh toggle", () => {
    const view = createView();
    openSearchPanel(view);
    const panel = panelEl(view);
    const toggle = panel.querySelector<HTMLButtonElement>(
      ".cm-pandown-replace-toggle",
    )!;
    toggle.click();
    expect(panel.classList.contains("cm-pandown-replace-open")).toBe(true);
    closeSearchPanel(view);
    openSearchPanel(view);
    const fresh = panelEl(view);
    expect(fresh.classList.contains("cm-pandown-replace-open")).toBe(false);
    expect(fresh.querySelector(".cm-pandown-replace-toggle")).not.toBeNull();
    view.destroy();
  });

  it("Alt+R toggles the replace row from the editor", () => {
    const view = createView();
    openSearchPanel(view);
    const panel = panelEl(view);
    view.contentDOM.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "r",
        altKey: true,
        bubbles: true,
        cancelable: true,
      }),
    );
    expect(panel.classList.contains("cm-pandown-replace-open")).toBe(true);
    view.destroy();
  });
});
```

- [x] **Step 2: 运行测试确认失败**

Run: `pnpm vitest run --environment jsdom src/replace-toggle.test.ts`（在 `packages/editor/` 下）
Expected: FAIL — `panel.querySelector(".cm-pandown-replace-toggle")` 为 null（功能未实现）

- [x] **Step 3: 实现** `packages/editor/src/replace-toggle.ts`

```ts
import { EditorView, ViewPlugin } from "@codemirror/view";

/**
 * VS Code 风格「替换框」开关：在搜索面板查找框右侧注入一个 chevron 按钮，
 * 默认收起替换行（`cm-pandown-replace-open` 类控制展开），展开时自动聚焦
 * 替换框、收起时聚焦回查找框。面板关闭/重开时重置为收起态。
 */
const PANEL_SELECTOR = ".cm-panel.cm-search";
const OPEN_CLASS = "cm-pandown-replace-open";

class ReplaceToggle {
  private panel: HTMLElement | null = null;
  private toggleBtn: HTMLButtonElement | null = null;

  private onPanelKeydown = (e: KeyboardEvent) => {
    if (e.altKey && (e.key === "r" || e.key === "R")) {
      e.preventDefault();
      this.toggle();
    }
  };

  update() {
    const panel = this.panel;
    if (!panel) return;
    // 面板 DOM 被 CM 重建（重开）时 class 不会残留，天然重置为收起态。
  }

  /** 切换替换行展开状态；面板未打开时返回 false（供 Alt-R keymap 回落）。 */
  toggle(): boolean {
    const panel = this.panel;
    if (!panel) return false;
    const open = !panel.classList.contains(OPEN_CLASS);
    panel.classList.toggle(OPEN_CLASS, open);
    const target = panel.querySelector<HTMLInputElement>(
      open ? 'input[name="replace"]' : 'input[name="search"]',
    );
    target?.focus();
    return true;
  }

  private buildToggle(panel: HTMLElement): HTMLButtonElement {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "cm-pandown-replace-toggle";
    btn.title = "展开/收起替换框 (Alt+R)";
    btn.setAttribute("aria-label", "展开/收起替换框");
    btn.textContent = "▾";
    btn.addEventListener("click", () => this.toggle());
    panel.querySelector('input[name="search"]')?.after(btn);
    return btn;
  }

  private teardown() {
    this.panel?.removeEventListener("keydown", this.onPanelKeydown);
    this.toggleBtn?.remove();
    this.toggleBtn = null;
  }

  destroy() {
    this.teardown();
    this.panel = null;
  }
}

export const replaceToggleExtension = ViewPlugin.fromClass(ReplaceToggle, {
  update(plugin, update) {
    const panel = update.view.dom.querySelector<HTMLElement>(PANEL_SELECTOR);
    if (panel === plugin["panel"]) return;
    plugin["teardown"]();
    plugin["panel"] = panel;
    if (!panel) return;
    panel.addEventListener("keydown", plugin["onPanelKeydown"]);
    plugin["toggleBtn"] = plugin["buildToggle"](panel);
  },
});

/** Alt+R：切换替换行（编辑器焦点下走 CM keymap；面板内由面板级 keydown 处理）。 */
export function toggleReplaceRow(view: EditorView): boolean {
  const plugin = view.plugin(replaceToggleExtension);
  return plugin ? plugin.toggle() : false;
}
```

注：`ViewPlugin.fromClass` 第二参数为配置对象，其中 `update` 是接收 (plugin, update) 的回调；插件实例上的私有字段通过类方法访问（此处用实例方法 + 配置回调的组合——若 TS 对私有字段访问报错，把 `update`/`teardown`/`buildToggle`/`onPanelKeydown` 改为公共方法或把面板查找逻辑放进 `update` 方法内，以 typecheck 通过为准）。

- [x] **Step 4: 接线** `packages/editor/src/editor.ts`

```ts
import { replaceToggleExtension, toggleReplaceRow } from "./replace-toggle.ts";
// ...
    search({ top: true }),
    keymap.of(searchKeymap),
    replaceToggleExtension,
    // ...（wysiwygExtension 等保持原样）
    keymap.of([
      { key: "Enter", run: handleTableEnter },
      { key: "Alt-r", run: toggleReplaceRow },
      // ...Tab 处理保持原样
    ]),
```

- [x] **Step 5: CSS 调整** `packages/app/src/styles/editor.css`（CodeMirror Search Panel 小节内）

把 `.cm-editor .cm-panel.cm-search` 的 padding 改为 `8px 28px 8px 12px`；删除 `<br>` 的 `flex-basis: 100%` 规则与查找框的 `margin-right: 24px`；新增：

```css
/* 替换行默认收起（VS Code 式），由替换开关按钮切换展开 */
.cm-editor .cm-search br,
.cm-editor .cm-search input[name="replace"],
.cm-editor .cm-search button[name="replace"],
.cm-editor .cm-search button[name="replaceAll"] {
  display: none;
}

.cm-editor .cm-search.cm-pandown-replace-open input[name="replace"] {
  display: block;
  /* 自身占满整行：flex 下标准换行，不依赖 <br> */
  flex-basis: 100%;
}

.cm-editor .cm-search.cm-pandown-replace-open button[name="replace"],
.cm-editor .cm-search.cm-pandown-replace-open button[name="replaceAll"] {
  display: block;
}

.cm-editor .cm-search .cm-pandown-replace-toggle {
  background: transparent;
  border: none;
  padding: 2px 6px;
  margin: 0;
  font-size: 10px;
  line-height: 1;
  color: var(--text-secondary);
  cursor: pointer;
  border-radius: 3px;
  transition: background 0.1s ease, color 0.1s ease, transform 0.1s ease;
}

.cm-editor .cm-search .cm-pandown-replace-toggle:hover {
  background: var(--bg-hover);
  color: var(--text-heading);
}

.cm-editor .cm-search .cm-pandown-replace-toggle:focus-visible {
  outline: 1px solid var(--accent);
}

.cm-editor .cm-search.cm-pandown-replace-open .cm-pandown-replace-toggle {
  color: var(--accent);
  transform: rotate(180deg);
}
```

同时给 `.cm-editor .cm-search input.cm-textfield`、`button.cm-button`、`label`、`input[type="checkbox"]` 补 `margin: 0`（中和 base theme 的 `.2em/.6em` 边距，间距统一由 `gap` 控制）。

- [x] **Step 6: 运行测试确认通过**

Run: `pnpm vitest run --environment jsdom src/replace-toggle.test.ts src/editor.test.ts`（在 `packages/editor/` 下）
Expected: PASS（5 个新测试 + 既有搜索测试）

- [ ] **Step 7: 回归 + 提交**

```bash
pnpm typecheck          # 全 workspace
pnpm build              # CSS 打包验证
pnpm test               # 全量（app 包既有 2 个 jsdom/Tauri 噪音错误，非本次引入）
git add packages/editor/src/replace-toggle.ts packages/editor/src/replace-toggle.test.ts packages/editor/src/editor.ts packages/app/src/styles/editor.css
git commit -m "feat(editor): VS Code-style collapsible replace row in search panel"
```

