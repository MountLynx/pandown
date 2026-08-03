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

/** 返回带行映射的预览 HTML，让滚动同步/专注对齐走完整路径。 */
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
      <PreviewPane state={view.state} view={view} focusMode={false} cursorLine={1} selectionHighlightEnabled={false} editorSelection={null} />,
    );
    await waitFor(() => expect(mockRenderPreview).toHaveBeenCalledTimes(1));

    // 纯光标移动：App 侧 bridge 通知 → 父组件用新 state（同 doc）重渲染。
    // 预览 HTML 只依赖文档文本，不应整页重建（长文档下避免每次移动光标
    // 都 parse + innerHTML + 滚动恢复）。
    view.dispatch({ selection: { anchor: 2 } });
    rerender(
      <PreviewPane state={view.state} view={view} focusMode={false} cursorLine={1} selectionHighlightEnabled={false} editorSelection={null} />,
    );
    await new Promise((r) => setTimeout(r, 200));
    expect(mockRenderPreview).toHaveBeenCalledTimes(1);
  });

  it("rebuilds when the document text changes", async () => {
    const view = makeView("alpha\nbeta\ngamma");
    const { rerender } = render(
      <PreviewPane state={view.state} view={view} focusMode={false} cursorLine={1} selectionHighlightEnabled={false} editorSelection={null} />,
    );
    await waitFor(() => expect(mockRenderPreview).toHaveBeenCalledTimes(1));

    view.dispatch({ changes: { from: 0, to: 5, insert: "ALPHA" } });
    rerender(
      <PreviewPane state={view.state} view={view} focusMode={false} cursorLine={1} selectionHighlightEnabled={false} editorSelection={null} />,
    );
    await waitFor(() => expect(mockRenderPreview).toHaveBeenCalledTimes(2));
  });

  it("rebuilds after a pandoc render so returning to live shows fresh content", async () => {
    mockInvoke.mockResolvedValue("<p>pandoc output</p>");
    const view = makeView("alpha\nbeta");
    const { rerender } = render(
      <PreviewPane state={view.state} view={view} focusMode={false} cursorLine={1} selectionHighlightEnabled={false} editorSelection={null} />,
    );
    await waitFor(() => expect(mockRenderPreview).toHaveBeenCalledTimes(1));

    // 切到 pandoc 并渲染一次（写预览但不更新实时键）
    screen.getByText("pandoc预览").click();
    await waitFor(() => expect(mockInvoke).toHaveBeenCalled());
    rerender(
      <PreviewPane state={view.state} view={view} focusMode={false} cursorLine={1} selectionHighlightEnabled={false} editorSelection={null} />,
    );

    // 切回实时：内容键未变，但预览里是 pandoc 输出——必须按当前文档重建
    screen.getByText("实时预览").click();
    rerender(
      <PreviewPane state={view.state} view={view} focusMode={false} cursorLine={1} selectionHighlightEnabled={false} editorSelection={null} />,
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
        view={view}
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
        view={view}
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

describe("PreviewPane sync toggle", () => {
  beforeEach(() => {
    mockInvoke.mockReset();
    mockRenderPreview.mockReset().mockReturnValue(MAPPED_HTML);
  });
  afterEach(cleanup);

  it("keeps the sync toggle usable in focus mode (focus only highlights)", async () => {
    const view = makeView("alpha\nbeta\ngamma");
    render(
      <PreviewPane state={view.state} view={view} focusMode={true} cursorLine={1} selectionHighlightEnabled={false} editorSelection={null} />,
    );
    // 专注模式只负责高亮强调，滚动位置完全由同步滚动负责：按钮保持可用
    const button = await screen.findByTitle(/关闭同步滚动/);
    expect(button).toBeEnabled();
  });
});
