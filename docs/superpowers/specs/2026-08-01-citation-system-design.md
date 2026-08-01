# Pandown 引文系统设计

- 日期：2026-08-01
- 状态：已批准（用户确认方案 A + 预览细节）
- 参考实现：`md-cite`（VS Code 扩展）、`markra_plugin_try` 的 `feat/citation-system` 分支（Milkdown/ProseMirror）

## 目标

在 Pandown（Tauri 2 + React 19 + CodeMirror 6）中实现完整的 pandoc 风格引文工作流：

1. 左侧图标栏（40px）切换「大纲 / 引文」两个侧边栏
2. 引文面板 UI 与 markra `feat/citation-system` 对齐，但位于左侧侧边栏
3. 编辑器正文中 `[@key]` / `@key` 保持原始文本可见，纯蓝装饰（无虚线），悬停显示本地 CSL 渲染的完整引文
4. 实时预览将引文格式化为 `(Smith 2020)` 风格文内引文（不追加文末参考文献）
5. 手动 pandoc 预览与导出自动补全 `--citeproc --bibliography --csl` 参数
6. 参考文献来自本地 `.bib` 文件（Zotero Better BibTeX 导出格式），`.json`/`.yaml` 一并支持
7. 支持依赖型 CSL（子 CSL 仅引用父 CSL，需自动加载父样式，md-cite `resolveDependentStyle` 方案）

## 用户确认的关键决策

| 决策点 | 结论 |
|---|---|
| 布局 | 最左侧 40px 窄图标栏（仅图标 + hover 提示，VS Code Activity Bar 风格），切换「大纲 / 引文」 |
| 参考文献来源 | 本地 `.bib`（Zotero Better BibTeX 导出），单一路径，设置面板配置 |
| 编辑器呈现 | 原始 `[@key]`/`@key` 可见，纯蓝无虚线（虚线是旧占位样式）；悬停显示 CSL 格式化完整引文 |
| 文内引用语法 | `[@key]` 和裸 `@key` 都要支持（词边界检查） |
| CSL | 本地 csl 路径优先；依赖型 CSL 自动解析父样式（内存→磁盘→GitHub 拉取） |
| 实时预览 | citeproc-js 文内格式化 `(Smith 2020)`，**不追加文末参考文献**（侧边栏「引用」模式已承担） |
| pandoc 预览 / 导出 | 自动补 `--citeproc --bibliography=X --csl=Y --metadata=link-citations:true` |
| 实现方案 | 方案 A：完整移植（citeproc-js 在 app 内渲染） |

## 默认值（用户已确认）

- lucide-react 图标库（与 markra 完全一致）
- 内置 chicago-author-date.csl 作默认 CSL（未配置 cslPath 时）
- 引文面板宽 300px；单 bibliography 路径
- 悬停 / 实时预览共用同一引擎实例（装饰仅 CSS，不依赖引擎）

## 架构与分层

```
packages/editor（CodeMirror 专属，不加新依赖；不 import 任何引文库）
├── citation.ts       改造：蓝色装饰（去虚线）+ citationHover(getDetail) 悬停提示
├── preview-renderer/ renderPreview(state, css, citationRenderer?) + 引文规则增强
└── index.ts          导出 citationHover、CitationRenderer 接口

packages/app（引文领域逻辑全部在此）
├── lib/citation-types.ts     类型（CSLItem / CiteItem / CitationEntry…）
├── lib/citation-database.ts  .bib/.json/.yaml → CSL-JSON
├── lib/citation-engine.ts    citeproc-js 封装 + 依赖型 CSL 父样式解析
├── lib/citation-settings.ts  设置 schema + 默认值 + store 读写
├── components/CitationPanel.tsx  引文面板（markra UI 移植）
├── components/SidebarRail.tsx    左侧 40px 图标栏
└── assets/citation/              内置 chicago-author-date.csl + locales-en-US.xml

src-tauri
├── commands/preview.rs   pandoc_to_html 增加可选 bibliography/csl
└── commands/export.rs    export_document 增加可选 bibliography/csl
```

### 分层原则（遵循 AGENTS.md）

- editor 包只认识 CodeMirror + 接口回调（`CitationRenderer`、`getDetail: (ids) => string`）
- 所有引文依赖（citeproc、biblatex-csl-converter、astrocite-bibtex、js-yaml）进 app 包
- Rust 命令保持可选参数，未配置引文时行为不变

## 数据层

### citekey 正则（单一事实来源）

沿用 md-cite/markra 的 `CITATION_PATTERN`：

```
/\[-?@[A-Za-z][\w:.\-+]*(?:\s*;\s*-?@[A-Za-z][\w:.\-+]*)*[^\]]*\]|-?@[A-Za-z][\w:.\-+]*/g
```

覆盖：`[@key]`、`[-@key]`、`[@a; @b]`、`[@key, p.12]`、裸 `@key` / `-@key`。提供 `extractCitekeys(text)`（去重、簇内按 `;` 拆分）。

**归属**：`CITATION_PATTERN` 与 `extractCitekeys` 放在 `packages/editor/src/citation.ts`（已存在该文件的归属地），从 editor 包 index 导出；app 包的面板与 editor 包的悬停/预览渲染器共同复用。测试在 `packages/editor/src/citation.test.ts`。

### .bib 解析（citation-database.ts）

- `.bib`：biblatex-csl-converter v3（`useEntryKeys: true` 保留真实 citekey，规避 v2 数字键重映射坑）→ 失败降级 astrocite-bibtex
- 兼容 Zotero Better BibTeX 输出：`@comment{jabref-meta:…}`、`@string`、`@preamble` 容错（`processUnexpected` / `processUnknown`）
- `.json`：CSL-JSON 数组（`id`+`type` 校验）；`.yaml`/`.yml`：顶层数组或 `references` 数组
- 未知扩展名 → 抛 "Unknown extension"
- 输出统一为 `Record<citekey, CSLItem>`

### 引擎（citation-engine.ts）

- `class CitationEngine`：持有一个 citeproc `Engine` + `Map<path, CitationDatabaseRecord>` + 扁平 `items`
- `renderCitation(ids: string[]): string` → `makeCitationCluster(ids.map(id => ({id})))`，`"[NO_PRINTED_FORM]"` → undefined
- `getCitationDetail(ids: string[]): string` → `updateItems` + `makeBibliography()` 过滤指定条目，去 HTML 标签，`\n` 连接
- `getEntries(): CitationEntry[]` → 扁平所有数据库，按 key 排序
- `loadDatabase(path, content)` / `unloadDatabase(path)`；每次 load 后 rebuild 引擎
- `resolveDependentStyle(xml, cacheDir)`：正则匹配 `rel="independent-parent" href="styles/xxx.csl"`（两种属性顺序都要处理）→ 内存 Map 缓存 → 磁盘缓存（Tauri store/appData 目录）→ `fetch` GitHub raw（CSP 为 null，webview 直接 fetch 可行），成功后写磁盘缓存
- 初始化参数：styleXml（本地 cslPath 或内置默认）+ localeXml（内置 locales-en-US.xml）+ `sys = { retrieveLocale, retrieveItem }`

### 设置（citation-settings.ts）

```ts
type CitationSettings = {
  enabled: boolean;         // 默认 false
  bibliographyPath: string; // 空 = 未配置
  cslPath: string;          // 空 = 内置 chicago-author-date
};
```

- 用 tauri-plugin-store（Rust 侧已注册、`store:default` 权限已具备；需补 `@tauri-apps/plugin-store` JS 绑定）
- 键名：`citationSettings`；提供 `getStoredCitationSettings` / `saveStoredCitationSettings`

## 编辑器呈现

### 装饰（citation.ts）

- `citationDecorationExtension`：保留现有结构，`.cm-pandown-citation` 改为纯蓝无虚线
- 装饰逻辑不变（doc 全文正则扫描 → RangeSetBuilder）

### 悬停（citation.ts）

- 新增 `citationHover(getDetail: (ids: string[]) => string | undefined): Extension`，基于 CodeMirror `hoverTooltip`
- 定位光标处引文：从 pos 向两边扫描匹配完整标记 `[@key]`/`@key` → `extractCitekeys` → `getDetail(ids)`
- `getDetail` 返回空 / 引擎未就绪 → 不显示 tooltip
- tooltip 用 DOM，`white-space: pre-wrap`，样式复用面板 CSS 变量

## 预览

### 实时预览（preview-renderer）

- `renderPreview(state, css, citationRenderer?)`：`citationRenderer` 为可选 `CitationRenderer` 接口（定义于 editor 包，纯 TS）：

```ts
interface CitationRenderer {
  renderCitation(ids: string[]): string; // 返回 span 内文本（如 "(Smith 2020)"）
  ready(): boolean;
}
```

- 实现方式：模块级 `let activeCitationRenderer`，每次 `renderPreview` 调用前设置；markdown-it 引文规则读取（单线程安全，与 md-cite 的 setCitationEngineForPreview 同思路，但按次注入更干净）
- markdown-it 引文规则（pandocPlugin 增强）：
  - 保留 `[@key]` 分支（含簇、定位值、抑制作者）
  - 新增裸 `@key` 分支：`@` 前一个字符非单词字符（`foo@bar.com` 不误判）；正则 `(?<![\w@])@[A-Za-z][\w:.\-+]*`（lookbehind 现代引擎支持）
  - 渲染器就绪 → 输出 `<span class="citation" data-cites="k1;k2">(Smith 2020)</span>`（pandoc citeproc 结构）
  - 渲染器未就绪 → 退回原文 `<span class="citation">[@key]</span>`
- **不追加文末参考文献区**（已确认）
- 定位值（`[@key, p. 12]`）：best-effort 解析为 `CiteItem.locator` 传入 `makeCitationCluster`；无法解析时仅传 id

### 手动 pandoc 预览（preview.rs）

- `pandoc_to_html` 增加可选参数 `bibliography: Option<String>`、`csl: Option<String>`
- 设置时追加：`--citeproc --bibliography=X --csl=Y --metadata=link-citations:true`
- pandoc 模式输出包含文末参考文献（真实 pandoc 行为，作为 parity 校验）

### CSS（遵循 DEVELOPMENT_CONSTRAINTS.md）

- `preview.css`：`.citation` 去虚线保留蓝（与 `a` 蓝色同理，属已注明的可读性偏差，见约束清单第 8 项）
- `.references` / `.csl-entry` 样式补充（pandoc 模式输出需要）
- `editor.css`：`.cm-pandown-citation` 去虚线保留蓝

## 侧边栏 UI

### SidebarRail.tsx（40px）

- 深色竖条（`--bg-primary`），两个图标按钮：大纲（List 图标）、引文（BookOpen 图标）
- 激活态：accent 背景 + 白字；未激活：次级色；hover 提示（title 属性或自定义 tooltip）
- 点击切换 `activeSidebar: "outline" | "citation"`

### CitationPanel.tsx（markra 移植，宽 300px）

结构自上而下：

1. **模式切换**（分段控制）：文献库（Library）/ 引用（Reference），激活态 `--bg-active`；引用模式只显示文档中已出现的 citekey
2. **搜索框**：`normalize(query)` 去空白小写，匹配 key/title/authors/year
3. **定位值行**：select（— / p. / pp. / ch. / sec. / fig. / eq. / table / vol. / note）+ 数值输入；`composeLocator()` → `"p. 12"` 或仅数值
4. **条目列表**：`<ol>`；主行 "Surname (Year) · Journal"（1 作者 → Family Given；2 作者 → "X and Y"；3+ → "X et al."）；副行 title `line-clamp-2`
5. **点击插入**：`[@key]` 或 `[@key, p. 12]`（复用 EditorHandle.insertAtCursor）
6. 空状态：未配置 → "未配置参考文献数据库"；无匹配 → "No citations found"

### 状态与数据流

- App 持有：`activeSidebar`、`citationSettings`、`engine`、`citationEntries`、`docText`
- Editor 增加 `onDocChange?: (text: string) => void` 回调（updateListener 内触发）→ App 存 docText → 面板引用模式计算 `extractCitekeys(docText)`
- Editor 增加 `extensions?: Extension[]` prop，App 传入 `citationHover(getDetail)`
- 引擎生命周期：settings 变化 → 重建引擎 → `invoke("read_file")` 读 bib → `loadCitationDatabase` → `engine.loadDatabase` → `getEntries()` → 刷新面板
- 未配置 / 引擎未就绪：面板显示配置提示，悬停不弹、预览退回原文

## 导出

### export_document（export.rs）

- 增加可选参数 `bibliography: Option<String>`、`csl: Option<String>`
- 设置时追加：`--citeproc --bibliography=X --csl=Y --metadata=link-citations:true`
- `-f markdown+superscript+subscript` 保持不变（pandoc markdown reader 原生解析 `[@key]`）

### ExportDialog

- 引文启用且 bibliographyPath 非空时，invoke 携带 bibliography/csl

## 依赖变更

| 包 | 新增依赖 |
|---|---|
| packages/app | `citeproc`、`biblatex-csl-converter`、`astrocite-bibtex`、`js-yaml`、`@tauri-apps/plugin-store`、`lucide-react`（+ 必要 @types） |
| packages/app (assets) | `assets/citation/chicago-author-date.csl`、`assets/citation/locales-en-US.xml`（从 markra 本地仓库复制），需 `?raw` 导入声明（vite-env.d.ts 或 `declare module "*?raw"`） |
| src-tauri | 无（参数即可选追加） |

## 测试

- `packages/app/src/lib/citation-database.test.ts`：Better BibTeX 样例、json/yaml、未知扩展报错、biblatex 数字键保留
- `packages/app/src/lib/citation-engine.test.ts`：cluster 渲染、detail 过滤、依赖型 CSL 父样式解析（mock fetch + 缓存命中）
- `packages/editor/src/citation.test.ts`：`extractCitekeys` 方括号/裸/簇/定位值/抑制作者
- `packages/app/src/components/CitationPanel.test.tsx`：过滤、模式切换、带定位值插入（移植 markra）
- `packages/editor/src/preview-renderer/render.test.ts` 扩展：`[@key]`→`span.citation`、裸 `@key`、词边界（`foo@bar.com` 不命中）、无渲染器回退

## 文件清单（新增 / 修改）

**新增（app）**
- `packages/app/src/lib/citation-types.ts`
- `packages/app/src/lib/citation-database.ts`
- `packages/app/src/lib/citation-engine.ts`
- `packages/app/src/lib/citation-settings.ts`
- `packages/app/src/components/CitationPanel.tsx`
- `packages/app/src/components/SidebarRail.tsx`
- `packages/app/src/assets/citation/chicago-author-date.csl`
- `packages/app/src/assets/citation/locales-en-US.xml`
- 各 `.test.ts(x)` 文件

**修改（editor）**
- `packages/editor/src/citation.ts`（去虚线 + citationHover）
- `packages/editor/src/preview-renderer/render.ts`（renderer 参数）
- `packages/editor/src/preview-renderer/plugins.ts`（引文规则：裸 @key + 渲染器）
- `packages/editor/src/index.ts`（导出）
- `packages/editor/src/preview-renderer/render.test.ts`

**修改（app）**
- `packages/app/src/App.tsx`（图标栏、面板、引擎生命周期、settings 接线、onDocChange）
- `packages/app/src/components/Editor.tsx`（onDocChange + extensions prop）
- `packages/app/src/components/PreviewPane.tsx`（渲染器注入 + pandoc 模式参数）
- `packages/app/src/components/SettingsPanel.tsx`（引文设置区块）
- `packages/app/src/components/ExportDialog.tsx`（传 bibliography/csl）
- `packages/app/src/styles/editor.css`（rail + 面板样式、去虚线）
- `packages/app/src/styles/preview.css`（.citation 去虚线、.references/.csl-entry）
- `packages/app/package.json`（依赖）

**修改（Rust）**
- `src-tauri/src/commands/preview.rs`
- `src-tauri/src/commands/export.rs`

## 风险与注意

- **biblatex-csl-converter v3 数字键**：必须 `useEntryKeys: true`，否则 citekey 错乱（md-cite v2 踩坑）
- **依赖型 CSL 拉取**：GitHub 拉取依赖网络；失败时回退内置 chicago-author-date 并给出提示；磁盘缓存到 store 目录
- **词边界**：裸 `@key` 必须排除 `foo@bar.com`（lookbehind 断言）
- **CSP**：tauri.conf.json 中 `csp: null`，webview fetch GitHub 可行；若未来收紧 CSP 需迁移到 Rust 侧下载
- **preview.css 与 pandoc styles.html 兼容性**：改 `.citation` 时遵循 DEVELOPMENT_CONSTRAINTS.md 第 5 节清单
