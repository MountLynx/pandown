import { useRef, useEffect, useState, useCallback } from "react";
import { EditorView } from "@codemirror/view";
import { EditorState } from "@codemirror/state";
import { pandownEditor } from "@pandown/editor";
import {
  pandownEditorReactBridge,
  usePandownEditor,
} from "@pandown/editor-react";
import { Toolbar } from "./Toolbar.tsx";
import { StatusBar } from "./StatusBar.tsx";
import { Outline } from "./Outline.tsx";

interface EditorProps {
  initialDoc?: string;
}

export function Editor({ initialDoc = "" }: EditorProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const sourceRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<HTMLIFrameElement>(null);
  const [view, setView] = useState<EditorView | null>(null);
  const [sourceView, setSourceView] = useState<EditorView | null>(null);
  const [mode, setMode] = useState<"wysiwyg" | "split">("wysiwyg");
  const [outlineVisible, setOutlineVisible] = useState(true);
  const [headings, setHeadings] = useState<
    { level: number; text: string; from: number }[]
  >([]);

  const editorState = usePandownEditor(view);
  const sourceState = usePandownEditor(sourceView);
  const activeState = mode === "wysiwyg" ? editorState : sourceState;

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

  // Toggle mode
  const toggleMode = useCallback(() => {
    setMode((m) => (m === "wysiwyg" ? "split" : "wysiwyg"));
  }, []);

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

  // TODO: split mode source editor + preview will be added in Task 11

  return (
    <div className="pandown-app">
      <Toolbar actions={activeState.toolbarActions} />
      <div className="pandown-main" style={{ position: "relative" }}>
        <div
          className={`pandown-editor-container ${mode === "split" ? "split-mode" : ""}`}
          style={{ position: "relative" }}
        >
          <div
            ref={containerRef}
            className="pandown-source-pane"
            style={{ display: mode === "split" ? "none" : "block", height: "100%" }}
          />
          {mode === "split" && (
            <>
              <div
                ref={sourceRef}
                className="pandown-source-pane"
                style={{ height: "100%" }}
              />
              <div className="pandown-preview-pane">
                <iframe
                  ref={previewRef}
                  style={{ width: "100%", height: "100%", border: "none" }}
                  sandbox="allow-scripts"
                  srcDoc="<html><body style='padding:24px;font-family:sans-serif'><p>Preview will appear here</p></body></html>"
                />
              </div>
            </>
          )}
        </div>
        <Outline
          headings={headings}
          onJumpTo={(pos) => {
            const v = mode === "wysiwyg" ? view : sourceView;
            if (v) {
              v.dispatch({
                selection: { anchor: pos, head: pos },
                effects: EditorView.scrollIntoView(pos, { y: "center" }),
              });
              v.focus();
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
    </div>
  );
}
