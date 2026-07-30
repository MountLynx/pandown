# Preview Renderer — Lightweight HTML Preview

**Date**: 2026-07-30
**Status**: Draft
**Stack**: Lezer syntax tree → HTML, CodeMirror 6, TypeScript

## 1. Overview

Replace the pandoc CLI-based preview with a lightweight in-process HTML renderer that walks the
existing Lezer syntax tree to produce HTML. The pandoc CLI path remains as a "pandoc preview"
toggle for final output verification. A single CSS file works for both preview and exported HTML.

## 2. Behavior

| Mode | Trigger | Rendering | IPC? |
|---|---|---|---|
| 实时预览 (default) | Any edit | Tree walk → HTML → iframe | No |
| pandoc预览 | Button click | invoke("pandoc_to_html") → iframe | Yes |

The toggle button is always visible on the preview pane header.

## 3. File Structure

```
packages/editor/src/
├── preview-renderer/
│   ├── index.ts           # Barrel export
│   ├── render.ts          # Main entry: parse doc → walk tree → HTML string
│   ├── inline.ts          # Inline node converters
│   ├── block.ts           # Block-level node converters
│   └── template.ts        # HTML shell (<html><head><style>…</style><body>…</body>)
packages/app/src/styles/
├── preview.css            # Shared CSS for preview and export (new)
```

## 4. Renderer

### Entry (`render.ts`)

```typescript
import { syntaxTree } from "@codemirror/language";
import type { EditorState } from "@codemirror/state";

function renderPreview(state: EditorState, css?: string): string {
  const tree = syntaxTree(state);
  const bodyHtml = renderBlock(state, tree, 0, state.doc.length);
  return htmlShell(bodyHtml, css);
}
```

### Inline node map (`inline.ts`)

| Lezer Node | HTML Tag |
|---|---|
| `StrongEmphasis` | `<strong>` |
| `Emphasis` | `<em>` |
| `Strikethrough` | `<del>` |
| `InlineCode` | `<code>` |
| `Link` | `<a href="...">` |
| `Image` | `<img src="..." alt="...">` |
| `Superscript` | `<sup>` |
| `Subscript` | `<sub>` |
| `Citation` | `<span class="citation">[@key]</span>` |
| `Math` inline | `<span class="math inline">\(...\)</span>` |
| `Autolink` | `<a href="...">` |
| `HTMLTag` | passed through raw |

### Block node map (`block.ts`)

| Lezer Node | HTML Tag |
|---|---|
| `ATXHeading1-6` / `SetextHeading1-2` | `<h1-6>` |
| `Paragraph` | `<p>` |
| `Blockquote` | `<blockquote>` |
| `FencedCode` / `CodeBlock` | `<pre><code>` |
| `HorizontalRule` | `<hr>` |
| `OrderedList` | `<ol>` |
| `BulletList` | `<ul>` |
| `ListItem` | `<li>` |
| `Table` | `<table>` with `<thead>`/`<tbody>` |

### Tree walking strategy

Use `tree.iterate({ enter: (node) => ... })` to walk the Lezer tree.
Block-level nodes generate opening/closing tags and recurse into children.
Inline nodes generate their tags and splice in text content.

## 5. CSS Strategy

A single `preview.css` file styles standard HTML elements:

```css
/* Used by both preview renderer AND pandoc --css export */
body { font-family: ...; line-height: 1.65; max-width: 780px; margin: 0 auto; padding: 24px; }
h1 { font-size: 2em; font-weight: 700; }
h2 { font-size: 1.5em; }
code { font-family: var(--font-mono); background: #f5f5f5; padding: 2px 6px; border-radius: 3px; }
pre code { background: none; padding: 0; }
blockquote { color: #555; font-style: italic; }
table { border-collapse: collapse; width: 100%; }
th, td { border: 1px solid #ddd; padding: 8px 12px; text-align: left; }
th { background: #f5f5f5; font-weight: 600; }
```

## 6. UI Integration

PreviewPane changes:
- Replace debounced `invoke("pandoc_to_html")` with synchronous tree walk render
- Add header toolbar with toggle button
- Button label: "pandoc预览" / "实时预览"
- On "pandoc预览" click: call existing invoke path
- On "实时预览" click: switch back to tree walk path

## 7. Scope

**In scope:**
- All inline/block nodes listed above
- Math rendered with KaTeX in preview
- Citations as styled placeholder
- Single CSS for preview and export

**Out of scope:**
- YAML metadata rendering
- Footnote support
- Citation rendering (citeproc)
- Incremental/diff-based re-rendering
