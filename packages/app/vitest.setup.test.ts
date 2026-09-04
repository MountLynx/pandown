import { describe, expect, it } from "vitest";

// CodeMirror's EditorView.measure calls Range.getClientRects() /
// getBoundingClientRect() from a requestAnimationFrame callback. jsdom has no
// layout engine, so those methods are missing and a throw there escapes the
// test that scheduled it as an uncaught exception. vitest.setup.ts shims them;
// these tests pin the shim.
describe("vitest.setup.ts jsdom layout shims", () => {
  it("provides Range client-rect methods", () => {
    expect(typeof Range.prototype.getClientRects).toBe("function");
    expect(typeof Range.prototype.getBoundingClientRect).toBe("function");
  });

  it("returns empty rect lists and zero rects", () => {
    const range = document.createRange();
    const rects = range.getClientRects();
    expect(rects.length).toBe(0);
    expect(rects.item(0)).toBeNull();
    const rect = range.getBoundingClientRect();
    expect(rect.width).toBe(0);
    expect(rect.height).toBe(0);
    expect([...rects]).toEqual([]);
  });
});
