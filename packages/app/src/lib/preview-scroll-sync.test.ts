import { describe, expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { EditorState } from "@codemirror/state";
import { renderPreview } from "@pandown/editor";
import {
  collectMappedElements,
  findMappedElement,
  isMappingFresh,
  lineToPreviewScrollTop,
  previewScrollTopToLine,
  useFocusModeSync,
  type LineMappedElement,
} from "./preview-scroll-sync.ts";

/** 用假几何构造映射数组，与真实布局解耦。 */
function makeMapped(
  entries: [line: number, blockLines: number, top: number, height: number][],
): {
  mapped: LineMappedElement[];
  getTop: (el: Element) => number;
  getHeight: (el: Element) => number;
} {
  const mapped = entries.map(([line, blockLines], i) => ({
    line,
    blockLines,
    element: { index: i } as unknown as Element,
  }));
  const geoms = new Map<Element, [number, number]>();
  entries.forEach(([, , top, height], i) =>
    geoms.set(mapped[i].element, [top, height]),
  );
  return {
    mapped,
    getTop: (el) => geoms.get(el)![0],
    getHeight: (el) => geoms.get(el)![1],
  };
}

describe("collectMappedElements", () => {
  it("collects [data-line] elements sorted by line", () => {
    document.body.innerHTML = `
      <div data-line="1" data-lines="1"></div>
      <div data-line="10" data-lines="2"></div>
      <div data-line="5" data-lines="3"></div>
      <div></div>
    `;
    const mapped = collectMappedElements(document.body);
    expect(mapped.map((m) => m.line)).toEqual([1, 5, 10]);
    expect(mapped.map((m) => m.blockLines)).toEqual([1, 3, 2]);
  });

  it("defaults blockLines to 1 when data-lines is missing/invalid", () => {
    document.body.innerHTML = `
      <div data-line="3"></div>
      <div data-line="4" data-lines="abc"></div>
    `;
    const mapped = collectMappedElements(document.body);
    expect(mapped.every((m) => m.blockLines === 1)).toBe(true);
  });

  it("returns an empty array when nothing is mapped", () => {
    document.body.innerHTML = "<div>no data</div>";
    expect(collectMappedElements(document.body)).toEqual([]);
  });
});

describe("isMappingFresh", () => {
  it("is false for an empty mapping", () => {
    expect(isMappingFresh([])).toBe(false);
  });

  it("is true while the mapped elements stay connected", () => {
    document.body.innerHTML = `<div data-line="1" data-lines="1"></div>`;
    const mapped = collectMappedElements(document.body);
    expect(isMappingFresh(mapped)).toBe(true);
  });

  it("is false after innerHTML rebuild detaches the elements", () => {
    document.body.innerHTML = `<div data-line="1" data-lines="1"></div>`;
    const mapped = collectMappedElements(document.body);
    document.body.innerHTML = `<div data-line="2" data-lines="1"></div>`;
    expect(isMappingFresh(mapped)).toBe(false);
  });
});

describe("findMappedElement", () => {
  it("returns null for an empty mapping", () => {
    expect(findMappedElement([], 5)).toBeNull();
  });

  it("returns the block containing the line", () => {
    const { mapped } = makeMapped([
      [1, 2, 0, 40],
      [10, 2, 100, 80],
      [20, 1, 200, 30],
    ]);
    expect(findMappedElement(mapped, 11)!.line).toBe(10);
    expect(findMappedElement(mapped, 20)!.line).toBe(20);
  });

  it("falls back to the first block when the line is above it", () => {
    const { mapped } = makeMapped([[3, 2, 0, 40]]);
    expect(findMappedElement(mapped, 1)!.line).toBe(3);
  });

  it("returns the last block when the line is past it", () => {
    const { mapped } = makeMapped([
      [1, 1, 0, 30],
      [10, 2, 100, 80],
    ]);
    expect(findMappedElement(mapped, 99)!.line).toBe(10);
  });
});

describe("lineToPreviewScrollTop", () => {
  it("returns null for an empty mapping", () => {
    const { mapped, getTop, getHeight } = makeMapped([]);
    expect(lineToPreviewScrollTop(mapped, 5, getTop, getHeight)).toBeNull();
  });

  it("returns 0 when the line is above the first block", () => {
    const { mapped, getTop, getHeight } = makeMapped([
      [5, 2, 100, 40],
      [9, 1, 200, 20],
    ]);
    expect(lineToPreviewScrollTop(mapped, 2, getTop, getHeight)).toBe(0);
  });

  it("aligns a block-start line to the element top", () => {
    const { mapped, getTop, getHeight } = makeMapped([
      [5, 2, 100, 40],
      [9, 1, 200, 20],
    ]);
    expect(lineToPreviewScrollTop(mapped, 5, getTop, getHeight)).toBe(100);
  });

  it("interpolates within a block by source-line fraction", () => {
    // 块从行 10 起、共 5 行：行 12 → (12-10)/(5-1) = 50% 高度
    const { mapped, getTop, getHeight } = makeMapped([[10, 5, 50, 200]]);
    expect(lineToPreviewScrollTop(mapped, 12, getTop, getHeight)).toBe(150);
  });

  it("maps the last line of a block to the element bottom", () => {
    const { mapped, getTop, getHeight } = makeMapped([[10, 5, 50, 200]]);
    expect(lineToPreviewScrollTop(mapped, 14, getTop, getHeight)).toBe(250);
  });

  it("clamps to the last block bottom when the line is past it", () => {
    const { mapped, getTop, getHeight } = makeMapped([
      [1, 1, 0, 30],
      [10, 2, 100, 80],
    ]);
    expect(lineToPreviewScrollTop(mapped, 99, getTop, getHeight)).toBe(180);
  });

  it("handles single-line blocks without division by zero", () => {
    const { mapped, getTop, getHeight } = makeMapped([
      [5, 1, 40, 25],
      [6, 1, 70, 25],
    ]);
    expect(lineToPreviewScrollTop(mapped, 5, getTop, getHeight)).toBe(40);
    expect(lineToPreviewScrollTop(mapped, 6, getTop, getHeight)).toBe(70);
  });
});

describe("previewScrollTopToLine", () => {
  it("returns null for an empty mapping", () => {
    const { mapped, getTop, getHeight } = makeMapped([]);
    expect(previewScrollTopToLine(mapped, 10, getTop, getHeight)).toBeNull();
  });

  it("returns the first line when scrolling above the first block", () => {
    const { mapped, getTop, getHeight } = makeMapped([
      [5, 2, 100, 40],
      [9, 1, 200, 20],
    ]);
    expect(previewScrollTopToLine(mapped, 0, getTop, getHeight)).toBe(5);
  });

  it("returns the block start line at the element top", () => {
    const { mapped, getTop, getHeight } = makeMapped([[10, 5, 50, 200]]);
    expect(previewScrollTopToLine(mapped, 50, getTop, getHeight)).toBe(10);
  });

  it("reverse-interpolates the line inside a block", () => {
    // 块行 10-14（5 行）、高 200：滚动到 150 → (150-50)/200 = 0.5 → 行 12
    const { mapped, getTop, getHeight } = makeMapped([[10, 5, 50, 200]]);
    expect(previewScrollTopToLine(mapped, 150, getTop, getHeight)).toBe(12);
  });

  it("clamps to the last line of the last block past its bottom", () => {
    const { mapped, getTop, getHeight } = makeMapped([[10, 5, 50, 200]]);
    expect(previewScrollTopToLine(mapped, 9999, getTop, getHeight)).toBe(14);
  });

  it("picks the last block whose top is at or above the scroll position", () => {
    const { mapped, getTop, getHeight } = makeMapped([
      [1, 1, 0, 30],
      [10, 2, 100, 80],
    ]);
    // 块1 占 [0,30)，块2 占 [100,180)
    expect(previewScrollTopToLine(mapped, 99, getTop, getHeight)).toBe(1);
    expect(previewScrollTopToLine(mapped, 100, getTop, getHeight)).toBe(10);
    expect(previewScrollTopToLine(mapped, 140, getTop, getHeight)).toBe(11);
  });
});

describe("line spans from renderPreview (end-to-end)", () => {
  /** 渲染 includeLineData 输出并收集映射，验证行 span 参与滚动同步/高亮定位。 */
  function renderMapped(doc: string) {
    const state = EditorState.create({ doc });
    const html = renderPreview(state, undefined, undefined, {
      includeLineData: true,
    });
    const host = document.createElement("div");
    host.innerHTML = html;
    return { mapped: collectMappedElements(host), host };
  }

  it("maps a cursor line to the exact line span of a multi-line paragraph", () => {
    const { mapped } = renderMapped("第一段\n第二段文字\n第三段");
    const block = findMappedElement(mapped, 2)!;
    expect(block.element.tagName).toBe("SPAN");
    expect(block.element.getAttribute("data-line")).toBe("2");
    expect(block.element.textContent).toBe("第二段文字");
    // 第一行同样落在行 span（DOM 顺序上块级 <p> 在前，行 span 更精确）
    expect(findMappedElement(mapped, 1)!.element.getAttribute("data-line")).toBe("1");
  });

  it("falls back to the block element for code fences (no line spans)", () => {
    const { mapped } = renderMapped("```js\nconst x = 1\n```");
    const block = findMappedElement(mapped, 2)!;
    expect(block.element.tagName).toBe("CODE");
    expect(block.element.getAttribute("data-line")).toBe("1");
  });
});

describe("useFocusModeSync", () => {
  /** 真实 DOM + 映射；scrollTop 由 jsdom 原样存储（无布局），可断言不被改写。 */
  function mountMapping(html: string) {    const container = document.createElement("div");
    container.style.overflow = "auto";
    document.body.appendChild(container);
    container.innerHTML = html;
    const mappedRef = { current: collectMappedElements(container) };
    return { container, mappedRef, elements: Array.from(
      container.querySelectorAll<HTMLElement>("[data-line]"),
    ) };
  }

  it("highlights the block under the cursor without touching scrollTop", () => {
    const { container, mappedRef, elements } = mountMapping(
      `<div data-line="1" data-lines="1">a</div><div data-line="5" data-lines="2">b</div>`,
    );
    container.scrollTop = 123;
    const { rerender } = renderHook(
      ({ cursorLine }: { cursorLine: number }) =>
        useFocusModeSync({ enabled: true, cursorLine, mappedRef }),
      { initialProps: { cursorLine: 1 } },
    );
    expect(elements[0].style.backgroundColor).toBe("var(--focus-highlight)");
    expect(elements[1].style.backgroundColor).toBe("");
    expect(container.scrollTop).toBe(123);

    act(() => rerender({ cursorLine: 6 }));
    expect(elements[0].style.backgroundColor).toBe("");
    expect(elements[1].style.backgroundColor).toBe("var(--focus-highlight)");
    expect(container.scrollTop).toBe(123);

    // 超出末块：回退到最后一个块
    act(() => rerender({ cursorLine: 99 }));
    expect(elements[1].style.backgroundColor).toBe("var(--focus-highlight)");
    expect(container.scrollTop).toBe(123);
  });

  it("clears the highlight when disabled", () => {
    const { container, mappedRef, elements } = mountMapping(
      `<div data-line="1" data-lines="1">a</div>`,
    );
    container.scrollTop = 123;
    const { rerender } = renderHook(
      ({ enabled }: { enabled: boolean }) =>
        useFocusModeSync({ enabled, cursorLine: 1, mappedRef }),
      { initialProps: { enabled: true } },
    );
    expect(elements[0].style.backgroundColor).toBe("var(--focus-highlight)");
    act(() => rerender({ enabled: false }));
    expect(elements[0].style.backgroundColor).toBe("");
    expect(container.scrollTop).toBe(123);
  });
});
