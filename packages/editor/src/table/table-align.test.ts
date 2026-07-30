import { describe, it, expect } from "vitest";
import { EditorState } from "@codemirror/state";
import { findTableBlock } from "./table-detect.ts";
import { alignTable } from "./table-align.ts";

function doc(lines: string[]) {
  return EditorState.create({ doc: lines.join("\n") }).doc;
}

function align(docText: string[], cursorLine: number) {
  const d = doc(docText);
  const block = findTableBlock(d, cursorLine);
  if (!block) return null;
  return alignTable(d, block);
}

describe("alignTable", () => {
  it("aligns a basic 3x3 table", () => {
    const result = align(["|a|b|c|", "|---|---|---|", "|1|2|3|"], 1);
    expect(result?.lines).toEqual([
      "| a | b | c |",
      "|---|---|---|",
      "| 1 | 2 | 3 |",
    ]);
  });

  it("pads cells within each column to the column's max width", () => {
    const result = align(["|a|longcell|c|", "|---|---|---|", "|1|2|3|"], 1);
    expect(result?.lines).toEqual([
      "| a | longcell | c |",
      "|---|----------|---|",
      "| 1 | 2        | 3 |",
    ]);
  });

  it("preserves and expands alignment colons", () => {
    const result = align(["| a | b | c |", "|:--|:--:|---:|", "| 1 | 2 | 3 |"], 1);
    // colWidths = [1,1,1]; separator dash count = [3,3,3] with colons
    expect(result?.lines[1]).toBe("|:---|:---:|---:|");
  });

  it("preserves leading whitespace", () => {
    const result = align(["  | a | b |", "  |---|---|", "  | 1 | 2 |"], 1);
    expect(result?.lines[0]).toBe("  | a | b |");
    expect(result?.lines[1]).toBe("  |---|---|");
    expect(result?.lines[2]).toBe("  | 1 | 2 |");
  });

  it("handles inconsistent column count by padding", () => {
    const result = align(["|a|b|", "|---|---|", "|1|2|3|extra|"], 1);
    // colWidths = [1, 1, 1, 5]
    expect(result?.lines[0]).toBe("| a | b |   |       |");
    expect(result?.lines[2]).toBe("| 1 | 2 | 3 | extra |");
  });

  it("handles empty cells", () => {
    const result = align(["|a||c|", "|---|---|---|", "|1||3|"], 1);
    // colWidths = [1, 0, 1] — middle col empty cell gets min 1
    expect(result?.lines[0]).toBe("| a |   | c |");
    expect(result?.lines[2]).toBe("| 1 |   | 3 |");
  });

  it("computes correct doc range", () => {
    const d = doc(["prefix", "|a|b|", "|---|---|", "|1|2|", "suffix"]);
    const block = findTableBlock(d, 2)!;
    const result = alignTable(d, block);
    expect(result.from).toBe(d.line(2).from);
    expect(result.to).toBe(d.line(4).to);
  });
});
