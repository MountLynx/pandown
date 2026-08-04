# Pandown Roadmap

- 状态：活跃维护
- 最后更新：2026-08-03
- 版本基线：0.1.x（本文档发布时）

## 定位与原则

Pandown 是面向学术/深度写作的桌面 markdown 编辑器（Tauri 2 + React 19），以与
pandoc HTML5 writer 输出 parity 的预览为顶置目标。所有里程碑共享以下横切约束：

- **Parity 顶置**：任何 `preview-renderer/` 或 `preview.css` 改动前，先读
  `docs/DEVELOPMENT_CONSTRAINTS.md`。
- **性能**：长文档问题已在 `docs/issues/2026-08-02-long-document-performance.md`
  记录（issue #1）；新功能不得引入 per-keystroke O(n) 工作，映射/搜索必须可增量。
- **流程**：每个功能独立走 spec → plan → 实现（`docs/superpowers/` 惯例），测试
  跟随（vitest + jsdom），版本完成标准 = 验收项全过 + 测试全绿 + typecheck 通过。
- **层规则**：`editor` 无 React/Tauri 依赖；`editor-react` 薄桥；`app` 编排。

## 基线能力（0.1.x）

- **编辑**：CodeMirror 6 + 自研 Lezer grammar，wysiwyg 渲染，表格检测/对齐，
  数学公式 hover 预览
- **预览**：markdown-it 实时渲染（pandoc parity）+ pandoc 手动渲染双模式；
  滚动同步、专注模式、选区联动强调
- **引文**：Zotero Better BibTeX `.bib` 加载、CSL 渲染（内置 chicago-author-date、
  自定义样式路径、样式目录）
- **文件**：多窗口、打开/新建/保存/自动保存、LF/CRLF 保留与切换、未保存守卫、
  最近文件恢复
- **Git**：侧边栏 Git 面板（单文件跟踪/暂存/提交/创建仓库 + **commit 历史列表**）+
  编辑区行级 diff 提示（修改蓝/新增绿/删除位置红线），打开/保存后自动检测（2026-08-04）
- **导出**：pandoc → html5 / docx / pdf(xelatex) / latex
- **命令**：`formattingPlugin`（Ctrl+B/I 等 CodeMirror 命令）+ 顶部菜单
  （`handleInsert` 模板文本式，与命令层**两套实现**，待统一）

## 里程碑总览

| 版本 | 主题 | 核心交付 |
|---|---|---|
| 0.2 | UX 地基 | 菜单重组、设置面板重做、可配置快捷键 |
| 0.3 | 编辑能力 | Markdown 结构补全、格式命令扩展 |
| 0.4 | pandoc 深度 | 模板、文内引用链接、公式符号面板 |
| 0.5 | 外观 | 字体选择、明暗主题、自定义 CSS 管理 |
| 0.6 | Quarto | dev server 预览、增强语法、qmd 支持 |

依赖链：`0.2`（命令注册表 + 设置活控件）→ `0.3`（补全与格式命令）→ `0.4`
（公式输入/模板，复用 0.3 的包裹命令与引文系统）→ `0.5`（外观，依赖 0.2 的设置
基础设施）→ `0.6`（Quarto，依赖 0.4 的模板/渲染管线）。0.3 不阻塞 0.5 开工，
但建议按序推进，避免地基返工。

---

## 0.2 — UX 地基

**目标**：把「菜单 / 工具栏 / 快捷键」统一到一套命令系统，让设置面板所有控件
真实生效，为后续所有功能提供可扩展的命令注册与持久化设置基础设施。

**交付物**：

1. **菜单重组**
   - 「编辑」菜单接通真实命令：撤销/重做/剪切/复制/粘贴走 CodeMirror 命令
     （当前全部为无 action 占位）
   - 「格式」菜单改走 `formattingPlugin` 命令注册表，删除 `handleInsert` 模板
     文本式双实现（菜单「加粗」现插入 `**加粗**`，与 Ctrl+B 选区包裹行为不一致）
   - 新增「视图」菜单：专注模式、预览模式（实时/pandoc）、同步滚动开关
   - 「设置」并入菜单体系（当前由标题栏自动追加）
2. **设置面板重做**：占位控件全部活起来并持久化到 fileSettings——
   - 字体大小、制表符宽度（CM tab size）、自动换行（`lineWrapping`）
   - 预览 CSS 路径（复用已有 `CssEditor` 组件）
   - 默认导出格式、默认 CSL 样式
   - 修复「编辑时自动对齐表格」：现被 `Editor.tsx` 创建时 `setAutoAlignEnabled(false)`
     硬重置，开关无效
3. **可配置快捷键**：`PandownPlugin.commands` 已带 `keybindings` 元数据 →
   设置面板「快捷键」页改绑（keymap 覆盖层）+ 冲突检测

**关键决策**：命令注册表（plugin → command → keybinding → menu/toolbar 渲染）为
唯一事实来源，设置面板只读写它。

**验收**：

- 「编辑」菜单每个 item 有真实行为
- 菜单/工具栏/快捷键触发的是同一套命令（无 `handleInsert` 残留）
- 设置改动即时生效，重启后保留
- 快捷键可改绑，冲突有提示

---

## 0.3 — 编辑能力

**目标**：写作时最常用的结构输入在三键内完成，格式命令覆盖常用 markdown 构造。

**交付物**：

1. **Markdown 结构补全**（用户范围决策：仅此一项，不做公式/引文/代码块语言补全）
   - 基于 Lezer 语法树上下文 + CodeMirror autocomplete：标题 `#`、列表续行
     （回车自动 `- `）、引用 `> `、链接/图片模板、表格骨架、``` 围栏
   - `Ctrl+Space` 手动触发 + 上下文自动触发
2. **格式命令扩展**（全部可绑键、进菜单/工具栏）：链接、引用块、待办列表、
   表格插入、公式包裹（`$...$`）、折叠

**关键决策**：补全器只产出合法 markdown（不破坏 parity AST）；命令全部注册进
0.2 的命令注册表。

**验收**：

- 常见结构（列表/链接/表格/代码块）三键内完成
- 补全/命令操作后可撤销、不产生畸形 AST
- 长文档中输入无卡顿（补全触发基于树节点，非全量扫描）

---

## 0.4 — pandoc 深度

**目标**：把 pandoc 的能力拉进编辑体验——模板、引用可交互、公式免手打。

**交付物**：

1. **模板**
   - 导出对话框模板选择（`--template` 参数）
   - 模板管理器：模板文件浏览/新增（仿 CSL 样式目录的既有做法）
   - **文档默认模板**：读取 YAML front matter 自定义 `template:` 字段，导出时
     自动映射到 `--template`（app 层约定）
2. **文内引用链接**：编辑区 `[@key]` 悬停/点击（复用 mathHover 的 hover 模式）；
   预览中引用可点击跳转到文末参考文献列表
3. **公式快捷输入**：侧边栏符号面板（扩展 `SidebarRail`）——希腊字母/运算符/
   箭头/分式根式等分类展示，点击插入 `$...$` 并即时渲染（复用 0.3 的公式包裹命令）

**关键决策**：

- 文档内 `template:` 字段是 app 层约定（读取 front matter → 命令行传参），
  非 pandoc 原生机制
- **不实现 `%%%%` 包裹语法**：经查 pandoc 无此模板指定语法（模板仅能通过
  `--template` 或 defaults 文件指定；`%` 相关仅有老式 title block），2026-08-03
  决策记录

**验收**：

- 导出时模板选择生效，文档级 `template:` 自动应用
- 编辑区/预览中引用可交互（悬停信息、点击跳转）
- 符号面板点击插入后预览立即渲染

---

## 0.5 — 外观

**目标**：编辑器与预览的外观可个性化，且导出与预览视觉一致。

**交付物**：

1. 字体选择：编辑器字族选择（字号数值控件已在 0.2 设置面板重做中生效，此处补
   字族下拉与预览字体）
2. 明暗主题切换（编辑器 + 预览 + 应用 chrome）
3. 自定义 CSS 管理：多套预览样式切换（编辑 + 应用），预览与导出 `--css` 一致

**关键决策**：主题变量集中到 `editor.css` 的 `:root`（沿用 `--focus-highlight` /
`--selection-highlight` 的既有做法），暗色主题只换变量不换结构。

**验收**：

- 外观设置即时生效、重启保留
- 导出 HTML 与预览使用同一份 CSS

---

## 0.6 — Quarto（远期愿景）

**目标**：把 Quarto 纳入工作流——qmd 文档 + dev server 热更新预览。

**交付物**：

1. quarto dev server 集成：检测 quarto CLI → 启动/停止/端口管理/错误提示，
   预览面板接入 `quarto preview`
2. qmd 文件支持：文件类型识别、语法高亮（reactive/`{python}` cell 等）
3. Quarto 增强语法：`::: {.callout}` 围栏 div、`{{< shortcode >}}`、
   crossref（`@fig`/`@tbl`/`@eq`）

**关键决策**：dev server 渲染优先走 quarto 自己的输出（quarto preview 已带
热更新），parity 约束只约束非 quarto 路径。

**验收**：

- 打开 `.qmd` → dev server 预览 → 保存自动热更新
- quarto 增强语法在编辑区有正确高亮，预览内容与 quarto 输出一致

---

## 明确不做（YAGNI / 范围决策）

- **`%%%%` 模板语法**：pandoc 不支持，不实现（替代：front matter `template:`，见 0.4）
- **公式 / 引文 / 代码块语言补全**：用户范围决策只做 Markdown 结构补全（0.3）
- **文档标签页（单窗口多文档）**：2026-08-03 澄清「顶部标签」= 菜单栏而非文档
  标签；多窗口模型保持不变
- **表格/公式渲染与 pandoc 深度对齐之外的渲染器扩展**：非 parity 需求不进
  renderer

## 演进规则

- 每个里程碑开工时，从本 roadmap 拆出独立设计 spec 与实现计划
  （`docs/superpowers/specs/` + `docs/superpowers/plans/`）
- 里程碑顺序可调整，但需先更新本文档的依赖链与「明确不做」清单
- 新功能的「不做」决策必须记录在这里，避免反复评估
