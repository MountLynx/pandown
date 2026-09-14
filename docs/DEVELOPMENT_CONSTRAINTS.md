# Pandown 开发约束

## 渲染一致性

预览渲染器和 CSS 必须与 pandoc 的 HTML5 输出保持一致。
以下源文件和模板是**规范标准**，所有渲染逻辑和样式以此为基准。

---

## 一、Pandoc 规范源文件

### 1.1 HTML 写入器

```
pandoc/src/Text/Pandoc/Writers/HTML.hs
```

AST 节点到 HTML 标签的转换规则。关键函数：

| 函数 | 作用 |
|---|---|
| `blockToHtmlInner` | 块级元素转换（Header, Para, BlockQuote, Table, CodeBlock, List 等） |
| `inlineToHtml` | 行内元素转换（Emph, Strong, Strikeout, Superscript, Subscript, Code, Link, Image, Math, Cite, Span, SmallCaps 等） |
| `tableToHtml` | 表格转换（`<table>` / `<thead>` / `<tbody>` 结构） |
| `pandocToHtml` | 顶层入口 |

**对照要点：**
- 每个 AST 节点产出的 HTML 标签和属性
- `Plain` 不输出 `<p>` 标签（仅有内联内容）
- `SoftBreak` → 空格
- `LineBreak` → `<br>`
- `Span` → 带 class 的 `<span>`
- `SmallCaps` → `<span class="smallcaps">`
- `Math` → `<span class="math inline">\(...\)</span>` 或 `<div class="math display">\[...\]</div>`
- `Cite` → `<span class="citation">` 等 CSL 相关 class

### 1.2 Markdown 读取器

```
pandoc/src/Text/Pandoc/Readers/Markdown.hs
```

Markdown 语法解析规则。关键函数：

| 函数 | 作用 |
|---|---|
| `superscript` / `subscript` | 上下标解析：`^text^` / `~text~`，需启用 `Ext_superscript` / `Ext_subscript` 扩展 |
| `codeBlockFenced` / `codeBlockIndented` | 代码块解析 |
| `rawHtmlInline` / `rawHtmlBlocks` | 原始 HTML 透传 |
| `mathInline` / `mathDisplay` | 行内/块级公式 |
| `table` | GFM pipe table 解析 |

**对照要点：**
- 上下标 `^text^` / `~text~` 要求标记与内容之间**无空格**（`litBetweenNoSpace`）
- 原始 HTML 透传到输出（不转义）
- **预览侧有意偏差（2026-09-14）**：预览对原始 HTML 采用**白名单透传**（`preview-renderer/whitelist.ts`，首批 `<br>`、`<u>`、`<mark>`、`<span style="color:…">`），白名单外一律转义为文字显示——pandoc 是全量透传，这是为 webview 安全与行为可预期性做出的差异。白名单 HTML 的渲染输出与 pandoc 一致；注意 pandoc 导出 **Word/PDF 时会丢弃 raw HTML**（pandoc 固有行为），HTML 样式只在 HTML 系输出生效。编辑器侧对全量 HTML 语法着色（lang-markdown 默认嵌套 htmlTagLanguage + `highlight.ts` 的 tagName/attributeName/attributeValue 样式），高亮不代表白名单支持

---

## 二、CSS 与模板规范

### 2.1 默认样式表

```
pandoc/data/templates/styles.html
```

Pandoc `--standalone` 输出时默认注入的 CSS。215 行，包含：

| 区块 | 关键规则 |
|---|---|
| `html` / `body` | `color: #1a1a1a; background: #fdfdfd; max-width: 36em（默认）`，`hyphens: auto; text-rendering: optimizeLegibility; font-kerning: normal` |
| 响应式 | `@media (max-width: 600px)` — 缩小字号和内边距 |
| 打印 | `@media print` — 黑白背景，孤儿/寡行控制 |
| `h1`–`h6` | `margin-top: 1.4em`，h5 斜体，h6 正常字重 |
| `a` | 默认颜色与正文相同（`#1a1a1a`） |
| `code` | `font-size: 85%`，可选 `background-color` |
| `blockquote` | `margin: 1em 0 1em 1.7em; padding-left: 1em; border-left: 2px solid #e6e6e6; color: #606060` |
| `table` | `display: block; overflow-x: auto`，`tbody` 上下边框，`th` 仅 `border-top` |
| `hr` | `border-top: 1px solid #1a1a1a` |
| `.display.math` | `text-align: center; margin: 0.5rem auto` |
| `span.smallcaps` | `font-variant: small-caps` |
| `.sourceCode` | 语法高亮容器，`background: transparent` |

### 2.2 默认 HTML5 模板

```
pandoc/data/templates/default.html5
```

Pandoc `--standalone` 输出的 HTML 骨架。70 行，包含：

- `<header>` 标签含标题元信息
- `<article>` 或 `<main>` 包裹正文
- `<nav id="TOC">` 目录（可选）
- 模板变量插值点（`$body$`, `$title$`, `$date$` 等）

---

## 三、预览渲染器（`packages/editor/src/preview-renderer/`）

### 3.1 文件职责

| 文件 | 对应 pandoc 模块 | 职责 |
|---|---|---|
| `inline.ts` | `inlineToHtml` in HTML.hs | 内联节点 → HTML |
| `block.ts` | `blockToHtmlInner` in HTML.hs | 块级节点 → HTML |
| `render.ts` | `pandocToHtml` in HTML.hs | 主入口 |
| `template.ts` | `default.html5` | HTML 骨架 |

### 3.2 节点映射

**内联节点（inline.ts）：**

| Lezer 节点 | HTML | 对应 pandoc Inline 构造器 |
|---|---|---|
| `StrongEmphasis` | `<strong>` | `Strong` |
| `Emphasis` | `<em>` | `Emph` |
| `Strikethrough` | `<del>` | `Strikeout` |
| `InlineCode` | `<code>` | `Code` |
| `Link` | `<a href>` | `Link` |
| `Image` | `<img>` | `Image` |
| `Superscript` | `<sup>` | `Superscript` |
| `Subscript` | `<sub>` | `Subscript` |
| `HardBreak` | `<br>` | `LineBreak` |
| `SoftBreak` | 空格 | `SoftBreak` |
| `Citation` | `<span class="citation">` | `Cite` (占位) |
| Math (inline) | `<span class="math inline">` | `Math InlineMath` |
| Math (display) | `<div class="math display">` | `Math DisplayMath` |

**块级节点（block.ts）：**

| Lezer 节点 | HTML | 对应 pandoc Block 构造器 |
|---|---|---|
| `ATXHeading1-6` / `SetextHeading1-2` | `<h1-h6>` | `Header` |
| `Paragraph` | `<p>` | `Para` |
| `Blockquote` | `<blockquote>` | `BlockQuote` |
| `FencedCode` / `CodeBlock` | `<pre><code>` | `CodeBlock` |
| `HorizontalRule` | `<hr>` | `HorizontalRule` |
| `BulletList` + `ListItem` | `<ul><li>` | `BulletList` |
| `OrderedList` + `ListItem` | `<ol><li>` | `OrderedList` |
| `Table` | `<table><thead><tbody>` | `Table` |

---

## 四、CSS 文件职责

| 文件 | 用途 | 对应 pandoc 模板 |
|---|---|---|
| `packages/app/src/styles/preview.css` | 预览渲染器 + pandoc `--css` 导出共用 | `styles.html` + `default.html5` |
| `packages/app/src/styles/editor.css` | 编辑器界面 UI 样式（标题栏、菜单、侧栏等） | — |

**约束：** `preview.css` 的样式必须与 pandoc `styles.html` 的输出兼容。
预览渲染器的 HTML 结构和 pandoc `--standalone` 输出使用同一套 CSS。

---

## 五、对齐检查清单

修改渲染器或 CSS 前对照：

- [ ] `h1`–`h6` 标签和样式与 pandoc `Header` 输出一致
- [ ] `p` 标签仅包裹 `Para`（不包裹 `Plain`）
- [ ] `blockquote` 的边距、边框、颜色与 `styles.html` 一致
- [ ] `table` 使用 `display: block; overflow-x: auto`（pandoc 默认）
- [ ] `tbody` 有上/下边框，`th` 只有 `border-top`
- [ ] `code` 字号 `85%`，`pre` 内 `code` 无背景
- [ ] `hr` 颜色 `#1a1a1a`
- [ ] `a` 颜色为蓝色（预览可读性需要，与 pandoc 默认不同）
- [ ] `body` 使用 `hyphens: auto; text-rendering: optimizeLegibility`
- [ ] `@media (max-width: 600px)` 响应式规则存在
- [ ] `@media print` 打印规则存在
- [ ] `.display.math` 存在且 `text-align: center`
- [ ] `span.smallcaps` 存在且 `font-variant: small-caps`
