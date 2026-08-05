# CodeMirror 搜索面板样式美化设计

- 日期：2026-08-05
- 状态：已批准（用户确认：走「美化 CodeMirror 面板」方向，不做侧边栏搜索框）
- 前置：2026-08-05 已为 `pandownEditor()` 安装 `@codemirror/search`（`search({ top: true })` + `searchKeymap`），Ctrl+F 不再落到 WebView 原生查找

## 背景与问题

Ctrl+F 已修复为打开 CodeMirror 搜索面板，但默认样式简陋：裸浏览器输入框、挤在一起的小按钮、纯黄 `#ffff0054` 高亮刺眼，与应用的浅色主题（`--bg-surface-muted` / `--accent: #1A6FB5` / 12px 圆角按钮语言）不搭。

## 用户确认的关键决策

| 决策点 | 结论 |
|---|---|
| 方向 | **纯 CSS 美化 CM 面板**（用户从「美化面板」与「侧边栏搜索框」中选择了前者） |
| 改动范围 | 仅 `packages/app/src/styles/editor.css`，零 TS/零逻辑改动 |
| 优先级 | 用 `.cm-editor` 前缀提高特异性（CM base theme 运行时注入 `<style>` 在打包 CSS 之后，同优先级会被覆盖） |
| 匹配计数 | CM 默认面板无可见计数（"1/5"），不额外加插件实现 |
| 替换功能 | 保持默认（readOnly 时隐藏），不增删 |

## 样式设计（editor.css 新增「CodeMirror 搜索面板」小节）

面板 DOM（已从 `@codemirror/search` dist 源码核实）：

```
.cm-panel.cm-search
  └─ div.cm-search
      ├─ input.cm-textfield[name=search]
      ├─ button.cm-button[name=next|prev|select]
      ├─ label > input[type=checkbox] (case / re / word)
      ├─ <br>
      ├─ input.cm-textfield[name=replace] + button.cm-button[name=replace|replaceAll]
      └─ button[name=close] "×"
```

| 选择器 | 规则 |
|---|---|
| `.cm-editor .cm-panel.cm-search` | 背景 `--bg-surface-muted`；底部 `1px solid --border-default`；`padding: 8px 12px`；`position: relative` |
| `.cm-editor .cm-search` | `display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px` |
| `.cm-editor .cm-search br` | `flex-basis: 100%; height: 0` → 替换行强制换行 |
| `input.cm-textfield[name=search]` | `flex: 1 1 180px`；白底 `--bg-surface`；`1px solid --border-default`；`border-radius: 6px`；`padding: 5px 10px`；`font-size: 12.5px`；`color: --text-heading`；`:focus` 边框 `--accent` + `box-shadow: 0 0 0 3px rgba(26,111,181,.15)`；`::placeholder` 用 `--text-secondary` |
| `input.cm-textfield[name=replace]` | 同款，`flex: 1 0 120px` |
| `button.cm-button` | 透明底、`border-radius: 4px`、`padding: 3px 10px`、`font-size: 12px`、`color: --text-secondary`；hover → `--bg-hover` + `--text-heading`（与状态栏按钮语言一致） |
| `button[name=close]` | 淡色 `--text-secondary` ✕；hover → `--text-heading` |
| `label` | `font-size: 11px; color: --text-secondary`；checkbox `accent-color: var(--accent)` |
| `.cm-editor .cm-searchMatch` | `background: #FFE58A66`（柔和浅金，替代刺眼纯黄） |
| `.cm-editor .cm-searchMatch-selected` | `background: #FFD66680`（橙色系当前匹配） |

## 涉及文件

| 文件 | 改动 |
|---|---|
| `packages/app/src/styles/editor.css` | 新增「CodeMirror 搜索面板」小节（WYSIWYG 小节之前），约 50 行 |

## 范围外（YAGNI）

- 侧边栏搜索框（用户已选择不做的方向）
- 可见匹配计数、搜索历史（CM 默认无，需插件）
- 深色主题适配（应用目前仅浅色主题）
- 面板行为改动（默认面板结构、键盘交互 F3/Mod-g 保持原样）

## 追加（2026-08-05）：VS Code 式可折叠替换框

用户实测反馈：flex 布局下 `<br>` 未按预期强制换行（Chromium 对 flex 容器内 `<br>` 的处理不可靠），replace 输入框排进了第一行。用户要求默认收起替换框，交互对齐 VS Code 检索框。

| 决策点 | 结论 |
|---|---|
| 默认状态 | 替换行（`<br>`、replace 输入框、replace/replaceAll 按钮）默认 `display: none` |
| 展开开关 | 查找框右侧注入 chevron 按钮（VS Code 同位置：查找框与关闭 × 之间），点击展开/收起；展开时自动聚焦替换框，收起时聚焦回查找框；chevron 展开态旋转 180° + accent 色 |
| 实现位置 | `packages/editor/src/replace-toggle.ts` 的 `ViewPlugin`（框架无关，注入按钮 + 切换 `cm-pandown-replace-open` 类 + 焦点管理）；视觉样式在 app 的 `editor.css` |
| 快捷键 | Alt+R 切换（VS Code 同款）：编辑器焦点由 CM keymap 处理；搜索面板内焦点由面板级 keydown 监听处理 |
| 面板重开 | 重置为收起态 |
| 换行修复 | 替换行独立成行改用 replace 输入框自身 `flex-basis: 100%`（flex 标准手法，不依赖 `<br>`；`<br>` 恒 `display: none`） |
| 关闭按钮避让 | 面板 `padding-right` 改为 28px（替代原查找框 `margin-right: 24px` workaround），关闭 × 不再压住输入框 |

涉及文件追加：`packages/editor/src/replace-toggle.ts`（新建）、`packages/editor/src/replace-toggle.test.ts`（新建）、`packages/editor/src/editor.ts`（注册扩展 + Alt-r 绑定）、`packages/app/src/styles/editor.css`（替换行收起/展开 + chevron 样式 + padding 调整）。

