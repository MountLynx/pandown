/** CSS string for preview rendering. Injected into Shadow DOM and pandoc --css export. */
export const previewCss = `/* ── Pandown Preview / Export Shared Styles ──────────── */
/* Aligned with pandoc's default HTML5 output (styles.html + default.html5). */

html { color: #1a1a1a; background-color: #fdfdfd; }

/* 选区联动强调（CSS Custom Highlight API）：编辑区选中 → 预览对应文字。
   由 app 侧 CSS.highlights 注册同名 Highlight；旧引擎无此 API 时该规则
   不生效（app 降级为整行行内样式）。颜色用 --selection-highlight——与
   编辑器选区色一致，比专注模式的 --focus-highlight 更深，可同时开启。 */
::highlight(pandown-selection-map) {
  background-color: var(--selection-highlight);
}

body {
  /* --font-body 由设置页合成；独立导出时变量不存在，落回内置栈 */
  font-family: var(--font-body, "Noto Sans SC Variable", "Noto Sans SC",
               "Noto Sans CJK SC", "Segoe UI", sans-serif);
  font-size: 16px; line-height: 1.65; color: #1a1a1a;
  max-width: 780px; margin: 0 auto; padding: 24px 50px;
  hyphens: auto; overflow-wrap: break-word;
  text-rendering: optimizeLegibility; font-kerning: normal;
}

/* 实时预览注入 ShadowRoot 时 <body> 标签被 fragment 解析丢弃，body 规则
   匹配不到元素——字体经 :host（宿主元素）继承进 shadow 内容。导出场景
   :host 不匹配任何元素，无副作用。 */
:host {
  font-family: var(--font-body, "Noto Sans SC Variable", "Noto Sans SC",
               "Noto Sans CJK SC", "Segoe UI", sans-serif);
}

@media (max-width: 600px) {
  body { font-size: 0.9em; padding: 12px; }
  h1 { font-size: 1.8em; }
}

@media print {
  html { background-color: white; }
  body { background-color: transparent; color: black; }
  p, h2, h3 { orphans: 3; widows: 3; }
  h2, h3, h4 { page-break-after: avoid; }
}

h1, h2, h3, h4, h5, h6 { margin-top: 1.4em; font-weight: 700; }
h1 { font-size: 2em; } h2 { font-size: 1.5em; } h3 { font-size: 1.25em; }
h4 { font-size: 1.1em; } h5 { font-size: 1em; font-style: italic; }
h6 { font-size: 0.9em; font-weight: normal; }

p { margin: 1em 0; }
strong { font-weight: 700; }
em { font-style: italic; }
del { text-decoration: line-through; }

a { color: #1a6fb5; text-decoration: underline; }
a:hover { text-decoration: none; }

img { max-width: 100%; }
svg { height: auto; max-width: 100%; }

code {
  font-family: "JetBrains Mono", Menlo, Monaco, Consolas, "Lucida Console", monospace;
  font-size: 85%; background: #f5f5f5;
  padding: 0.2em 0.4em; border-radius: 3px; hyphens: manual;
}
pre { margin: 1em 0; background: #f5f5f5; padding: 1em; overflow-x: auto; border-radius: 4px; }
pre code { padding: 0; overflow: visible; overflow-wrap: normal; background: none; border-radius: 0; }

blockquote {
  margin: 1em 0 1em 1.7em; padding-left: 1em;
  border-left: 2px solid #e6e6e6; color: #606060; font-style: italic;
}

ul, ol { padding-left: 1.7em; margin-top: 1em; }
li { margin: 0.2em 0; }
li > ul, li > ol { margin-top: 0; }

hr { border: none; border-top: 1px solid #1a1a1a; height: 1px; margin: 1em 0; }

table { margin: 1em 0; border-collapse: collapse; width: 100%; overflow-x: auto; display: block; font-variant-numeric: lining-nums tabular-nums; }
table caption { margin-bottom: 0.75em; }
tbody { margin-top: 0.5em; border-top: 1px solid #1a1a1a; border-bottom: 1px solid #1a1a1a; }
th { border-top: 1px solid #1a1a1a; padding: 0.25em 0.5em; font-weight: 600; }
td { padding: 0.125em 0.5em 0.25em; }

sup { font-size: 0.8em; vertical-align: super; }
sub { font-size: 0.8em; vertical-align: sub; }
.citation { color: #1a6fb5; }
.references { margin-top: 2em; padding-top: 1em; border-top: 1px solid #e6e6e6; }
.csl-entry { margin-bottom: 0.8em; }

.math { overflow-x: auto; }
.display.math { display: block; text-align: center; margin: 0.5rem auto; }

span.smallcaps { font-variant: small-caps; }
div.columns { display: flex; gap: 1.5em; }
div.column { flex: auto; }
div.hanging-indent { margin-left: 1.5em; text-indent: -1.5em; }
ul.task-list[class] { list-style: none; }
ul.task-list li input[type="checkbox"] {
  font-size: inherit; width: 0.8em;
  margin: 0 0.8em 0.2em -1.6em; vertical-align: middle;
}
`;
