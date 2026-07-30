# Math Formula Hover Preview

**Date**: 2026-07-30
**Status**: Draft
**Stack**: CodeMirror 6, KaTeX, TypeScript

## 1. Overview

Math formula rendering via hover tooltip. Inline `$...$` and display `$$...$$` math remain as
source code in the editor (GhostWrite style). When the user hovers over a formula, a popup
appears showing the KaTeX-rendered result.

## 2. Behavior

| Trigger | Behavior |
|---|---|
| Hover over `$...$` range | Show KaTeX-rendered inline formula in floating popup |
| Hover over `$$...$$` range | Show KaTeX-rendered display formula in floating popup |
| Mouse leaves formula or popup | Popup disappears |
| `\$` escaped dollar | Not detected as math |
| Code block `` ` ``` content | `$` inside code fences not detected |

## 3. File Structure

```
packages/editor/src/
├── math/
│   ├── index.ts          # Barrel export
│   ├── math-detect.ts    # Regex-based $...$ / $$...$$ detection (pure function)
│   └── math-hover.ts     # ViewPlugin handling hover → KaTeX popup
```

## 4. Detection (`math-detect.ts`)

```typescript
interface MathRange {
  /** Start offset in document. */
  from: number;
  /** End offset in document. */
  to: number;
  /** True for display math ($$), false for inline ($). */
  display: boolean;
  /** The raw LaTeX content (without delimiters). */
  latex: string;
}

/**
 * Find all math ranges in the document.
 * Handles: $inline$, $$display$$, escaped \$, and code block exclusion.
 */
function findMathRanges(doc: Text): MathRange[];
```

Rules:
- `$...$` — inline, no newlines inside
- `$$...$$` — display, may contain newlines
- `\$` — ignored
- Inside fenced code blocks (```) — ignored

## 5. Hover Popup (`math-hover.ts`)

A CodeMirror `ViewPlugin` that:
1. Tracks `pointermove` events on the editor
2. On hover, checks if cursor is within a `MathRange`
3. If yes, computes popup position (based on `view.coordsAtPos`)
4. Creates a KaTeX-rendered popup via DOM (or `createPortal`)
5. Removes popup on `pointerleave`

The popup is a simple `<div>` positioned absolutely, appended to `document.body`:
```
┌──────────────────────────────┐
│  E = mc²  (KaTeX rendered)   │
└──────────────────────────────┘
```

No extra DOM library needed.

## 6. Dependencies

- `katex` npm package (rendering)
- `@katex/katex.css` or inline KaTeX CSS
- Already in markra_v2 as reference

## 7. Non-Goals

- No widget replacement of source text
- No click-to-edit mode
- No formula numbering or cross-references
- No autocomplete for LaTeX commands
