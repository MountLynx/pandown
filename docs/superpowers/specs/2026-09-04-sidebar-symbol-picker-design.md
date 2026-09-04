# 侧边栏符号快捷插入面板设计

- 日期：2026-09-04
- 状态：方案 A 已确认，spec 待用户审阅
- 相关代码：`packages/app/src/components/SidebarRail.tsx`、`packages/app/src/App.tsx`、`packages/app/src/components/CitationPanel.tsx`（面板模式参照）

## 背景与需求

写作中经常需要插入键盘上没有的符号（希腊字母、箭头、数学运算符、各类横线/破折号）以及 LaTeX 公式片段。当前只能靠输入法软键盘或手打命令。需求：在侧边栏新增一个「符号」面板，分两类（Unicode 符号 / LaTeX 公式），点击后在编辑器光标处直接插入，鼠标悬浮显示符号名。

## 用户确认的关键决策

| 决策点 | 结论 |
|---|---|
| 总体方案 | **方案 A**：侧边栏新面板 + 静态符号目录 + LaTeX 条目用 KaTeX 渲染预览（对比过：方案 B 等宽源码格子——浏览体验差；方案 C 工具栏弹层——与「侧边栏」需求冲突） |
| LaTeX 插入形态 | **只插裸命令**（如 `\frac{a}{b}`），不加 `$` 定界符；由用户自行管理定界符（不检测光标是否在公式内） |
| 悬浮提示 | 原生 `title` tooltip 显示符号名；LaTeX 条目额外附源码 |
| 常用行 | 搜索框下方加「常用」行，显示**最近使用的 10 个条目**（MRU），点击同样插入 |
| 必含字符 | Unicode 类必须收录 U+002D、U+2012、U+2013、U+2014、U+2212 五个横线/减号字符 |

## 架构与数据流

完全复用现有侧边栏模式（`SidebarPanel` 联合类型 + App 条件渲染 + CitationPanel 的面板结构）：

```
SymbolsPanel（新组件）
  └─ onInsert(text) → App.tsx handleInsert（现有）
      └─ editorRef.insertAtCursor(text)（现有：插入光标处并 view.focus()）
```

| 文件 | 改动 |
|---|---|
| `packages/app/src/components/SidebarRail.tsx` | `SidebarPanel` 联合类型加 `"symbols"`；新增 rail 按钮（lucide `Sigma` 图标，title「符号」） |
| `packages/app/src/App.tsx` | `activeSidebar === "symbols"` 分支，渲染 `<SymbolsPanel onInsert={handleInsert} />` |
| `packages/app/src/lib/symbols.ts` | **新文件**，静态符号目录数据（含 MRU 存取函数） |
| `packages/app/src/lib/use-symbol-mru.ts` | **新文件**，最近使用列表 hook（localStorage 持久化） |
| `packages/app/src/components/SymbolsPanel.tsx` | **新文件**，面板 UI |
| `packages/editor/src/math/latex-render.ts` | **新文件**，导出 `renderMathToHtml(latex: string, display: boolean): string`（包一层 `katex.renderToString`，`throwOnError: false`）；经 `math/index.ts` 与包 `index.ts` 再导出。katex 依赖留在 editor 层，符合分层规则 |
| `packages/app/src/styles/editor.css` | 新增「符号面板」小节：面板容器（300px，与引文面板一致）、tab、搜索框、组标题、网格、MRU 行样式 |

## 符号目录（`symbols.ts`）

静态数据，两个类别，各 4 组。条目结构：

```ts
// Unicode 条目：insert 缺省等于 char
{ char: "—", name: "破折号", insert?: string }
// LaTeX 条目：insert 缺省等于 latex
{ latex: "\\frac{a}{b}", name: "分式", insert?: string }
```

**Unicode 符号**（按钮直接显示字符）：

| 组 | 代表条目 |
|---|---|
| 希腊字母 | α β γ δ ε θ λ μ π σ φ ω 及常用大写 Γ Δ Θ Λ Ξ Π Σ Φ Ψ Ω |
| 箭头 | ← → ↑ ↓ ↔ ↦ ⇒ ⇐ ⇔ ⇑ ⇓ ⇕ ⟶ ⟹ |
| 数学运算 | ± × ÷ ≠ ≈ ≡ ≤ ≥ ∞ √ ∑ ∏ ∫ ∂ ∇ ∴ ∵ ∈ ∉ ⊂ ⊃ ⊆ ⊇ ∪ ∩ ∧ ∨ ¬ ∀ ∃ ⊕ ⊗ ⊥ ∥ ∠ ° ′ ″ ‰ |
| 标点排版 | **U+002D 连字符（-）**、**U+2012 数字连接号（‒）**、**U+2013 短破折号（–）**、**U+2014 破折号（—）**、**U+2212 减号（−）**，以及 … 「」 『』 《》 § ¶ © ® ™ † ‡ |

（加粗五项为用户指定必含；五个横线字形相近，tooltip 中文名必须可区分。）

**LaTeX 公式**（按钮显示 KaTeX 渲染结果；插入裸命令）：

| 组 | 代表条目 |
|---|---|
| 结构模板 | `\frac{a}{b}`、`\sqrt{x}`、`\sqrt[n]{x}`、`x^{2}`、`x_{i}`、`\sum_{i=1}^{n}`、`\prod_{i=1}^{n}`、`\int_{0}^{\infty}`、`\lim_{x \to 0}`、`\overline{x}`、`\hat{x}`、`\tilde{x}`、`\vec{x}`、`\dot{x}`、`\ddot{x}` |
| 符号命令 | `\alpha`、`\times`、`\div`、`\cdot`、`\cdots`、`\ldots`、`\ddots`、`\vdots`、`\leq`、`\geq`、`\neq`、`\approx`、`\equiv`、`\sim`、`\propto`、`\in`、`\notin`、`\subset`、`\supset`、`\cup`、`\cap`、`\emptyset`、`\forall`、`\exists`、`\neg`、`\land`、`\lor`、`\Rightarrow`、`\rightarrow`、`\leftarrow`、`\leftrightarrow`、`\Leftrightarrow`、`\mapsto`、`\infty`、`\partial`、`\nabla`、`\hbar`、`\ell` |
| 定界符 | `\left( \right)`、`\left[ \right]`、`\left\{ \right\}`、`\langle \rangle`、`\lceil \rceil`、`\lfloor \rfloor`、`\|` |
| 字体与环境 | `\text{}`、`\mathbf{}`、`\mathit{}`、`\mathrm{}`、`\mathcal{}`、`\mathbb{}`、`\boldsymbol{}`、`\begin{pmatrix}…\end{pmatrix}`、`\begin{bmatrix}…\end{bmatrix}`、`\begin{cases}…\end{cases}`（多行模板插入带换行与 `\\` 行分隔） |

目录内容允许在实现期微调增删（保持组结构不变）；数据完整性由测试守卫（见下）。

## 面板交互

- **布局**：header（两个 tab：Unicode 符号 / LaTeX 公式，样式沿用 CitationPanel mode-btn 模式，默认选 Unicode）→ 搜索框 → 「常用」行（有时）→ 按组分块的网格列表（滚动）。
- **常用行**（搜索框下方）：显示最近使用的 10 个条目，MRU 去重、最新在前；两类条目都记录；点击同样插入并更新 MRU；列表为空时整行隐藏（含「常用」标题）。悬浮提示与来源条目一致。该行不分 tab 常驻显示（两类条目混排）；搜索框有输入时隐藏（避免与过滤结果互相干扰）。
- **点击格子**：`onInsert(item.insert)`；插入后编辑器自动聚焦（`insertAtCursor` 现有行为），可连续点击连续插入。点击不关闭面板。
- **悬浮**：原生 `title`。Unicode 条目：`名称（U+XXXX 码点）`，如「破折号（U+2014）」；LaTeX 条目：`名称 源码`，如「分式 \frac{a}{b}」。
- **搜索**：按中文名 + 源码/字符子串过滤（大小写不敏感），作用于当前 tab；无结果时显示「无匹配符号」空态。
- MRU 持久化：`localStorage` key `pandown-symbols-mru`，存 insert 字符串数组（同步读写；app 内已有 localStorage 使用先例，属 UI 便利状态，不走 tauri store）。加载时按 insert 字符串回查目录得到渲染内容，查不到的过期条目静默丢弃。

## 错误处理

- KaTeX 渲染：`throwOnError: false` 输出红色错误标记而不抛异常；`renderMathToHtml` 再兜底——katex 调用若抛错则返回转义后的源码文本。渲染结果为静态目录内容，模块加载时各条目只渲染一次。
- 搜索无结果：空态文案（CitationPanel 同模式）。
- 插入路径为纯字符串操作，无失败分支。

## 测试（vitest + jsdom，就近放置）

- `packages/app/src/components/SymbolsPanel.test.tsx`：
  - tab 切换显示对应类别的组与条目；
  - 点击 Unicode / LaTeX / 多行环境模板条目，`onInsert` 收到精确字符串；
  - 条目 `title` 属性含符号名（悬浮需求）；
  - 搜索过滤 + 空态；
  - 点击后 MRU 行出现该条目；超过 10 条时最旧移出；重复点击去重置顶。
- `packages/app/src/lib/symbols.test.ts`：每条目 name 与 insert 非空；组名唯一；insert 字符串全局唯一（MRU 以其为键）；五个指定码点字符在目录中。
- `packages/editor/src/math/latex-render.test.ts`：正常渲染含 katex 输出标记；非法 latex 走兜底文本。
- 验证命令：`pnpm test`、`pnpm typecheck`。

## 范围外（YAGNI）

- 收藏 / 置顶自定义符号
- 自定义悬浮气泡组件（用原生 title）
- 光标在公式内的检测（用户已选裸命令方案）
- 符号目录的设置页自定义 / 面板宽度调节
- 记录使用频次加权排序（MRU 只按最近时间排序）
