# Pandown

基于 Pandoc 的桌面 Markdown 编辑器 —— 带样式渲染的源码编辑体验，与 pandoc 的输出严格对齐。

**技术栈：** Tauri 2 · React 19 · CodeMirror 6 · markdown-it · citeproc-js

## 特性

### 编辑体验
- **Pandoc 风格语法**：上标 `^text^`、下标 `~text~`、数学公式 `$...$` / `$$...$$`（KaTeX 渲染）、GFM 表格、任务列表等
- **带样式渲染的源码编辑**：在源码编辑器中就地渲染语义样式（标题、加粗、链接、引文标注等），语法标记淡化但始终可见——兼顾可读性与对源码的绝对掌控
- **分屏模式**：并排显示源码与实时预览
- **实时预览与 pandoc 对齐**：markdown-it 渲染管线，Shadow DOM 注入无闪烁；手动 pandoc 预览模式可一键对比真实 pandoc 输出

### 引文系统
- **文献库**：支持 Zotero / Better BibTeX 导出的 `.bib`，以及 `.json` / `.yaml`（CSL-JSON）
- **citeproc-js 实时渲染**：编辑器内悬停 `[@key]` 显示 CSL 格式化的完整引文；实时预览中引文显示为 `(Smith 2020)` 样式
- **CSL 样式**：内置 Chicago Author-Date；支持本地 CSL 文件；**依赖型 CSL 自动解析**——Zotero 下载的样式可能只引用父样式，会自动从 CSL 官方仓库拉取父样式并缓存
- **左侧图标栏**：40px 窄图标栏切换「大纲 / 引文」面板
- **引文面板**：文献库 / 引用（本文已引用）双模式、搜索、定位值（`p.` `pp.` `ch.` 等）、点击插入 `[@key]` 或 `[@key, p. 12]`
- **手动刷新**：文献库更新（如 Zotero 自动导出）后，点击 ↻ 重新加载，带加载动画
- **导出集成**：导出时自动补全 `--citeproc --bibliography --csl --metadata=link-citations:true`

### 导出
- 通过 Pandoc 导出 **DOCX / HTML / PDF / LaTeX**，支持模板（reference-doc）与自定义 CSL

### 其他
- **段落样式转换**：选中文本右键 →「进入 diff 编辑」，在句行 / 段落风格间互转，带逐行 diff 预览
- 自定义预览 CSS、编辑器设置面板

## 架构

pnpm workspace monorepo：

```
apps/desktop/          Tauri 前端外壳（Vite + React 19），薄 re-export
packages/app/          共享 UI（工具栏、大纲、预览、导出、引文面板、设置等）
packages/editor/       CodeMirror 6 核心（wysiwyg、表格、数学、引文、预览渲染器）
packages/editor-react/ React 桥接层
packages/grammar/      Lezer 语法
src-tauri/             Rust：文件读写、pandoc 导出、pandoc 预览命令
docs/                  开发约束（pandoc 对齐规范）与设计文档
```

分层原则：`editor` 框架无关（仅依赖 CodeMirror / Lezer）；`app` 负责 UI 与引文领域逻辑；Rust 命令保持可选参数。

## 环境要求

- **Node.js >= 20** 与 **pnpm**
- **Rust stable**（Tauri 2 编译需要）
- **Pandoc**（导出与 pandoc 预览模式需要，系统 PATH 中可用即可）

## 快速开始

```bash
pnpm install

# 开发（Tauri 窗口）
pnpm tauri:dev

# 构建桌面应用
pnpm tauri:build
```

### 常用命令（仓库根目录）

| 命令 | 说明 |
|---|---|
| `pnpm tauri:dev` | 开发模式（Tauri 窗口） |
| `pnpm tauri:build` | 打包桌面应用 |
| `pnpm --filter @pandown/app test` | app 包测试 |
| `pnpm --filter @pandown/editor test` | editor 包测试 |
| `pnpm --filter @pandown/app typecheck` | app 包类型检查 |
| `pnpm --filter @pandown/editor typecheck` | editor 包类型检查 |
| `cd src-tauri && cargo check` | Rust 侧检查 |

## 引文使用指南

1. **配置文献库**：设置 → 引文 → 勾选「启用引文功能」→ 选择参考文献库文件（Zotero 的 Better BibTeX 导出 `.bib`），可选指定 CSL 样式
2. **打开引文面板**：点击左侧图标栏的 📖 图标（配置文献库后可用）
3. **插入引文**：搜索 → 可选设置定位值（如 `p. 12`）→ 点击条目，在光标处插入 `[@key]` 或 `[@key, p. 12]`
4. **查看引文**：编辑器中 `[@key]` 蓝色标注，悬停显示完整文献信息；实时预览显示格式化引文
5. **刷新文献库**：Zotero 中修改文献后，点击面板 ↻ 按钮重新加载
6. **导出**：导出 DOCX / HTML 等格式时自动应用 citeproc，参考文献正确排版

> 提示：Zotero 下载的 CSL 若为依赖型（只引用父样式），首次使用会自动从 `citation-style-language/styles` 拉取父样式并缓存到本地。

## 许可

MIT
