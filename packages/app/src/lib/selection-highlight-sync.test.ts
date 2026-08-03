import { describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useSelectionHighlightSync } from "./selection-highlight-sync.ts";
import type { SourceSelectionSegment } from "./selection-map.ts";
import { collectMappedElements } from "./preview-scroll-sync.ts";

const HIGHLIGHT = "var(--selection-highlight)";

/** 构造 shadow host + 行 span 结构（模拟渲染端输出）。 */
function mountPreview(html: string) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = html;
  const mappedRef = { current: collectMappedElements(root) };
  return { host, root, mappedRef };
}

const PARAGRAPH_HTML =
  '<p data-line="1" data-lines="3">' +
  '<span data-line="1" data-cols="1">第一行</span>\n' +
  '<span data-line="2" data-cols="1">第二行</span>\n' +
  '<span data-line="3" data-cols="1">第三行</span></p>';

const SEG_2: SourceSelectionSegment[] = [{ line: 2, colFrom: 0, colTo: 3, text: "第二行" }];
const SEG_1_2: SourceSelectionSegment[] = [
  { line: 1, colFrom: 0, colTo: 3, text: "第一行" },
  { line: 2, colFrom: 0, colTo: 3, text: "第二行" },
];

describe("useSelectionHighlightSync", () => {
  it("highlights the line spans covered by the editor selection (fallback path)", () => {
    // jsdom 无 CSS.highlights：走整行行内样式的降级路径
    const { root, mappedRef } = mountPreview(PARAGRAPH_HTML);
    const { rerender } = renderHook(
      ({ selection }: { selection: SourceSelectionSegment[] | null }) =>
        useSelectionHighlightSync({
          enabled: true,
          selection,
          mappedRef,
        }),
      { initialProps: { selection: SEG_2 as SourceSelectionSegment[] | null } },
    );
    const spans = root.querySelectorAll<HTMLElement>("[data-line]");
    // spans = [p(1), span(1), span(2), span(3)]：p 是块级，不参与行高亮
    expect(spans[0].style.backgroundColor).toBe("");
    expect(spans[1].style.backgroundColor).toBe("");
    expect(spans[2].style.backgroundColor).toBe(HIGHLIGHT);
    expect(spans[3].style.backgroundColor).toBe("");

    act(() => rerender({ selection: SEG_1_2 }));
    expect(spans[0].style.backgroundColor).toBe("");
    expect(spans[1].style.backgroundColor).toBe(HIGHLIGHT);
    expect(spans[2].style.backgroundColor).toBe(HIGHLIGHT);
    expect(spans[3].style.backgroundColor).toBe("");

    // 无选区 → 清除全部
    act(() => rerender({ selection: null }));
    expect(spans[0].style.backgroundColor).toBe("");
    expect(spans[1].style.backgroundColor).toBe("");
  });

  it("clears highlights when disabled", () => {
    const { root, mappedRef } = mountPreview(PARAGRAPH_HTML);
    const { rerender } = renderHook(
      ({ enabled }: { enabled: boolean }) =>
        useSelectionHighlightSync({
          enabled,
          selection: SEG_2,
          mappedRef,
        }),
      { initialProps: { enabled: true } },
    );
    expect(
      root.querySelector<HTMLElement>('[data-line="2"]')!.style.backgroundColor,
    ).toBe(HIGHLIGHT);
    act(() => rerender({ enabled: false }));
    expect(
      root.querySelector<HTMLElement>('[data-line="2"]')!.style.backgroundColor,
    ).toBe("");
  });
});
