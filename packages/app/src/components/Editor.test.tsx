import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EditorView } from "@codemirror/view";
import { undo } from "@codemirror/commands";
import { Editor, type EditorHandle } from "./Editor.tsx";

const mockInvoke = vi.fn();
const mockOpen = vi.fn();
const mockSave = vi.fn();
const webviewWindows: Array<{ label: string; options: Record<string, unknown> }> = [];

vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => mockInvoke(...args),
}));
vi.mock("@tauri-apps/plugin-dialog", () => ({
  open: (...args: unknown[]) => mockOpen(...args),
  save: (...args: unknown[]) => mockSave(...args),
}));
vi.mock("@tauri-apps/plugin-store", () => ({
  load: vi.fn().mockResolvedValue({
    set: vi.fn().mockResolvedValue(undefined),
    delete: vi.fn().mockResolvedValue(undefined),
    save: vi.fn().mockResolvedValue(undefined),
    get: vi.fn().mockResolvedValue(undefined),
  }),
}));
vi.mock("@tauri-apps/api/webviewWindow", () => ({
  WebviewWindow: class {
    label: string;
    constructor(label: string, options: Record<string, unknown>) {
      this.label = label;
      webviewWindows.push({ label, options });
    }
    once() {}
  },
}));

function renderEditor(
  props: Partial<Parameters<typeof Editor>[0]> = {},
) {
  const ref = { current: null as EditorHandle | null };
  const onDirtyChange = vi.fn();
  const onFilePathChange = vi.fn();
  const onDocChange = vi.fn();
  const onPathChange = vi.fn();
  const onFileSaved = vi.fn();
  const result = render(
    <Editor
      editorRef={ref as React.RefObject<EditorHandle | null>}
      onDirtyChange={onDirtyChange}
      onFilePathChange={onFilePathChange}
      onDocChange={onDocChange}
      onPathChange={onPathChange}
      onFileSaved={onFileSaved}
      {...props}
    />,
  );
  return {
    ref,
    onDirtyChange,
    onFilePathChange,
    onDocChange,
    onPathChange,
    onFileSaved,
    ...result,
  };
}

describe("Editor dirty tracking", () => {
  beforeEach(() => {
    // Default: resolved promise with an empty profiles array for
    // default_export_profiles (ExportDialog expects an array); other commands
    // resolve undefined.
    mockInvoke.mockReset().mockImplementation((cmd: string) => {
      if (cmd === "default_export_profiles") return Promise.resolve([]);
      return Promise.resolve(undefined);
    });
    mockOpen.mockReset();
    mockSave.mockReset();
    webviewWindows.length = 0;
  });
  afterEach(cleanup);

  it("reports not-dirty on mount for a fresh start doc", async () => {
    const { ref, onDirtyChange } = renderEditor();
    await waitFor(() => expect(ref.current).not.toBeNull());
    // Dirty starts false and is only reported on change — assert it is never
    // reported dirty for an untouched start doc.
    expect(onDirtyChange).not.toHaveBeenCalledWith(true);
  });

  it("reports dirty after the document changes", async () => {
    const { ref, onDirtyChange } = renderEditor();
    await waitFor(() => expect(ref.current).not.toBeNull());
    act(() => {
      ref.current!.reloadDoc("changed content");
    });
    await waitFor(() => expect(onDirtyChange).toHaveBeenLastCalledWith(true));
  });

  it("saveFile saves an untitled doc via the save dialog and reports clean", async () => {
    const { ref, onDirtyChange, onFilePathChange } = renderEditor();
    await waitFor(() => expect(ref.current).not.toBeNull());
    mockSave.mockResolvedValue("C:\\docs\\note.md");
    mockInvoke.mockResolvedValue(undefined);
    act(() => {
      ref.current!.reloadDoc("changed content");
    });
    await waitFor(() => expect(onDirtyChange).toHaveBeenLastCalledWith(true));
    let saved = false;
    await act(async () => {
      saved = await ref.current!.saveFile();
    });
    expect(saved).toBe(true);
    expect(mockInvoke).toHaveBeenCalledWith("write_file", {
      path: "C:\\docs\\note.md",
      content: "changed content",
    });
    expect(onFilePathChange).toHaveBeenCalledWith("note.md");
    await waitFor(() =>
      expect(onDirtyChange).toHaveBeenLastCalledWith(false),
    );
  });

  it("saveFile returns false when the save dialog is cancelled", async () => {
    const { ref } = renderEditor();
    await waitFor(() => expect(ref.current).not.toBeNull());
    mockSave.mockResolvedValue(null);
    let saved = true;
    await act(async () => {
      saved = await ref.current!.saveFile();
    });
    expect(saved).toBe(false);
  });
});

describe("Editor open / new with fresh-state decision", () => {
  beforeEach(() => {
    mockInvoke.mockReset().mockImplementation((cmd: string) => {
      if (cmd === "default_export_profiles") return Promise.resolve([]);
      if (cmd === "read_file") return Promise.resolve("loaded content");
      return Promise.resolve(undefined);
    });
    mockOpen.mockReset();
    mockSave.mockReset();
    webviewWindows.length = 0;
  });
  afterEach(cleanup);

  it("openFile replaces in the current window when the start doc is untouched", async () => {
    const { ref, onFilePathChange, onDirtyChange } = renderEditor();
    await waitFor(() => expect(ref.current).not.toBeNull());
    mockOpen.mockResolvedValue("C:\\docs\\in.md");
    await act(async () => {
      await ref.current!.openFile();
    });
    expect(webviewWindows).toHaveLength(0);
    expect(onFilePathChange).toHaveBeenCalledWith("in.md");
    await waitFor(() =>
      expect(onDirtyChange).toHaveBeenLastCalledWith(false),
    );
  });

  it("openFile spawns a new window when the doc is dirty", async () => {
    const { ref, onDirtyChange } = renderEditor();
    await waitFor(() => expect(ref.current).not.toBeNull());
    act(() => {
      ref.current!.reloadDoc("typed stuff");
    });
    await waitFor(() => expect(onDirtyChange).toHaveBeenLastCalledWith(true));
    mockOpen.mockResolvedValue("C:\\docs\\in.md");
    await act(async () => {
      await ref.current!.openFile();
    });
    expect(webviewWindows).toHaveLength(1);
    expect(webviewWindows[0].options.url).toContain(
      `action=open&path=${encodeURIComponent("C:\\docs\\in.md")}`,
    );
  });

  it("newDocument is a no-op on an untouched start doc", async () => {
    const { ref } = renderEditor();
    await waitFor(() => expect(ref.current).not.toBeNull());
    await act(async () => {
      await ref.current!.newDocument();
    });
    expect(webviewWindows).toHaveLength(0);
  });

  it("newDocument spawns a new window when the doc is dirty", async () => {
    const { ref, onDirtyChange } = renderEditor();
    await waitFor(() => expect(ref.current).not.toBeNull());
    act(() => {
      ref.current!.reloadDoc("typed stuff");
    });
    await waitFor(() => expect(onDirtyChange).toHaveBeenLastCalledWith(true));
    await act(async () => {
      await ref.current!.newDocument();
    });
    expect(webviewWindows).toHaveLength(1);
    expect(webviewWindows[0].options.url).toContain("action=new");
  });

  it("reports the initial file path on mount", async () => {
    const { onFilePathChange } = renderEditor({
      initialFilePath: "C:\\docs\\last.md",
      initialDoc: "hello",
    });
    await waitFor(() =>
      expect(onFilePathChange).toHaveBeenCalledWith("last.md"),
    );
  });

  it("stays clean when opening a CRLF file (line-ending normalization)", async () => {
    const { ref, onDirtyChange } = renderEditor();
    await waitFor(() => expect(ref.current).not.toBeNull());
    mockOpen.mockResolvedValue("C:\\docs\\crlf.md");
    mockInvoke.mockImplementation((cmd: string) => {
      if (cmd === "default_export_profiles") return Promise.resolve([]);
      if (cmd === "read_file") return Promise.resolve("# Title\r\n\r\nBody\r\n");
      return Promise.resolve(undefined);
    });
    await act(async () => {
      await ref.current!.openFile();
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(onDirtyChange).not.toHaveBeenCalledWith(true);
  });

  it("stays clean when mounting with a CRLF initialDoc (startup restore)", async () => {
    const { onDirtyChange } = renderEditor({
      initialDoc: "# Title\r\n\r\nBody\r\n",
      initialFilePath: "C:\\docs\\crlf.md",
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(onDirtyChange).not.toHaveBeenCalledWith(true);
  });

  it("detects a CRLF file's EOL and shows it in the status bar", async () => {
    const { ref } = renderEditor();
    await waitFor(() => expect(ref.current).not.toBeNull());
    mockOpen.mockResolvedValue("C:\\docs\\crlf.md");
    mockInvoke.mockImplementation((cmd: string) => {
      if (cmd === "default_export_profiles") return Promise.resolve([]);
      if (cmd === "read_file") return Promise.resolve("# Title\r\n\r\nBody\r\n");
      return Promise.resolve(undefined);
    });
    await act(async () => {
      await ref.current!.openFile();
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(ref.current!.getFileEol()).toBe("crlf");
    expect(screen.getByText("CRLF")).toBeInTheDocument();
  });

  it("saves a CRLF file back with CRLF line endings", async () => {
    const { ref, onDirtyChange } = renderEditor({
      initialDoc: "# Title\r\n\r\nBody\r\n",
      initialFilePath: "C:\\docs\\crlf.md",
    });
    await waitFor(() => expect(ref.current).not.toBeNull());
    mockSave.mockResolvedValue(null);
    mockInvoke.mockImplementation((cmd: string) => {
      if (cmd === "default_export_profiles") return Promise.resolve([]);
      return Promise.resolve(undefined);
    });
    act(() => {
      ref.current!.reloadDoc("# Title\n\nChanged\n");
    });
    await waitFor(() => expect(onDirtyChange).toHaveBeenLastCalledWith(true));
    await act(async () => {
      await ref.current!.saveFile();
    });
    expect(mockInvoke).toHaveBeenCalledWith("write_file", {
      path: "C:\\docs\\crlf.md",
      content: "# Title\r\n\r\nChanged\r\n",
    });
    await waitFor(() =>
      expect(onDirtyChange).toHaveBeenLastCalledWith(false),
    );
  });

  it("toggling the EOL marks the doc dirty (bytes would change)", async () => {
    const { ref, onDirtyChange } = renderEditor({
      initialDoc: "# Title\r\n\r\nBody\r\n",
      initialFilePath: "C:\\docs\\crlf.md",
    });
    await waitFor(() => expect(ref.current).not.toBeNull());
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(onDirtyChange).not.toHaveBeenCalledWith(true);
    act(() => {
      ref.current!.toggleFileEol();
    });
    await waitFor(() => expect(onDirtyChange).toHaveBeenLastCalledWith(true));
    expect(ref.current!.getFileEol()).toBe("lf");
  });
});

describe("Editor line numbers", () => {
  beforeEach(() => {
    mockInvoke.mockReset().mockImplementation((cmd: string) => {
      if (cmd === "default_export_profiles") return Promise.resolve([]);
      return Promise.resolve(undefined);
    });
  });
  afterEach(cleanup);

  it("renders a gutter when showLineNumbers is on", async () => {
    const { container } = renderEditor({ showLineNumbers: true });
    await waitFor(() => {
      expect(container.querySelector(".cm-gutters")).not.toBeNull();
    });
    // 回归护栏：基主题曾以 .cm-gutters{display:none} 压死行号（CM 合并样式时
    // config 靠前的主题胜出），注入的样式表里不得再出现该规则
    const styles = Array.from(document.head.querySelectorAll("style"))
      .map((s) => s.textContent ?? "")
      .join("\n");
    expect(styles).not.toMatch(/\.cm-gutters\s*\{[^}]*display:\s*none/);
  });

  it("renders no gutter when showLineNumbers is off", async () => {
    const { container } = renderEditor({ showLineNumbers: false });
    await waitFor(() => {
      expect(container.querySelector(".cm-editor")).not.toBeNull();
    });
    expect(container.querySelector(".cm-gutters")).toBeNull();
  });

  it("toggles the gutter when the prop changes", async () => {
    const { container, rerender } = renderEditor({ showLineNumbers: false });
    await waitFor(() => {
      expect(container.querySelector(".cm-editor")).not.toBeNull();
    });
    expect(container.querySelector(".cm-gutters")).toBeNull();
    rerender(<Editor showLineNumbers={true} />);
    await waitFor(() => {
      expect(container.querySelector(".cm-gutters")).not.toBeNull();
    });
  });
});

describe("Editor focus mode", () => {
  beforeEach(() => {
    mockInvoke.mockReset().mockImplementation((cmd: string) => {
      if (cmd === "default_export_profiles") return Promise.resolve([]);
      return Promise.resolve(undefined);
    });
  });
  afterEach(() => {
    cleanup();
    // CM 注入的 <style> 不会随 view.destroy 清理，跨用例残留会污染断言
    document.head.querySelectorAll("style").forEach((s) => s.remove());
  });

  const injectedStyles = () =>
    Array.from(document.head.querySelectorAll("style"))
      .map((s) => s.textContent ?? "")
      .join("\n");

  it("injects the active-line highlight rule when enabled", async () => {
    const { container } = renderEditor({ focusMode: true });
    await waitFor(() => {
      expect(container.querySelector(".cm-editor")).not.toBeNull();
    });
    // 基主题不再写 .cm-activeLine（dead rule 已删），整份配置只有这一条
    // 活动行规则，颜色走 --focus-highlight 变量（与 diff 工具统一），无 !important。
    // 注意：style-mod 的 StyleSet 在同一文件的用例间累积（新编辑器挂载会
    // 重新生成含全部历史模块的样式），因此只断言"启用时存在"；
    // "禁用时为空"由 editor 包单测 pandownFocusMode(false) === [] 覆盖。
    expect(injectedStyles()).toContain("var(--focus-highlight)");
  });
});

describe("Editor autosave", () => {
  beforeEach(() => {
    mockInvoke.mockReset().mockImplementation((cmd: string) => {
      if (cmd === "default_export_profiles") return Promise.resolve([]);
      return Promise.resolve(undefined);
    });
    mockOpen.mockReset();
    mockSave.mockReset();
  });
  afterEach(cleanup);

  it("autosaves a dirty named document on the configured interval", async () => {
    vi.useFakeTimers();
    try {
      const { ref, onDirtyChange } = renderEditor({
        autosaveEnabled: true,
        autosaveIntervalSec: 15,
        initialFilePath: "C:\\docs\\auto.md",
        initialDoc: "start",
      });
      expect(ref.current).not.toBeNull();
      act(() => {
        ref.current!.reloadDoc("changed");
      });
      // Fire the bridge's deferred notify, then let React re-render.
      await act(async () => {
        vi.advanceTimersByTime(0);
      });
      await act(async () => {
        vi.advanceTimersByTime(0);
      });
      expect(onDirtyChange).toHaveBeenLastCalledWith(true);
      await act(async () => {
        vi.advanceTimersByTime(15 * 1000);
      });
      expect(mockInvoke).toHaveBeenCalledWith("write_file", {
        path: "C:\\docs\\auto.md",
        content: "changed",
      });
      await act(async () => {
        vi.advanceTimersByTime(0);
      });
      expect(onDirtyChange).toHaveBeenLastCalledWith(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not autosave an unnamed document", async () => {
    vi.useFakeTimers();
    try {
      const { ref } = renderEditor({
        autosaveEnabled: true,
        autosaveIntervalSec: 15,
      });
      expect(ref.current).not.toBeNull();
      act(() => {
        ref.current!.reloadDoc("changed");
      });
      await act(async () => {
        vi.advanceTimersByTime(0);
      });
      await act(async () => {
        vi.advanceTimersByTime(15 * 1000);
      });
      expect(mockInvoke).not.toHaveBeenCalledWith(
        "write_file",
        expect.anything(),
      );
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("Editor git wiring callbacks (onPathChange / onFileSaved)", () => {
  beforeEach(() => {
    mockInvoke.mockReset().mockImplementation((cmd: string) => {
      if (cmd === "default_export_profiles") return Promise.resolve([]);
      if (cmd === "read_file") return Promise.resolve("loaded content");
      return Promise.resolve(undefined);
    });
    mockOpen.mockReset();
    mockSave.mockReset();
    webviewWindows.length = 0;
  });
  afterEach(cleanup);

  it("reports the full saved path via onPathChange after save-as", async () => {
    const { ref, onPathChange } = renderEditor();
    await waitFor(() => expect(ref.current).not.toBeNull());
    mockSave.mockResolvedValue("C:\\docs\\note.md");
    act(() => {
      ref.current!.reloadDoc("changed content");
    });
    await act(async () => {
      await ref.current!.saveFile();
    });
    expect(onPathChange).toHaveBeenCalledWith("C:\\docs\\note.md");
  });

  it("reports the opened file path via onPathChange", async () => {
    const { ref, onPathChange } = renderEditor();
    await waitFor(() => expect(ref.current).not.toBeNull());
    mockOpen.mockResolvedValue("C:\\docs\\in.md");
    await act(async () => {
      await ref.current!.openFile();
    });
    expect(onPathChange).toHaveBeenCalledWith("C:\\docs\\in.md");
  });

  it("reports null via onPathChange when newDocument resets in place (not on window spawn)", async () => {
    const { ref, onPathChange, onDirtyChange } = renderEditor({
      initialDoc: "custom content",
    });
    await waitFor(() => expect(ref.current).not.toBeNull());
    // 重置分支：fresh start（无路径、不脏）但文档非 START_DOC
    await act(async () => {
      await ref.current!.newDocument();
    });
    expect(webviewWindows).toHaveLength(0);
    expect(onPathChange).toHaveBeenCalledWith(null);
    // 脏文档走开新窗口分支：不触发 onPathChange
    act(() => {
      ref.current!.reloadDoc("typed stuff");
    });
    await waitFor(() => expect(onDirtyChange).toHaveBeenLastCalledWith(true));
    await act(async () => {
      await ref.current!.newDocument();
    });
    expect(webviewWindows).toHaveLength(1);
    expect(onPathChange).toHaveBeenCalledTimes(1);
  });

  it("reports the restored file path via onPathChange on startup", async () => {
    const { onPathChange } = renderEditor({
      initialFilePath: "C:\\docs\\last.md",
    });
    await waitFor(() =>
      expect(onPathChange).toHaveBeenCalledWith("C:\\docs\\last.md"),
    );
  });

  it("reports a successful manual save via onFileSaved", async () => {
    const { ref, onFileSaved } = renderEditor();
    await waitFor(() => expect(ref.current).not.toBeNull());
    mockSave.mockResolvedValue("C:\\docs\\note.md");
    act(() => {
      ref.current!.reloadDoc("changed content");
    });
    await act(async () => {
      await ref.current!.saveFile();
    });
    expect(onFileSaved).toHaveBeenCalled();
  });

  it("reports a successful autosave via onFileSaved", async () => {
    vi.useFakeTimers();
    try {
      const { ref, onDirtyChange, onFileSaved } = renderEditor({
        autosaveEnabled: true,
        autosaveIntervalSec: 15,
        initialFilePath: "C:\\docs\\auto.md",
        initialDoc: "start",
      });
      expect(ref.current).not.toBeNull();
      act(() => {
        ref.current!.reloadDoc("changed");
      });
      await act(async () => {
        vi.advanceTimersByTime(0);
      });
      await act(async () => {
        vi.advanceTimersByTime(0);
      });
      expect(onDirtyChange).toHaveBeenLastCalledWith(true);
      await act(async () => {
        vi.advanceTimersByTime(15 * 1000);
      });
      expect(mockInvoke).toHaveBeenCalledWith("write_file", {
        path: "C:\\docs\\auto.md",
        content: "changed",
      });
      await act(async () => {
        vi.advanceTimersByTime(0);
      });
      expect(onFileSaved).toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("Editor diff gutter (diffText)", () => {
  beforeEach(() => {
    mockInvoke.mockReset().mockImplementation((cmd: string) => {
      if (cmd === "default_export_profiles") return Promise.resolve([]);
      return Promise.resolve(undefined);
    });
  });
  afterEach(cleanup);

  it("installs the diff gutter from diffText and removes it when cleared", async () => {
    const { container, rerender } = renderEditor({
      diffText:
        "@@ -1,2 +1,2 @@\n-old line 1\n-old line 2\n+new line 1\n+new line 2\n",
    });
    await waitFor(() => {
      expect(container.querySelector(".cm-pandown-diff-gutter")).not.toBeNull();
    });
    // 该 hunk 把第 1、2 行解析为 modified → 两个 pd-diff-modified 标记
    expect(
      container.querySelectorAll(".cm-pandown-diff-gutter .pd-diff-modified"),
    ).toHaveLength(2);
    rerender(<Editor diffText={null} />);
    await waitFor(() => {
      expect(container.querySelector(".cm-pandown-diff-gutter")).toBeNull();
    });
  });
});

describe("Editor context menu convert", () => {
  beforeEach(() => {
    mockInvoke.mockReset().mockImplementation((cmd: string) => {
      if (cmd === "default_export_profiles") return Promise.resolve([]);
      return Promise.resolve(undefined);
    });
  });
  afterEach(cleanup);

  function getView(container: HTMLElement) {
    const view = EditorView.findFromDOM(
      container.querySelector(".cm-content") as HTMLElement,
    );
    if (!view) throw new Error("EditorView not found in DOM");
    return view;
  }

  /** 全选 + 右键打开菜单 */
  function selectAllAndOpenMenu(container: HTMLElement) {
    const view = getView(container);
    view.dispatch({ selection: { anchor: 0, head: view.state.doc.length } });
    fireEvent.contextMenu(
      container.querySelector(".cm-content") as HTMLElement,
    );
    return view;
  }

  it("converts a selected paragraph to line-per-sentence", async () => {
    const { container } = renderEditor({ initialDoc: "第一句。第二句！第三句？" });
    const view = selectAllAndOpenMenu(container);
    fireEvent.click(screen.getByText("转化为行句"));
    await waitFor(() =>
      expect(view.state.doc.toString()).toBe("第一句。\n第二句！\n第三句？"),
    );
  });

  it("converts a line-formatted selection to a paragraph", async () => {
    const { container } = renderEditor({ initialDoc: "第一句。\n第二句！" });
    const view = selectAllAndOpenMenu(container);
    fireEvent.click(screen.getByText("转化为段落"));
    await waitFor(() =>
      expect(view.state.doc.toString()).toBe("第一句。第二句！"),
    );
  });

  it("does nothing when the selection is already line-formatted", async () => {
    const { container, onDocChange } = renderEditor({
      initialDoc: "第一句。\n第二句！",
    });
    const view = selectAllAndOpenMenu(container);
    onDocChange.mockClear();
    fireEvent.click(screen.getByText("转化为行句"));
    await waitFor(() =>
      expect(screen.queryByText("转化为行句")).not.toBeInTheDocument(),
    );
    expect(view.state.doc.toString()).toBe("第一句。\n第二句！");
    expect(onDocChange).not.toHaveBeenCalled();
  });

  it("undo restores the original text after conversion", async () => {
    const { container } = renderEditor({ initialDoc: "第一句。第二句！" });
    const view = selectAllAndOpenMenu(container);
    fireEvent.click(screen.getByText("转化为行句"));
    await waitFor(() => expect(view.state.doc.toString()).toContain("\n"));
    undo(view);
    await waitFor(() =>
      expect(view.state.doc.toString()).toBe("第一句。第二句！"),
    );
  });

  it("disables both convert items without a selection", async () => {
    const { container } = renderEditor();
    fireEvent.contextMenu(
      container.querySelector(".cm-content") as HTMLElement,
    );
    expect(
      (screen.getByText("转化为行句") as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByText("转化为段落") as HTMLButtonElement).disabled,
    ).toBe(true);
  });
});
