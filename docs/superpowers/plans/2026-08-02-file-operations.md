# 文件操作优化 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为 Pandown 实现 Ctrl+S 保存、关闭时未保存检查、可配置自动保存、启动恢复上次文件、打开/新建多窗口五项文件操作能力。

**Architecture:** 文档状态（dirty 快照、fresh 判定、打开/新建多窗口决策）全部收敛在 `Editor.tsx`（它已持有 view/filePath）；`App.tsx` 只负责接线（菜单、快捷键、关闭守卫、设置加载、启动分发）；新增 `lib/file-settings.ts`（持久化）、`lib/shortcuts.ts`（快捷键匹配）、`lib/windows.ts`（新窗口 URL/参数解析）、`components/UnsavedDialog.tsx`（关闭确认）。Rust 侧仅改 `capabilities/default.json`（scope `["*"]` + 建窗权限）。每个新窗口跑同一套 App，自动继承守卫/自动保存/快捷键。

**Tech Stack:** React 19、Tauri 2（`@tauri-apps/api` 2.11：`getCurrentWindow().onCloseRequested`、`WebviewWindow`、`tauri-plugin-store`）、CodeMirror 6、vitest + jsdom、TS strict（显式 `.ts`/`.tsx` 导入）。

**Spec:** `docs/superpowers/specs/2026-08-02-file-operations-design.md`

---

### Task 1: `lib/file-settings.ts` — 自动保存设置与 lastOpenedPath 持久化

**Files:**
- Create: `packages/app/src/lib/file-settings.ts`
- Test: `packages/app/src/lib/file-settings.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import {
  AUTOSAVE_INTERVALS_SEC,
  START_DOC,
  defaultFileSettings,
  normalizeFileSettings,
} from "./file-settings.ts";

describe("normalizeFileSettings", () => {
  it("returns defaults for nullish input", () => {
    expect(normalizeFileSettings(null)).toEqual(defaultFileSettings);
    expect(normalizeFileSettings(undefined)).toEqual(defaultFileSettings);
  });

  it("normalizes a partial settings object", () => {
    const settings = normalizeFileSettings({ autosaveEnabled: false });
    expect(settings.autosaveEnabled).toBe(false);
    expect(settings.autosaveIntervalSec).toBe(60);
  });

  it("coerces non-boolean autosaveEnabled to default", () => {
    const settings = normalizeFileSettings({ autosaveEnabled: "yes" });
    expect(settings.autosaveEnabled).toBe(true);
  });

  it("rejects an interval not in the allowed list", () => {
    const settings = normalizeFileSettings({ autosaveIntervalSec: 45 });
    expect(settings.autosaveIntervalSec).toBe(60);
    const ok = normalizeFileSettings({ autosaveIntervalSec: 30 });
    expect(ok.autosaveIntervalSec).toBe(30);
  });

  it("exports the shared start-doc constant", () => {
    expect(START_DOC).toBe("# Untitled\n\nStart writing…\n");
  });

  it("default interval 60 is in the allowed list", () => {
    expect(AUTOSAVE_INTERVALS_SEC).toContain(defaultFileSettings.autosaveIntervalSec);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @pandown/app test -- file-settings`
Expected: FAIL — module not found

- [ ] **Step 3: Implement `lib/file-settings.ts`**

```ts
import { load } from "@tauri-apps/plugin-store";

/** 初始"start 文档"内容，App 与 Editor 共用判定 fresh 状态。 */
export const START_DOC = "# Untitled\n\nStart writing…\n";

export const AUTOSAVE_INTERVALS_SEC = [15, 30, 60, 120, 300] as const;

export type FileSettings = {
  autosaveEnabled: boolean;
  autosaveIntervalSec: number;
};

export const defaultFileSettings: FileSettings = {
  autosaveEnabled: true,
  autosaveIntervalSec: 60,
};

export function normalizeFileSettings(value: unknown): FileSettings {
  if (typeof value !== "object" || value === null) {
    return { ...defaultFileSettings };
  }
  const s = value as Partial<FileSettings>;
  const interval =
    typeof s.autosaveIntervalSec === "number" &&
    (AUTOSAVE_INTERVALS_SEC as readonly number[]).includes(s.autosaveIntervalSec)
      ? s.autosaveIntervalSec
      : defaultFileSettings.autosaveIntervalSec;
  return {
    autosaveEnabled:
      typeof s.autosaveEnabled === "boolean"
        ? s.autosaveEnabled
        : defaultFileSettings.autosaveEnabled,
    autosaveIntervalSec: interval,
  };
}

const FILE_SETTINGS_KEY = "fileSettings";
const LAST_OPENED_KEY = "lastOpenedPath";

async function loadSettingsStore() {
  // Default path: app data dir, file "settings.json"（与 citation-settings 共用）
  return await load("settings.json", { autoSave: false });
}

export async function getStoredFileSettings(): Promise<FileSettings> {
  try {
    const store = await loadSettingsStore();
    const stored = await store.get<Partial<FileSettings>>(FILE_SETTINGS_KEY);
    return normalizeFileSettings(stored);
  } catch {
    return { ...defaultFileSettings };
  }
}

export async function saveStoredFileSettings(
  settings: FileSettings,
): Promise<void> {
  const store = await loadSettingsStore();
  await store.set(FILE_SETTINGS_KEY, normalizeFileSettings(settings));
  await store.save();
}

export async function getStoredLastOpenedPath(): Promise<string | null> {
  try {
    const store = await loadSettingsStore();
    const path = await store.get<string>(LAST_OPENED_KEY);
    return typeof path === "string" && path.trim() ? path : null;
  } catch {
    return null;
  }
}

export async function setStoredLastOpenedPath(
  path: string | null,
): Promise<void> {
  const store = await loadSettingsStore();
  if (path) {
    await store.set(LAST_OPENED_KEY, path);
  } else {
    await store.delete(LAST_OPENED_KEY);
  }
  await store.save();
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @pandown/app test -- file-settings`
Expected: PASS (6 tests)

- [ ] **Step 5: Commit**

```bash
git add packages/app/src/lib/file-settings.ts packages/app/src/lib/file-settings.test.ts
git commit -m "feat(app): file settings store — autosave config + last-opened path"
```

---

### Task 2: Editor 核心状态 — dirty 快照、`onDirtyChange`、`handleSave` 返回 bool、lastOpenedPath 写入

**Files:**
- Modify: `packages/app/src/components/Editor.tsx`
- Test: `packages/app/src/components/Editor.test.tsx` (new)

- [ ] **Step 1: Write the failing test**

Create `packages/app/src/components/Editor.test.tsx`:

```tsx
import { act, cleanup, render, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Editor, type EditorHandle } from "./Editor.tsx";

const mockInvoke = vi.fn();
const mockOpen = vi.fn();
const mockSave = vi.fn();

vi.mock("@tauri-apps/api/core", () => ({ invoke: (...args: unknown[]) => mockInvoke(...args) }));
vi.mock("@tauri-apps/plugin-dialog", () => ({ open: (...args: unknown[]) => mockOpen(...args), save: (...args: unknown[]) => mockSave(...args) }));
vi.mock("@tauri-apps/plugin-store", () => ({ load: vi.fn() }));

function renderEditor(props: Partial<Parameters<typeof Editor>[0]> = {}) {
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
    mockInvoke.mockReset();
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
    await waitFor(() => expect(onDirtyChange).toHaveBeenLastCalledWith(false));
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
```

Note: mock `@tauri-apps/plugin-store`'s `load` must return a fake store so the save-as branch's `setStoredLastOpenedPath` doesn't throw an unhandled rejection. Easiest: give `load` a resolved store object:

```ts
vi.mock("@tauri-apps/plugin-store", () => ({
  load: vi.fn().mockResolvedValue({
    set: vi.fn().mockResolvedValue(undefined),
    delete: vi.fn().mockResolvedValue(undefined),
    save: vi.fn().mockResolvedValue(undefined),
    get: vi.fn().mockResolvedValue(undefined),
  }),
}));
```

(Replace the bare `vi.mock` from Step 1 with this version.)

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @pandown/app test -- Editor.test`
Expected: FAIL — `saveFile` returns `void` not `boolean`; no `onDirtyChange` prop

- [ ] **Step 3: Implement Editor changes**

In `packages/app/src/components/Editor.tsx`:

1. Add imports:

```ts
import {
  START_DOC,
  setStoredLastOpenedPath,
} from "../lib/file-settings.ts";
```

2. Extend props/interface — add to `EditorProps`:

```ts
  initialFilePath?: string | null;
  onDirtyChange?: (dirty: boolean) => void;
```

3. Add state + refs after `const [filePath, setFilePath] = useState<string | null>(null);`:

```ts
  const [isDirty, setIsDirty] = useState(false);
  // Refs mirror state for async callbacks (open dialog, autosave, close guard)
  // so they read the *current* values when the dialog resolves.
  const filePathRef = useRef<string | null>(filePath ?? null);
  filePathRef.current = filePath ?? null;
  const dirtyRef = useRef(false);
  const savedSnapshotRef = useRef<string>(initialDoc || START_DOC);
  // Read the callback through a ref so the mount-time updateListener never
  // captures a stale identity (view must never be recreated — that wipes the doc).
  const onDirtyChangeRef = useRef(onDirtyChange);
  onDirtyChangeRef.current = onDirtyChange;
```

4. Initialize `filePath` from `initialFilePath`:

```ts
  const [filePath, setFilePath] = useState<string | null>(initialFilePath ?? null);
```

5. Add `markClean` + `showSavedHint` callbacks after `notifyFilePath`:

```ts
  const markClean = useCallback(() => {
    dirtyRef.current = false;
    setIsDirty(false);
    onDirtyChangeRef.current?.(false);
  }, []);

  const [savedHint, setSavedHint] = useState<string | null>(null);
  const savedHintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showSavedHint = useCallback((label: string) => {
    setSavedHint(label);
    if (savedHintTimerRef.current) clearTimeout(savedHintTimerRef.current);
    savedHintTimerRef.current = setTimeout(() => setSavedHint(null), 2000);
  }, []);
```

6. Replace `handleOpen` (Task 2 keeps in-window behavior; multi-window comes in Task 5):

```ts
  const handleOpen = useCallback(async () => {
    try {
      const path = await open({
        filters: [{ name: "Markdown", extensions: ["md"] }],
      });
      if (!path || typeof path !== "string") return;
      const content = await invoke<string>("read_file", { path });
      if (view) {
        view.dispatch({
          changes: { from: 0, to: view.state.doc.length, insert: content },
        });
      }
      applyLoadedDocument(path, content);
    } catch (e) {
      console.error("Failed to open file:", e);
    }
  }, [view, applyLoadedDocument]);
```

7. Add `applyLoadedDocument` (before `handleOpen`):

```ts
  // Load content + path into the current window and persist "last opened".
  const applyLoadedDocument = useCallback(
    (path: string, content: string) => {
      if (view) {
        view.dispatch({
          changes: { from: 0, to: view.state.doc.length, insert: content },
        });
      }
      setFilePath(path);
      notifyFilePath(path);
      savedSnapshotRef.current = content;
      markClean();
      setStoredLastOpenedPath(path).catch(() => {});
    },
    [view, notifyFilePath, markClean],
  );
```

8. Replace `handleSave` — returns `Promise<boolean>`:

```ts
  const handleSave = useCallback(async (): Promise<boolean> => {
    if (!view) return false;
    const content = view.state.doc.toString();
    try {
      if (filePath) {
        await invoke("write_file", { path: filePath, content });
      } else {
        const path = await save({
          filters: [{ name: "Markdown", extensions: ["md"] }],
        });
        if (!path) return false;
        await invoke("write_file", { path, content });
        setFilePath(path);
        notifyFilePath(path);
        await setStoredLastOpenedPath(path).catch(() => {});
      }
      savedSnapshotRef.current = content;
      markClean();
      showSavedHint(`已保存 ${new Date().toLocaleTimeString()}`);
      return true;
    } catch (e) {
      console.error("Failed to save file:", e);
      return false;
    }
  }, [view, filePath, notifyFilePath, markClean, showSavedHint]);
```

9. In the mount effect, use `START_DOC` and add dirty derivation in the update listener:

```ts
      state: EditorState.create({
        doc: initialDoc || START_DOC,
        extensions: [
          // ... unchanged ...
          EditorView.updateListener.of((update) => {
            if (update.docChanged || update.viewportChanged) {
              extractHeadingsFromView(update.view);
            }
            if (update.docChanged) {
              onDocChange?.(update.state.doc.toString());
              const dirty =
                update.state.doc.toString() !== savedSnapshotRef.current;
              if (dirty !== dirtyRef.current) {
                dirtyRef.current = dirty;
                setIsDirty(dirty);
                onDirtyChangeRef.current?.(dirty);
              }
            }
          }),
        ],
      }),
```

10. Render the status hint in `StatusBar`:

```tsx
      <StatusBar
        mode={mode}
        onToggleMode={toggleMode}
        cursorLine={...}
        cursorCol={...}
        wordCount={...}
        hint={savedHint}
      />
```

11. Notify parent of an initial file path on mount (startup-restore path):

```ts
  useEffect(() => {
    if (initialFilePath) notifyFilePath(initialFilePath);
  }, [initialFilePath, notifyFilePath]);
```

- [ ] **Step 4: Update StatusBar to accept `hint`**

In `packages/app/src/components/StatusBar.tsx`:

```tsx
interface StatusBarProps {
  mode: "wysiwyg" | "split";
  onToggleMode: () => void;
  cursorLine: number;
  cursorCol: number;
  wordCount: number;
  hint?: string | null;
}

export function StatusBar({
  mode,
  onToggleMode,
  cursorLine,
  cursorCol,
  wordCount,
  hint,
}: StatusBarProps) {
  return (
    <div className="pandown-statusbar">
      <div className="pandown-statusbar-left">
        <span>Ln {cursorLine}, Col {cursorCol}</span>
        <span>{wordCount} words</span>
        {hint && <span style={{ color: "var(--text-secondary)" }}>{hint}</span>}
      </div>
      <div className="pandown-statusbar-right">
        <button className="pandown-statusbar-btn" onClick={onToggleMode}>
          {mode === "wysiwyg" ? "编辑" : "分屏"}
        </button>
      </div>
    </div>
  );
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `pnpm --filter @pandown/app test -- Editor.test`
Expected: PASS (4 tests)

- [ ] **Step 6: Typecheck**

Run: `pnpm --filter @pandown/app typecheck`
Expected: clean (no errors)

- [ ] **Step 7: Commit**

```bash
git add packages/app/src/components/Editor.tsx packages/app/src/components/Editor.test.tsx packages/app/src/components/StatusBar.tsx
git commit -m "feat(app): dirty tracking + boolean save + last-opened persistence"
```

---

### Task 3: 纯函数工具 — `lib/shortcuts.ts` 与 `lib/windows.ts`

**Files:**
- Create: `packages/app/src/lib/shortcuts.ts` + test
- Create: `packages/app/src/lib/windows.ts` + test

- [ ] **Step 1: Write the failing tests**

`packages/app/src/lib/shortcuts.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { matchShortcut } from "./shortcuts.ts";

function key(partial: Partial<KeyboardEvent> = {}): KeyboardEvent {
  return {
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    altKey: false,
    key: "",
    ...partial,
  } as KeyboardEvent;
}

describe("matchShortcut", () => {
  it("maps Ctrl/Cmd+S to save", () => {
    expect(matchShortcut(key({ ctrlKey: true, key: "s" }))).toBe("save");
    expect(matchShortcut(key({ metaKey: true, key: "S" }))).toBe("save");
  });
  it("maps Ctrl+O / Ctrl+N / Ctrl+W", () => {
    expect(matchShortcut(key({ ctrlKey: true, key: "o" }))).toBe("open");
    expect(matchShortcut(key({ ctrlKey: true, key: "n" }))).toBe("new");
    expect(matchShortcut(key({ ctrlKey: true, key: "w" }))).toBe("close");
  });
  it("ignores shift-modified combos (Ctrl+Shift+S is strikethrough)", () => {
    expect(matchShortcut(key({ ctrlKey: true, shiftKey: true, key: "s" }))).toBeNull();
  });
  it("ignores alt-modified and bare keys", () => {
    expect(matchShortcut(key({ ctrlKey: true, altKey: true, key: "s" }))).toBeNull();
    expect(matchShortcut(key({ key: "s" }))).toBeNull();
    expect(matchShortcut(key({ ctrlKey: true, key: "x" }))).toBeNull();
  });
});
```

`packages/app/src/lib/windows.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { buildDocumentWindowUrl, parseLaunchAction } from "./windows.ts";

describe("buildDocumentWindowUrl", () => {
  it("builds an open URL with an encoded path", () => {
    const url = buildDocumentWindowUrl("open", "C:\\我的 文档\\a.md");
    expect(url).toBe(
      `http://localhost:3000/?action=open&path=${encodeURIComponent("C:\\我的 文档\\a.md")}`,
    );
  });
  it("builds a new-document URL without a path", () => {
    expect(buildDocumentWindowUrl("new")).toBe("http://localhost:3000/?action=new");
  });
});

describe("parseLaunchAction", () => {
  it("parses action=open with a path", () => {
    expect(parseLaunchAction("?action=open&path=abc.md")).toEqual({
      action: "open",
      path: "abc.md",
    });
  });
  it("parses action=new", () => {
    expect(parseLaunchAction("?action=new")).toEqual({ action: "new", path: null });
  });
  it("returns nulls for an empty query", () => {
    expect(parseLaunchAction("")).toEqual({ action: null, path: null });
  });
});
```

Note: `buildDocumentWindowUrl` depends on `window.location.href`; vitest jsdom default origin is `http://localhost:3000/`, so the expected URL above uses that base. If your environment differs, compute the expectation from `window.location.href.split("?")[0]` instead of hardcoding — the test asserts the exact string, so align it with the actual jsdom origin in this repo.

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @pandown/app test -- shortcuts windows`
Expected: FAIL — modules not found

- [ ] **Step 3: Implement `lib/shortcuts.ts`**

```ts
export type ShortcutAction = "save" | "open" | "new" | "close";

/**
 * Match app-level window shortcuts. Returns null when the event should not be
 * consumed (e.g. Ctrl+Shift+S — CodeMirror strikethrough binding).
 */
export function matchShortcut(
  e: Pick<KeyboardEvent, "ctrlKey" | "metaKey" | "shiftKey" | "altKey" | "key">,
): ShortcutAction | null {
  const mod = e.ctrlKey || e.metaKey;
  if (!mod || e.altKey || e.shiftKey) return null;
  switch (e.key.toLowerCase()) {
    case "s":
      return "save";
    case "o":
      return "open";
    case "n":
      return "new";
    case "w":
      return "close";
    default:
      return null;
  }
}
```

- [ ] **Step 4: Implement `lib/windows.ts`** (pure helpers only — the `WebviewWindow` instantiation lives in `Editor.tsx` so tests stay free of the Tauri webview module)

```ts
export type LaunchAction = "open" | "new";

/** Build a URL for a new document window, preserving the current base URL. */
export function buildDocumentWindowUrl(
  action: LaunchAction,
  path?: string,
): string {
  const base = window.location.href.split("?")[0];
  if (action === "open" && path) {
    return `${base}?action=open&path=${encodeURIComponent(path)}`;
  }
  return `${base}?action=new`;
}

/** Parse the startup query of a window into its launch intent. */
export function parseLaunchAction(
  search: string,
): { action: LaunchAction | null; path: string | null } {
  const params = new URLSearchParams(search);
  const action = params.get("action");
  if (action === "open") {
    return { action: "open", path: params.get("path") };
  }
  if (action === "new") {
    return { action: "new", path: null };
  }
  return { action: null, path: null };
}
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `pnpm --filter @pandown/app test -- shortcuts windows`
Expected: PASS (8 tests)

- [ ] **Step 6: Commit**

```bash
git add packages/app/src/lib/shortcuts.ts packages/app/src/lib/shortcuts.test.ts packages/app/src/lib/windows.ts packages/app/src/lib/windows.test.ts
git commit -m "feat(app): pure helpers — shortcut matching + window URL/launch parsing"
```

---

### Task 4: `UnsavedDialog` 组件

**Files:**
- Create: `packages/app/src/components/UnsavedDialog.tsx`
- Test: `packages/app/src/components/UnsavedDialog.test.tsx`

- [ ] **Step 1: Write the failing test**

```tsx
import { cleanup, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { UnsavedDialog } from "./UnsavedDialog.tsx";

describe("UnsavedDialog", () => {
  afterEach(cleanup);

  it("renders three choices", () => {
    render(<UnsavedDialog onChoose={() => {}} />);
    expect(screen.getByText("保存")).toBeInTheDocument();
    expect(screen.getByText("不保存")).toBeInTheDocument();
    expect(screen.getByText("取消")).toBeInTheDocument();
  });

  it("reports save", () => {
    const onChoose = vi.fn();
    render(<UnsavedDialog onChoose={onChoose} />);
    screen.getByText("保存").click();
    expect(onChoose).toHaveBeenCalledWith("save");
  });

  it("reports discard", () => {
    const onChoose = vi.fn();
    render(<UnsavedDialog onChoose={onChoose} />);
    screen.getByText("不保存").click();
    expect(onChoose).toHaveBeenCalledWith("discard");
  });

  it("reports cancel", () => {
    const onChoose = vi.fn();
    render(<UnsavedDialog onChoose={onChoose} />);
    screen.getByText("取消").click();
    expect(onChoose).toHaveBeenCalledWith("cancel");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @pandown/app test -- UnsavedDialog`
Expected: FAIL — module not found

- [ ] **Step 3: Implement the component** (reuses existing settings overlay CSS so it matches app styling)

```tsx
export type CloseChoice = "save" | "discard" | "cancel";

interface UnsavedDialogProps {
  onChoose: (choice: CloseChoice) => void;
}

export function UnsavedDialog({ onChoose }: UnsavedDialogProps) {
  const buttonStyle: React.CSSProperties = {
    padding: "4px 14px",
    border: "1px solid var(--border-default)",
    borderRadius: 4,
    fontSize: 12,
    cursor: "pointer",
    background: "var(--bg-surface)",
  };
  return (
    <div className="pandown-settings-overlay">
      <div className="pandown-settings-panel" style={{ width: 420 }}>
        <div className="pandown-settings-header">
          <span className="pandown-settings-title">未保存的更改</span>
        </div>
        <div
          style={{
            padding: "16px 20px",
            fontSize: 13,
            color: "var(--text-body)",
            lineHeight: 1.6,
          }}
        >
          当前文档有未保存的修改，要保存后再关闭吗？
        </div>
        <div
          style={{
            display: "flex",
            justifyContent: "flex-end",
            gap: 8,
            padding: "0 20px 16px",
          }}
        >
          <button style={buttonStyle} onClick={() => onChoose("cancel")}>
            取消
          </button>
          <button style={buttonStyle} onClick={() => onChoose("discard")}>
            不保存
          </button>
          <button
            style={{ ...buttonStyle, color: "var(--danger, #e5484d)" }}
            onClick={() => onChoose("save")}
          >
            保存
          </button>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @pandown/app test -- UnsavedDialog`
Expected: PASS (4 tests)

- [ ] **Step 5: Commit**

```bash
git add packages/app/src/components/UnsavedDialog.tsx packages/app/src/components/UnsavedDialog.test.tsx
git commit -m "feat(app): unsaved-changes close dialog"
```

---

### Task 5: Editor — 多窗口打开/新建、启动初始文档、自动保存定时器

**Files:**
- Modify: `packages/app/src/components/Editor.tsx`
- Test: `packages/app/src/components/Editor.test.tsx` (extend)

- [ ] **Step 1: Write the failing tests (append to Editor.test.tsx)**

Add a fake window capture to the test file (top level):

```tsx
const webviewWindows: Array<{ label: string; options: Record<string, unknown> }> = [];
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
```

Append tests:

```tsx
describe("Editor open / new with fresh-state decision", () => {
  beforeEach(() => {
    mockInvoke.mockReset();
    mockOpen.mockReset();
    mockSave.mockReset();
    webviewWindows.length = 0;
  });
  afterEach(cleanup);

  it("openFile replaces in the current window when the start doc is untouched", async () => {
    const { ref, onFilePathChange, onDirtyChange } = renderEditor();
    await waitFor(() => expect(ref.current).not.toBeNull());
    mockOpen.mockResolvedValue("C:\\docs\\in.md");
    mockInvoke.mockResolvedValue("loaded content");
    await act(async () => {
      await ref.current!.openFile();
    });
    expect(webviewWindows).toHaveLength(0);
    expect(onFilePathChange).toHaveBeenCalledWith("in.md");
    await waitFor(() => expect(onDirtyChange).toHaveBeenLastCalledWith(false));
  });

  it("openFile spawns a new window when the doc is dirty", async () => {
    const { ref } = renderEditor();
    await waitFor(() => expect(ref.current).not.toBeNull());
    act(() => {
      ref.current!.reloadDoc("typed stuff");
    });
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
    const { ref } = renderEditor();
    await waitFor(() => expect(ref.current).not.toBeNull());
    act(() => {
      ref.current!.reloadDoc("typed stuff");
    });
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
    await waitFor(() => expect(onFilePathChange).toHaveBeenCalledWith("last.md"));
  });

  it("autosaves a dirty named document on the configured interval", async () => {
    vi.useFakeTimers();
    try {
      const { ref, onDirtyChange } = renderEditor({
        autosaveEnabled: true,
        autosaveIntervalSec: 60,
        initialFilePath: "C:\\docs\\auto.md",
        initialDoc: "start",
      });
      await waitFor(() => expect(ref.current).not.toBeNull());
      mockInvoke.mockResolvedValue(undefined);
      act(() => {
        ref.current!.reloadDoc("changed");
      });
      await waitFor(() => expect(onDirtyChange).toHaveBeenLastCalledWith(true));
      await act(async () => {
        vi.advanceTimersByTime(60 * 1000);
      });
      expect(mockInvoke).toHaveBeenCalledWith("write_file", {
        path: "C:\\docs\\auto.md",
        content: "changed",
      });
      await waitFor(() => expect(onDirtyChange).toHaveBeenLastCalledWith(false));
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not autosave an unnamed document", async () => {
    vi.useFakeTimers();
    try {
      const { ref } = renderEditor({ autosaveEnabled: true, autosaveIntervalSec: 15 });
      await waitFor(() => expect(ref.current).not.toBeNull());
      mockInvoke.mockResolvedValue(undefined);
      act(() => {
        ref.current!.reloadDoc("changed");
      });
      await act(async () => {
        vi.advanceTimersByTime(15 * 1000);
      });
      expect(mockInvoke).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @pandown/app test -- Editor.test`
Expected: FAIL — `newDocument` missing on handle; `openFile` doesn't open new windows; autosave props missing

- [ ] **Step 3: Implement Editor changes**

1. Extend `EditorProps`:

```ts
  autosaveEnabled?: boolean;
  autosaveIntervalSec?: number;
```

2. Extend `EditorHandle`:

```ts
  newDocument: () => Promise<void>;
  getFilePath: () => string | null;
```

3. Add refs + view mirror (after the Task 2 refs):

```ts
  const viewRef = useRef<EditorView | null>(null);
  viewRef.current = view;
```

4. Add a window-opening helper at module scope (below imports) — lives here (not in `lib/windows.ts`) so the pure helpers stay Tauri-free:

```ts
import { WebviewWindow } from "@tauri-apps/api/webviewWindow";
import { buildDocumentWindowUrl } from "../lib/windows.ts";

async function openInNewWindow(path?: string): Promise<void> {
  const label = `doc-${Date.now()}`;
  new WebviewWindow(label, {
    url: buildDocumentWindowUrl(path ? "open" : "new", path),
    title: "",
    width: 1200,
    height: 800,
    resizable: true,
    decorations: false,
    center: true,
  });
}
```

5. Add fresh-state check + rewrite `handleOpen` for the multi-window decision:

```ts
  const isFreshStart = useCallback(
    () => !filePathRef.current && !dirtyRef.current,
    [],
  );

  const handleOpen = useCallback(async () => {
    try {
      const path = await open({
        filters: [{ name: "Markdown", extensions: ["md"] }],
      });
      if (!path || typeof path !== "string") return;
      if (isFreshStart()) {
        const content = await invoke<string>("read_file", { path });
        applyLoadedDocument(path, content);
      } else {
        await openInNewWindow(path);
      }
    } catch (e) {
      console.error("Failed to open file:", e);
    }
  }, [applyLoadedDocument, isFreshStart]);
```

6. Add `handleNew` (before `handleSave`):

```ts
  const handleNew = useCallback(async () => {
    if (!isFreshStart()) {
      await openInNewWindow();
      return;
    }
    // Untouched start doc: reset in place (already the start doc — no-op guard).
    if (view && view.state.doc.toString() !== START_DOC) {
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: START_DOC },
      });
      savedSnapshotRef.current = START_DOC;
      markClean();
      setFilePath(null);
      notifyFilePath(null);
    }
  }, [view, isFreshStart, markClean, notifyFilePath]);
```

Note: `notifyFilePath(null)` currently only calls the callback when `path` is truthy (see existing `notifyFilePath`). That is fine — an empty title is the default; keep `notifyFilePath` as-is.

7. Wire `newDocument` + `getFilePath` into the handle effect (alongside the existing entries):

```ts
        newDocument: handleNew,
        getFilePath: () => filePath,
```

(the existing effect already lists `handleOpen`, `handleSave`, … and has deps `[view, filePath]` — add `handleNew` to the deps if the linter requires, or leave since it is stable via `useCallback`.)

8. Add the autosave timer effect (after the extensions-reconfigure effect):

```ts
  // Autosave: write dirty named documents on the configured interval.
  useEffect(() => {
    if (!autosaveEnabled) return;
    const timer = setInterval(() => {
      const path = filePathRef.current;
      if (!path || !dirtyRef.current || !viewRef.current) return;
      const content = viewRef.current.state.doc.toString();
      invoke("write_file", { path, content })
        .then(() => {
          savedSnapshotRef.current = content;
          markClean();
          showSavedHint(`已自动保存 ${new Date().toLocaleTimeString()}`);
        })
        .catch((e) => console.error("Autosave failed:", e));
    }, autosaveIntervalSec * 1000);
    return () => clearInterval(timer);
  }, [autosaveEnabled, autosaveIntervalSec, markClean, showSavedHint]);
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @pandown/app test -- Editor.test`
Expected: PASS (10 tests total in the file)

- [ ] **Step 5: Typecheck**

Run: `pnpm --filter @pandown/app typecheck`
Expected: clean

- [ ] **Step 6: Commit**

```bash
git add packages/app/src/components/Editor.tsx packages/app/src/components/Editor.test.tsx
git commit -m "feat(app): multi-window open/new + autosave timer in Editor"
```

---

### Task 6: App 接线 — 菜单、快捷键、关闭守卫、设置、启动分发、能力文件

**Files:**
- Modify: `packages/app/src/App.tsx`
- Modify: `packages/app/src/components/SettingsPanel.tsx` (+ test)
- Modify: `src-tauri/capabilities/default.json`
- Test: `packages/app/src/components/SettingsPanel.test.tsx` (new)

- [ ] **Step 1: Update the capability file**

`src-tauri/capabilities/default.json` — change scope to all windows and add webview creation:

```json
{
  "identifier": "default",
  "description": "Default capability set for Pandown",
  "windows": ["*"],
  "permissions": [
    "core:default",
    "core:window:default",
    "core:window:allow-start-dragging",
    "core:window:allow-minimize",
    "core:window:allow-maximize",
    "core:window:allow-unmaximize",
    "core:window:allow-is-maximized",
    "core:window:allow-close",
    "core:window:allow-destroy",
    "core:window:allow-set-focus",
    "core:webview:allow-create-webview-window",
    "dialog:default",
    "store:default",
    "log:default",
    "os:default",
    "process:default"
  ]
}
```

- [ ] **Step 2: Write the SettingsPanel test for the file section**

`packages/app/src/components/SettingsPanel.test.tsx`:

```tsx
import { cleanup, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SettingsPanel } from "./SettingsPanel.tsx";
import type { FileSettings } from "../lib/file-settings.ts";
import type { CitationSettings } from "../lib/citation-settings.ts";

vi.mock("@tauri-apps/plugin-dialog", () => ({ open: vi.fn() }));

const citationSettings: CitationSettings = {
  enabled: false,
  bibliographyPath: "",
  cslPath: "",
  stylesDir: "",
};

const fileSettings: FileSettings = {
  autosaveEnabled: true,
  autosaveIntervalSec: 60,
};

function renderPanel(overrides: { fileSettings?: FileSettings; onSaveFileSettings?: (s: FileSettings) => void } = {}) {
  const onSaveFileSettings = overrides.onSaveFileSettings ?? vi.fn();
  render(
    <SettingsPanel
      onClose={vi.fn()}
      citationSettings={citationSettings}
      onSaveCitationSettings={vi.fn()}
      fileSettings={overrides.fileSettings ?? fileSettings}
      onSaveFileSettings={onSaveFileSettings}
    />,
  );
  return { onSaveFileSettings };
}

describe("SettingsPanel file section", () => {
  afterEach(cleanup);

  it("renders the autosave toggle with the stored value", () => {
    renderPanel();
    const checkbox = screen.getByLabelText("自动保存");
    expect(checkbox).toBeChecked();
  });

  it("toggling autosave reports the new settings", () => {
    const { onSaveFileSettings } = renderPanel();
    screen.getByLabelText("自动保存").click();
    expect(onSaveFileSettings).toHaveBeenCalledWith({
      autosaveEnabled: false,
      autosaveIntervalSec: 60,
    });
  });
});
```

Note: for `getByLabelText` to work, wrap the checkbox with a `<label>` or give the row a labelled control (see Step 3 markup — use a wrapping `<label>` around the checkbox).

- [ ] **Step 3: Add the file section to SettingsPanel**

Add props:

```ts
import type { FileSettings, AUTOSAVE_INTERVALS_SEC } from "../lib/file-settings.ts";

interface SettingsPanelProps {
  onClose: () => void;
  citationSettings: CitationSettings;
  onSaveCitationSettings: (settings: CitationSettings) => void;
  fileSettings: FileSettings;
  onSaveFileSettings: (settings: FileSettings) => void;
}
```

Add a section between "编辑器" and "预览" (right after the first `SettingsSection` closes):

```tsx
          <SettingsSection title="文件">
            <SettingsRow
              label="自动保存"
              hint="定时保存已命名的文档；未命名文档不自动保存"
              control={
                <label>
                  <input
                    type="checkbox"
                    checked={fileSettings.autosaveEnabled}
                    onChange={(e) =>
                      onSaveFileSettings({
                        ...fileSettings,
                        autosaveEnabled: e.target.checked,
                      })
                    }
                    style={{ accentColor: "var(--accent)" }}
                  />
                </label>
              }
            />
            <SettingsRow
              label="自动保存间隔"
              control={
                <select
                  value={fileSettings.autosaveIntervalSec}
                  disabled={!fileSettings.autosaveEnabled}
                  onChange={(e) =>
                    onSaveFileSettings({
                      ...fileSettings,
                      autosaveIntervalSec: Number(e.target.value),
                    })
                  }
                  style={{ padding: "4px 8px", border: "1px solid var(--border-default)", borderRadius: 4, fontSize: 12 }}
                >
                  {AUTOSAVE_INTERVALS_SEC.map((sec) => (
                    <option key={sec} value={sec}>
                      {sec >= 60 ? `${sec / 60} 分钟` : `${sec} 秒`}
                    </option>
                  ))}
                </select>
              }
            />
          </SettingsSection>
```

Update the component signature to destructure the new props.

- [ ] **Step 4: Run SettingsPanel test**

Run: `pnpm --filter @pandown/app test -- SettingsPanel`
Expected: PASS (2 tests)

- [ ] **Step 5: Wire App.tsx**

Add imports:

```ts
import { getCurrentWindow } from "@tauri-apps/api/window";
import { matchShortcut } from "./lib/shortcuts.ts";
import { parseLaunchAction } from "./lib/windows.ts";
import { UnsavedDialog, type CloseChoice } from "./components/UnsavedDialog.tsx";
import {
  defaultFileSettings,
  getStoredFileSettings,
  getStoredLastOpenedPath,
  saveStoredFileSettings,
  setStoredLastOpenedPath,
  type FileSettings,
} from "./lib/file-settings.ts";
```

Add state + refs (near the other `useState` declarations):

```ts
  const [fileSettings, setFileSettings] = useState<FileSettings>(defaultFileSettings);
  // Startup: what document should this window show? null = still resolving.
  const [startupDoc, setStartupDoc] = useState<{
    doc: string;
    filePath: string | null;
  } | null>(null);
  const [showUnsaved, setShowUnsaved] = useState(false);
  const dirtyRef = useRef(false);
```

Add stable callbacks (after `handleSave`):

```ts
  const handleDirtyChange = useCallback((dirty: boolean) => {
    dirtyRef.current = dirty;
  }, []);

  const handleNew = useCallback(() => {
    editorRef.current?.newDocument();
  }, []);

  // destroy() force-closes WITHOUT emitting closeRequested again — the Tauri
  // onCloseRequested wrapper would otherwise call it for us (needing
  // core:window:allow-destroy), and it never re-enters the guard.
  const finishClose = useCallback(async () => {
    const path = editorRef.current?.getFilePath?.() ?? null;
    if (path) {
      await setStoredLastOpenedPath(path).catch(() => {});
    }
    await getCurrentWindow().destroy();
  }, []);

  const handleCloseChoice = useCallback(
    async (choice: CloseChoice) => {
      setShowUnsaved(false);
      if (choice === "cancel") return;
      if (choice === "save") {
        const ok = await editorRef.current?.saveFile();
        if (!ok) return;
      }
      await finishClose();
    },
    [finishClose],
  );

  const requestClose = useCallback(async () => {
    if (!dirtyRef.current) {
      await finishClose();
      return;
    }
    setShowUnsaved(true);
  }, [finishClose]);
```

Add effects:

```ts
  // Window close guard: intercept all close paths (✕ / Alt+F4 / Ctrl+W / menu).
  // Always preventDefault and route through requestClose(); the actual close
  // happens via destroy() in finishClose, which never re-emits closeRequested.
  useEffect(() => {
    let unlisten: (() => void) | null = null;
    getCurrentWindow()
      .onCloseRequested(async (e) => {
        e.preventDefault();
        await requestClose();
      })
      .then((fn) => {
        unlisten = fn;
      });
    return () => {
      unlisten?.();
    };
  }, [requestClose]);

  // App-level shortcuts: Ctrl/Cmd+S/O/N/W.
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const action = matchShortcut(e);
      if (!action) return;
      e.preventDefault();
      if (action === "save") editorRef.current?.saveFile();
      else if (action === "open") editorRef.current?.openFile();
      else if (action === "new") editorRef.current?.newDocument();
      else requestClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [requestClose]);

  // Load file settings on mount.
  useEffect(() => {
    let cancelled = false;
    getStoredFileSettings().then((settings) => {
      if (!cancelled) setFileSettings(settings);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Startup dispatch: ?action=open loads a path; main window restores the last
  // opened file; otherwise a fresh start doc.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { action, path: launchPath } = parseLaunchAction(window.location.search);
      const isMain = getCurrentWindow().label === "main";
      let doc = "";
      let filePath: string | null = null;
      if (action === "open" && launchPath) {
        const content = await invoke<string>("read_file", { path: launchPath }).catch(() => "");
        if (content) {
          doc = content;
          filePath = launchPath;
        }
      } else if (!action && isMain) {
        const lastPath = await getStoredLastOpenedPath();
        if (lastPath) {
          const content = await invoke<string>("read_file", { path: lastPath }).catch(() => "");
          if (content) {
            doc = content;
            filePath = lastPath;
          } else {
            await setStoredLastOpenedPath(null).catch(() => {});
          }
        }
      }
      if (!cancelled) setStartupDoc({ doc, filePath });
    })();
    return () => {
      cancelled = true;
    };
  }, []);
```

Add debounced file-settings save (near `handleSaveCitationSettings`):

```ts
  const handleSaveFileSettings = useCallback((settings: FileSettings) => {
    setFileSettings(settings);
    saveStoredFileSettings(settings).catch((error) => {
      console.error("[file] failed to save settings", error);
    });
  }, []);
```

Update `menuGroups` 文件 group — add 新建 and wire 关闭:

```ts
    {
      label: "文件",
      items: [
        { label: "新建", shortcut: "Ctrl+N", action: handleNew },
        { label: "打开文件", shortcut: "Ctrl+O", action: handleOpen },
        { label: "保存", shortcut: "Ctrl+S", action: handleSave },
        { separator: true, label: "" },
        { label: "导出文档…", action: handleExport },
        { separator: true, label: "" },
        { label: "关闭", shortcut: "Ctrl+W", action: () => requestClose() },
      ],
    },
```

Gate the body on startup resolution — replace the `<div className="pandown-editor-container">…` block's inner `<Editor>` usage:

```tsx
        <div className="pandown-editor-container">
          {startupDoc ? (
            <Editor
              onHeadingsChange={setHeadings}
              onFilePathChange={setFilename}
              onDocChange={setDocText}
              onDirtyChange={handleDirtyChange}
              initialDoc={startupDoc.doc}
              initialFilePath={startupDoc.filePath}
              autosaveEnabled={fileSettings.autosaveEnabled}
              autosaveIntervalSec={fileSettings.autosaveIntervalSec}
              extensions={hoverExtension}
              citationRenderer={citationRenderer}
              bibliographyPath={
                citationEnabled ? citationSettings.bibliographyPath : undefined
              }
              cslPath={citationEnabled ? effectiveCslPath : undefined}
              editorRef={editorRef as any}
            />
          ) : null}
        </div>
```

Add the dialog + settings props at the end of the JSX (before the closing `</div>`):

```tsx
      {showUnsaved && <UnsavedDialog onChoose={handleCloseChoice} />}
      {showSettings && (
        <SettingsPanel
          onClose={() => setShowSettings(false)}
          citationSettings={citationSettings}
          onSaveCitationSettings={handleSaveCitationSettings}
          fileSettings={fileSettings}
          onSaveFileSettings={handleSaveFileSettings}
        />
      )}
```

- [ ] **Step 6: Typecheck**

Run: `pnpm --filter @pandown/app typecheck`
Expected: clean

- [ ] **Step 7: Run the app test suite**

Run: `pnpm --filter @pandown/app test`
Expected: PASS (all app tests)

- [ ] **Step 8: Commit**

```bash
git add packages/app/src/App.tsx packages/app/src/components/SettingsPanel.tsx packages/app/src/components/SettingsPanel.test.tsx src-tauri/capabilities/default.json
git commit -m "feat(app): wire shortcuts, close guard, file settings, startup dispatch; multi-window capability"
```

---

### Task 7: 全量验证

- [ ] **Step 1: Full typecheck**

Run: `pnpm typecheck` (repo root)
Expected: clean across all packages

- [ ] **Step 2: Full test suite**

Run: `pnpm test` (repo root)
Expected: all pass

- [ ] **Step 3: Rust sanity check**

Run: `cd src-tauri && cargo check`
Expected: clean (only capability JSON changed, but verify the crate still compiles)

- [ ] **Step 4: Manual verification in `pnpm tauri:dev`**

Walk through this checklist:

1. **Ctrl+S**: type text → Ctrl+S → untitled doc shows save dialog; pick a path → file written; status bar flashes "已保存 …". Ctrl+S again with no changes → rewrites silently.
2. **Menu**: 文件 → 新建 / 打开文件 / 保存 / 关闭 (Ctrl+W) all work; 编辑/格式 menu items still work.
3. **Close guard**: type (dirty) → click ✕ → UnsavedDialog appears. 保存 → saved + window closes. Reopen app → doc restored from disk. 不保存 → closes without saving. 取消 → stays open. Alt+F4 with dirty → same dialog. Clean doc → closes immediately, no dialog.
4. **Autosave**: enable + 60s in settings → type into a named file → wait 60s → file updated on disk, status bar "已自动保存 …", and dirty state cleared (✕ closes without prompt). Toggle off → no autosave. Untitled doc → no autosave. Interval dropdown 15s/30s/1min/2min/5min respected.
5. **Startup restore**: open a file, close app (save or discard), relaunch → that file is loaded in the main window. Delete the file externally → relaunch → fresh start doc, no error.
6. **Multi-window open**: with a dirty doc, 文件-打开 → pick file → a NEW window opens with the file; the original window keeps its content. With untouched start doc, 文件-打开 → pick file → loads in the SAME window.
7. **Multi-window new**: with a dirty doc, 文件-新建 → new window with start doc. With untouched start doc → nothing happens in place.
8. **New-window behaviors**: in a spawned window, Ctrl+S, close guard, autosave all work; closing it leaves the app running while the main window remains; closing the last window exits the app.
9. **Restore semantics with multiple windows**: open A in win1, B in win2, close win2 then win1 → relaunch shows A (the last-closed window's file).
10. **Packaged build smoke**: `pnpm tauri:build` → run installer/exe → a new window opened via 文件-打开 loads the file (URL + query works under the app protocol).

- [ ] **Step 5: Commit any fixes from manual verification**

```bash
git add -A
git commit -m "fix(app): manual-verification fixes for file operations"
```

(Only if fixes were needed; otherwise skip.)

---

## Self-Review

**Spec coverage:**
- Ctrl+S → Task 3 (helper) + Task 6 (App wiring, menu label). ✓
- 关闭检查/提示 → Task 4 (UnsavedDialog) + Task 6 (guard). ✓
- 自动保存设置（可关、频率）→ Task 1 (store) + Task 5 (timer) + Task 6 (SettingsPanel UI + App wiring). ✓
- 启动恢复上次文件 → Task 2 (lastOpenedPath 写入) + Task 6 (startup gate). ✓
- 打开/新建多窗口 + fresh 判定 → Task 3 (windows helpers) + Task 5 (Editor 决策) + Task 6 (capability + dispatch). ✓
- lastOpenedPath 关闭前再写一次 → Task 6 `finishClose`. ✓
- 状态栏"已保存"提示 → Task 2 (StatusBar hint) + Task 5 (autosave hint). ✓

**Placeholder scan:** No TBD/TODO/"add error handling" without code — all steps carry concrete code or exact commands.

**Type consistency:**
- `FileSettings`/`defaultFileSettings`/`normalizeFileSettings` — defined Task 1, used Tasks 3–6 consistently.
- `EditorHandle.newDocument`/`getFilePath` — added Task 5, consumed Task 6.
- `matchShortcut` returns `ShortcutAction | null`; `parseLaunchAction` returns `{ action, path }` — consistent across Tasks 3/5/6.
- `UnsavedDialog` `onChoose: (choice: CloseChoice) => void` with `"save" | "discard" | "cancel"` — Task 4 defines, Task 6 `handleCloseChoice` matches.
- `onDirtyChange` prop name consistent between Editor (Task 2) and App (Task 6).
- Autosave props `autosaveEnabled`/`autosaveIntervalSec` — Editor (Task 5) and App (Task 6) aligned.
