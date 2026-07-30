import type { Text } from "@codemirror/state";

export interface MathRange {
  readonly from: number;
  readonly to: number;
  readonly display: boolean;
  readonly latex: string;
}

interface FenceRange {
  readonly from: number;
  readonly to: number;
}

/**
 * Find all math formula ranges ($...$, $$...$$) in a document.
 * Excludes code fences and escaped \$ signs.
 */
export function findMathRanges(doc: Text): MathRange[] {
  const ranges: MathRange[] = [];
  const text = doc.toString();

  // Collect code fence ranges by pairing up ``` lines
  const fences: FenceRange[] = [];
  const fenceRe = /^```/gm;
  let m: RegExpExecArray | null;
  const fenceLines: number[] = [];
  while ((m = fenceRe.exec(text)) !== null) {
    fenceLines.push(doc.lineAt(m.index).number);
  }
  for (let i = 0; i + 1 < fenceLines.length; i += 2) {
    const start = doc.line(fenceLines[i]).from;
    const end = doc.line(fenceLines[i + 1]).to;
    fences.push({ from: start, to: end });
  }

  /**
   * Check if a character position falls inside any code fence range.
   */
  function isInsideFence(pos: number): boolean {
    for (const f of fences) {
      if (pos < f.from) continue;
      if (pos <= f.to) return true;
    }
    return false;
  }

  let i = 0;
  while (i < text.length) {
    // Skip escaped \$
    if (text[i] === "\\" && text[i + 1] === "$") {
      i += 2;
      continue;
    }

    if (text[i] === "$") {
      // Check for display math $$
      const display = text[i + 1] === "$";
      const start = i;
      const delimLen = display ? 2 : 1;
      const searchStart = i + delimLen;

      // Find closing delimiter
      const closeIdx = text.indexOf(display ? "$$" : "$", searchStart);
      if (closeIdx === -1) {
        i++;
        continue;
      }

      const latex = text.slice(searchStart, closeIdx);
      // Inline $ must not contain newlines
      if (!display && latex.includes("\n")) {
        i++;
        continue;
      }

      const from = start;
      const to = closeIdx + delimLen;

      // Ensure the math range isn't inside a code fence
      if (isInsideFence(from) || isInsideFence(to)) {
        i = to;
        continue;
      }

      if (latex.trim()) {
        ranges.push({ from, to, display, latex });
      }

      i = to;
      continue;
    }
    i++;
  }

  return ranges;
}
