# Math Formula Hover Preview — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Add hover-to-preview KaTeX rendering for `$...$` and `$$...$$` math in the editor, keeping source text visible (GhostWrite style).

**Architecture:** Two files: `math-detect.ts` (regex-based `$`/`$$` range detection) and `math-hover.ts` (ViewPlugin: pointermove → KaTeX popup). Integrated via `pandownEditor()`.

**Tech Stack:** CodeMirror 6, KaTeX, TypeScript

## Global Constraints

- Formula source is NEVER hidden or replaced (GhostWrite consistency)
- `\$` escaped dollars are ignored
- Code fence content (```) is excluded
- Inline `$...$` — no newlines inside
- Display `$$...$$` — may span multiple lines
- KaTeX rendering errors show fallback text, not crash
- Popup appended to `document.body`, positioned via `view.coordsAtPos()`

---

### Task 1: Math Range Detection (`math-detect.ts`)

**Files:**
- Create: `packages/editor/src/math/math-detect.ts`
- Test: `packages/editor/src/math/math-detect.test.ts`

**Produces:**
- `interface MathRange { from: number; to: number; display: boolean; latex: string }`
- `function findMathRanges(doc: Text): MathRange[]`

- [ ] **Step 1: Write `packages/editor/src/math/math-detect.ts`**

```typescript
import type { Text } from "@codemirror/state";

export interface MathRange {
  readonly from: number;
  readonly to: number;
  readonly display: boolean;
  readonly latex: string;
}

/**
 * Find all math formula ranges ($...$, $$...$$) in a document.
 * Excludes code fences and escaped \$ signs.
 */
export function findMathRanges(doc: Text): MathRange[] {
  const ranges: MathRange[] = [];
  const text = doc.toString();

  // Track code fence positions to exclude
  const codeFences = new Set<number>();
  const fenceRe = /^```/gm;
  let m: RegExpExecArray | null;
  const fenceLines: number[] = [];
  while ((m = fenceRe.exec(text)) !== null) {
    fenceLines.push(doc.lineAt(m.index).number);
  }
  // Pair up fence lines
  for (let i = 0; i + 1 < fenceLines.length; i += 2) {
    const start = doc.line(fenceLines[i]).from;
    const end = doc.line(fenceLines[i + 1]).to;
    for (let j = start; j <= end; j++) codeFences.add(j);
  }

  let i = 0;
  while (i < text.length) {
    // Skip escaped \$
    if (text[i] === "\\" && text[i + 1] === "$") { i += 2; continue; }

    if (text[i] === "$") {
      // Check for display math $$
      const display = text[i + 1] === "$";
      const start = i;
      const delimLen = display ? 2 : 1;
      const searchStart = i + delimLen;

      // Find closing delimiter
      const closeIdx = text.indexOf(display ? "$$" : "$", searchStart);
      if (closeIdx === -1) { i++; continue; }

      const latex = text.slice(searchStart, closeIdx);
      // Inline $ must not contain newlines
      if (!display && latex.includes("\n")) { i++; continue; }

      const from = start;
      const to = closeIdx + delimLen;

      // Ensure the math range isn't inside a code fence
      let insideFence = false;
      for (let j = from; j <= to; j++) {
        if (codeFences.has(j)) { insideFence = true; break; }
      }

      if (!insideFence && latex.trim()) {
        ranges.push({ from, to, display, latex });
      }

      i = to;
      continue;
    }
    i++;
  }

  return ranges;
}
```

- [ ] **Step 2: Write test file `packages/editor/src/math/math-detect.test.ts`**

```typescript
import { describe, it, expect } from "vitest";
import { EditorState } from "@codemirror/state";
import { findMathRanges } from "./math-detect.ts";

function doc(lines: string[]) {
  return EditorState.create({ doc: lines.join("\n") }).doc;
}

describe("findMathRanges", () => {
  it("detects inline $...$", () => {
    const d = doc(["text $E = mc^2$ more"]);
    const ranges = findMathRanges(d);
    expect(ranges).toHaveLength(1);
    expect(ranges[0].latex).toBe("E = mc^2");
    expect(ranges[0].display).toBe(false);
  });

  it("detects display $$...$$", () => {
    const d = doc(["text $$\\int x^2 dx$$ more"]);
    const ranges = findMathRanges(d);
    expect(ranges).toHaveLength(1);
    expect(ranges[0].latex).toBe("\\int x^2 dx");
    expect(ranges[0].display).toBe(true);
  });

  it("detects display $$ spanning multiple lines", () => {
    const d = doc(["$$", "\\int x^2", "dx$$"]);
    const ranges = findMathRanges(d);
    expect(ranges).toHaveLength(1);
    expect(ranges[0].display).toBe(true);
    expect(ranges[0].latex).toContain("\\int");
  });

  it("ignores escaped \\$", () => {
    const d = doc(["price is \\$5"]);
    expect(findMathRanges(d)).toHaveLength(0);
  });

  it("ignores $ inside code fences", () => {
    const d = doc(["```", "$formula$", "```"]);
    expect(findMathRanges(d)).toHaveLength(0);
  });

  it("ignores inline $ with newlines", () => {
    const d = doc(["$a\nb$"]);
    expect(findMathRanges(d)).toHaveLength(0);
  });

  it("detects multiple formulas", () => {
    const d = doc(["$a$ and $b$ and $$c$$"]);
    const ranges = findMathRanges(d);
    expect(ranges).toHaveLength(3);
  });

  it("handles unclosed $ gracefully", () => {
    const d = doc(["text $unclosed"]);
    expect(findMathRanges(d)).toHaveLength(0);
  });
});
```

- [ ] **Step 3: Run tests**

```bash
cd packages/editor && pnpm test -- src/math/math-detect.test.ts
```

Expected: 8 tests pass.

- [ ] **Step 4: Commit**

```bash
git add packages/editor/src/math/math-detect.ts packages/editor/src/math/math-detect.test.ts
git commit -m "feat: add math range detection"
```

---

### Task 2: Math Hover Plugin + Integration

**Files:**
- Create: `packages/editor/src/math/math-hover.ts`
- Create: `packages/editor/src/math/index.ts`
- Modify: `packages/editor/src/editor.ts` — register math hover plugin
- Modify: `packages/editor/src/index.ts` — export math plugin

**Consumes:** `MathRange`, `findMathRanges` from Task 1

**Produces:** Hover popup ViewPlugin + integration into `pandownEditor()`

- [ ] **Step 1: Install KaTeX**

```bash
cd packages/editor && pnpm add katex
cd packages/editor && pnpm add -D @types/katex
```

- [ ] **Step 2: Write `packages/editor/src/math/math-hover.ts`**

```typescript
import {
  EditorView,
  ViewPlugin,
  type ViewUpdate,
} from "@codemirror/view";
import katex from "katex";
import "katex/dist/katex.min.css";
import { findMathRanges } from "./math-detect.ts";

class MathHoverPlugin {
  private popup: HTMLElement | null = null;
  private currentRange: { from: number; to: number } | null = null;

  constructor(readonly view: EditorView) {
    this.view.dom.addEventListener("pointermove", this.onPointerMove);
    this.view.dom.addEventListener("pointerleave", this.onPointerLeave);
  }

  private onPointerMove = (event: PointerEvent) => {
    const pos = this.view.posAtCoords({ x: event.clientX, y: event.clientY });
    if (pos === null) { this.hidePopup(); return; }

    const ranges = findMathRanges(this.view.state.doc);
    const range = ranges.find((r) => pos >= r.from && pos <= r.to);

    if (!range) { this.hidePopup(); return; }

    // Same range — popup already visible
    if (this.currentRange && pos >= this.currentRange.from && pos <= this.currentRange.to) return;

    this.currentRange = { from: range.from, to: range.to };
    this.showPopup(range.latex, range.display, pos);
  };

  private onPointerLeave = () => {
    this.hidePopup();
  };

  private showPopup(latex: string, display: boolean, pos: number) {
    this.hidePopup();

    const coords = this.view.coordsAtPos(pos);
    if (!coords) return;

    const popup = document.createElement("div");
    popup.className = "pandown-math-popup";
    popup.style.cssText = `
      position: fixed;
      z-index: 1000;
      background: #1a1c1e;
      color: #f4f4f5;
      padding: 8px 14px;
      border-radius: 6px;
      box-shadow: 0 4px 16px rgba(0,0,0,0.3);
      font-size: ${display ? "18px" : "14px"};
      pointer-events: none;
      max-width: 600px;
      overflow-x: auto;
      transition: opacity 0.1s ease;
    `;

    // Position: above the hover point
    const rect = this.view.dom.getBoundingClientRect();
    popup.style.left = `${coords.left - rect.left + rect.left}px`;
    popup.style.top = `${coords.top - rect.top + rect.top - 8}px`;
    popup.style.transform = "translate(-50%, -100%)";

    try {
      katex.render(latex, popup, {
        displayMode: display,
        throwOnError: false,
        output: "html",
      });
    } catch {
      popup.textContent = `$${latex}$`;
      popup.style.color = "#e57373";
    }

    document.body.appendChild(popup);
    this.popup = popup;
  }

  private hidePopup() {
    if (this.popup) {
      this.popup.remove();
      this.popup = null;
    }
    this.currentRange = null;
  }

  destroy() {
    this.hidePopup();
    this.view.dom.removeEventListener("pointermove", this.onPointerMove);
    this.view.dom.removeEventListener("pointerleave", this.onPointerLeave);
  }
}

/**
 * ViewPlugin that shows a KaTeX-rendered popup when hovering over $...$ or $$...$$.
 * Source text is always visible (GhostWrite style).
 */
export const mathHoverPlugin = ViewPlugin.define(
  (view) => new MathHoverPlugin(view),
);
```

- [ ] **Step 3: Write `packages/editor/src/math/index.ts`**

```typescript
export { findMathRanges, type MathRange } from "./math-detect.ts";
export { mathHoverPlugin } from "./math-hover.ts";
```

- [ ] **Step 4: Update `packages/editor/src/editor.ts`**

Add imports:
```typescript
import { mathHoverPlugin } from "./math/math-hover.ts";
```

Add to the returned extensions array:
```typescript
mathHoverPlugin,
```

- [ ] **Step 5: Update `packages/editor/src/index.ts`**

Add exports:
```typescript
// Math
export { mathHoverPlugin, findMathRanges } from "./math/index.ts";
```

- [ ] **Step 6: Verify typecheck**

```bash
cd packages/editor && pnpm typecheck
```

Expected: passes (with pre-existing @types/node errors only).

- [ ] **Step 7: Run all tests**

```bash
cd packages/editor && pnpm test
```

Expected: all tests pass (existing + 8 math detect tests).

- [ ] **Step 8: Commit**

```bash
git add packages/editor/src/math/ packages/editor/src/editor.ts packages/editor/src/index.ts
git commit -m "feat: add KaTeX math hover preview"
```

---

## Plan Summary

| Task | Module | Deliverable |
|---|---|---|
| 1 | math-detect | Math range detection (+ 8 tests) |
| 2 | math-hover + integration | Hover popup ViewPlugin + KaTeX + wiring |

**Total:** 2 tasks, ~12 steps, ~8 unit tests.
