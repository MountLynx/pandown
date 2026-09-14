# 白名单 HTML 支持设计

- 日期：2026-09-14
- 状态：设计已确认，spec 待用户审阅
- 相关代码：`packages/editor/src/preview-renderer/render.ts`、`packages/editor/src/editor.ts`、`packages/editor/src/highlight.ts`、`docs/DEVELOPMENT_CONSTRAINTS.md`

## 背景与需求

用户希望在 Markdown 源文档中直接写 HTML 来实现 Markdown/pandoc 语法不原生支持的排版效果（如彩色文字、下划线、高亮、强制换行）。现状：

- **实时预览**：`preview-renderer/render.ts` 的 markdown-it 配置为 `html: false`，源文档中的 HTML 被转义为纯文本显示（与 pandoc 行为不一致——`DEVELOPMENT_CONSTRAINTS.md` §1.1 明确 pandoc 对 `rawHtmlInline`/`rawHtmlBlocks` 是透传不转义，这是本次顺带修复的 parity 偏差）
- **编辑器**：编辑器基于 `@codemirror/lang-markdown`（@lezer/markdown 已原生产出 `HTMLBlock`/`HTMLTag` 语法树节点，HTML 标签自动补全默认开启），但未配置嵌套 HTML 高亮语言（`htmlTagLanguage` 缺省为 `htmlNoMatch`），标签无语法着色
- **导出**：pandoc 本来就透传 HTML，无需改动

## 用户确认的关键决策

| 决策点 | 结论 |
|---|---|
| 支持形态 | **白名单**：只渲染白名单内的 HTML，白名单外的维持现状（显示为原始文字，不渲染也不吞掉） |
| 白名单原则 | 常用但 **Markdown/pandoc 语法不原生支持**的效果；已有原生语法的（删除线、上下标、加粗等）不收 |
| 首批白名单 | `<br>`（含 `<br/>`）、`<u>…</u>`、`<mark>…</mark>`、`<span style="color: …">…</span>` |
| span 的 style | 仅允许 `color` 一条声明（**尾随 `;`/空白容忍**——用户习惯 `style="color: blue;"`；分号后再出现任何声明即拒绝，2026-09-14 修正）；色值只做字符集限制（非空，排除引号、`<`、`>`、分号），**不校验是否为合法颜色**——非法值由浏览器忽略，行为与 pandoc/浏览器一致；名称、#hex、rgb()/rgba()/hsl() 均可写；标签与属性大小写不敏感（`/i` 正则） |
| 开闭配对 | 不做配对校验（逐 tag 校验，与 markdown-it/html_inline 语义一致）；未闭合 `<span>` 的样式影响限于所在段落（浏览器在块元素闭合处自动闭合） |
| 未命中白名单 | 维持 `html: false` 的转义显示行为，可预期、可发现 |
| 编辑器高亮 | 对所有 HTML 语法着色（源码视图常规做法，不代表全部支持渲染）；lang-markdown 默认嵌套 HTML 语言已开启（实现时确认无需新增依赖），只补 `highlight.ts` 高亮样式 |
| 消毒 | 不需要独立 sanitizer——白名单即消毒，`<script>`/`on*` 事件属性/`javascript:` 天然进不来 |
| 预期管理 | pandoc 导出 **Word/PDF 时会丢弃 raw HTML**（pandoc 固有行为），HTML 样式只在 HTML 系输出生效 |

## 架构与数据流

### 白名单模块（新文件 `packages/editor/src/preview-renderer/whitelist.ts`）

一个导出的数据表 + 校验函数，后续扩充只改一处：

```ts
// 每个条目 = 一组正则（开标签/闭标签/自闭合），命名供测试与文档引用
export const htmlWhitelist: HtmlWhitelistEntry[] = [
  { name: "br", patterns: [/^<br\s*\/?>$/i] },
  { name: "u", patterns: [/^<u>$/i, /^<\/u>$/i] },
  { name: "mark", patterns: [/^<mark>$/i, /^<\/mark>$/i] },
  { name: "span-color", patterns: [spanColorOpen, /^<\/span>$/i] },
];
export function isWhitelistedHtml(text: string): boolean;
```

`spanColorOpen` 匹配 `<span style="color: 值">`（双/单引号、`=` 两侧空格、冒号后空格均容忍；值字符集排除引号、`<`、`>`、分号，并要求非空；值尾可跟 `;`/空白）。

### 预览侧（`packages/editor/src/preview-renderer/render.ts`）

- markdown-it 配置 `html: false` → `html: true`
- 覆盖 `html_inline` 渲染规则：`token.content` 命中 `isWhitelistedHtml` → 原样输出；否则 → `md.utils.escapeHtml` 转义（即今天的行为）
- **同时覆盖 `html_block` 渲染规则：一律转义**——`html: true` 后 markdown-it 会把独立成行的块级 HTML（`<div>` 等）识别为 `html_block` token，缺省渲染规则会原样输出；白名单首批无块级条目，故块级 HTML 一律转义显示，维持"未命中白名单显示原文"
- 首批白名单全为行内标签，**不启用块级白名单**：滚动同步的 `annotateLineData`（`LINE_DATA_TOKEN_TYPES`）与 `renderLineText` 选区列映射逻辑均无需改动；`<br>`/`<span>` 渲染后 textContent 不含标签文字，与列映射的逐字对齐保持一致（由测试锁定）
- `wrapInlineLines` 对真实 `html_inline` token 中性处理（无 `_open`/`_close` 后缀，不改变嵌套深度），已兼容

### 编辑器侧（`packages/editor`）

> 实现修正：lang-markdown 6.5.x 的 `htmlTagLanguage` **默认已是** `html({ matchClosingTags: false })`，嵌套 HTML 解析与自动补全本就开启，无需新增依赖、无需改 `editor.ts`——真正缺的只是高亮样式。

| 文件 | 改动 |
|---|---|
| `packages/editor/src/highlight.ts` | 新增 `t.tagName`/`t.attributeName`/`t.attributeValue` 三条样式，色值沿用现有配色体系（链接蓝 `#1A6FB5`、静默灰 `#9E9E9E`、引用绿 `#5cb85c`） |
| `packages/editor/src/editor.test.ts` | 新增 HTML 语法套件：嵌套解析（`resolveInner` 断言 TagName/OpenTag/Element、AttributeName/AttributeValue，`ensureSyntaxTree` 强制完整解析；注意 overlay mount 不被 `tree.iterate()` 遍历）与 `highlightTree` 高亮着色断言 |

### 文档

| 文件 | 改动 |
|---|---|
| `docs/DEVELOPMENT_CONSTRAINTS.md` | 记录预览对 raw HTML 采用白名单透传（与 pandoc 的全量透传存在**有意偏差**及原因：webview 安全 + 可预期性）；补 Word/PDF 导出丢弃 raw HTML 的说明 |

## 不改的部分

- **导出命令**（`src-tauri/src/commands/export.rs`/`preview.rs`）：pandoc 原生透传，不动
- **preview.css**：零改动——`mark`/`u`/`br` 用浏览器默认样式，恰与 pandoc HTML 输出在浏览器中的表现一致
- **wysiwyg 引擎**：首版不在编辑器内隐藏/渲染 HTML 标签。**2026-09-14 追加（用户确认）**：编辑器是"带样式源码"模式（加粗/斜体等内容带样式），故新增 `HTMLTag` 渲染器（`wysiwyg/html-renderers.ts`）——白名单开标签淡显、内部文字着样式（span 颜色内联 style，u/mark 用 `cm-pandown-underline`/`cm-pandown-mark` 类，样式在 app editor.css）；同名标签深度计数配对，未闭合降级为只淡显；`<br>` 不处理（需 widget 替换，后续再说）

## 测试

| 文件 | 用例 |
|---|---|
| `whitelist.test.ts`（新） | 命中：`<br>`/`<br/>`/`<u>`/`</u>`/`<mark>`/`</mark>`/`<span style="color:red">`（双单引号、空格变体、hex/rgb()/hsl() 值、大小写）；拒绝：`<script>`、`<img onerror=…>`、`<span style="color:red;font-size:40px">`（分号）、空色值、`<div>`、`<font>` |
| `render.test.ts`（补） | `<span style>` 彩色 span 原样输出、`<mark>`/`<u>`/`<br>` 渲染、未白名单行内标签转义为文字、块级 HTML（`<div>` 独立成行）转义不渲染、`renderLineText` 列映射对齐、白名单 HTML 与 pandoc 输出一致（parity） |
| `editor.test.ts`（补） | 源码含 HTML 标签时语法树出现 `HTMLTag` 节点、高亮 class 生效 |
