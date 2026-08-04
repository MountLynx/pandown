import { useRef, useEffect, useState, useCallback, useMemo } from "react";
import { EditorView } from "@codemirror/view";
import { Compartment, EditorState, type Extension } from "@codemirror/state";
import {
  pandownEditor,
  pandownFocusMode,
  pandownLineNumbers,
  pandownLineSpacing,
  setAutoAlignEnabled,
  diffGutterExtension,
  parseUnifiedDiff,
  type CitationRenderer,
} from "@pandown/editor";
import {
  pandownEditorReactBridge,
  usePandownEditor,
} from "@pandown/editor-react";
import { invoke } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";
import { WebviewWindow } from "@tauri-apps/api/webviewWindow";
import {
  START_DOC,
  setStoredLastOpenedPath,
} from "../lib/file-settings.ts";
import { docRangeToLineSegments } from "../lib/selection-map.ts";
import { buildDocumentWindowUrl } from "../lib/windows.ts";
import { convertEol, detectEol, type Eol } from "../lib/eol.ts";
import { StatusBar } from "./StatusBar.tsx";
import { PreviewPane } from "./PreviewPane.tsx";
import { ExportDialog } from "./ExportDialog.tsx";
import { DiffEditModal, type ParagraphStyle } from "../diff/DiffEditModal.tsx";
import {
  mergeToParagraphs,
  processText,
} from "../diff/textProcessor.ts";
import {
  EditorContextMenu,
  type ContextMenuState,
} from "./EditorContextMenu.tsx";

export interface EditorHandle {
  openFile: () => Promise<void>;
  saveFile: () => Promise<boolean>;
  newDocument: () => Promise<void>;
  getFilePath: () => string | null;
  getFileEol: () => Eol;
  toggleFileEol: () => void;
  exportDoc: () => void;
  jumpTo: (pos: number) => void;
  insertAtCursor: (text: string) => void;
  getHeadings: () => { level: number; text: string; from: number }[];
  reloadDoc: (doc: string) => void;
}

interface EditorProps {
  initialDoc?: string;
  initialFilePath?: string | null;
  autosaveEnabled?: boolean;
  autosaveIntervalSec?: number;
  showLineNumbers?: boolean;
  lineSpacing?: number;
  focusMode?: boolean;
  onToggleFocusMode?: () => void;
  /** 选区联动强调：对侧高亮显示选中行（编辑区 ↔ 预览），全局设置。 */
  selectionHighlight?: boolean;
  onHeadingsChange?: (headings: { level: number; text: string; from: number }[]) => void;
  onFilePathChange?: (path: string) => void;
  onDocChange?: (text: string) => void;
  onDirtyChange?: (dirty: boolean) => void;
  extensions?: Extension[];
  citationRenderer?: CitationRenderer | null;
  bibliographyPath?: string;
  cslPath?: string;
  editorRef?: React.RefObject<EditorHandle | null>;
  /** git diff 原始文本（--unified=0，来自 git_diff 命令）；null 表示不显示 diff 标记。 */
  diffText?: string | null;
  /** 报告当前文件的完整路径（打开/新建/另存为后变化），供 git 面板使用。 */
  onPathChange?: (path: string | null) => void;
  /** 保存/自动保存成功后通知（git 状态需要随之刷新）。 */
  onFileSaved?: () => void;
}

/** Open a new document window; `path` (if given) is loaded directly via ?action=open. */
function openInNewWindow(path?: string): void {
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

export function Editor({ initialDoc = "", initialFilePath = null, autosaveEnabled = false, autosaveIntervalSec = 60, showLineNumbers = false, lineSpacing = 1.5, focusMode = false, onToggleFocusMode, selectionHighlight = true, onHeadingsChange, onFilePathChange, editorRef, onDocChange, onDirtyChange, diffText = null, onPathChange, onFileSaved, extensions = [], citationRenderer = null, bibliographyPath, cslPath }: EditorProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  // Holds consumer-provided extensions (e.g. the citation hover tooltip).
  // Reconfigured in place so the EditorView is never recreated (which would
  // wipe the document) when the extension identity changes.
  const extensionsCompartmentRef = useRef(new Compartment());
  // 行号 / 行间距 / 专注模式：设置面板运行时切换，同样用 Compartment 就地重配
  const lineNumbersCompartmentRef = useRef(new Compartment());
  const lineSpacingCompartmentRef = useRef(new Compartment());
  const focusModeCompartmentRef = useRef(new Compartment());
  const diffCompartmentRef = useRef(new Compartment());
  const [view, setView] = useState<EditorView | null>(null);
  const [mode, setMode] = useState<"wysiwyg" | "split">("wysiwyg");
  const [filePath, setFilePath] = useState<string | null>(initialFilePath ?? null);
  const [showExport, setShowExport] = useState(false);
  // EOL of the file on disk: "lf" | "crlf". The CodeMirror document only ever
  // holds LF; this records what the write boundary should produce.
  const [fileEol, setFileEol] = useState<Eol>(() => detectEol(initialDoc || ""));
  const savedEolRef = useRef<Eol>(detectEol(initialDoc || ""));
  const fileEolRef = useRef<Eol>(fileEol);
  fileEolRef.current = fileEol;
  // Bumped after a save/autosave so `isDirty` re-derives against the new snapshot.
  const [, setSnapshotVersion] = useState(0);
  // Refs mirror state for async callbacks (open dialog, autosave, close guard)
  // so they read the *current* values when the dialog resolves.
  const filePathRef = useRef<string | null>(filePath ?? null);
  filePathRef.current = filePath ?? null;
  const dirtyRef = useRef(false);
  const savedSnapshotRef = useRef<string>(initialDoc || START_DOC);
  const viewRef = useRef<EditorView | null>(null);
  viewRef.current = view;
  // Read the callback through a ref so the mount-time updateListener never
  // captures a stale identity (view must never be recreated — that wipes the doc).
  const onDirtyChangeRef = useRef(onDirtyChange);
  onDirtyChangeRef.current = onDirtyChange;
  const onPathChangeRef = useRef(onPathChange);
  onPathChangeRef.current = onPathChange;
  const onFileSavedRef = useRef(onFileSaved);
  onFileSavedRef.current = onFileSaved;

  // Diff 编辑：右键菜单 + 弹窗
  const [ctxMenu, setCtxMenu] = useState<ContextMenuState | null>(null);
  const [diffTarget, setDiffTarget] = useState<{
    from: number;
    to: number;
    text: string;
  } | null>(null);
  const openDiffEditRef = useRef<(text: string, from: number, to: number) => void>(
    () => {},
  );
  openDiffEditRef.current = (text, from, to) => {
    setDiffTarget({ text, from, to });
  };

  // Notify parent when file path changes
  const notifyFilePath = useCallback((path: string | null) => {
    if (path && onFilePathChange) {
      const name = path.split(/[/\\]/).pop() || path;
      onFilePathChange(name);
    }
  }, [onFilePathChange]);

  const markClean = useCallback((content: string) => {
    savedSnapshotRef.current = content;
    // Re-derive isDirty — deliberately NOT a setState call from the CodeMirror
    // updateListener (that loops under React 19's act); we just re-render here.
    setSnapshotVersion((v) => v + 1);
  }, []);

  const [savedHint, setSavedHint] = useState<string | null>(null);
  const savedHintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showSavedHint = useCallback((label: string) => {
    setSavedHint(label);
    if (savedHintTimerRef.current) clearTimeout(savedHintTimerRef.current);
    savedHintTimerRef.current = setTimeout(() => setSavedHint(null), 2000);
  }, []);

  const activeState = usePandownEditor(view);

  // Derived dirty state. No setState happens inside CodeMirror listeners (that
  // would loop under React 19's act); the editor-react bridge store drives
  // re-renders on doc changes and markClean bumps a version to re-derive after
  // a save. A change of fileEol also counts as dirty (the bytes on disk would
  // differ). dirtyRef stays in sync for async consumers (open dialog, autosave,
  // close guard).
  const isDirty = view
    ? activeState.doc !== savedSnapshotRef.current ||
      fileEol !== savedEolRef.current
    : false;
  dirtyRef.current = isDirty;

  useEffect(() => {
    onDirtyChangeRef.current?.(isDirty);
  }, [isDirty]);

  const handleToggleEol = useCallback(() => {
    setFileEol((prev) => (prev === "lf" ? "crlf" : "lf"));
  }, []);

  const extractHeadingsFromView = useCallback((v: EditorView) => {
    const items: { level: number; text: string; from: number }[] = [];
    const doc = v.state.doc;
    for (let i = 1; i <= doc.lines; i++) {
      const line = doc.line(i);
      const match = line.text.match(/^(#{1,6})\s+(.+)/);
      if (match) {
        items.push({ level: match[1].length, text: match[2], from: line.from });
      }
    }
    onHeadingsChange?.(items);
    return items;
  }, [onHeadingsChange]);

  // Expose public methods via ref
  useEffect(() => {
    if (editorRef && view) {
      (editorRef as React.MutableRefObject<EditorHandle | null>).current = {
        openFile: handleOpen,
        saveFile: handleSave,
        newDocument: handleNew,
        getFilePath: () => filePath,
        getFileEol: () => fileEol,
        toggleFileEol: handleToggleEol,
        exportDoc: () => setShowExport(true),
        jumpTo: (pos: number) => {
          view.dispatch({
            selection: { anchor: pos, head: pos },
            effects: EditorView.scrollIntoView(pos, { y: "center" }),
          });
          view.focus();
        },
        insertAtCursor: (text: string) => {
          const { from } = view.state.selection.main;
          view.dispatch({
            changes: { from, insert: text },
            selection: { anchor: from + text.length },
          });
          view.focus();
        },
        getHeadings: () => extractHeadingsFromView(view),
        reloadDoc: (doc: string) => {
          view.dispatch({
            changes: { from: 0, to: view.state.doc.length, insert: doc },
          });
        },
      };
    }
  }, [view, filePath, fileEol]);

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
      onPathChangeRef.current?.(path);
      // Snapshot the ACTUAL doc text — CodeMirror normalizes CRLF → LF, so the
      // raw `content` string would leave the doc spuriously dirty.
      markClean(view ? view.state.doc.toString() : content);
      // Record the file's on-disk EOL from the raw content (pre-normalization).
      const eol = detectEol(content);
      setFileEol(eol);
      savedEolRef.current = eol;
      setStoredLastOpenedPath(path).catch(() => {});
    },
    [view, notifyFilePath, markClean],
  );

  // "Untouched start doc" = never saved and not dirty (still the start content).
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
        // Untouched start doc: replace in the current window.
        const content = await invoke<string>("read_file", { path });
        applyLoadedDocument(path, content);
      } else {
        // Otherwise keep the current window's content and open a new window.
        openInNewWindow(path);
      }
    } catch (e) {
      console.error("Failed to open file:", e);
    }
  }, [applyLoadedDocument, isFreshStart]);

  const handleNew = useCallback(async () => {
    if (!isFreshStart()) {
      // Current window has real content — open a fresh window instead.
      openInNewWindow();
      return;
    }
    // Untouched start doc: reset in place (already the start doc — guard no-op).
    if (view && view.state.doc.toString() !== START_DOC) {
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: START_DOC },
      });
      markClean(START_DOC);
      setFilePath(null);
      notifyFilePath(null);
      onPathChangeRef.current?.(null);
    }
  }, [view, isFreshStart, markClean, notifyFilePath]);

  const handleSave = useCallback(async (): Promise<boolean> => {
    if (!view) return false;
    const content = view.state.doc.toString();
    const output = convertEol(content, fileEol);
    try {
      if (filePath) {
        await invoke("write_file", { path: filePath, content: output });
      } else {
        const path = await save({
          filters: [{ name: "Markdown", extensions: ["md"] }],
        });
        if (!path) return false;
        await invoke("write_file", { path, content: output });
        setFilePath(path);
        notifyFilePath(path);
        onPathChangeRef.current?.(path);
        await setStoredLastOpenedPath(path).catch(() => {});
      }
      markClean(content);
      savedEolRef.current = fileEol;
      showSavedHint(`已保存 ${new Date().toLocaleTimeString()}`);
      onFileSavedRef.current?.();
      return true;
    } catch (e) {
      console.error("Failed to save file:", e);
      return false;
    }
  }, [view, filePath, fileEol, notifyFilePath, markClean, showSavedHint]);

  const toggleMode = useCallback(() => {
    setMode((prev) => (prev === "wysiwyg" ? "split" : "wysiwyg"));
  }, []);

  // 右键菜单扩展：拦截原生菜单，记录右键位置与当前选区
  const contextMenuExtension = useMemo(
    () =>
      EditorView.domEventHandlers({
        contextmenu(event, v) {
          event.preventDefault();
          const sel = v.state.selection.main;
          const hasSelection = sel.from !== sel.to;
          setCtxMenu({ x: event.clientX, y: event.clientY, hasSelection });
          return true;
        },
      }),
    [],
  );

  const handleConfirmDiff = useCallback((text: string, _style: ParagraphStyle) => {
    if (!view || !diffTarget) return;
    view.dispatch({
      changes: { from: diffTarget.from, to: diffTarget.to, insert: text },
      selection: { anchor: diffTarget.from + text.length },
    });
    setDiffTarget(null);
    view.focus();
  }, [view, diffTarget]);

  // 右键「转化为行句/段落」：选区 → 转换函数（与内置 diff 编辑器同一实现）→
  // 无变化跳过（零操作、不产生 undo 历史）→ dispatch（可 Ctrl+Z 撤销）
  const handleConvertSelection = useCallback(
    (convert: (text: string) => string) => {
      if (!view) return;
      const { from, to } = view.state.selection.main;
      if (from === to) return; // 空选区（菜单项已禁用，双保险）
      const selected = view.state.doc.sliceString(from, to);
      const converted = convert(selected);
      if (converted === selected) return; // 已是目标格式：零操作
      view.dispatch({
        changes: { from, to, insert: converted },
        selection: { anchor: from, head: from + converted.length },
      });
      view.focus();
    },
    [view],
  );

  // Create editor
  useEffect(() => {
    if (!containerRef.current) return;
    setAutoAlignEnabled(false); // default off
    const v = new EditorView({
      parent: containerRef.current,
      state: EditorState.create({
        doc: initialDoc || START_DOC,
        extensions: [
          pandownEditor(),
          pandownEditorReactBridge,
          contextMenuExtension,
          extensionsCompartmentRef.current.of([]),
          lineNumbersCompartmentRef.current.of(
            pandownLineNumbers(showLineNumbers),
          ),
          lineSpacingCompartmentRef.current.of(pandownLineSpacing(lineSpacing)),
          focusModeCompartmentRef.current.of(pandownFocusMode(focusMode)),
          diffCompartmentRef.current.of([]),
          EditorView.updateListener.of((update) => {
            if (update.docChanged || update.viewportChanged) {
              extractHeadingsFromView(update.view);
            }
            if (update.docChanged) {
              onDocChange?.(update.state.doc.toString());
            }
          }),
        ],
      }),
    });
    // CodeMirror normalizes line endings (CRLF → LF); snapshot the ACTUAL
    // document text so a loaded CRLF file isn't spuriously marked dirty.
    savedSnapshotRef.current = v.state.doc.toString();
    setView(v);
    extractHeadingsFromView(v);
    // 初始文档（启动恢复 / 新窗口加载走 initialDoc 直接建 view，无 docChanged
    // 事件）也上报一次——否则 App 的 docText 保持空，引用侧边栏「引用」模式
    // 会一直显示「无匹配引用」（预览直接读 view.state 不受影响）。
    onDocChange?.(v.state.doc.toString());
    return () => v.destroy();
  }, [extractHeadingsFromView, contextMenuExtension, onDocChange]);

  // Reconfigure consumer extensions in place — never recreate the view.
  useEffect(() => {
    if (!view) return;
    view.dispatch({
      effects: extensionsCompartmentRef.current.reconfigure(extensions),
    });
  }, [view, extensions]);

  // 行号 / 行间距：设置变化时就地重配，不重建 view
  useEffect(() => {
    if (!view) return;
    view.dispatch({
      effects: lineNumbersCompartmentRef.current.reconfigure(
        pandownLineNumbers(showLineNumbers),
      ),
    });
  }, [view, showLineNumbers]);

  useEffect(() => {
    if (!view) return;
    view.dispatch({
      effects: lineSpacingCompartmentRef.current.reconfigure(
        pandownLineSpacing(lineSpacing),
      ),
    });
  }, [view, lineSpacing]);

  useEffect(() => {
    if (!view) return;
    view.dispatch({
      effects: focusModeCompartmentRef.current.reconfigure(
        pandownFocusMode(focusMode),
      ),
    });
  }, [view, focusMode]);

  // git diff 标记：diffText 为 null/空 → 移除扩展；否则解析并重配 gutter。
  // 解析在这里做是因为「删除钳到末行」需要 doc.lines（编辑器才知道）。
  useEffect(() => {
    if (!view) return;
    if (!diffText) {
      view.dispatch({
        effects: diffCompartmentRef.current.reconfigure([]),
      });
      return;
    }
    const ranges = parseUnifiedDiff(diffText, view.state.doc.lines);
    view.dispatch({
      effects: diffCompartmentRef.current.reconfigure(
        diffGutterExtension(ranges),
      ),
    });
  }, [view, diffText]);

  // Notify the parent of a startup-restored file path.
  useEffect(() => {
    if (initialFilePath) {
      notifyFilePath(initialFilePath);
      onPathChangeRef.current?.(initialFilePath);
    }
  }, [initialFilePath, notifyFilePath]);

  // Autosave: write dirty named documents on the configured interval.
  useEffect(() => {
    if (!autosaveEnabled) return;
    const timer = setInterval(() => {
      const path = filePathRef.current;
      if (!path || !dirtyRef.current || !viewRef.current) return;
      const content = viewRef.current.state.doc.toString();
      const output = convertEol(content, fileEolRef.current);
      invoke("write_file", { path, content: output })
        .then(() => {
          markClean(content);
          savedEolRef.current = fileEolRef.current;
          showSavedHint(`已自动保存 ${new Date().toLocaleTimeString()}`);
          onFileSavedRef.current?.();
        })
        .catch((e) => console.error("Autosave failed:", e));
    }, autosaveIntervalSec * 1000);
    return () => clearInterval(timer);
  }, [autosaveEnabled, autosaveIntervalSec, markClean, showSavedHint]);

  // 光标位置（专注模式预览跟随与状态栏共用）。用 Text#lineAt 而非对整个
  // 文档 slice+split——长文档下每次按键/移动光标都是 O(log n) 而非 O(n)。
  const cursorLine = view
    ? view.state.doc.lineAt(activeState.anchor).number
    : 1;
  const cursorCol = view
    ? activeState.anchor - view.state.doc.lineAt(activeState.anchor).from
    : 0;

  // 选区联动：编辑区选区 → 逐行的列区间（useMemo 保证区间值不变时引用
  // 稳定，避免 PreviewPane 每次渲染都重应用高亮）
  const editorSelection = useMemo(() => {
    if (!view || !selectionHighlight) return null;
    return docRangeToLineSegments(
      view.state.doc,
      activeState.anchor,
      activeState.head,
    );
  }, [view, selectionHighlight, activeState.anchor, activeState.head, activeState.doc]);

  return (
    <>
      <div className={`pandown-editor-area ${mode === "split" ? "split-mode" : ""}`}>
        <div ref={containerRef} className="pandown-source-pane" />
        {view && mode === "split" && (
          <div className="pandown-preview-pane">
            <PreviewPane
              state={view.state}
              view={view}
              focusMode={focusMode}
              cursorLine={cursorLine}
              selectionHighlightEnabled={selectionHighlight}
              editorSelection={editorSelection}
              citationRenderer={citationRenderer}
              bibliographyPath={bibliographyPath}
              cslPath={cslPath}
            />
          </div>
        )}
      </div>
      <StatusBar
        mode={mode}
        onToggleMode={toggleMode}
        cursorLine={cursorLine}
        cursorCol={cursorCol}
        wordCount={activeState.doc.trim().split(/\s+/).filter(Boolean).length}
        hint={savedHint}
        fileEol={fileEol}
        onToggleEol={handleToggleEol}
        focusMode={focusMode}
        onToggleFocus={onToggleFocusMode}
      />
      <ExportDialog
        markdown={activeState.doc}
        open={showExport}
        onClose={() => setShowExport(false)}
        bibliography={bibliographyPath}
        csl={cslPath}
      />
      <EditorContextMenu
        menu={ctxMenu}
        onClose={() => setCtxMenu(null)}
        onEnterDiffEdit={() => {
          if (!view || !ctxMenu?.hasSelection) return;
          const sel = view.state.selection.main;
          const from = Math.min(sel.from, sel.to);
          const to = Math.max(sel.from, sel.to);
          openDiffEditRef.current(view.state.doc.sliceString(from, to), from, to);
        }}
        onConvertToLineSentences={() => handleConvertSelection(processText)}
        onConvertToParagraphs={() => handleConvertSelection(mergeToParagraphs)}
      />
      <DiffEditModal
        initialText={diffTarget?.text ?? ""}
        open={diffTarget !== null}
        onCancel={() => setDiffTarget(null)}
        onConfirm={handleConfirmDiff}
        lineSpacing={lineSpacing}
      />
    </>
  );
}
