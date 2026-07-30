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
