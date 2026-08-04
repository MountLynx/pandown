import { describe, expect, it } from "vitest";
import { parseUnifiedDiff } from "./parse-unified-diff.ts";

describe("parseUnifiedDiff", () => {
  it("maps paired -/+ lines to modified", () => {
    const diff = [
      "diff --git a/test.md b/test.md",
      "index 5af6c96..9f65f15 100644",
      "--- a/test.md",
      "+++ b/test.md",
      "@@ -1,2 +1,2 @@",
      "-old line 1",
      "-old line 2",
      "+new line 1",
      "+new line 2",
    ].join("\n");
    expect(parseUnifiedDiff(diff, 10)).toEqual([
      { line: 1, type: "modified" },
      { line: 2, type: "modified" },
    ]);
  });

  it("maps pure additions to added", () => {
    const diff = [
      "@@ -0,0 +3,2 @@",
      "+added line 1",
      "+added line 2",
    ].join("\n");
    expect(parseUnifiedDiff(diff, 10)).toEqual([
      { line: 3, type: "added" },
      { line: 4, type: "added" },
    ]);
  });

  it("maps pure deletions to a single deleted marker at the deletion position", () => {
    const diff = [
      "@@ -5,3 +4,0 @@",
      "-deleted 1",
      "-deleted 2",
      "-deleted 3",
    ].join("\n");
    expect(parseUnifiedDiff(diff, 10)).toEqual([{ line: 5, type: "deleted" }]);
  });

  it("clamps an end-of-file deletion to the last line", () => {
    const diff = [
      "@@ -11,2 +9,0 @@",
      "-deleted 1",
      "-deleted 2",
    ].join("\n");
    expect(parseUnifiedDiff(diff, 9)).toEqual([{ line: 9, type: "deleted" }]);
    expect(parseUnifiedDiff(diff, 8)).toEqual([{ line: 8, type: "deleted" }]);
  });

  it("handles an unbalanced hunk (fewer additions than deletions)", () => {
    const diff = [
      "@@ -1,3 +1,1 @@",
      "-old a",
      "-old b",
      "-old c",
      "+new a",
    ].join("\n");
    expect(parseUnifiedDiff(diff, 10)).toEqual([
      { line: 1, type: "modified" },
      { line: 2, type: "deleted" },
    ]);
  });

  it("parses multiple hunks in order", () => {
    const diff = [
      "@@ -1,1 +1,1 @@",
      "-a",
      "+A",
      "@@ -10,2 +9,0 @@",
      "-x",
      "-y",
    ].join("\n");
    expect(parseUnifiedDiff(diff, 20)).toEqual([
      { line: 1, type: "modified" },
      { line: 10, type: "deleted" },
    ]);
  });

  it("ignores '\\ No newline at end of file' markers", () => {
    const diff = [
      "@@ -1,1 +1,2 @@",
      "-a",
      "+b",
      "+c",
      "\\ No newline at end of file",
    ].join("\n");
    expect(parseUnifiedDiff(diff, 10)).toEqual([
      { line: 1, type: "modified" },
      { line: 2, type: "added" },
    ]);
  });

  it("returns [] for empty or non-diff input", () => {
    expect(parseUnifiedDiff("", 10)).toEqual([]);
    expect(parseUnifiedDiff("not a diff at all", 10)).toEqual([]);
  });

  it("handles real git output with trailing newline", () => {
    const diff = [
      "@@ -5,3 +4,0 @@",
      "-d1",
      "-d2",
      "-d3",
    ].join("\n") + "\n"; // git diff 输出总以 \n 结尾
    expect(parseUnifiedDiff(diff, 10)).toEqual([{ line: 5, type: "deleted" }]);
  });

  it("places multiple deletion hunks at the true positions", () => {
    const diff = [
      "@@ -5,1 +4,0 @@",
      "-x",
      "@@ -10,2 +9,0 @@",
      "-y",
      "-z",
    ].join("\n") + "\n";
    expect(parseUnifiedDiff(diff, 10)).toEqual([
      { line: 5, type: "deleted" },
      { line: 10, type: "deleted" },
    ]);
  });

  it("places leftover deletion after a mixed delete+edit hunk correctly", () => {
    const diff = [
      "@@ -5,2 +5,1 @@",
      "-l5",
      "-l6",
      "+l6 changed",
    ].join("\n") + "\n";
    expect(parseUnifiedDiff(diff, 10)).toEqual([
      { line: 5, type: "modified" },
      { line: 6, type: "deleted" },
    ]);
  });

  it("produces modified + clamped deleted on the same line for a tail replacement", () => {
    // 10 行文件：第 10 行修改 + 旧第 11 行删除 → 删除钳到末行 10，与修改同行
    const diff = [
      "@@ -10,2 +10,1 @@",
      "-old10",
      "-old11",
      "+new10",
    ].join("\n") + "\n";
    expect(parseUnifiedDiff(diff, 10)).toEqual([
      { line: 10, type: "modified" },
      { line: 10, type: "deleted" },
    ]);
  });
});
