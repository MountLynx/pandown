# Pandown 引文系统 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为 Pandown 实现完整引文工作流：左侧图标栏切换「大纲/引文」侧边栏、引文面板（markra 风格）、编辑器蓝色引文装饰 + 悬停 CSL 详情、实时预览 citeproc-js 文内格式化、导出/pandoc 预览自动补 `--citeproc` 参数。

**Architecture:** 引文领域逻辑（bib 解析、citeproc 引擎、CSL 父样式解析、设置持久化）全部放在 `packages/app/src/lib/`；`packages/editor` 只新增 CodeMirror 扩展（`citationHover`）与预览渲染器的可选渲染器参数，不加新依赖；Rust 命令追加可选 `bibliography`/`csl` 参数。

**Tech Stack:** CodeMirror 6（装饰/悬停）、markdown-it（实时预览）、citeproc-js、biblatex-csl-converter v3、astrocite-bibtex、js-yaml、tauri-plugin-store、lucide-react。

**参考实现（源码已核对）：**
- `markra_plugin_try` feat/citation-system 分支：`packages/shared/src/citation-types.ts`、`packages/editor/src/citation-database.ts`、`packages/app/src/lib/citation-engine.ts`、`packages/app/src/components/CitationPanel.tsx`、`packages/app/src/lib/citation-settings.ts`（fetch 已拉取到本地：`git -C <repo> show origin/feat/citation-system:<path>`）
- `md-cite`：`src/citation-engine.ts` 的 `resolveDependentStyle`（依赖型 CSL 父样式解析）、`src/citeproc.d.ts`

**设计文档：** `docs/superpowers/specs/2026-08-01-citation-system-design.md`（commit 27631b1）

**运行命令（仓库根目录，pnpm only）：**
- 单包测试：`pnpm --filter @pandown/editor test` / `pnpm --filter @pandown/app test`
- 单包类型检查：`pnpm --filter @pandown/editor typecheck` / `pnpm --filter @pandown/app typecheck`
- Rust 检查：在 `src-tauri/` 下 `cargo check`

---

## Task 1: editor 包 — citekey 提取工具

**Files:**
- Modify: `packages/editor/src/citation.ts`
- Test: `packages/editor/src/citation.test.ts` (Create)

- [ ] **Step 1: 写失败测试**

创建 `packages/editor/src/citation.test.ts`：

```ts
import { describe, expect, it } from "vitest";
import { extractCitekeys } from "./citation.ts";

describe("extractCitekeys", () => {
  it("extracts a bracketed citation", () => {
    expect(extractCitekeys("See [@smith2020].")).toEqual(["smith2020"]);
  });

  it("extracts citation clusters", () => {
    expect(extractCitekeys("[@smith2020; @jones2019]")).toEqual([
      "smith2020",
      "jones2019",
    ]);
  });

  it("extracts locator citations", () => {
    expect(extractCitekeys("[@smith2020, p. 12]")).toEqual(["smith2020"]);
  });

  it("extracts suppress-author citations", () => {
    expect(extractCitekeys("[-@smith2020]")).toEqual(["smith2020"]);
  });

  it("extracts bare in-text citations", () => {
    expect(extractCitekeys("as @smith2020 shows")).toEqual(["smith2020"]);
  });

  it("deduplicates repeated keys", () => {
    expect(extractCitekeys("[@smith2020] and @smith2020")).toEqual([
      "smith2020",
    ]);
  });
});
```

- [ ] **Step 2: 运行确认失败**

Run: `pnpm --filter @pandown/editor test -- citation.test.ts`
Expected: FAIL — `extractCitekeys is not a function`

- [ ] **Step 3: 实现**

重写 `packages/editor/src/citation.ts` 为：

```ts
import {
  Decoration,
  type DecorationSet,
  EditorView,
  ViewPlugin,
  type ViewUpdate,
} from "@codemirror/view";
import { RangeSetBuilder } from "@codemirror/state";

/**
 * Pandoc citation pattern: [@key], [-@key], [@a; @b], [@key, p.42], -@key
 * Same pattern as md-cite / markra citation systems.
 */
export const CITATION_PATTERN =
  /\[-?@[A-Za-z][\w:.\-+]*(?:\s*;\s*-?@[A-Za-z][\w:.\-+]*)*[^\]]*\]|-?@[A-Za-z][\w:.\-+]*/g;

function parseCitekeysFromMatch(matchText: string): string[] {
  const inner = matchText.startsWith("[") ? matchText.slice(1, -1) : matchText;
  const keys: string[] = [];
  for (const part of inner.split(";")) {
    const match = part.match(/@([A-Za-z][\w:.\-+]*)/);
    if (match) keys.push(match[1]);
  }
  return keys;
}

/** Extract unique citekeys from text (used by hover, preview, and the panel). */
export function extractCitekeys(text: string): string[] {
  const keys = new Set<string>();
  const pattern = new RegExp(CITATION_PATTERN.source, "g");
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    for (const key of parseCitekeysFromMatch(match[0])) keys.add(key);
  }
  return [...keys];
}

function buildCitationDecorations(view: EditorView): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  const text = view.state.doc.toString();
  const pattern = new RegExp(CITATION_PATTERN.source, "g");
  let match: RegExpExecArray | null;

  const deco = Decoration.mark({ class: "cm-pandown-citation" });

  while ((match = pattern.exec(text)) !== null) {
    const from = match.index;
    const to = match.index + match[0].length;
    builder.add(from, to, deco);
  }

  return builder.finish();
}

class CitationPlugin {
  decorations: DecorationSet;

  constructor(view: EditorView) {
    this.decorations = buildCitationDecorations(view);
  }

  update(update: ViewUpdate) {
    if (update.docChanged || update.viewportChanged) {
      this.decorations = buildCitationDecorations(update.view);
    }
  }
}

export const citationDecorationExtension = ViewPlugin.fromClass(
  CitationPlugin,
  {
    decorations: (plugin) => plugin.decorations,
  },
);
```

（变更点：`CITATION_RE` 改为导出的 `CITATION_PATTERN`；`buildCitationDecorations` 每次用新正则避免 lastIndex 残留；新增 `extractCitekeys`。）

- [ ] **Step 4: 运行确认通过**

Run: `pnpm --filter @pandown/editor test -- citation.test.ts`
Expected: PASS (6 tests)

- [ ] **Step 5: 提交**

```bash
git add packages/editor/src/citation.ts packages/editor/src/citation.test.ts
git commit -m "feat(editor): citekey extraction utilities (CITATION_PATTERN, extractCitekeys)"
```

---

## Task 2: editor 包 — 引文悬停提示（citationHover）

**Files:**
- Modify: `packages/editor/src/citation.ts` (append)
- Modify: `packages/editor/src/index.ts`
- Modify: `packages/app/src/styles/editor.css` (tooltip 样式)

- [ ] **Step 1: 在 citation.ts 末尾追加 hoverTooltip 扩展**

```ts
import { hoverTooltip } from "@codemirror/view"; // 追加到顶部 import

/**
 * CodeMirror hover tooltip: hovering a citation marker ([@key] / @key)
 * calls getDetail(ids) and shows the returned full citation text.
 */
export function citationHover(
  getDetail: (ids: string[]) => string | undefined,
) {
  return hoverTooltip((view, pos) => {
    const line = view.state.doc.lineAt(pos);
    const rel = pos - line.from;
    const matches: { from: number; to: number }[] = [];
    const pattern = new RegExp(CITATION_PATTERN.source, "g");
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(line.text)) !== null) {
      matches.push({ from: match.index, to: match.index + match[0].length });
    }
    const hit = matches.find((r) => rel >= r.from && rel <= r.to);
    if (!hit) return null;
    const ids = extractCitekeys(line.text.slice(hit.from, hit.to));
    if (ids.length === 0) return null;
    const detail = getDetail(ids);
    if (!detail) return null;
    return {
      pos: line.from + hit.from,
      end: line.from + hit.to,
      create: () => {
        const dom = document.createElement("div");
        dom.className = "cm-pandown-citation-tooltip";
        dom.textContent = detail;
        return { dom };
      },
    };
  });
}
```

- [ ] **Step 2: index.ts 导出**

`packages/editor/src/index.ts` 中 Citation 区块改为：

```ts
// Citation
export {
  citationDecorationExtension,
  citationHover,
  CITATION_PATTERN,
  extractCitekeys,
} from "./citation.ts";
```

- [ ] **Step 3: 工具提示样式**

`packages/app/src/styles/editor.css` 在 `.cm-pandown-citation` 规则（约 479 行）附近追加：

```css
.cm-pandown-citation {
  color: var(--accent);
}

.cm-pandown-citation-tooltip {
  max-width: 420px;
  max-height: 240px;
  overflow-y: auto;
  padding: 8px 10px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--text-primary);
  white-space: pre-wrap;
  word-break: break-word;
  background: var(--bg-primary);
  border-radius: 6px;
  box-shadow: var(--shadow-lg);
}
```

注意：**同时删除** `.cm-pandown-citation` 原有的 `border-bottom: 1.5px dashed var(--accent);`（用户要求去掉占位虚线）。

- [ ] **Step 4: 验证类型检查与现有测试**

Run: `pnpm --filter @pandown/editor typecheck && pnpm --filter @pandown/editor test`
Expected: typecheck 通过；全部测试 PASS

- [ ] **Step 5: 提交**

```bash
git add packages/editor/src/citation.ts packages/editor/src/index.ts packages/app/src/styles/editor.css
git commit -m "feat(editor): citation hover tooltip extension"
```

---

## Task 3: editor 包 — 实时预览引文渲染

**Files:**
- Modify: `packages/editor/src/preview-renderer/render.ts`
- Modify: `packages/editor/src/preview-renderer/plugins.ts`
- Modify: `packages/editor/src/index.ts`
- Test: `packages/editor/src/preview-renderer/render.test.ts` (extend)

- [ ] **Step 1: 写失败测试**

扩展 `packages/editor/src/preview-renderer/render.test.ts`。把 helper 改为支持渲染器参数，并追加用例：

```ts
import { describe, it, expect } from "vitest";
import { EditorState } from "@codemirror/state";
import { markdown } from "@codemirror/lang-markdown";
import { GFM } from "@lezer/markdown";
import { pandownExtensions } from "@pandown/grammar";
import {
  renderPreview,
  type CitationRenderer,
} from "./render.ts";

function render(doc: string, citationRenderer?: CitationRenderer) {
  const state = EditorState.create({
    doc,
    extensions: [markdown({ extensions: [GFM, pandownExtensions] })],
  });
  return renderPreview(state, undefined, citationRenderer);
}

// …（保留原有用例）…

describe("renderPreview with citation renderer", () => {
  const renderer: CitationRenderer = {
    renderCitation: (items) =>
      items.map((item) => `(${item.id}${item.locator ? ", " + item.locator : ""})`).join("; "),
  };

  it("replaces [@key] with the rendered citation", () => {
    const html = render("see [@smith2020]", renderer);
    expect(html).toContain('<span class="citation" data-cites="smith2020">(smith2020)</span>');
  });

  it("renders bare @key with the renderer", () => {
    const html = render("as @smith2020 shows", renderer);
    expect(html).toContain('<span class="citation" data-cites="smith2020">(smith2020)</span>');
  });

  it("passes the locator through for [@key, p. 12]", () => {
    const html = render("see [@smith2020, p. 12]", renderer);
    expect(html).toContain('data-cites="smith2020">(smith2020, p. 12)</span>');
  });

  it("does not treat @ inside a word as a citation", () => {
    const html = render("contact user@example.com", renderer);
    expect(html).not.toContain('class="citation"');
  });

  it("falls back to raw text when renderer returns null", () => {
    const fallback: CitationRenderer = { renderCitation: () => null };
    const html = render("see [@smith2020]", fallback);
    expect(html).toContain('<span class="citation">[@smith2020]</span>');
  });

  it("keeps raw output when no renderer is passed", () => {
    const html = render("see [@smith2020]");
    expect(html).toContain('<span class="citation">[@smith2020]</span>');
  });
});
```

- [ ] **Step 2: 运行确认失败**

Run: `pnpm --filter @pandown/editor test -- render.test.ts`
Expected: 新增用例 FAIL（`renderPreview` 第 3 参不存在；bare `@key` 未渲染）

- [ ] **Step 3: plugins.ts — 渲染器状态 + 解析/渲染辅助 + 规则增强**

`packages/editor/src/preview-renderer/plugins.ts` 顶部 import 改为：

```ts
import type MarkdownIt from "markdown-it";
import type { CitationRenderer, CitationRequest } from "./render.ts";
```

在文件顶部（`pandocPlugin` 定义之前）追加渲染器状态与 setter：

```ts
/** Injected per-render by renderPreview; consumed by the citation rule. */
let citationRenderer: CitationRenderer | null = null;

export function setCitationRenderer(renderer: CitationRenderer | null): void {
  citationRenderer = renderer;
}
```

在文件底部（`escapeHtml` 之前）追加解析/渲染辅助：

```ts
function parseCitationRequests(content: string): CitationRequest[] {
  const inner = content.startsWith("[") ? content.slice(1, -1) : content;
  const requests: CitationRequest[] = [];
  for (const part of inner.split(";")) {
    const keyMatch = part.match(/@([A-Za-z][\w:.\-+]*)/);
    if (!keyMatch) continue;
    const request: CitationRequest = { id: keyMatch[1] };
    const comma = part.indexOf(",");
    if (comma !== -1) {
      const locator = part.slice(comma + 1).trim();
      if (locator) request.locator = locator;
    }
    requests.push(request);
  }
  return requests;
}

function renderCitationToken(content: string): string {
  const requests = parseCitationRequests(content);
  const rendered = citationRenderer?.renderCitation(requests);
  if (rendered) {
    const ids = requests
      .map((r) => r.id)
      .join(";");
    return `<span class="citation" data-cites="${escapeHtml(ids)}">${rendered}</span>`;
  }
  return `<span class="citation">${escapeHtml(content)}</span>`;
}
```

把现有 citation 渲染规则改为：

```ts
md.renderer.rules.citation = (tokens, idx) =>
  renderCitationToken(tokens[idx].content);
```

在 `md.renderer.rules.citation = ...` 之后追加裸 `@key` 规则（注册在既有 `citation` 规则之后）：

```ts
// ── Bare citation: @key (pandoc in-text citation) ─────────
// Pandoc requires the @ to not be part of a word, so we reject
// a preceding word character (e.g. user@example.com is not a citation).
md.inline.ruler.after("citation", "citation_bare", (state, silent) => {
  const start = state.pos;
  if (state.src.charCodeAt(start) !== 0x40 /* @ */) return false;
  if (start > 0) {
    const prev = state.src.charCodeAt(start - 1);
    const isWord =
      (prev >= 0x30 && prev <= 0x39) || // 0-9
      (prev >= 0x41 && prev <= 0x5a) || // A-Z
      (prev >= 0x61 && prev <= 0x7a) || // a-z
      prev === 0x5f; // _
    if (isWord) return false;
  }
  const match = state.src.slice(start).match(/^@[A-Za-z][\w:.\-+]*/);
  if (!match) return false;
  if (silent) {
    state.pos = start + match[0].length;
    return true;
  }
  const token = state.push("citation", "span", 0);
  token.content = match[0];
  token.attrSet("class", "citation");
  state.pos = start + match[0].length;
  return true;
});
```

说明：现有 `citation` 规则注册在 `md.inline.ruler.after("subscript", "citation", ...)`，在 `[` 处拦截 `[@...]`；新裸规则注册在其后，只处理 `@` 开头。二者不冲突。

- [ ] **Step 4: render.ts — 渲染器参数**

`packages/editor/src/preview-renderer/render.ts` 整体替换为：

```ts
import MarkdownIt from "markdown-it";
import type { EditorState } from "@codemirror/state";
import { htmlShell } from "./template.ts";
import { pandocPlugin, setCitationRenderer } from "./plugins.ts";

/** A single citation to render: pandoc key plus optional locator (e.g. "p. 12"). */
export interface CitationRequest {
  id: string;
  locator?: string;
}

/**
 * Injected by the app to render citations with citeproc-js.
 * Returns the inner HTML for the citation span, or null to fall back to raw text.
 */
export interface CitationRenderer {
  renderCitation(items: CitationRequest[]): string | null;
}

/**
 * Markdown-it instance configured for pandoc-compatible HTML output.
 *
 * - GFM tables, strikethrough, and linkify enabled
 * - Custom pandoc extension plugin: superscript ^text^, subscript ~text~, citation [@key]
 * - Math ($...$, $$...$$) is passed through as raw LaTeX tokens
 */
const md = new MarkdownIt({
  html: false,
  linkify: true,
  typographer: false,
  breaks: false,
} as any)
  // GFM: ~~strikethrough~~
  .enable("strikethrough")
  .use(pandocPlugin);

/**
 * Render the full editor state to an HTML preview string.
 * Uses markdown-it — fast, standard-compliant, close to pandoc output.
 * Optionally injects a citation renderer (citeproc-js) to format [@key] / @key.
 */
export function renderPreview(
  state: EditorState,
  css?: string,
  citationRenderer?: CitationRenderer | null,
): string {
  setCitationRenderer(citationRenderer ?? null);
  try {
    const source = state.doc.toString();
    if (!source.trim()) {
      return htmlShell("<p style='color:#999'>Empty document</p>", css);
    }
    const body = md.render(source);
    return htmlShell(body, css);
  } finally {
    setCitationRenderer(null);
  }
}
```

- [ ] **Step 5: index.ts 导出渲染器类型**

`packages/editor/src/preview-renderer/index.ts` 改为：

```ts
export {
  renderPreview,
  type CitationRenderer,
  type CitationRequest,
} from "./render.ts";
export { htmlShell } from "./template.ts";
```

`packages/editor/src/index.ts` 的 Preview renderer 区块改为：

```ts
// Preview renderer
export {
  renderPreview,
  type CitationRenderer,
  type CitationRequest,
} from "./preview-renderer/index.ts";
```

- [ ] **Step 6: preview.css — 引文样式对齐（遵循 DEVELOPMENT_CONSTRAINTS.md）**

`packages/app/src/styles/preview.css` 中 `.citation` 规则（约 157 行）改为去虚线保留蓝，并追加参考文献样式（pandoc 模式输出需要）：

```css
.citation { color: #1a6fb5; }
.references { margin-top: 2em; padding-top: 1em; border-top: 1px solid #e6e6e6; }
.csl-entry { margin-bottom: 0.8em; }
```

（说明：`.citation` 的蓝色与 `a` 蓝色同理，是 DEVELOPMENT_CONSTRAINTS.md 第 5 节清单已注明的可读性偏差；`.references`/`.csl-entry` 结构与 pandoc citeproc 输出一致。）

- [ ] **Step 7: 运行确认通过**

Run: `pnpm --filter @pandown/editor test`
Expected: 全部 PASS（含新增 6 个渲染器用例）

- [ ] **Step 8: 类型检查 + 提交**

Run: `pnpm --filter @pandown/editor typecheck`
Expected: PASS

```bash
git add packages/editor/src/preview-renderer/render.ts packages/editor/src/preview-renderer/plugins.ts packages/editor/src/preview-renderer/index.ts packages/editor/src/index.ts packages/editor/src/preview-renderer/render.test.ts packages/app/src/styles/preview.css
git commit -m "feat(editor): preview citation rendering (bare @key + injectable renderer)"
```

---

## Task 4: app 包 — 依赖与基础声明

**Files:**
- Modify: `packages/app/package.json`
- Create: `packages/app/src/raw-imports.d.ts`
- Create: `packages/app/src/citeproc.d.ts`
- Create: `packages/app/vitest.config.ts`
- Create: `packages/app/vitest.setup.ts`
- Create: `packages/app/src/assets/citation/chicago-author-date.csl`
- Create: `packages/app/src/assets/citation/locales-en-US.xml`

- [ ] **Step 1: 安装依赖**

```bash
pnpm --filter @pandown/app add citeproc@^2.4.0 biblatex-csl-converter@^3.6.0 astrocite-bibtex@^0.16.4 js-yaml@^4.1.0 @tauri-apps/plugin-store@^2 lucide-react
pnpm --filter @pandown/app add -D @types/js-yaml @testing-library/react @testing-library/jest-dom jsdom @vitejs/plugin-react
```

- [ ] **Step 2: ?raw 导入声明**

创建 `packages/app/src/raw-imports.d.ts`：

```ts
declare module "*?raw" {
  const content: string;
  export default content;
}
```

- [ ] **Step 3: citeproc 类型声明**

创建 `packages/app/src/citeproc.d.ts`（移植自 md-cite `src/citeproc.d.ts`）：

```ts
declare module "citeproc" {
  type BibliographyOptions = {
    maxoffset: number;
    entryspacing: number;
    linespacing: number;
    hangingindent: boolean;
    "second-field-align": "flush" | "margin" | false;
    bibstart: string;
    bibend: string;
  };

  type CSLKernelSys = {
    retrieveLocale: (lang: string) => string | false;
    retrieveItem: (id: string) => unknown;
  };

  type CiteItem = {
    id: string;
    locator?: string;
    label?: string;
    "suppress-author"?: boolean;
    "author-only"?: boolean;
    prefix?: string;
    suffix?: string;
  };

  export class Engine {
    constructor(sys: CSLKernelSys, style: string, lang: string, forceLang?: boolean);
    opt: { development_extensions: { wrap_url_and_doi: boolean } };
    updateItems(ids: string[]): void;
    updateUncitedItems(ids: string[]): void;
    makeCitationCluster(citations: CiteItem[]): string;
    makeBibliography(filter?: unknown): [BibliographyOptions, string[]];
    previewCitationCluster(citations: CiteItem[], ...rest: unknown[]): string;
  }
}
```

- [ ] **Step 4: vitest 配置**

创建 `packages/app/vitest.config.ts`：

```ts
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    setupFiles: ["./vitest.setup.ts"],
  },
});
```

创建 `packages/app/vitest.setup.ts`：

```ts
import "@testing-library/jest-dom/vitest";
```

- [ ] **Step 5: 内置 CSL 资产**

从 markra 分支复制（两个文件原样拷贝，不修改）：

```bash
git -C "C:\Users\xingy\Desktop\开发\journalwrite\markra_plugin_try" show origin/feat/citation-system:packages/app/src/assets/citation/chicago-author-date.csl > "C:\Users\xingy\Desktop\开发\journalwrite\pandown\packages\app\src\assets\citation\chicago-author-date.csl"
git -C "C:\Users\xingy\Desktop\开发\journalwrite\markra_plugin_try" show origin/feat/citation-system:packages/app/src/assets/citation/locales-en-US.xml > "C:\Users\xingy\Desktop\开发\journalwrite\pandown\packages\app\src\assets\citation\locales-en-US.xml"
```

（先确保目标目录存在：`mkdir -p packages/app/src/assets/citation`）

- [ ] **Step 6: 验证**

Run: `pnpm --filter @pandown/app typecheck`
Expected: PASS（若 citeproc/biblatex 等三方包类型冲突导致失败，按 AGENTS.md 在 `packages/app/tsconfig.json` 加 `"skipLibCheck": true`）

```bash
git add packages/app/package.json pnpm-lock.yaml packages/app/src/raw-imports.d.ts packages/app/src/citeproc.d.ts packages/app/vitest.config.ts packages/app/vitest.setup.ts packages/app/src/assets/citation/
git commit -m "chore(app): citation deps, type declarations, CSL assets"
```

---

## Task 5: app 包 — 引文类型

**Files:**
- Create: `packages/app/src/lib/citation-types.ts`

- [ ] **Step 1: 创建类型文件**

创建 `packages/app/src/lib/citation-types.ts`（移植自 markra `packages/shared/src/citation-types.ts`，去掉 shared 中已移入 editor 包的 `CITATION_PATTERN`/`extractCitekeys` 与 AI 保护辅助函数）：

```ts
export type CSLItem = {
  id: string;
  type: string;
  [key: string]: unknown;
};

export type CitationDatabaseRecord = {
  path: string;
  type: "csl" | "bibtex" | "biblatex";
  cslData: Record<string, CSLItem>;
};

export type CitationEntry = {
  key: string;
  title: string;
  authors: string;
  year: string;
  type: string;
  journal?: string;
  databasePath: string;
};
```

- [ ] **Step 2: 提交**

```bash
git add packages/app/src/lib/citation-types.ts
git commit -m "feat(app): citation domain types"
```

---

## Task 6: app 包 — 文献数据库加载器（.bib/.json/.yaml）

**Files:**
- Create: `packages/app/src/lib/citation-database.ts`
- Test: `packages/app/src/lib/citation-database.test.ts`

- [ ] **Step 1: 写失败测试**

创建 `packages/app/src/lib/citation-database.test.ts`：

```ts
import { describe, expect, it } from "vitest";
import { loadCitationDatabase } from "./citation-database.ts";

const BIB = `@comment{jabref-meta: databaseType:bibtex;}

@article{smith2020,
  author = {Smith, John and Doe, Jane},
  title = {The Role of Citation Systems},
  journal = {Nature},
  year = {2020},
  volume = {512},
  pages = {210--215}
}

@book{jones2019,
  author = {Jones, Kate},
  title = {A Book on Writing},
  year = {2019},
  publisher = {Press}
}
`;

describe("loadCitationDatabase", () => {
  it("parses a Better BibTeX style .bib file", async () => {
    const record = await loadCitationDatabase("lib.bib", BIB);
    expect(record.type).toBe("biblatex");
    expect(Object.keys(record.cslData)).toEqual(["smith2020", "jones2019"]);
    expect(record.cslData.smith2020.title).toContain("Citation Systems");
    expect((record.cslData.smith2020 as any).author).toHaveLength(2);
  });

  it("parses CSL JSON arrays", async () => {
    const json = JSON.stringify([
      { id: "a1", type: "article-journal", title: "T1", "container-title": "J" },
      { id: "a2", type: "book", title: "T2" },
    ]);
    const record = await loadCitationDatabase("lib.json", json);
    expect(record.type).toBe("csl");
    expect(Object.keys(record.cslData)).toEqual(["a1", "a2"]);
  });

  it("parses YAML references arrays", async () => {
    const yaml = "references:\n- id: y1\n  type: book\n  title: YT\n";
    const record = await loadCitationDatabase("lib.yaml", yaml);
    expect(record.cslData.y1.title).toBe("YT");
  });

  it("throws on unknown extensions", async () => {
    await expect(loadCitationDatabase("lib.txt", "x")).rejects.toThrow(
      "Unknown extension",
    );
  });
});
```

- [ ] **Step 2: 运行确认失败**

Run: `pnpm --filter @pandown/app test -- citation-database.test.ts`
Expected: FAIL — module 不存在

- [ ] **Step 3: 实现**

创建 `packages/app/src/lib/citation-database.ts`（移植 markra `packages/editor/src/citation-database.ts`，import 路径改为本地类型）：

```ts
/**
 * Citation database loader for Pandown.
 * Loading strategy adapted from Zettlr's database-loader.ts (GPL-3.0, Hendrik Erz)
 * via the Markra feat/citation-system branch: BIB/BibLaTeX/CSL multi-format chain.
 */
import { BibLatexParser, CSLExporter } from "biblatex-csl-converter";
import { parse as parseBibTex } from "astrocite-bibtex";
import yaml from "js-yaml";
import type { CitationDatabaseRecord, CSLItem } from "./citation-types.ts";

function extOf(filePath: string): string {
  const dot = filePath.lastIndexOf(".");
  return dot === -1 ? "" : filePath.slice(dot).toLowerCase();
}

function emptyRecord(
  path: string,
  type: CitationDatabaseRecord["type"],
): CitationDatabaseRecord {
  return { path, type, cslData: {} };
}

function loadJSON(path: string, content: string): CitationDatabaseRecord {
  const record = emptyRecord(path, "csl");
  const parsed: unknown = JSON.parse(content);
  if (!Array.isArray(parsed)) {
    throw new Error("CSL JSON database must be an array of items");
  }
  for (const item of parsed) {
    if (typeof item !== "object" || item === null) continue;
    const candidate = item as Record<string, unknown>;
    if (typeof candidate.id !== "string" || typeof candidate.type !== "string")
      continue;
    record.cslData[candidate.id] = candidate as CSLItem;
  }
  return record;
}

function loadYAML(path: string, content: string): CitationDatabaseRecord {
  const record = emptyRecord(path, "csl");
  const parsed: unknown = yaml.load(content);
  const items = Array.isArray(parsed)
    ? parsed
    : parsed &&
        typeof parsed === "object" &&
        Array.isArray((parsed as Record<string, unknown>).references)
      ? (parsed as Record<string, unknown[]>).references
      : null;
  if (!items) {
    throw new Error("CSL YAML database must be an array or contain a references array");
  }
  for (const item of items) {
    if (typeof item !== "object" || item === null) continue;
    const candidate = item as Record<string, unknown>;
    if (typeof candidate.id !== "string") continue;
    record.cslData[candidate.id] = candidate as CSLItem;
  }
  return record;
}

async function loadBibLaTeX(
  path: string,
  content: string,
): Promise<CitationDatabaseRecord> {
  const record = emptyRecord(path, "biblatex");
  const parser = new BibLatexParser(content, {
    processUnexpected: true,
    processUnknown: true,
  });
  const bib = await parser.parseAsync();
  // useEntryKeys keeps the real citekey — avoids the v2 numeric-key remap pitfall.
  const exporter = new CSLExporter(bib.entries, false, { useEntryKeys: true });
  const cslOutput = exporter.parse() as Record<string, CSLItem>;
  for (const [key, item] of Object.entries(cslOutput)) {
    record.cslData[key] = item;
  }
  return record;
}

function loadBibTeX(path: string, content: string): CitationDatabaseRecord {
  const record = emptyRecord(path, "bibtex");
  for (const item of parseBibTex(content)) {
    if (typeof item.id === "string")
      record.cslData[item.id] = item as unknown as CSLItem;
  }
  return record;
}

export async function loadCitationDatabase(
  filePath: string,
  content: string,
): Promise<CitationDatabaseRecord> {
  switch (extOf(filePath)) {
    case ".json":
      return loadJSON(filePath, content);
    case ".yaml":
    case ".yml":
      return loadYAML(filePath, content);
    case ".bib":
      try {
        return await loadBibLaTeX(filePath, content);
      } catch {
        return loadBibTeX(filePath, content);
      }
    default:
      throw new Error(`Could not load database "${filePath}": Unknown extension`);
  }
}
```

- [ ] **Step 4: 运行确认通过**

Run: `pnpm --filter @pandown/app test -- citation-database.test.ts`
Expected: PASS (4 tests)

- [ ] **Step 5: 提交**

```bash
git add packages/app/src/lib/citation-database.ts packages/app/src/lib/citation-database.test.ts
git commit -m "feat(app): citation database loader (.bib/.json/.yaml → CSL-JSON)"
```

---

## Task 7: app 包 — citeproc 引擎 + 依赖型 CSL 父样式解析

**Files:**
- Create: `packages/app/src/lib/citation-engine.ts`
- Test: `packages/app/src/lib/citation-engine.test.ts`

- [ ] **Step 1: 写失败测试**

创建 `packages/app/src/lib/citation-engine.test.ts`：

```ts
import { afterEach, describe, expect, it, vi } from "vitest";
import chicagoStyle from "../assets/citation/chicago-author-date.csl?raw";
import enLocale from "../assets/citation/locales-en-US.xml?raw";
import { CitationEngine, resolveDependentStyle } from "./citation-engine.ts";

const items = [
  {
    id: "smith2020",
    type: "article-journal",
    title: "The Role of Citation Systems",
    author: [{ family: "Smith", given: "John" }],
    issued: { "date-parts": [[2020]] },
    "container-title": "Nature",
  },
];

afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe("CitationEngine", () => {
  it("renders a citation cluster after loading a database", async () => {
    const engine = new CitationEngine(chicagoStyle, enLocale);
    await engine.init();
    await engine.loadDatabase(
      "lib.bib",
      "@article{smith2020,\n author={Smith, John},\n title={The Role of Citation Systems},\n year={2020}}",
    );
    const output = engine.renderCitation([{ id: "smith2020" }]);
    expect(output).toBeTruthy();
    expect(output).toContain("Smith");
  });

  it("returns null when the engine is not initialized", () => {
    const engine = new CitationEngine(chicagoStyle, enLocale);
    expect(engine.renderCitation([{ id: "smith2020" }])).toBeNull();
    expect(engine.getCitationDetail(["smith2020"])).toBeUndefined();
  });

  it("loads a database and exposes entries", async () => {
    const engine = new CitationEngine(chicagoStyle, enLocale);
    await engine.init();
    await engine.loadDatabase(
      "lib.bib",
      "@article{smith2020,\n author={Smith, John},\n title={T},\n year={2020}}",
    );
    const entries = engine.getEntries();
    expect(entries).toHaveLength(1);
    expect(entries[0].key).toBe("smith2020");
    expect(entries[0].authors).toContain("Smith");
    expect(entries[0].year).toBe("2020");
  });

  it("returns bibliography detail for cited keys", async () => {
    const engine = new CitationEngine(chicagoStyle, enLocale);
    await engine.init();
    await engine.loadDatabase(
      "lib.bib",
      "@article{smith2020,\n author={Smith, John},\n title={The Role},\n year={2020}}",
    );
    const detail = engine.getCitationDetail(["smith2020"]);
    expect(detail).toBeTruthy();
    expect(detail).toContain("Smith");
  });
});

describe("resolveDependentStyle", () => {
  it("passes through a non-dependent style", async () => {
    const xml = "<style xmlns=\"http://purl.org/net/xbiblio/csl\"><info><title>X</title></info></style>";
    expect(await resolveDependentStyle(xml)).toBe(xml);
  });

  it("fetches the parent style for dependent CSLs", async () => {
    const parentXml =
      '<style xmlns="http://purl.org/net/xbiblio/csl" version="1.0">PARENT_STYLE</style>';
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, text: async () => parentXml }),
    );
    const dependent =
      '<style xmlns="http://purl.org/net/xbiblio/csl"><info><link rel="independent-parent" href="styles/chicago-author-date.csl"/></info></style>';
    const resolved = await resolveDependentStyle(dependent);
    expect(resolved).toContain("PARENT_STYLE");
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("uses the cache on subsequent calls", async () => {
    const parentXml =
      '<style xmlns="http://purl.org/net/xbiblio/csl" version="1.0">PARENT_STYLE</style>';
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, text: async () => parentXml }),
    );
    const dependent =
      '<style xmlns="http://purl.org/net/xbiblio/csl"><info><link rel="independent-parent" href="styles/ieee.csl"/></info></style>';
    await resolveDependentStyle(dependent);
    await resolveDependentStyle(dependent);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("falls back to the original xml when fetch fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new Error("network down")),
    );
    const dependent =
      '<style xmlns="http://purl.org/net/xbiblio/csl"><info><link rel="independent-parent" href="styles/chicago-author-date.csl"/></info></style>';
    expect(await resolveDependentStyle(dependent)).toBe(dependent);
  });
});
```

- [ ] **Step 2: 运行确认失败**

Run: `pnpm --filter @pandown/app test -- citation-engine.test.ts`
Expected: FAIL — module 不存在

- [ ] **Step 3: 实现**

创建 `packages/app/src/lib/citation-engine.ts`（markra 引擎 + md-cite 的 `resolveDependentStyle`；`renderCitation` 支持 locator）：

```ts
import { Engine } from "citeproc";
import type { CitationRequest } from "@pandown/editor";
import { loadCitationDatabase } from "./citation-database.ts";
import type {
  CitationDatabaseRecord,
  CitationEntry,
  CSLItem,
} from "./citation-types.ts";

/** In-memory cache for dependent CSL parent styles. */
const memCache = new Map<string, string>();
const DISK_CACHE_KEY = "pandown.csl-parent-cache";

function readDiskCache(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(DISK_CACHE_KEY) ?? "{}");
  } catch {
    return {};
  }
}

function writeDiskCache(name: string, content: string) {
  try {
    const cache = readDiskCache();
    cache[name] = content;
    localStorage.setItem(DISK_CACHE_KEY, JSON.stringify(cache));
  } catch {
    /* non-critical: cache is best-effort */
  }
}

/**
 * Resolve a dependent CSL style by fetching its independent parent.
 * Zotero-downloaded CSLs may only reference the parent (rel="independent-parent"),
 * so we resolve memory → localStorage cache → GitHub raw.
 */
export async function resolveDependentStyle(xml: string): Promise<string> {
  const parentMatch = xml.match(
    /rel="independent-parent"[^>]*href="([^"]+)"|href="([^"]+)"[^>]*rel="independent-parent"/,
  );
  if (!parentMatch) return xml;

  const parentUrl = parentMatch[1] || parentMatch[2];
  if (memCache.has(parentUrl)) return memCache.get(parentUrl)!;

  const nameMatch = parentUrl.match(/\/([^/]+?)(?:\.csl)?$/);
  if (!nameMatch) return xml;
  const styleName = nameMatch[1];

  const cached = readDiskCache()[styleName];
  if (cached && cached.includes("<style") && cached.includes("</style>")) {
    memCache.set(parentUrl, cached);
    return cached;
  }

  const rawUrl = `https://raw.githubusercontent.com/citation-style-language/styles/master/${styleName}.csl`;
  try {
    const res = await fetch(rawUrl, {
      signal: AbortSignal.timeout(5000),
      headers: { "User-Agent": "pandown" },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const content = await res.text();
    if (content.includes("<style") && content.includes("</style>")) {
      memCache.set(parentUrl, content);
      writeDiskCache(styleName, content);
      return content;
    }
  } catch (error) {
    console.warn("[citation] failed to fetch parent style:", styleName, String(error));
  }
  return xml;
}

export class CitationEngine {
  private items: Record<string, CSLItem> = {};
  private databases = new Map<string, CitationDatabaseRecord>();
  private engine: Engine | null = null;
  private styleXml: string;

  constructor(
    styleXml: string,
    private readonly localeXml: string,
    private readonly lang = "en-US",
  ) {
    this.styleXml = styleXml;
  }

  /** Resolve dependent styles, then build the citeproc engine. */
  async init(): Promise<void> {
    this.styleXml = await resolveDependentStyle(this.styleXml);
    this.rebuild();
  }

  private rebuild() {
    const sys = {
      retrieveLocale: () => this.localeXml,
      retrieveItem: (id: string) => this.items[id],
    };
    try {
      this.engine = new Engine(sys, this.styleXml, this.lang, true);
      this.engine.opt.development_extensions.wrap_url_and_doi = true;
      this.engine.updateItems(Object.keys(this.items));
    } catch (error) {
      this.engine = null;
      console.warn("[citation] engine rebuild failed", String(error));
    }
  }

  async loadDatabase(filePath: string, content: string): Promise<void> {
    try {
      const record = await loadCitationDatabase(filePath, content);
      this.databases.set(filePath, record);
      for (const [key, item] of Object.entries(record.cslData)) {
        this.items[key] = item;
      }
      this.rebuild();
    } catch (error) {
      console.warn("[citation] database load failed", { filePath, error: String(error) });
    }
  }

  unloadDatabase(filePath: string) {
    const record = this.databases.get(filePath);
    if (!record) return;
    for (const key of Object.keys(record.cslData)) {
      delete this.items[key];
    }
    this.databases.delete(filePath);
    this.rebuild();
  }

  get isReady(): boolean {
    return this.engine !== null;
  }

  /** Format a citation cluster for preview (supports locators). */
  renderCitation = (requests: CitationRequest[]): string | null => {
    if (!this.engine) return null;
    try {
      return this.engine.makeCitationCluster(
        requests.map((request) => ({
          id: request.id,
          ...(request.locator ? { locator: request.locator } : {}),
        })),
      );
    } catch {
      return null;
    }
  };

  /** Full bibliography entry text for hover, stripped of HTML. */
  getCitationDetail = (citekeys: string[]): string | undefined => {
    if (!this.engine) return undefined;
    try {
      this.engine.updateItems(citekeys);
      const [, entries] = this.engine.makeBibliography();
      return entries
        .map((entry) => entry.replace(/<[^>]+>/g, "").trim())
        .join("\n");
    } catch {
      return undefined;
    }
  };

  getEntries(): CitationEntry[] {
    const entries: CitationEntry[] = [];
    for (const [dbPath, record] of this.databases) {
      for (const [key, item] of Object.entries(record.cslData)) {
        entries.push({
          key,
          title: String(item.title ?? ""),
          authors: formatAuthors(item),
          year: extractYear(item.issued ?? item.year),
          type: String(item.type ?? ""),
          journal: extractJournal(item),
          databasePath: dbPath,
        });
      }
    }
    return entries.sort((a, b) => a.key.localeCompare(b.key));
  }

  dispose() {
    this.engine = null;
    this.items = {};
    this.databases.clear();
  }
}

function formatAuthors(item: CSLItem): string {
  const author = item.author;
  if (!Array.isArray(author)) return "";
  return author
    .map((a: Record<string, unknown>) =>
      [a.family, a.given].filter(Boolean).join(", "),
    )
    .join("; ");
}

function extractJournal(item: CSLItem): string {
  return String(
    item["container-title"] ?? item.journalName ?? item.publicationTitle ?? "",
  ).trim();
}

/** Extract a year string from a CSL date value (object or literal). */
function extractYear(dateValue: unknown): string {
  if (!dateValue) return "";
  if (typeof dateValue === "string") return dateValue;
  if (typeof dateValue === "number") return String(dateValue);
  if (typeof dateValue === "object") {
    const obj = dateValue as Record<string, unknown>;
    const dateParts = obj["date-parts"];
    if (Array.isArray(dateParts) && dateParts.length > 0) {
      const first = dateParts[0];
      if (Array.isArray(first) && first.length > 0) return String(first[0]);
    }
    if (typeof obj.literal === "string") return obj.literal;
  }
  return "";
}
```

- [ ] **Step 4: 运行确认通过**

Run: `pnpm --filter @pandown/app test -- citation-engine.test.ts`
Expected: PASS (8 tests)

- [ ] **Step 5: 提交**

```bash
git add packages/app/src/lib/citation-engine.ts packages/app/src/lib/citation-engine.test.ts
git commit -m "feat(app): citeproc engine with dependent-CSL parent resolution"
```

---

## Task 8: app 包 — 引文设置 + store 持久化

**Files:**
- Create: `packages/app/src/lib/citation-settings.ts`
- Test: `packages/app/src/lib/citation-settings.test.ts`

- [ ] **Step 1: 写失败测试**

创建 `packages/app/src/lib/citation-settings.test.ts`：

```ts
import { describe, expect, it } from "vitest";
import {
  defaultCitationSettings,
  normalizeCitationSettings,
} from "./citation-settings.ts";

describe("normalizeCitationSettings", () => {
  it("returns defaults for nullish input", () => {
    expect(normalizeCitationSettings(null)).toEqual(defaultCitationSettings);
  });

  it("normalizes a partial settings object", () => {
    const settings = normalizeCitationSettings({
      enabled: true,
      bibliographyPath: "  C:\\bib\\lib.bib  ",
    });
    expect(settings.enabled).toBe(true);
    expect(settings.bibliographyPath).toBe("C:\\bib\\lib.bib");
    expect(settings.cslPath).toBe("");
  });

  it("coerces non-boolean enabled to false", () => {
    const settings = normalizeCitationSettings({ enabled: "yes" });
    expect(settings.enabled).toBe(false);
  });
});
```

- [ ] **Step 2: 运行确认失败**

Run: `pnpm --filter @pandown/app test -- citation-settings.test.ts`
Expected: FAIL — module 不存在

- [ ] **Step 3: 实现**

创建 `packages/app/src/lib/citation-settings.ts`：

```ts
import { load } from "@tauri-apps/plugin-store";

export type CitationSettings = {
  enabled: boolean;
  bibliographyPath: string;
  cslPath: string;
};

export const defaultCitationSettings: CitationSettings = {
  enabled: false,
  bibliographyPath: "",
  cslPath: "",
};

export function normalizeCitationSettings(value: unknown): CitationSettings {
  if (typeof value !== "object" || value === null) {
    return { ...defaultCitationSettings };
  }
  const settings = value as Partial<CitationSettings>;
  return {
    enabled: typeof settings.enabled === "boolean" ? settings.enabled : false,
    bibliographyPath: normalizePath(settings.bibliographyPath),
    cslPath: normalizePath(settings.cslPath),
  };
}

function normalizePath(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, 1000);
}

const STORE_KEY = "citationSettings";

async function loadSettingsStore() {
  // Default path: app data dir, file "settings.json"
  return await load("settings.json", { autoSave: false });
}

export async function getStoredCitationSettings(): Promise<CitationSettings> {
  try {
    const store = await loadSettingsStore();
    const stored = await store.get<Partial<CitationSettings>>(STORE_KEY);
    return normalizeCitationSettings(stored);
  } catch {
    return { ...defaultCitationSettings };
  }
}

export async function saveStoredCitationSettings(
  settings: CitationSettings,
): Promise<void> {
  const store = await loadSettingsStore();
  await store.set(STORE_KEY, normalizeCitationSettings(settings));
  await store.save();
}
```

- [ ] **Step 4: 运行确认通过**

Run: `pnpm --filter @pandown/app test -- citation-settings.test.ts`
Expected: PASS (3 tests)

- [ ] **Step 5: 提交**

```bash
git add packages/app/src/lib/citation-settings.ts packages/app/src/lib/citation-settings.test.ts
git commit -m "feat(app): citation settings with store persistence"
```

---

## Task 9: 侧边栏图标栏（SidebarRail）+ 样式

**Files:**
- Create: `packages/app/src/components/SidebarRail.tsx`
- Modify: `packages/app/src/styles/editor.css`

- [ ] **Step 1: 创建组件**

创建 `packages/app/src/components/SidebarRail.tsx`：

```tsx
import { BookOpen, List } from "lucide-react";

export type SidebarPanel = "outline" | "citation";

interface SidebarRailProps {
  active: SidebarPanel;
  citationAvailable: boolean;
  onSelect: (panel: SidebarPanel) => void;
}

export function SidebarRail({ active, citationAvailable, onSelect }: SidebarRailProps) {
  return (
    <nav className="pandown-sidebar-rail" aria-label="侧边栏切换">
      <button
        type="button"
        className={`pandown-rail-button ${active === "outline" ? "active" : ""}`}
        title="大纲"
        aria-label="大纲"
        onClick={() => onSelect("outline")}
      >
        <List size={18} />
      </button>
      <button
        type="button"
        className={`pandown-rail-button ${active === "citation" ? "active" : ""}`}
        title={citationAvailable ? "引文" : "引文（未配置文献库）"}
        aria-label="引文"
        disabled={!citationAvailable}
        onClick={() => onSelect("citation")}
      >
        <BookOpen size={18} />
      </button>
    </nav>
  );
}
```

- [ ] **Step 2: 添加样式**

`packages/app/src/styles/editor.css` 在「Left Sidebar (Outline)」区块之前追加：

```css
/* ── Sidebar Rail ─────────────────────────────────────── */

.pandown-sidebar-rail {
  width: 40px;
  min-width: 40px;
  background: var(--bg-primary);
  border-right: 1px solid var(--border-subtle);
  display: flex;
  flex-direction: column;
  align-items: center;
  padding-top: 8px;
  gap: 6px;
  flex-shrink: 0;
}

.pandown-rail-button {
  width: 32px;
  height: 30px;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: var(--text-muted);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background 0.1s ease, color 0.1s ease;
}

.pandown-rail-button:hover:not(:disabled) {
  color: var(--text-primary);
  background: rgba(255, 255, 255, 0.08);
}

.pandown-rail-button.active {
  background: var(--accent);
  color: #fff;
}

.pandown-rail-button:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}
```

- [ ] **Step 3: 验证**

Run: `pnpm --filter @pandown/app typecheck`
Expected: PASS

- [ ] **Step 4: 提交**

```bash
git add packages/app/src/components/SidebarRail.tsx packages/app/src/styles/editor.css
git commit -m "feat(app): sidebar rail (outline / citation icon switcher)"
```

---

## Task 10: 引文面板（CitationPanel）+ 样式 + 测试

**Files:**
- Create: `packages/app/src/components/CitationPanel.tsx`
- Modify: `packages/app/src/styles/editor.css`
- Test: `packages/app/src/components/CitationPanel.test.tsx`

- [ ] **Step 1: 写失败测试**

创建 `packages/app/src/components/CitationPanel.test.tsx`（移植 markra 测试，去掉 translate/open/onClose，中文文案）：

```tsx
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CitationPanel } from "./CitationPanel.tsx";
import type { CitationEntry } from "../lib/citation-types.ts";

const entries: CitationEntry[] = [
  {
    key: "smith2024",
    title: "A Study",
    authors: "Smith, John",
    year: "2024",
    type: "article",
    databasePath: "lib.bib",
  },
  {
    key: "jones2020",
    title: "A Book",
    authors: "Jones, Kate",
    year: "2020",
    type: "book",
    databasePath: "lib.bib",
  },
];

function renderPanel(props: Partial<Parameters<typeof CitationPanel>[0]> = {}) {
  const onInsert = vi.fn();
  render(
    <CitationPanel
      entries={entries}
      databases={[{ path: "lib.bib", name: "lib.bib" }]}
      activeDatabase="lib.bib"
      onInsert={onInsert}
      {...props}
    />,
  );
  return { onInsert };
}

describe("CitationPanel", () => {
  it("lists citation entries", () => {
    renderPanel();
    expect(screen.getByText("smith2024")).toBeInTheDocument();
    expect(screen.getByText("jones2020")).toBeInTheDocument();
  });

  it("filters entries by search query", () => {
    renderPanel();
    fireEvent.change(screen.getByPlaceholderText("搜索引文…"), {
      target: { value: "smith" },
    });
    expect(screen.getByText("smith2024")).toBeInTheDocument();
    expect(screen.queryByText("jones2020")).not.toBeInTheDocument();
  });

  it("inserts a citation when an entry is clicked", () => {
    const { onInsert } = renderPanel();
    fireEvent.click(screen.getByText("smith2024"));
    expect(onInsert).toHaveBeenCalledWith("smith2024", "");
  });

  it("inserts a citation with a locator when provided", () => {
    const { onInsert } = renderPanel();
    fireEvent.change(screen.getByPlaceholderText("定位值"), {
      target: { value: "12" },
    });
    fireEvent.click(screen.getByText("smith2024"));
    expect(onInsert).toHaveBeenCalledWith("smith2024", "12");
  });
});
```

- [ ] **Step 2: 运行确认失败**

Run: `pnpm --filter @pandown/app test -- CitationPanel.test.tsx`
Expected: FAIL — module 不存在

- [ ] **Step 3: 实现组件**

创建 `packages/app/src/components/CitationPanel.tsx`（markra UI 移植：改为 pandown CSS 类、中文文案、去掉 open/onClose/translate）：

```tsx
import { useMemo, useState } from "react";
import { BookOpen, FileText, Search } from "lucide-react";
import { extractCitekeys } from "@pandown/editor";
import type { CitationEntry } from "../lib/citation-types.ts";

export type CitationDatabaseOption = { path: string; name: string };

export type CitationPanelProps = {
  entries: CitationEntry[];
  databases: CitationDatabaseOption[];
  activeDatabase: string;
  documentContent?: string;
  onInsert: (citekey: string, locator: string) => void;
  onSelectDatabase?: (path: string) => void;
};

function normalizeText(value: string) {
  return value.toLowerCase().replace(/\s+/gu, "");
}

function filterEntries(entries: CitationEntry[], query: string): CitationEntry[] {
  const normalized = normalizeText(query);
  if (!normalized) return entries;
  return entries.filter((entry) =>
    [entry.key, entry.title, entry.authors, entry.year].some((field) =>
      normalizeText(field).includes(normalized),
    ),
  );
}

/** Format the primary identifying line for a citation entry. */
function formatPrimaryLine(entry: CitationEntry): string {
  const parts: string[] = [];

  if (entry.authors) {
    const authors = entry.authors.split(";").map((a) => a.trim());
    const firstSurname = authors[0].split(",")[0].trim();
    if (authors.length === 1) {
      parts.push(firstSurname);
    } else if (authors.length === 2) {
      const secondSurname = authors[1].split(",")[0].trim();
      parts.push(`${firstSurname} and ${secondSurname}`);
    } else {
      parts.push(`${firstSurname} et al.`);
    }
  }

  if (entry.year) {
    parts.push(`(${entry.year})`);
  }

  if (entry.journal) {
    parts.push(entry.journal.replace(/<[^>]+>/g, "").trim());
  }

  return parts.join(" · ");
}

const LOCATOR_OPTIONS = [
  { label: "—", value: "" },
  { label: "p.", value: "p." },
  { label: "pp.", value: "pp." },
  { label: "ch.", value: "ch." },
  { label: "sec.", value: "sec." },
  { label: "fig.", value: "fig." },
  { label: "eq.", value: "eq." },
  { label: "table", value: "table" },
  { label: "vol.", value: "vol." },
  { label: "note", value: "note" },
];

export function CitationPanel({
  entries,
  databases,
  activeDatabase,
  documentContent = "",
  onInsert,
  onSelectDatabase,
}: CitationPanelProps) {
  const [query, setQuery] = useState("");
  const [locatorType, setLocatorType] = useState("");
  const [locatorValue, setLocatorValue] = useState("");
  const [mode, setMode] = useState<"library" | "reference">("library");

  const documentCitekeys = useMemo(() => {
    if (!documentContent) return new Set<string>();
    return new Set(extractCitekeys(documentContent));
  }, [documentContent]);

  const visibleEntries = useMemo(() => {
    if (mode === "reference") {
      return entries.filter((entry) => documentCitekeys.has(entry.key));
    }
    return entries;
  }, [entries, mode, documentCitekeys]);

  const filtered = useMemo(
    () => filterEntries(visibleEntries, query),
    [visibleEntries, query],
  );

  const composeLocator = () => {
    const value = locatorValue.trim();
    if (!value) return "";
    const type = locatorType.trim();
    return type ? `${type} ${value}` : value;
  };

  return (
    <aside className="pandown-citation-panel" role="complementary" aria-label="引文">
      <header className="pandown-citation-header">
        <div className="pandown-citation-mode-group">
          <button
            type="button"
            className={`pandown-citation-mode-btn ${mode === "library" ? "active" : ""}`}
            onClick={() => setMode("library")}
          >
            <BookOpen size={13} />
            文献库
          </button>
          <button
            type="button"
            className={`pandown-citation-mode-btn ${mode === "reference" ? "active" : ""}`}
            onClick={() => setMode("reference")}
          >
            <FileText size={13} />
            引用
          </button>
        </div>
      </header>

      <div className="pandown-citation-controls">
        <div className="pandown-citation-search">
          <Search size={13} />
          <input
            placeholder="搜索引文…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        {databases.length > 1 ? (
          <select
            className="pandown-citation-database-select"
            value={activeDatabase}
            onChange={(event) => onSelectDatabase?.(event.target.value)}
          >
            {databases.map((database) => (
              <option key={database.path} value={database.path}>
                {database.name}
              </option>
            ))}
          </select>
        ) : null}
        <div className="pandown-citation-locator">
          <select
            aria-label="定位类型"
            value={locatorType}
            onChange={(event) => setLocatorType(event.target.value)}
          >
            {LOCATOR_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <input
            placeholder="定位值"
            value={locatorValue}
            onChange={(event) => setLocatorValue(event.target.value)}
          />
        </div>
      </div>

      <ol className="pandown-citation-list">
        {filtered.map((entry) => (
          <li key={`${entry.databasePath}:${entry.key}`}>
            <button
              type="button"
              className="pandown-citation-item"
              onClick={() => onInsert(entry.key, composeLocator())}
            >
              <span className="pandown-citation-primary">
                {formatPrimaryLine(entry)}
              </span>
              <span
                className="pandown-citation-title"
                dangerouslySetInnerHTML={{ __html: entry.title }}
              />
            </button>
          </li>
        ))}
        {filtered.length === 0 ? (
          <li className="pandown-citation-empty">无匹配引文</li>
        ) : null}
      </ol>
    </aside>
  );
}
```

- [ ] **Step 4: 添加面板样式**

`packages/app/src/styles/editor.css` 在 Sidebar Rail 样式后追加：

```css
/* ── Citation Panel ───────────────────────────────────── */

.pandown-citation-panel {
  width: 300px;
  min-width: 300px;
  background: var(--bg-surface-muted);
  border-right: 1px solid var(--border-default);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.pandown-citation-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 12px 8px;
  border-bottom: 1px solid var(--border-default);
}

.pandown-citation-mode-group {
  display: flex;
  gap: 4px;
}

.pandown-citation-mode-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border: none;
  border-radius: 5px;
  padding: 4px 8px;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  background: transparent;
  color: var(--text-secondary);
  transition: background 0.1s ease, color 0.1s ease;
}

.pandown-citation-mode-btn:hover {
  color: var(--text-heading);
}

.pandown-citation-mode-btn.active {
  background: var(--bg-active);
  color: var(--text-heading);
}

.pandown-citation-controls {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 8px 12px;
  border-bottom: 1px solid var(--border-default);
}

.pandown-citation-search {
  display: flex;
  align-items: center;
  gap: 6px;
  border: 1px solid var(--border-default);
  border-radius: 6px;
  background: var(--bg-surface);
  padding: 5px 8px;
  color: var(--text-secondary);
}

.pandown-citation-search input {
  flex: 1;
  border: none;
  outline: none;
  background: transparent;
  font-size: 12px;
  color: var(--text-body);
}

.pandown-citation-database-select {
  border: 1px solid var(--border-default);
  border-radius: 6px;
  background: var(--bg-surface);
  padding: 4px 6px;
  font-size: 12px;
  color: var(--text-body);
}

.pandown-citation-locator {
  display: flex;
  gap: 6px;
}

.pandown-citation-locator select {
  width: 64px;
  border: 1px solid var(--border-default);
  border-radius: 6px;
  background: var(--bg-surface);
  padding: 4px 6px;
  font-size: 11px;
  color: var(--text-body);
}

.pandown-citation-locator input {
  flex: 1;
  min-width: 0;
  border: 1px solid var(--border-default);
  border-radius: 6px;
  background: var(--bg-surface);
  padding: 4px 8px;
  font-size: 11px;
  color: var(--text-body);
  outline: none;
}

.pandown-citation-list {
  flex: 1;
  overflow-y: auto;
  padding: 6px 8px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.pandown-citation-item {
  display: flex;
  flex-direction: column;
  gap: 2px;
  width: 100%;
  border: none;
  background: transparent;
  text-align: left;
  padding: 6px 8px;
  border-radius: 5px;
  cursor: pointer;
}

.pandown-citation-item:hover {
  background: var(--bg-hover);
}

.pandown-citation-primary {
  font-size: 12px;
  font-weight: 500;
  color: var(--text-heading);
  line-height: 1.4;
}

.pandown-citation-title {
  font-size: 11px;
  color: var(--text-secondary);
  line-height: 1.4;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.pandown-citation-empty {
  padding: 16px;
  text-align: center;
  font-size: 12px;
  color: var(--text-secondary);
}
```

- [ ] **Step 5: 运行确认通过**

Run: `pnpm --filter @pandown/app test -- CitationPanel.test.tsx`
Expected: PASS (4 tests)

- [ ] **Step 6: 提交**

```bash
git add packages/app/src/components/CitationPanel.tsx packages/app/src/components/CitationPanel.test.tsx packages/app/src/styles/editor.css
git commit -m "feat(app): citation panel (library/reference modes, search, locator)"
```

---

## Task 11: 设置面板「引文」区块

**Files:**
- Modify: `packages/app/src/components/SettingsPanel.tsx`

- [ ] **Step 1: 修改 SettingsPanel**

在 `packages/app/src/components/SettingsPanel.tsx`：
1. 顶部 import 增加：

```tsx
import { open } from "@tauri-apps/plugin-dialog";
import type { CitationSettings } from "../lib/citation-settings.ts";
```

2. 组件签名改为接收引文设置与保存回调：

```tsx
interface SettingsPanelProps {
  onClose: () => void;
  citationSettings: CitationSettings;
  onSaveCitationSettings: (settings: CitationSettings) => void;
}

export function SettingsPanel({ onClose, citationSettings, onSaveCitationSettings }: SettingsPanelProps) {
```

3. 在「导出」Section 之后、「关于」Section 之前插入：

```tsx
<SettingsSection title="引文">
  <SettingsRow
    label="启用引文功能"
    hint="启用后加载文献库并渲染引文"
    control={
      <input
        type="checkbox"
        checked={citationSettings.enabled}
        onChange={(e) =>
          onSaveCitationSettings({ ...citationSettings, enabled: e.target.checked })
        }
        style={{ accentColor: "var(--accent)" }}
      />
    }
  />
  <SettingsRow
    label="参考文献库路径"
    hint="Zotero Better BibTeX 导出的 .bib 文件"
    control={
      <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
        <input
          type="text"
          value={citationSettings.bibliographyPath}
          onChange={(e) =>
            onSaveCitationSettings({ ...citationSettings, bibliographyPath: e.target.value })
          }
          placeholder="/path/to/library.bib"
          style={{ flex: 1, padding: "4px 8px", border: "1px solid var(--border-default)", borderRadius: 4, fontSize: 12 }}
        />
        <button
          type="button"
          onClick={async () => {
            const path = await open({
              filters: [{ name: "Bibliography", extensions: ["bib", "json", "yaml", "yml"] }],
            });
            if (typeof path === "string") {
              onSaveCitationSettings({ ...citationSettings, bibliographyPath: path });
            }
          }}
          style={{ padding: "4px 10px", border: "1px solid var(--border-default)", borderRadius: 4, background: "var(--bg-surface)", fontSize: 12, cursor: "pointer" }}
        >
          选择文件
        </button>
      </div>
    }
  />
  <SettingsRow
    label="CSL 样式路径"
    hint="留空使用内置 Chicago Author-Date；支持依赖型 CSL（自动拉取父样式）"
    control={
      <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
        <input
          type="text"
          value={citationSettings.cslPath}
          onChange={(e) =>
            onSaveCitationSettings({ ...citationSettings, cslPath: e.target.value })
          }
          placeholder="(留空 = chicago-author-date)"
          style={{ flex: 1, padding: "4px 8px", border: "1px solid var(--border-default)", borderRadius: 4, fontSize: 12 }}
        />
        <button
          type="button"
          onClick={async () => {
            const path = await open({
              filters: [{ name: "CSL Style", extensions: ["csl"] }],
            });
            if (typeof path === "string") {
              onSaveCitationSettings({ ...citationSettings, cslPath: path });
            }
          }}
          style={{ padding: "4px 10px", border: "1px solid var(--border-default)", borderRadius: 4, background: "var(--bg-surface)", fontSize: 12, cursor: "pointer" }}
        >
          选择文件
        </button>
      </div>
    }
  />
</SettingsSection>
```

- [ ] **Step 2: 暂不验证类型检查**

类型检查在 Task 12 完成 App 接线前会因 `SettingsPanelProps` 新 props 未传而 FAIL —— 这是预期内的中间态。跳过本步，在 Task 12 Step 6 统一验证。

- [ ] **Step 3: 提交**

```bash
git add packages/app/src/components/SettingsPanel.tsx
git commit -m "feat(app): citation settings section in settings panel"
```

---

## Task 12: App 接线（Editor props、App 状态、PreviewPane、ExportDialog）

**Files:**
- Modify: `packages/app/src/components/Editor.tsx`
- Modify: `packages/app/src/App.tsx`
- Modify: `packages/app/src/components/PreviewPane.tsx`
- Modify: `packages/app/src/components/ExportDialog.tsx`

- [ ] **Step 1: Editor.tsx — 新增 props**

`packages/app/src/components/Editor.tsx`：
1. import 增加 `import type { Extension } from "@codemirror/state";`
2. `EditorProps` 增加：

```tsx
interface EditorProps {
  initialDoc?: string;
  onHeadingsChange?: (headings: { level: number; text: string; from: number }[]) => void;
  onFilePathChange?: (path: string) => void;
  onDocChange?: (text: string) => void;
  extensions?: Extension[];
  editorRef?: React.RefObject<EditorHandle | null>;
}
```

3. 组件解构增加 `onDocChange, extensions = []`。
4. extensions 数组合并（约 189-198 行）改为（同时保留原有 viewportChanged 的大纲刷新，并新增 docChanged 时的 onDocChange 通知）：

```tsx
extensions: [
  pandownEditor(),
  pandownEditorReactBridge,
  contextMenuExtension,
  ...extensions,
  EditorView.updateListener.of((update) => {
    if (update.docChanged || update.viewportChanged) {
      extractHeadingsFromView(update.view);
    }
    if (update.docChanged) {
      onDocChange?.(update.state.doc.toString());
    }
  }),
],
```

5. useEffect 依赖数组（约 204 行 `[extractHeadingsFromView, contextMenuExtension]`）改为 `[extractHeadingsFromView, contextMenuExtension, extensions, onDocChange]`。

- [ ] **Step 2: App.tsx — 完整接线**

`packages/app/src/App.tsx` 整体替换为：

```tsx
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Extension } from "@codemirror/state";
import { citationHover } from "@pandown/editor";
import { invoke } from "@tauri-apps/api/core";
import { CustomTitleBar } from "./components/CustomTitleBar.tsx";
import { Outline } from "./components/Outline.tsx";
import { Editor, type EditorHandle } from "./components/Editor.tsx";
import { SettingsPanel } from "./components/SettingsPanel.tsx";
import {
  SidebarRail,
  type SidebarPanel,
} from "./components/SidebarRail.tsx";
import { CitationPanel } from "./components/CitationPanel.tsx";
import { CitationEngine } from "./lib/citation-engine.ts";
import {
  defaultCitationSettings,
  getStoredCitationSettings,
  saveStoredCitationSettings,
  type CitationSettings,
} from "./lib/citation-settings.ts";
import type { CitationEntry } from "./lib/citation-types.ts";
import chicagoCitationStyle from "./assets/citation/chicago-author-date.csl?raw";
import enUsCitationLocale from "./assets/citation/locales-en-US.xml?raw";

function insert(prefix: string, suffix = prefix): string {
  return `${prefix}文本${suffix}`;
}

export function App() {
  const [headings, setHeadings] = useState<
    { level: number; text: string; from: number }[]
  >([]);
  const [showSettings, setShowSettings] = useState(false);
  const [filename, setFilename] = useState("");
  const [activeSidebar, setActiveSidebar] = useState<SidebarPanel>("outline");
  const [docText, setDocText] = useState("");
  const [citationSettings, setCitationSettings] = useState<CitationSettings>(
    defaultCitationSettings,
  );
  const [citationEntries, setCitationEntries] = useState<CitationEntry[]>([]);
  const [citationDatabases, setCitationDatabases] = useState<
    { path: string; name: string }[]
  >([]);
  const [reloadKey, setReloadKey] = useState(0);
  const editorRef = useRef<EditorHandle | null>(null);
  const engineRef = useRef<CitationEngine | null>(null);

  const citationEnabled = citationSettings.enabled && !!citationSettings.bibliographyPath;

  // Load citation engine when settings change (reloadKey bumps on save).
  useEffect(() => {
    let cancelled = false;
    const engine = new CitationEngine(chicagoCitationStyle, enUsCitationLocale);
    engineRef.current = engine;

    (async () => {
      const settings = await getStoredCitationSettings();
      if (cancelled) return;
      setCitationSettings(settings);

      if (!settings.enabled || !settings.bibliographyPath) return;

      const styleXml = settings.cslPath
        ? await invoke<string>("read_file", { path: settings.cslPath }).catch(
            () => chicagoCitationStyle,
          )
        : chicagoCitationStyle;
      const styledEngine = new CitationEngine(styleXml, enUsCitationLocale);
      engineRef.current = styledEngine;
      await styledEngine.init();

      const content = await invoke<string>("read_file", {
        path: settings.bibliographyPath,
      }).catch(() => "");
      if (content) {
        await styledEngine.loadDatabase(settings.bibliographyPath, content);
      }

      if (cancelled) return;
      setCitationEntries(styledEngine.getEntries());
      const name =
        settings.bibliographyPath.split(/[/\\]/).pop() ||
        settings.bibliographyPath;
      setCitationDatabases([{ path: settings.bibliographyPath, name }]);
    })();

    return () => {
      cancelled = true;
      engine.dispose();
    };
  }, [reloadKey]);

  const hoverExtension = useMemo<Extension[]>(() => {
    const engine = engineRef.current;
    if (!engine) return [];
    return [citationHover((ids) => engine.getCitationDetail(ids))];
  }, [citationEntries, citationEnabled]);

  const handleInsert = useCallback((text: string) => {
    editorRef.current?.insertAtCursor(text);
  }, []);

  const handleOpen = useCallback(async () => {
    await editorRef.current?.openFile();
  }, []);

  const handleSave = useCallback(async () => {
    await editorRef.current?.saveFile();
  }, []);

  const handleExport = useCallback(() => {
    editorRef.current?.exportDoc();
  }, []);

  const handleInsertCitation = useCallback((citekey: string, locator: string) => {
    const marker = locator.trim()
      ? `[@${citekey}, ${locator.trim()}]`
      : `[@${citekey}]`;
    editorRef.current?.insertAtCursor(marker);
  }, []);

  const handleSaveCitationSettings = useCallback((settings: CitationSettings) => {
    setCitationSettings(settings);
    saveStoredCitationSettings(settings).then(() => setReloadKey((k) => k + 1));
  }, []);

  const menuGroups = [
    {
      label: "文件",
      items: [
        { label: "打开文件", shortcut: "Ctrl+O", action: handleOpen },
        { label: "保存", shortcut: "Ctrl+S", action: handleSave },
        { separator: true, label: "" },
        { label: "导出文档…", action: handleExport },
        { separator: true, label: "" },
        { label: "关闭", shortcut: "Ctrl+W" },
      ],
    },
    {
      label: "编辑",
      items: [
        { label: "撤销", shortcut: "Ctrl+Z" },
        { label: "重做", shortcut: "Ctrl+Y" },
        { separator: true, label: "" },
        { label: "剪切", shortcut: "Ctrl+X" },
        { label: "复制", shortcut: "Ctrl+C" },
        { label: "粘贴", shortcut: "Ctrl+V" },
      ],
    },
    {
      label: "格式",
      items: [
        { label: "加粗", shortcut: "Ctrl+B", action: () => handleInsert("**加粗**") },
        { label: "斜体", shortcut: "Ctrl+I", action: () => handleInsert("*斜体*") },
        { label: "删除线", shortcut: "Ctrl+Shift+S", action: () => handleInsert("~~删除线~~") },
        { label: "内联代码", shortcut: "Ctrl+`", action: () => handleInsert("`代码`") },
        { separator: true, label: "" },
        { label: "上标", action: () => handleInsert("^上标^") },
        { label: "下标", action: () => handleInsert("~下标~") },
        { separator: true, label: "" },
        { label: "标题 1", shortcut: "Ctrl+1", action: () => handleInsert("# 标题\n") },
        { label: "标题 2", shortcut: "Ctrl+2", action: () => handleInsert("## 标题\n") },
        { label: "标题 3", shortcut: "Ctrl+3", action: () => handleInsert("### 标题\n") },
        { separator: true, label: "" },
        { label: "引用块", action: () => handleInsert("> 引用\n") },
        { label: "无序列表", action: () => handleInsert("- 项目\n") },
        { label: "有序列表", action: () => handleInsert("1. 项目\n") },
        { label: "代码块", action: () => handleInsert("```\n\n```") },
        { separator: true, label: "" },
        { label: "水平线", action: () => handleInsert("\n---\n") },
        { label: "图片", action: () => handleInsert("![图片描述](url)") },
        { label: "链接", action: () => handleInsert("[链接文本](url)") },
      ],
    },
  ];

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100vh", background: "var(--bg-surface)" }}>
      <CustomTitleBar
        groups={menuGroups}
        filename={filename}
        onOpenSettings={() => setShowSettings(true)}
      />
      <div className="pandown-body">
        <SidebarRail
          active={activeSidebar}
          citationAvailable={citationEnabled}
          onSelect={setActiveSidebar}
        />
        {activeSidebar === "outline" ? (
          <Outline
            headings={headings}
            onJumpTo={(pos) => editorRef.current?.jumpTo(pos)}
          />
        ) : (
          <CitationPanel
            entries={citationEntries}
            databases={citationDatabases}
            activeDatabase={citationDatabases[0]?.path ?? ""}
            documentContent={docText}
            onInsert={handleInsertCitation}
          />
        )}
        <div className="pandown-editor-container">
          <Editor
            onHeadingsChange={setHeadings}
            onFilePathChange={setFilename}
            onDocChange={setDocText}
            extensions={hoverExtension}
            editorRef={editorRef as any}
          />
        </div>
      </div>
      {showSettings && (
        <SettingsPanel
          onClose={() => setShowSettings(false)}
          citationSettings={citationSettings}
          onSaveCitationSettings={handleSaveCitationSettings}
        />
      )}
    </div>
  );
}
```

注意：
- `hoverExtension` 依赖 `engineRef.current`；引擎在 effect 中异步重建。为让悬停在引擎就绪后可用，App 用 `citationEntries`/`citationEnabled` 变化触发 memo 重建（engineRef.current 已指向新引擎）。若 hover 在引擎就绪前构建，`getCitationDetail` 返回 undefined → 无 tooltip，行为正确。
- 引文面板未配置时 `citationEnabled` 为 false → 图标栏引文按钮 disabled，面板不展示。

- [ ] **Step 3: PreviewPane.tsx — 渲染器注入 + pandoc 模式参数**

`packages/app/src/components/PreviewPane.tsx`：
1. import 增加：

```tsx
import { renderPreview, type CitationRenderer } from "@pandown/editor";
```

2. Props 增加：

```tsx
interface PreviewPaneProps {
  state: EditorState;
  citationRenderer?: CitationRenderer | null;
  bibliographyPath?: string;
  cslPath?: string;
}
```

3. live 模式调用改为：

```tsx
writePreview(renderPreview(state, previewCss, citationRenderer));
```

4. `doPandocRender` 的 invoke 增加参数：

```tsx
const result = await invoke<string>("pandoc_to_html", {
  markdown: state.doc.toString(),
  css: previewCss,
  bibliography: bibliographyPath || null,
  csl: cslPath || null,
});
```

- [ ] **Step 4: Editor.tsx — PreviewPane / ExportDialog 透传**

`packages/app/src/components/Editor.tsx`：
1. import 增加：

```tsx
import type { CitationRenderer } from "@pandown/editor";
```

2. `EditorProps` 增加三个可选字段：

```tsx
interface EditorProps {
  initialDoc?: string;
  onHeadingsChange?: (headings: { level: number; text: string; from: number }[]) => void;
  onFilePathChange?: (path: string) => void;
  onDocChange?: (text: string) => void;
  extensions?: Extension[];
  citationRenderer?: CitationRenderer | null;
  bibliographyPath?: string;
  cslPath?: string;
  editorRef?: React.RefObject<EditorHandle | null>;
}
```

3. 组件解构增加 `citationRenderer = null, bibliographyPath, cslPath`。
4. PreviewPane 使用处（约 212 行）改为：

```tsx
{view && mode === "split" && (
  <div className="pandown-preview-pane">
    <PreviewPane
      state={view.state}
      citationRenderer={citationRenderer}
      bibliographyPath={bibliographyPath}
      cslPath={cslPath}
    />
  </div>
)}
```

5. ExportDialog 使用处（约 229 行）改为：

```tsx
<ExportDialog
  markdown={activeState.doc}
  open={showExport}
  onClose={() => setShowExport(false)}
  bibliography={bibliographyPath}
  csl={cslPath}
/>
```

6. App.tsx 中 Editor 使用处补上三个 props：

```tsx
<Editor
  onHeadingsChange={setHeadings}
  onFilePathChange={setFilename}
  onDocChange={setDocText}
  extensions={hoverExtension}
  citationRenderer={engineRef.current?.renderCitation ?? null}
  bibliographyPath={citationSettings.bibliographyPath}
  cslPath={citationSettings.cslPath}
  editorRef={editorRef as any}
/>
```

（`engineRef.current?.renderCitation` 是箭头函数属性，天然绑定实例。）

- [ ] **Step 5: ExportDialog.tsx — 传 bibliography/csl**

`packages/app/src/components/ExportDialog.tsx`：
1. Props 增加：

```tsx
interface ExportDialogProps {
  markdown: string;
  open: boolean;
  onClose: () => void;
  bibliography?: string;
  csl?: string;
}
```

2. `handleExport` 的 invoke 增加：

```tsx
const output = await invoke<string>("export_document", {
  markdown,
  profile,
  outputPath: filePath,
  bibliography: bibliography || null,
  csl: csl || null,
});
```

3. Editor.tsx 中 ExportDialog 使用处透传：`bibliography={bibliographyPath}`、`csl={cslPath}`（与 PreviewPane 同源 props）。

- [ ] **Step 6: 验证**

Run: `pnpm --filter @pandown/app typecheck`
Expected: PASS
Run: `pnpm --filter @pandown/editor test && pnpm --filter @pandown/app test`
Expected: 全部 PASS

- [ ] **Step 7: 提交**

```bash
git add packages/app/src/components/Editor.tsx packages/app/src/App.tsx packages/app/src/components/PreviewPane.tsx packages/app/src/components/ExportDialog.tsx
git commit -m "feat(app): wire citation engine, panel, hover, preview, export"
```

---

## Task 13: Rust — pandoc 预览与导出追加 citeproc 参数

**Files:**
- Modify: `src-tauri/src/commands/preview.rs`
- Modify: `src-tauri/src/commands/export.rs`

- [ ] **Step 1: preview.rs**

`src-tauri/src/commands/preview.rs` 的 `pandoc_to_html` 改为：

```rust
#[tauri::command]
pub fn pandoc_to_html(
    markdown: String,
    css: Option<String>,
    bibliography: Option<String>,
    csl: Option<String>,
) -> Result<String, String> {
    let mut cmd = Command::new("pandoc");
    cmd.args([
        "-f", "markdown+superscript+subscript",
        "-t", "html5",
        "--standalone",
        "--mathjax",
        "--quiet",
    ]);

    if let Some(ref bib) = bibliography {
        cmd.args([
            "--citeproc",
            "--bibliography",
            bib,
            "--metadata=link-citations:true",
        ]);
    }
    if let Some(ref csl_path) = csl {
        cmd.args(["--csl", csl_path]);
    }

    let mut child = cmd
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Failed to start pandoc: {}", e))?;
    // …（其余逻辑不变：写 stdin、wait、校验、注入 CSS）
}
```

- [ ] **Step 2: export.rs**

`src-tauri/src/commands/export.rs` 的 `export_document` 增加两个参数并在构建命令时追加：

```rust
#[tauri::command]
pub fn export_document(
    markdown: String,
    profile: ExportProfile,
    output_path: String,
    working_dir: Option<String>,
    bibliography: Option<String>,
    csl: Option<String>,
) -> Result<String, String> {
    // …（临时文件逻辑不变）…

    let mut cmd = Command::new("pandoc");
    cmd.arg(&tmp_path)
        .args(["-f", "markdown+superscript+subscript"])
        .args(["-t", &profile.format])
        .args(["-o", &output_path]);

    if let Some(ref dir) = working_dir {
        cmd.current_dir(PathBuf::from(dir));
    }

    if let Some(ref template) = profile.template {
        cmd.args(["--reference-doc", template]);
    }

    if let Some(ref csl_path) = csl {
        cmd.args(["--csl", csl_path]);
    } else if let Some(ref profile_csl) = profile.csl {
        cmd.args(["--csl", profile_csl]);
    }

    if let Some(ref bib) = bibliography {
        cmd.args([
            "--citeproc",
            "--bibliography",
            bib,
            "--metadata=link-citations:true",
        ]);
    }

    for opt in &profile.options {
        cmd.arg(opt);
    }

    // …（其余逻辑不变）…
}
```

- [ ] **Step 3: cargo check**

Run: `cd src-tauri && cargo check`
Expected: PASS

- [ ] **Step 4: 提交**

```bash
git add src-tauri/src/commands/preview.rs src-tauri/src/commands/export.rs
git commit -m "feat(tauri): --citeproc/--bibliography/--csl for pandoc preview & export"
```

---

## Task 14: 端到端验证

- [ ] **Step 1: 全量测试 + 类型检查**

Run: `pnpm test && pnpm typecheck`
Expected: 全部 PASS

- [ ] **Step 2: 手动验证清单（需 Tauri 窗口）**

Run: `pnpm tauri:dev`

- [ ] **1. 图标栏**：左侧出现 40px 深色图标栏；大纲图标激活；引文图标（未配置时 disabled）。
- [ ] **2. 设置**：设置 → 引文区块；选择 .bib 文件后引文图标可用；重开应用设置保留（store 持久化）。
- [ ] **3. 引文面板**：点击引文图标 → 面板显示条目（作者 (年) · 期刊 / 标题）；搜索过滤；定位值行；点击条目在光标处插入 `[@key]`；「引用」模式只显示文档中已出现的关键字。
- [ ] **4. 编辑器**：`[@key]` 与裸 `@key` 纯蓝无虚线；悬停显示 CSL 渲染的完整引文；无引文库时悬停不弹。
- [ ] **5. 实时预览**：`[@key]` 显示为 `(Smith 2020)`；裸 `@key` 同样格式化；`foo@bar.com` 不被误判；未配置时显示原文；文末不追加参考文献。
- [ ] **6. pandoc 预览**：切到 pandoc 模式 → 自动补 `--citeproc`，文末出现 References 区。
- [ ] **7. 导出**：导出 DOCX/HTML 时带 `--citeproc`，参考文献正确排版。
- [ ] **8. 依赖型 CSL**：设置一个 Zotero 下载的依赖型 CSL（只含 independent-parent 引用）→ 首次悬停/预览时自动从 GitHub 拉取父样式；断网时回退内置样式不崩溃。

- [ ] **Step 3: 提交收尾**

```bash
git status --short
# 确认无遗漏文件后
git log --oneline -12
```

---

## 自审记录（plan 已对照 spec 核查）

- **Spec 覆盖**：数据层（Task 5/6/7/8）、编辑器装饰+悬停（Task 1/2）、预览（Task 3/13）、侧边栏 UI（Task 9/10）、设置持久化（Task 8/11）、导出（Task 13）、测试（各 Task 内）。spec 中「手动 pandoc 预览自动补全指令」「依赖型 CSL 自动加载」「无方括号 @key」「蓝色无虚线」均有对应 Task。
- **类型一致性**：`CitationRequest`（editor 包）与引擎 `renderCitation(requests)` 一致；`CitationRenderer.renderCitation(items): string | null` 在 render.ts 定义、plugins.ts 通过 setter 读取；`getCitationDetail(ids): string | undefined` 在引擎与 `citationHover` 回调签名一致；`CitationSettings` 三字段贯穿设置面板/App/store。
- **已知取舍**：`[-@key]` 抑制作者在预览中按普通引文渲染（与参考实现一致，spec 已注明）；pandoc 模式会显示文末 References（真实 pandoc 行为，符合 spec）。
