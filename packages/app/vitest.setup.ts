import "@testing-library/jest-dom/vitest";

// jsdom has no layout engine: Range.getClientRects/getBoundingClientRect are
// unimplemented, and CodeMirror's EditorView.measure calls them from a rAF
// callback whose throw escapes as an uncaught exception in tests. Stub them
// with empty/zero rects so measurement is a no-op under jsdom.
if (typeof Range.prototype.getClientRects !== "function") {
  Range.prototype.getClientRects = function (): DOMRectList {
    return Object.assign([], { item: () => null }) as DOMRectList;
  };
  Range.prototype.getBoundingClientRect = function (): DOMRect {
    return {
      x: 0,
      y: 0,
      width: 0,
      height: 0,
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      toJSON: () => ({}),
    } as DOMRect;
  };
}
