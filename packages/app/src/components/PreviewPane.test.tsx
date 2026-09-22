import { cleanup, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { PreviewPane } from "./PreviewPane.tsx";

const mockInvoke = vi.fn();
const mockRenderPreview = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => mockInvoke(...args),
}));
vi.mock("@pandown/editor", () => ({
  renderPreview: (...args: unknown[]) => mockRenderPreview(...args),
}));

/** 返回带行映射的预览 HTML，让光标行标记/选区联动走完整路径。 */
const MAPPED_HTML = `<div data-line="1" data-lines="3">mapped</div>`;

function makeView(doc: string): EditorView {
  return new EditorView({ state: EditorState.create({ doc }) });
}

describe("PreviewPane live re-render gating", () => {
  beforeEach(() => {
    mockInvoke.mockReset();
    mockRenderPreview.mockReset().mockReturnValue(MAPPED_HTML);
  });
  afterEach(cleanup);

  it("skips a rebuild when only the selection moves (no doc change)", async () => {
    const view = makeView("alpha\nbeta\ngamma");
    const { rerender } = render(
      <PreviewPane state={view.state} focusMode={false} cursorLine={1} selectionHighlightEnabled={false} editorSelection={null} />,
    );
    await waitFor(() => expect(mockRenderPreview).toHaveBeenCalledTimes(1));

    // 纯光标移动：App 侧 bridge 通知 → 父组件用新 state（同 doc）重渲染。
    // 预览 HTML 只依赖文档文本，不应整页重建（长文档下避免每次移动光标
    // 都 parse + innerHTML + 滚动恢复）。
    view.dispatch({ selection: { anchor: 2 } });
    rerender(
      <PreviewPane state={view.state} focusMode={false} cursorLine={1} selectionHighlightEnabled={false} editorSelection={null} />,
    );
    await new Promise((r) => setTimeout(r, 200));
    expect(mockRenderPreview).toHaveBeenCalledTimes(1);
  });

  it("rebuilds when the document text changes", async () => {
    const view = makeView("alpha\nbeta\ngamma");
    const { rerender } = render(
      <PreviewPane state={view.state} focusMode={false} cursorLine={1} selectionHighlightEnabled={false} editorSelection={null} />,
    );
    await waitFor(() => expect(mockRenderPreview).toHaveBeenCalledTimes(1));

    view.dispatch({ changes: { from: 0, to: 5, insert: "ALPHA" } });
    rerender(
      <PreviewPane state={view.state} focusMode={false} cursorLine={1} selectionHighlightEnabled={false} editorSelection={null} />,
    );
    await waitFor(() => expect(mockRenderPreview).toHaveBeenCalledTimes(2));
  });

  it("rebuilds after a pandoc render so returning to live shows fresh content", async () => {
    mockInvoke.mockResolvedValue("<p>pandoc output</p>");
    const view = makeView("alpha\nbeta");
    const { rerender } = render(
      <PreviewPane state={view.state} focusMode={false} cursorLine={1} selectionHighlightEnabled={false} editorSelection={null} />,
    );
    await waitFor(() => expect(mockRenderPreview).toHaveBeenCalledTimes(1));

    // 切到 pandoc 并渲染一次（写预览但不更新实时键）
    screen.getByText("pandoc预览").click();
    await waitFor(() => expect(mockInvoke).toHaveBeenCalled());
    rerender(
      <PreviewPane state={view.state} focusMode={false} cursorLine={1} selectionHighlightEnabled={false} editorSelection={null} />,
    );

    // 切回实时：内容键未变，但预览里是 pandoc 输出——必须按当前文档重建
    screen.getByText("实时预览").click();
    rerender(
      <PreviewPane state={view.state} focusMode={false} cursorLine={1} selectionHighlightEnabled={false} editorSelection={null} />,
    );
    await waitFor(() => expect(mockRenderPreview).toHaveBeenCalledTimes(2));
  });
});

describe("PreviewPane selection highlight", () => {
  beforeEach(() => {
    mockInvoke.mockReset();
    mockRenderPreview.mockReset().mockReturnValue(
      '<p data-line="1" data-lines="3">' +
        '<span data-line="1">第一行</span>\n' +
        '<span data-line="2">第二行</span>\n' +
        '<span data-line="3">第三行</span></p>',
    );
  });
  afterEach(cleanup);

  const HIGHLIGHT = "var(--selection-highlight)";

  it("highlights the preview lines covered by the editor selection", async () => {
    const view = makeView("第一行\n第二行\n第三行");
    const { container } = render(
      <PreviewPane
        state={view.state}
        focusMode={false}
        cursorLine={1}
        selectionHighlightEnabled={true}
        editorSelection={[{ line: 2, colFrom: 0, colTo: 3, text: "第二行" }]}
      />,
    );
    await waitFor(() => expect(mockRenderPreview).toHaveBeenCalled());
    const root = Array.from(container.querySelectorAll("div"))
      .find((d) => d.shadowRoot)!.shadowRoot!;
    await waitFor(() => {
      expect(
        root.querySelector<HTMLElement>('[data-line="2"]')!.style.backgroundColor,
      ).toBe(HIGHLIGHT);
    });
    expect(
      root.querySelector<HTMLElement>('[data-line="1"]')!.style.backgroundColor,
    ).toBe("");
  });

  it("does not highlight when the setting is off", async () => {
    const view = makeView("第一行\n第二行\n第三行");
    const { container } = render(
      <PreviewPane
        state={view.state}
        focusMode={false}
        cursorLine={1}
        selectionHighlightEnabled={false}
        editorSelection={[{ line: 2, colFrom: 0, colTo: 3, text: "第二行" }]}
      />,
    );
    await waitFor(() => expect(mockRenderPreview).toHaveBeenCalled());
    const root = Array.from(container.querySelectorAll("div"))
      .find((d) => d.shadowRoot)!.shadowRoot!;
    expect(
      root.querySelector<HTMLElement>('[data-line="2"]')!.style.backgroundColor,
    ).toBe("");
  });

});

describe("PreviewPane cursor line marker", () => {
  beforeEach(() => {
    mockInvoke.mockReset();
    mockRenderPreview.mockReset().mockReturnValue(
      `<div data-line="1" data-lines="1">第一块</div>` +
      `<div data-line="2" data-lines="1">第二块</div>`,
    );
  });
  afterEach(cleanup);

  const BAR = "inset 3px 0 0 0 var(--cursor-marker)";

  /** 渲染后取 shadow root。 */
  async function renderWith(cursorLine: number, focusMode = false) {
    const view = makeView("第一块\n第二块");
    const props = {
      state: view.state,
      focusMode,
      cursorLine,
      selectionHighlightEnabled: false,
      editorSelection: null,
    };
    const rendered = render(<PreviewPane {...props} />);
    await waitFor(() => expect(mockRenderPreview).toHaveBeenCalled());
    const root = Array.from(rendered.container.querySelectorAll("div"))
      .find((d) => d.shadowRoot)!.shadowRoot!;
    return { rendered, props, root };
  }

  it("marks the block under the cursor by default and follows cursor moves", async () => {
    const { rendered, props, root } = await renderWith(1);
    await waitFor(() => {
      expect(
        root.querySelector<HTMLElement>('[data-line="1"]')!.style.boxShadow,
      ).toBe(BAR);
    });
    expect(
      root.querySelector<HTMLElement>('[data-line="2"]')!.style.boxShadow,
    ).toBe("");

    // 光标移到第 2 行：标记跟随（只改样式，不滚动）
    rendered.rerender(<PreviewPane {...props} cursorLine={2} />);
    await waitFor(() => {
      expect(
        root.querySelector<HTMLElement>('[data-line="2"]')!.style.boxShadow,
      ).toBe(BAR);
    });
    expect(
      root.querySelector<HTMLElement>('[data-line="1"]')!.style.boxShadow,
    ).toBe("");
  });

  it("re-applies the marker after a preview rebuild", async () => {
    const { rendered, props, root } = await renderWith(2);
    await waitFor(() => {
      expect(
        root.querySelector<HTMLElement>('[data-line="2"]')!.style.boxShadow,
      ).toBe(BAR);
    });

    // 文档变化触发 innerHTML 重建：内联样式被抹掉后必须重应用
    rendered.rerender(<PreviewPane {...props} state={makeView("第一块\n第二块!").state} />);
    await waitFor(() => expect(mockRenderPreview).toHaveBeenCalledTimes(2));
    await waitFor(() => {
      expect(
        root.querySelector<HTMLElement>('[data-line="2"]')!.style.boxShadow,
      ).toBe(BAR);
    });
  });

  it("shows the focus-mode background instead of the bar in focus mode", async () => {
    const { root } = await renderWith(1, true);
    await waitFor(() => {
      expect(
        root.querySelector<HTMLElement>('[data-line="1"]')!.style.backgroundColor,
      ).toBe("var(--focus-highlight)");
    });
    expect(
      root.querySelector<HTMLElement>('[data-line="1"]')!.style.boxShadow,
    ).toBe("");
  });
});
