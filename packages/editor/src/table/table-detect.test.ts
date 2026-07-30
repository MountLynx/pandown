import { describe, it, expect } from "vitest";
import { EditorState } from "@codemirror/state";
import { findTableBlock } from "./table-detect.ts";

function doc(lines: string[]) {
  return EditorState.create({ doc: lines.join("\n") }).doc;
}

describe("findTableBlock", () => {
  it("detects a simple 3-row table", () => {
    const d = doc(["| a | b |", "|---|---|", "| 1 | 2 |"]);
    const block = findTableBlock(d, 1);
    expect(block).toEqual({ startLine: 1, endLine: 3, separatorIndex: 1 });
  });

  it("detects table from middle row", () => {
    const d = doc(["| a | b |", "|---|---|", "| 1 | 2 |"]);
    const block = findTableBlock(d, 3);
    expect(block).toEqual({ startLine: 1, endLine: 3, separatorIndex: 1 });
  });

  it("returns null for non-table line", () => {
    const d = doc(["# Heading", "| a | b |", "|---|---|"]);
    expect(findTableBlock(d, 1)).toBeNull();
  });

  it("returns null for single row without separator", () => {
    const d = doc(["| a | b |"]);
    expect(findTableBlock(d, 1)).toBeNull();
  });

  it("stops at non-table boundary", () => {
    const d = doc(["para", "| a | b |", "|---|---|", "| 1 | 2 |", "more"]);
    const block = findTableBlock(d, 2);
    expect(block).toEqual({ startLine: 2, endLine: 4, separatorIndex: 1 });
  });

  it("handles leading whitespace", () => {
    const d = doc(["  | a | b |", "  |---|---|", "  | 1 | 2 |"]);
    const block = findTableBlock(d, 1);
    expect(block?.startLine).toBe(1);
  });

  it("detects separator with alignment colons", () => {
    const d = doc(["| a | b | c |", "|:--|:--:|---:|", "| 1 | 2 | 3 |"]);
    const block = findTableBlock(d, 1);
    expect(block?.separatorIndex).toBe(1);
  });

  it("returns null for cursor outside table on a non-table line within the block vicinity", () => {
    const d = doc(["| a |", "|---|", "| 1 |", "", "not table"]);
    expect(findTableBlock(d, 5)).toBeNull();
  });
});
