import { describe, expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { EditorState } from "@codemirror/state";
import { renderPreview } from "@pandown/editor";
import {
  collectMappedElements,
  findMappedElement,
  isMappingFresh,
  useCursorMarkerSync,
  type LineMappedElement,
} from "./preview-line-map.ts";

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
      [1, 2],
      [10, 2],
      [20, 1],
    ]);
    expect(findMappedElement(mapped, 11)!.line).toBe(10);
    expect(findMappedElement(mapped, 20)!.line).toBe(20);
  });

  it("falls back to the first block when the line is above it", () => {
    const { mapped } = makeMapped([[3, 2]]);
    expect(findMappedElement(mapped, 1)!.line).toBe(3);
  });

  it("returns the last block when the line is past it", () => {
    const { mapped } = makeMapped([
      [1, 1],
      [10, 2],
    ]);
    expect(findMappedElement(mapped, 99)!.line).toBe(10);
  });
});

/** 用最小元素构造映射数组（定位只看行号，与几何无关）。 */
function makeMapped(entries: [line: number, blockLines: number][]): {
  mapped: LineMappedElement[];
} {
  const mapped = entries.map(([line, blockLines], i) => ({
    line,
    blockLines,
    element: { index: i } as unknown as Element,
  }));
  return { mapped };
}

describe("line spans from renderPreview (end-to-end)", () => {
  /** 渲染 includeLineData 输出并收集映射，验证行 span 参与光标标记/高亮定位。 */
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

describe("useCursorMarkerSync", () => {
  /** 真实 DOM + 映射；scrollTop 由 jsdom 原样存储（无布局），可断言不被改写。 */
  function mountMapping(html: string) {
    const container = document.createElement("div");
    container.style.overflow = "auto";
    document.body.appendChild(container);
    container.innerHTML = html;
    const mappedRef = { current: collectMappedElements(container) };
    return {
      container,
      mappedRef,
      elements: Array.from(
        container.querySelectorAll<HTMLElement>("[data-line]"),
      ),
    };
  }

  it("marks the block under the cursor with the left bar, without touching scrollTop", () => {
    const { container, mappedRef, elements } = mountMapping(
      `<div data-line="1" data-lines="1">a</div><div data-line="5" data-lines="2">b</div>`,
    );
    container.scrollTop = 123;
    const { rerender } = renderHook(
      ({ cursorLine }: { cursorLine: number }) =>
        useCursorMarkerSync({ live: true, focusMode: false, cursorLine, mappedRef }),
      { initialProps: { cursorLine: 1 } },
    );
    expect(elements[0].style.boxShadow).toBe("inset 3px 0 0 0 var(--cursor-marker)");
    expect(elements[0].style.backgroundColor).toBe("");
    expect(elements[1].style.boxShadow).toBe("");
    expect(container.scrollTop).toBe(123);

    act(() => rerender({ cursorLine: 6 }));
    expect(elements[0].style.boxShadow).toBe("");
    expect(elements[1].style.boxShadow).toBe("inset 3px 0 0 0 var(--cursor-marker)");
    expect(container.scrollTop).toBe(123);

    // 超出末块：回退到最后一个块
    act(() => rerender({ cursorLine: 99 }));
    expect(elements[1].style.boxShadow).toBe("inset 3px 0 0 0 var(--cursor-marker)");
    expect(container.scrollTop).toBe(123);
  });

  it("uses the focus-mode background instead of the bar when focus mode is on", () => {
    const { mappedRef, elements } = mountMapping(
      `<div data-line="1" data-lines="1">a</div>`,
    );
    const { rerender } = renderHook(
      ({ focusMode }: { focusMode: boolean }) =>
        useCursorMarkerSync({ live: true, focusMode, cursorLine: 1, mappedRef }),
      { initialProps: { focusMode: false } },
    );
    expect(elements[0].style.boxShadow).toBe("inset 3px 0 0 0 var(--cursor-marker)");

    // 开专注：竖条换成整块背景高亮
    act(() => rerender({ focusMode: true }));
    expect(elements[0].style.boxShadow).toBe("");
    expect(elements[0].style.backgroundColor).toBe("var(--focus-highlight)");

    // 关专注：换回竖条
    act(() => rerender({ focusMode: false }));
    expect(elements[0].style.boxShadow).toBe("inset 3px 0 0 0 var(--cursor-marker)");
    expect(elements[0].style.backgroundColor).toBe("");
  });

  it("clears the marker when leaving live mode and never touches scrollTop", () => {
    const { container, mappedRef, elements } = mountMapping(
      `<div data-line="1" data-lines="1">a</div>`,
    );
    container.scrollTop = 123;
    const { rerender } = renderHook(
      ({ live }: { live: boolean }) =>
        useCursorMarkerSync({ live, focusMode: false, cursorLine: 1, mappedRef }),
      { initialProps: { live: true } },
    );
    expect(elements[0].style.boxShadow).toBe("inset 3px 0 0 0 var(--cursor-marker)");
    act(() => rerender({ live: false }));
    expect(elements[0].style.boxShadow).toBe("");
    expect(elements[0].style.backgroundColor).toBe("");
    expect(container.scrollTop).toBe(123);
  });
});
