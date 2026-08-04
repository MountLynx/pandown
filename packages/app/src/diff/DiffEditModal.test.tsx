import { cleanup, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EditorView } from "@codemirror/view";
import { DiffEditModal } from "./DiffEditModal.tsx";
import { processText } from "./textProcessor.ts";

// jsdom 未实现 Range.getClientRects；diff 装饰层（RectangleMarker）测量时
// 会调用它，空结果即视为无矩形标记。
if (typeof Range.prototype.getClientRects !== "function") {
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
}

const PARAGRAPH = "第一句。第二句！第三句？";

/** 读取左右两栏编辑器的文档文本（等待视图创建完成）。 */
function paneDocs(container: HTMLElement): [string, string] {
  const panes = container.querySelectorAll(".pd-diff-panel-editor");
  const read = (pane: Element | undefined): string => {
    if (!pane) return "";
    const content = pane.querySelector(".cm-content");
    const view = content
      ? EditorView.findFromDOM(content as HTMLElement)
      : null;
    return view?.state.doc.toString() ?? "";
  };
  return [read(panes[0]), read(panes[1])];
}

describe("DiffEditModal", () => {
  afterEach(cleanup);

  it("auto-converts the right pane to line format while keeping the left original", async () => {
    const { container } = render(
      <DiffEditModal
        initialText={PARAGRAPH}
        open
        onCancel={() => {}}
        onConfirm={() => {}}
      />,
    );
    await waitFor(() => {
      const [left, right] = paneDocs(container);
      expect(left).toBe(PARAGRAPH);
      expect(right).toBe(processText(PARAGRAPH));
    });
  });

  it("confirms with the line-formatted right text by default", async () => {
    const onConfirm = vi.fn();
    const { container } = render(
      <DiffEditModal
        initialText={PARAGRAPH}
        open
        onCancel={() => {}}
        onConfirm={onConfirm}
      />,
    );
    await waitFor(() => {
      const [, right] = paneDocs(container);
      expect(right).toBe(processText(PARAGRAPH));
    });
    screen.getByText("确认").click();
    expect(onConfirm).toHaveBeenCalledWith(processText(PARAGRAPH), "line");
  });
});
