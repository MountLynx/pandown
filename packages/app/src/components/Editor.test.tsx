import { act, cleanup, render, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Editor, type EditorHandle } from "./Editor.tsx";

const mockInvoke = vi.fn();
const mockOpen = vi.fn();
const mockSave = vi.fn();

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
