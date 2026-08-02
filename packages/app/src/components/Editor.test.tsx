import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
  render(
    <Editor
      editorRef={ref as React.RefObject<EditorHandle | null>}
      onDirtyChange={onDirtyChange}
      onFilePathChange={onFilePathChange}
      onDocChange={onDocChange}
      {...props}
    />,
  );
  return { ref, onDirtyChange, onFilePathChange, onDocChange };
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
