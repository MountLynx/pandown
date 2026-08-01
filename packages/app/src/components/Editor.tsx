import { useRef, useEffect, useState, useCallback, useMemo } from "react";
import { EditorView } from "@codemirror/view";
import { Compartment, EditorState, type Extension } from "@codemirror/state";
import {
  pandownEditor,
  setAutoAlignEnabled,
  type CitationRenderer,
} from "@pandown/editor";
import {
  pandownEditorReactBridge,
  usePandownEditor,
} from "@pandown/editor-react";
import { invoke } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";
import { StatusBar } from "./StatusBar.tsx";
import { PreviewPane } from "./PreviewPane.tsx";
import { ExportDialog } from "./ExportDialog.tsx";
import { DiffEditModal, type ParagraphStyle } from "../diff/DiffEditModal.tsx";
import {
  EditorContextMenu,
  type ContextMenuState,
} from "./EditorContextMenu.tsx";

export interface EditorHandle {
  openFile: () => Promise<void>;
  saveFile: () => Promise<void>;
  exportDoc: () => void;
  jumpTo: (pos: number) => void;
  insertAtCursor: (text: string) => void;
  getHeadings: () => { level: number; text: string; from: number }[];
  reloadDoc: (doc: string) => void;
}

interface EditorProps {
  initialDoc?: string;
  onHeadingsChange?: (headings: { level: number; text: string; from: number }[]) => void;
  onFilePathChange?: (path: string) => void;
  onDocChange?: (text: string) => void;
  extensions?: Extension[];
  citationRenderer?: CitationRenderer | null;
  bibliographyPath?: string;
  cslPath?: string;
  editorRef?: React.RefObject<EditorHandle | null>;
}

export function Editor({ initialDoc = "", onHeadingsChange, onFilePathChange, editorRef, onDocChange, extensions = [], citationRenderer = null, bibliographyPath, cslPath }: EditorProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  // Holds consumer-provided extensions (e.g. the citation hover tooltip).
  // Reconfigured in place so the EditorView is never recreated (which would
  // wipe the document) when the extension identity changes.
  const extensionsCompartmentRef = useRef(new Compartment());
  const [view, setView] = useState<EditorView | null>(null);
  const [mode, setMode] = useState<"wysiwyg" | "split">("wysiwyg");
  const [filePath, setFilePath] = useState<string | null>(null);
  const [showExport, setShowExport] = useState(false);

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

  const editorState = usePandownEditor(view);
  const activeState = editorState;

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
  }, [view, filePath]);

  const handleOpen = useCallback(async () => {
    try {
      const path = await open({
        filters: [{ name: "Markdown", extensions: ["md"] }],
      });
      if (path && typeof path === "string") {
        const content = await invoke<string>("read_file", { path });
        if (view) {
          view.dispatch({
            changes: { from: 0, to: view.state.doc.length, insert: content },
          });
        }
        setFilePath(path);
        notifyFilePath(path);
      }
    } catch (e) {
      console.error("Failed to open file:", e);
    }
  }, [view, notifyFilePath]);

  const handleSave = useCallback(async () => {
    if (!view) return;
    const content = view.state.doc.toString();
    if (filePath) {
      await invoke("write_file", { path: filePath, content });
    } else {
      const path = await save({
        filters: [{ name: "Markdown", extensions: ["md"] }],
      });
      if (path) {
        await invoke("write_file", { path, content });
        setFilePath(path);
        notifyFilePath(path);
      }
    }
  }, [view, filePath, notifyFilePath]);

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

  // Create editor
  useEffect(() => {
    if (!containerRef.current) return;
    setAutoAlignEnabled(false); // default off
    const v = new EditorView({
      parent: containerRef.current,
      state: EditorState.create({
        doc: initialDoc || "# Untitled\n\nStart writing…\n",
        extensions: [
          pandownEditor(),
          pandownEditorReactBridge,
          contextMenuExtension,
          extensionsCompartmentRef.current.of([]),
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
    setView(v);
    extractHeadingsFromView(v);
    return () => v.destroy();
  }, [extractHeadingsFromView, contextMenuExtension, onDocChange]);

  // Reconfigure consumer extensions in place — never recreate the view.
  useEffect(() => {
    if (!view) return;
    view.dispatch({
      effects: extensionsCompartmentRef.current.reconfigure(extensions),
    });
  }, [view, extensions]);

  return (
    <>
      <div className={`pandown-editor-area ${mode === "split" ? "split-mode" : ""}`}>
        <div ref={containerRef} className="pandown-source-pane" />
        {view && mode === "split" && (
          <div className="pandown-preview-pane">
            <PreviewPane
              state={view.state}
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
        cursorLine={
          activeState.doc.slice(0, activeState.anchor).split("\n").length
        }
        cursorCol={
          activeState.anchor -
          activeState.doc.lastIndexOf("\n", activeState.anchor - 1) -
          1
        }
        wordCount={activeState.doc.trim().split(/\s+/).filter(Boolean).length}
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
      />
      <DiffEditModal
        initialText={diffTarget?.text ?? ""}
        open={diffTarget !== null}
        onCancel={() => setDiffTarget(null)}
        onConfirm={handleConfirmDiff}
      />
    </>
  );
}
