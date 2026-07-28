import { useRef, useEffect, useState, useCallback } from "react";
import { EditorView } from "@codemirror/view";
import { EditorState } from "@codemirror/state";
import { pandownEditor, setWysiwygEnabled } from "@pandown/editor";
import {
  pandownEditorReactBridge,
  usePandownEditor,
} from "@pandown/editor-react";
import { invoke } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";
import { Toolbar } from "./Toolbar.tsx";
import { StatusBar } from "./StatusBar.tsx";
import { Outline } from "./Outline.tsx";
import { PreviewPane } from "./PreviewPane.tsx";
import { ExportDialog } from "./ExportDialog.tsx";

interface EditorProps {
  initialDoc?: string;
}

export function Editor({ initialDoc = "" }: EditorProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<EditorView | null>(null);
  const [mode, setMode] = useState<"wysiwyg" | "split">("wysiwyg");
  const [outlineVisible, setOutlineVisible] = useState(true);
  const [headings, setHeadings] = useState<
    { level: number; text: string; from: number }[]
  >([]);

  const [filePath, setFilePath] = useState<string | null>(null);
  const [showExport, setShowExport] = useState(false);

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
      }
    } catch (e) {
      console.error("Failed to open file:", e);
    }
  }, [view]);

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
      }
    }
  }, [view, filePath]);

  const editorState = usePandownEditor(view);
  const activeState = editorState;

  // Heading extraction
  const extractHeadingsFromView = useCallback((v: EditorView) => {
    const items: { level: number; text: string; from: number }[] = [];
    const doc = v.state.doc;
    for (let i = 1; i <= doc.lines; i++) {
      const line = doc.line(i);
      const match = line.text.match(/^(#{1,6})\s+(.+)/);
      if (match) {
        items.push({
          level: match[1].length,
          text: match[2],
          from: line.from,
        });
      }
    }
    setHeadings(items);
  }, []);

  // Toggle mode — also reconfigure WYSIWYG collapse on the existing view
  const toggleMode = useCallback(() => {
    setMode((prev) => {
      const next = prev === "wysiwyg" ? "split" : "wysiwyg";
      if (view) setWysiwygEnabled(view, next === "wysiwyg");
      return next;
    });
  }, [view]);

  // Create WYSIWYG editor
  useEffect(() => {
    if (!containerRef.current) return;
    const v = new EditorView({
      parent: containerRef.current,
      state: EditorState.create({
        doc: initialDoc || "# Untitled\n\nStart writing…\n",
        extensions: [
          pandownEditor({ enableInlineCollapse: true }),
          pandownEditorReactBridge,
          EditorView.updateListener.of((update) => {
            if (update.docChanged || update.viewportChanged) {
              extractHeadingsFromView(update.view);
            }
          }),
        ],
      }),
    });
    setView(v);
    extractHeadingsFromView(v);
    return () => v.destroy();
  }, [extractHeadingsFromView]);

  return (
    <div className="pandown-app">
      <Toolbar actions={activeState.toolbarActions}>
        <button
          onClick={handleOpen}
          title="Open file"
          style={{
            border: "1px solid transparent",
            background: "transparent",
            borderRadius: "4px",
            padding: "4px 8px",
            cursor: "pointer",
            fontSize: "13px",
            fontWeight: 520,
            color: "var(--pandown-text)",
          }}
        >
          Open
        </button>
        <button
          onClick={handleSave}
          title="Save file"
          style={{
            border: "1px solid transparent",
            background: "transparent",
            borderRadius: "4px",
            padding: "4px 8px",
            cursor: "pointer",
            fontSize: "13px",
            fontWeight: 520,
            color: "var(--pandown-text)",
          }}
        >
          Save
        </button>
        <button
          onClick={() => setShowExport(true)}
          title="Export document"
          style={{
            border: "1px solid transparent",
            background: "transparent",
            borderRadius: "4px",
            padding: "4px 8px",
            cursor: "pointer",
            fontSize: "13px",
            fontWeight: 520,
            color: "var(--pandown-text)",
          }}
        >
          Export
        </button>
      </Toolbar>
      <div className="pandown-main" style={{ position: "relative" }}>
        <div
          className={`pandown-editor-container ${mode === "split" ? "split-mode" : ""}`}
          style={{ position: "relative" }}
        >
          <div
            ref={containerRef}
            className="pandown-source-pane"
            style={{ height: "100%" }}
          />
          {mode === "split" && (
            <div className="pandown-preview-pane">
              <PreviewPane markdown={editorState.doc} />
            </div>
          )}
        </div>
        <Outline
          headings={headings}
          onJumpTo={(pos) => {
            if (view) {
              view.dispatch({
                selection: { anchor: pos, head: pos },
                effects: EditorView.scrollIntoView(pos, { y: "center" }),
              });
              view.focus();
            }
          }}
          visible={outlineVisible}
          onToggle={() => setOutlineVisible((v) => !v)}
        />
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
      />
    </div>
  );
}
