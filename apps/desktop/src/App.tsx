import { useState, useRef, useEffect, useCallback } from "react";
import { EditorView } from "@codemirror/view";
import { EditorState } from "@codemirror/state";
import { pandownEditor } from "@pandown/editor";
import { pandownEditorReactBridge } from "@pandown/editor-react";

export function App() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<EditorView | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    const v = new EditorView({
      parent: containerRef.current,
      state: EditorState.create({
        doc: "# Welcome to Pandown\n\nStart typing here…\n\nx^2^ + y^2^ = z^2^\n\nH~2~O is water.\n\nSee [@smith2020] for details.",
        extensions: [
          pandownEditor({ enableInlineCollapse: true }),
          pandownEditorReactBridge,
        ],
      }),
    });
    setView(v);
    return () => v.destroy();
  }, []);

  return (
    <div style={{ height: "100vh", display: "flex", flexDirection: "column" }}>
      <div ref={containerRef} style={{ flex: 1, overflow: "auto" }} />
    </div>
  );
}
