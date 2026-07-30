# Preview Renderer — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Replace pandoc CLI-based preview with a lightweight in-process HTML renderer that walks the Lezer syntax tree.

**Architecture:** Tree walker converts Lezer syntax nodes to HTML strings directly—no parser, no IPC, no subprocess. A shared CSS file styles both preview and pandoc-exported HTML. PreviewPane gets a toggle button to switch between "实时预览" (tree walker) and "pandoc预览" (CLI).

**Tech Stack:** CodeMirror 6, Lezer, TypeScript, KaTeX

## Global Constraints

- All new files under `packages/editor/src/preview-renderer/`
- Renderer uses `syntaxTree(state)` from `@codemirror/language`
- No IPC or async calls for the real-time preview path
- Citations render as `<span class="citation">[@key]</span>` (placeholder style)
- Math renders as `<span class="math inline">\(...\)</span>` or `<div class="math display">\[...\]</div>`
- Preview HTML is wrapped in `htmlShell()` with injected CSS
- Single `preview.css` used by both preview and pandoc `--css` export

---

### Task 1: Template + Shared CSS

**Files:**
- Create: `packages/editor/src/preview-renderer/template.ts`
- Create: `packages/app/src/styles/preview.css`

**Produces:**
- `htmlShell(bodyHtml: string, css?: string): string` — wraps content in `<html><head><style>…</style><body>…</body>`
- `preview.css` — shared styles for HTML elements (h1-h6, p, pre, code, table, blockquote, etc.)

- [ ] **Step 1: Write `packages/editor/src/preview-renderer/template.ts`**

```typescript
/**
 * Wrap rendered HTML body in a full document shell.
 * If css is provided, inject it as a <style> tag.
 */
export function htmlShell(bodyHtml: string, css?: string): string {
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
${css ? `<style>${css}</style>` : ""}
</head>
<body>
${bodyHtml}
</body>
</html>`;
}
```

- [ ] **Step 2: Write `packages/app/src/styles/preview.css`**

```css
/* ── Pandown Preview / Export Shared Styles ──────────── */
/* Used by both the live preview renderer and pandoc --css export. */

body {
  font-family: "Noto Sans SC Variable", "Noto Sans SC", "Noto Sans CJK SC", sans-serif;
  font-size: 16px;
  line-height: 1.65;
  color: #333;
  max-width: 780px;
  margin: 0 auto;
  padding: 24px;
  word-wrap: break-word;
}

h1 { font-size: 2em; font-weight: 700; margin-top: 1.5em; margin-bottom: 0.5em; }
h2 { font-size: 1.5em; font-weight: 700; margin-top: 1.2em; margin-bottom: 0.4em; }
h3 { font-size: 1.25em; font-weight: 700; margin-top: 1em; margin-bottom: 0.3em; }
h4 { font-size: 1.1em; font-weight: 700; }
h5 { font-size: 1em; font-weight: 700; }
h6 { font-size: 0.9em; font-weight: 700; }

p { margin: 0.8em 0; }
strong { font-weight: 700; }
em { font-style: italic; }
del { text-decoration: line-through; }

code {
  font-family: "JetBrains Mono", "Menlo", monospace;
  font-size: 0.9em;
  background: #f5f5f5;
  padding: 2px 6px;
  border-radius: 3px;
}
pre {
  background: #f5f5f5;
  padding: 12px 16px;
  border-radius: 4px;
  overflow-x: auto;
}
pre code { background: none; padding: 0; border-radius: 0; }

a { color: #1a6fb5; text-decoration: underline; }
a:hover { text-decoration: none; }

img { max-width: 100%; }

blockquote {
  margin: 1em 0;
  padding-left: 16px;
  border-left: 3px solid #ddd;
  color: #555;
  font-style: italic;
}

ul, ol { margin: 0.5em 0; padding-left: 2em; }
li { margin: 0.2em 0; }

hr { border: none; border-top: 1px solid #ddd; margin: 1.5em 0; }

table { border-collapse: collapse; width: 100%; margin: 1em 0; }
th, td {
  border: 1px solid #ddd;
  padding: 8px 12px;
  text-align: left;
}
th { background: #f5f5f5; font-weight: 600; }

sup { font-size: 0.8em; vertical-align: super; }
sub { font-size: 0.8em; vertical-align: sub; }

.citation { color: #1a6fb5; border-bottom: 1px dashed #1a6fb5; }

.math { overflow-x: auto; }
.math.display { display: block; text-align: center; margin: 1em 0; }
```

- [ ] **Step 3: Commit**

```bash
git add packages/editor/src/preview-renderer/template.ts packages/app/src/styles/preview.css
git commit -m "feat: add HTML shell template and shared preview CSS"
```

---

### Task 2: Inline Node Converters

**Files:**
- Create: `packages/editor/src/preview-renderer/inline.ts`
- Test: `packages/editor/src/preview-renderer/inline.test.ts`

**Produces:**
- `renderInline(state: EditorState, from: number, to: number): string` — converts a range of inline nodes to HTML
- Helper functions for specific inline node types

- [ ] **Step 1: Write `packages/editor/src/preview-renderer/inline.ts`**

```typescript
import { syntaxTree } from "@codemirror/language";
import type { EditorState } from "@codemirror/state";

/**
 * Render inline content (text + inline markup) within [from, to).
 * Walks the Lezer tree, producing HTML for inline nodes.
 */
export function renderInline(state: EditorState, from: number, to: number): string {
  const tree = syntaxTree(state);
  const parts: string[] = [];
  let last = from;

  tree.iterate({
    from, to,
    enter: (node) => {
      // Skip if this node's range is outside our range
      if (node.from < from) return;
      if (node.from > to) return;

      // Emit text before this node
      if (node.from > last) {
        parts.push(escapeHtml(state.doc.sliceString(last, node.from)));
      }

      const tag = inlineTag(node.name);
      if (tag) {
        const inner = renderInline(state, node.from + tag.skipStart, node.to - tag.skipEnd);
        parts.push(tag.open + inner + tag.close);
        last = node.to;
        return false; // don't recurse into children (we handled them)
      }
    },
  });

  // Emit remaining text after last node
  if (last < to) {
    parts.push(escapeHtml(state.doc.sliceString(last, to)));
  }

  return parts.join("");
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

interface InlineTag {
  open: string;
  close: string;
  /** Characters to skip at start/end (marker delimiters like **, *, `) */
  skipStart: number;
  skipEnd: number;
}

const INLINE_TAGS: Record<string, InlineTag> = {
  StrongEmphasis: { open: "<strong>", close: "</strong>", skipStart: 2, skipEnd: 2 },
  Emphasis: { open: "<em>", close: "</em>", skipStart: 1, skipEnd: 1 },
  Strikethrough: { open: "<del>", close: "</del>", skipStart: 2, skipEnd: 2 },
  InlineCode: { open: "<code>", close: "</code>", skipStart: 1, skipEnd: 1 },
  Superscript: { open: "<sup>", close: "</sup>", skipStart: 1, skipEnd: 1 },
  Subscript: { open: "<sub>", close: "</sub>", skipStart: 1, skipEnd: 1 },
  Link: { open: "<a href=\"\">", close: "</a>", skipStart: 0, skipEnd: 0 },
  Autolink: { open: "<a href=\"\">", close: "</a>", skipStart: 0, skipEnd: 0 },
  Image: { open: "<img src=\"\" alt=\"\">", close: "", skipStart: 0, skipEnd: 0 },
};

function inlineTag(name: string): InlineTag | undefined {
  // Handle Citation: [@key] — wrap in span
  if (name === "Citation" || name.startsWith("Citation")) {
    return { open: '<span class="citation">', close: "</span>", skipStart: 0, skipEnd: 0 };
  }
  // Handle inline Math: $...$
  if (name === "MathInline" || name.startsWith("InlineMath")) {
    return { open: '<span class="math inline">\\(', close: "\\)</span>", skipStart: 1, skipEnd: 1 };
  }
  // Handle display Math: $$...$$ (will be caught as a block-level node, but just in case)
  if (name === "MathDisplay" || name.startsWith("DisplayMath")) {
    return { open: '<div class="math display">\\[', close: "\\]</div>", skipStart: 2, skipEnd: 2 };
  }
  return INLINE_TAGS[name];
}
```

- [ ] **Step 2: Write test file `packages/editor/src/preview-renderer/inline.test.ts`**

```typescript
import { describe, it, expect } from "vitest";
import { EditorState } from "@codemirror/state";
import { markdown } from "@codemirror/lang-markdown";
import { GFM } from "@lezer/markdown";
import { pandownExtensions } from "@pandown/grammar";
import { renderInline } from "./inline.ts";

function render(doc: string) {
  const state = EditorState.create({
    doc,
    extensions: [markdown({ extensions: [GFM, pandownExtensions] })],
  });
  return renderInline(state, 0, state.doc.length);
}

describe("renderInline", () => {
  it("renders plain text", () => {
    expect(render("hello")).toBe("hello");
  });

  it("renders **bold**", () => {
    expect(render("**bold**")).toBe("<strong>bold</strong>");
  });

  it("renders *italic*", () => {
    expect(render("*italic*")).toBe("<em>italic</em>");
  });

  it("renders `code`", () => {
    expect(render("`code`")).toBe("<code>code</code>");
  });

  it("renders ^superscript^", () => {
    expect(render("^sup^")).toBe("<sup>sup</sup>");
  });

  it("renders ~subscript~", () => {
    expect(render("~sub~")).toBe("<sub>sub</sub>");
  });

  it("escapes HTML in text", () => {
    expect(render("a < b")).toBe("a &lt; b");
  });
});
```

- [ ] **Step 3: Run tests**

```bash
cd packages/editor && pnpm test -- src/preview-renderer/inline.test.ts
```

Expected: 7 tests pass.

- [ ] **Step 4: Commit**

```bash
git add packages/editor/src/preview-renderer/inline.ts packages/editor/src/preview-renderer/inline.test.ts
git commit -m "feat: add inline node HTML renderer"
```

---

### Task 3: Block Node Converters + Main Entry

**Files:**
- Create: `packages/editor/src/preview-renderer/block.ts`
- Create: `packages/editor/src/preview-renderer/render.ts`
- Create: `packages/editor/src/preview-renderer/index.ts`
- Test: `packages/editor/src/preview-renderer/render.test.ts`

**Consumes:** `renderInline`, `htmlShell` from Tasks 1-2

**Produces:**
- `renderPreview(state: EditorState, css?: string): string` — main entry
- Block-level HTML converters

- [ ] **Step 1: Write `packages/editor/src/preview-renderer/block.ts`**

```typescript
import { syntaxTree } from "@codemirror/language";
import type { EditorState } from "@codemirror/state";
import { renderInline } from "./inline.ts";

export interface BlockHandler {
  (state: EditorState, from: number, to: number): string;
}

/**
 * Render block-level content. Walks the top-level tree,
 * dispatching each block node to its handler.
 */
export function renderBlocks(state: EditorState, from: number, to: number): string {
  const tree = syntaxTree(state);
  const parts: string[] = [];
  let last = from;

  tree.iterate({
    from, to,
    enter: (node) => {
      if (node.from < from) return;
      if (node.from >= to) return false;
      if (node.from > last) {
        parts.push(renderInline(state, last, node.from));
      }

      const handler = blockHandlers[node.name];
      if (handler) {
        parts.push(handler(state, node.from, node.to));
        last = node.to;
        return false;
      }
    },
  });

  if (last < to) {
    parts.push(renderInline(state, last, to));
  }

  return parts.join("\n");
}

const blockHandlers: Record<string, BlockHandler> = {};

function register(name: string, handler: BlockHandler) {
  blockHandlers[name] = handler;
}

register("Document", (state, from, to) => renderBlocks(state, from, to));

for (let i = 1; i <= 6; i++) {
  const level = i;
  register(`ATXHeading${i}`, (state, from, to) => {
    // Skip the # markers
    const line = state.doc.lineAt(from);
    const contentStart = line.from + line.text.search(/[^#\s]/);
    return `<h${level}>${renderInline(state, contentStart, to)}</h${level}>`;
  });
  register(`SetextHeading${i}`, (state, from, to) => {
    const line = state.doc.lineAt(from);
    return `<h${level}>${renderInline(state, line.from, line.to)}</h${level}>`;
  });
}

register("Paragraph", (state, from, to) => {
  // Don't wrap in <p> if it's inside a list item or blockquote
  const parent = findParent(state, from);
  if (parent === "ListItem" || parent === "Blockquote") {
    return renderInline(state, from, to);
  }
  return `<p>${renderInline(state, from, to)}</p>`;
});

register("Blockquote", (state, from, to) => {
  const inner = stripMarkers(state, from, to, ">");
  return `<blockquote>${renderBlocks(state, inner.from, inner.to)}</blockquote>`;
});

register("FencedCode", (state, from, to) => {
  const lines = state.doc.sliceString(from, to);
  // Strip the fence markers (```) and language tag
  const text = lines.replace(/^```\w*\n?/, "").replace(/\n```\s*$/, "");
  return `<pre><code>${escapeHtml(text)}</code></pre>`;
});

register("HorizontalRule", () => "<hr>");

// List handling — uses BulletList / OrderedList nodes
register("BulletList", (state, from, to) => {
  return `<ul>${renderListItems(state, from, to)}</ul>`;
});

register("OrderedList", (state, from, to) => {
  return `<ol>${renderListItems(state, from, to)}</ol>`;
});

register("ListItem", (state, from, to) => {
  const content = renderBlocks(state, from, to);
  return `<li>${content}</li>`;
});

register("Table", (state, from, to) => {
  return renderTable(state, from, to);
});

// ── Helpers ──────────────────────────────

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function findParent(state: EditorState, pos: number): string | null {
  const tree = syntaxTree(state);
  let parent: string | null = null;
  tree.iterate({
    enter: (node) => {
      if (node.from <= pos && node.to >= pos && node.name !== "Document") {
        parent = node.name;
      }
    },
  });
  return parent;
}

function stripMarkers(state: EditorState, from: number, to: number, marker: string): { from: number; to: number } {
  const text = state.doc.sliceString(from, to);
  const lines = text.split("\n").map((l) => l.replace(new RegExp(`^\\s*${marker}\\s?`), ""));
  // Return adjusted positions
  return { from, to };
}

function renderTable(state: EditorState, from: number, to: number): string {
  const text = state.doc.sliceString(from, to);
  const lines = text.split("\n").filter((l) => l.trim());
  if (lines.length < 2) return escapeHtml(text);

  const rows = lines.map((l) => {
    const cells = l.split("|").map((c) => c.trim()).filter(Boolean);
    return cells;
  });

  const maxCols = Math.max(...rows.map((r) => r.length));
  let html = "<table>";

  // First row + second row (separator) → thead
  if (rows.length >= 2) {
    html += "<thead><tr>";
    for (let c = 0; c < Math.max(rows[0].length, maxCols); c++) {
      html += `<th>${escapeHtml(rows[0][c] || "")}</th>`;
    }
    html += "</tr></thead>";
  }

  // Remaining rows → tbody
  html += "<tbody>";
  for (let r = 2; r < rows.length; r++) {
    html += "<tr>";
    for (let c = 0; c < maxCols; c++) {
      html += `<td>${escapeHtml(rows[r][c] || "")}</td>`;
    }
    html += "</tr>";
  }
  html += "</tbody></table>";

  return html;
}

function renderListItems(state: EditorState, from: number, to: number): string {
  // List items are handled by the ListItem node handler
  return renderBlocks(state, from, to);
}
```

- [ ] **Step 2: Write `packages/editor/src/preview-renderer/render.ts`**

```typescript
import { syntaxTree } from "@codemirror/language";
import type { EditorState } from "@codemirror/state";
import { renderBlocks } from "./block.ts";
import { htmlShell } from "./template.ts";

/**
 * Render the full editor state to an HTML preview string.
 * Uses the Lezer syntax tree — no IPC, no subprocess.
 */
export function renderPreview(state: EditorState, css?: string): string {
  const tree = syntaxTree(state);
  const bodyHtml = renderBlocks(state, 0, state.doc.length);
  return htmlShell(
    bodyHtml || "<p style='color:#999'>Empty document</p>",
    css,
  );
}
```

- [ ] **Step 3: Write `packages/editor/src/preview-renderer/index.ts`**

```typescript
export { renderPreview } from "./render.ts";
export { renderInline } from "./inline.ts";
export { renderBlocks } from "./block.ts";
export { htmlShell } from "./template.ts";
```

- [ ] **Step 4: Write `packages/editor/src/preview-renderer/render.test.ts`**

```typescript
import { describe, it, expect } from "vitest";
import { EditorState } from "@codemirror/state";
import { markdown } from "@codemirror/lang-markdown";
import { GFM } from "@lezer/markdown";
import { pandownExtensions } from "@pandown/grammar";
import { renderPreview } from "./render.ts";

function render(doc: string) {
  const state = EditorState.create({
    doc,
    extensions: [markdown({ extensions: [GFM, pandownExtensions] })],
  });
  return renderPreview(state);
}

describe("renderPreview", () => {
  it("renders a heading", () => {
    const html = render("# Title");
    expect(html).toContain("<h1>");
    expect(html).toContain("Title");
    expect(html).toContain("</h1>");
  });

  it("renders bold and italic", () => {
    const html = render("**bold** and *italic*");
    expect(html).toContain("<strong>bold</strong>");
    expect(html).toContain("<em>italic</em>");
  });

  it("renders a code block", () => {
    const html = render("```js\nconst x = 1\n```");
    expect(html).toContain("<pre><code>");
    expect(html).toContain("const x = 1");
  });

  it("renders a table", () => {
    const html = render("| a | b |\n|---|---|\n| 1 | 2 |");
    expect(html).toContain("<table>");
    expect(html).toContain("<th>a</th>");
    expect(html).toContain("<td>1</td>");
  });

  it("includes doctype and structure", () => {
    const html = render("hello");
    expect(html).toMatch(/^<!DOCTYPE html>/);
    expect(html).toContain("<body>");
    expect(html).toContain("</body>");
  });
});
```

- [ ] **Step 5: Run all preview-renderer tests**

```bash
cd packages/editor && pnpm test -- src/preview-renderer/
```

Expected: 12 tests pass (7 inline + 5 render).

- [ ] **Step 6: Commit**

```bash
git add packages/editor/src/preview-renderer/
git commit -m "feat: add block renderer and main preview entry"
```

---

### Task 4: PreviewPane Integration + Mode Toggle

**Files:**
- Modify: `packages/app/src/components/PreviewPane.tsx` — add toggle, use tree walker
- Modify: `packages/app/src/components/Editor.tsx` — pass EditorState to PreviewPane
- Modify: `packages/app/src/components/SettingsPanel.tsx` — update preview settings

- [ ] **Step 1: Update PreviewPane**

The PreviewPane now receives a `state: EditorState` prop instead of just `markdown: string`.
It uses `renderPreview(state, css)` for real-time preview, and falls back to `invoke("pandoc_to_html")` for pandoc mode.

Add a `mode` state and toggle button:

```typescript
import { useEffect, useRef, useState, useCallback } from "react";
import type { EditorState } from "@codemirror/state";
import { invoke } from "@tauri-apps/api/core";
import { renderPreview } from "@pandown/editor";

export type PreviewMode = "live" | "pandoc";

interface PreviewPaneProps {
  state: EditorState;
  css?: string;
}

export function PreviewPane({ state, css }: PreviewPaneProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [mode, setMode] = useState<PreviewMode>("live");
  const [html, setHtml] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout>>();

  // Live mode: synchronous tree-walk render on every state change
  useEffect(() => {
    if (mode !== "live") return;
    try {
      const result = renderPreview(state, css);
      setHtml(result);
      setError(null);
    } catch (e) {
      setError(String(e));
    }
  }, [state, css, mode]);

  // Pandoc mode: debounced invoke
  const doPandocRender = useCallback(async () => {
    setLoading(true);
    try {
      const result = await invoke<string>("pandoc_to_html", {
        markdown: state.doc.toString(),
        css: css ?? null,
      });
      setHtml(result);
      setError(null);
    } catch (e) {
      setError(String(e));
    }
    setLoading(false);
  }, [state, css]);

  useEffect(() => {
    if (mode !== "pandoc") return;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(doPandocRender, 800);
    return () => { if (timerRef.current) clearTimeout(timerRef.current); };
  }, [doPandocRender, mode]);

  const toggleMode = useCallback(() => {
    setMode((m) => (m === "live" ? "pandoc" : "live"));
  }, []);

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
      <div style={{
        display: "flex", alignItems: "center", justifyContent: "space-between",
        padding: "4px 8px", borderBottom: "1px solid var(--border-default)",
        fontSize: "11px", color: "var(--text-secondary)", flexShrink: 0,
        background: "var(--bg-surface-muted)",
      }}>
        <span>{loading ? "转换中…" : mode === "live" ? "实时预览" : "pandoc预览"}</span>
        <button
          onClick={mode === "live" ? doPandocRender : toggleMode}
          disabled={loading}
          style={{
            border: "1px solid var(--border-default)", background: "var(--bg-surface)",
            borderRadius: "4px", padding: "2px 10px", cursor: "pointer",
            fontSize: "11px",
          }}
        >
          {mode === "live" ? "pandoc预览" : "实时预览"}
        </button>
      </div>
      <div style={{ flex: 1, overflow: "auto", position: "relative" }}>
        {error ? (
          <div style={{ padding: "16px", color: "#D32F2F", fontSize: "13px", fontFamily: "var(--font-mono)", whiteSpace: "pre-wrap" }}>
            {error}
          </div>
        ) : (
          <iframe ref={iframeRef} srcDoc={html}
            style={{ width: "100%", height: "100%", border: "none" }}
            sandbox="allow-scripts" />
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Update Editor.tsx**

In Editor.tsx, change the PreviewPane usage from `markdown={editorState.doc}` to `state={view.state}` and pass a ref to the EditorView so the preview can access the latest state.

Replace the existing `PreviewPane` usage in the split mode section:

```typescript
// Before:
<PreviewPane markdown={editorState.doc} />

// After:
<PreviewPane state={view.state} />
```

Add import:
```typescript
import { EditorView } from "@codemirror/view";
```

- [ ] **Step 3: Update SettingsPanel**

Remove the debounced/auto-refresh settings since live mode is instant and pandoc mode is manual.

Replace the preview refresh intensity row with just a simpler note:

```tsx
<SettingsRow
  label="实时预览"
  hint="基于解析器的实时渲染，无需 IPC 开销"
  control={<span style={{ fontSize: 12, color: "var(--text-secondary)" }}>已启用</span>}
/>
```

- [ ] **Step 4: Verify typecheck**

```bash
cd packages/editor && pnpm typecheck
cd packages/app && pnpm typecheck
```

Expected: both pass.

- [ ] **Step 5: Run all tests**

```bash
cd packages/editor && pnpm test
```

Expected: all tests pass.

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat: integrate live preview renderer with pandoc toggle"
```

---

## Plan Summary

| Task | Module | Deliverable |
|---|---|---|
| 1 | template + CSS | HTML shell + shared stylesheet |
| 2 | inline.ts | Inline node → HTML converters (+ 7 tests) |
| 3 | block.ts + render.ts | Block converters + main entry (+ 5 tests) |
| 4 | PreviewPane | Mode toggle integration (live ↔ pandoc) |

**Total:** 4 tasks, ~20 steps, ~12 unit tests.
