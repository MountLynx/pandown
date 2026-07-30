import { useEffect, useRef, useState, useCallback } from "react";
import type { EditorState } from "@codemirror/state";
import { invoke } from "@tauri-apps/api/core";
import { renderPreview } from "@pandown/editor";

export type PreviewMode = "live" | "pandoc";

interface PreviewPaneProps {
  state: EditorState;
  css?: string;
}

export function PreviewPane({ state, css }: PreviewPaneProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [mode, setMode] = useState<PreviewMode>("live");
  const [html, setHtml] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // Live mode: synchronous tree-walk render on every state change
  useEffect(() => {
    if (mode !== "live") return;
    try {
      const result = renderPreview(state, css);
      setHtml(result);
      setError(null);
    } catch (e) {
      setError(String(e));
    }
  }, [state, css, mode]);

  // Pandoc mode: debounced invoke
  const doPandocRender = useCallback(async () => {
    setLoading(true);
    try {
      const result = await invoke<string>("pandoc_to_html", {
        markdown: state.doc.toString(),
        css: css ?? null,
      });
      setHtml(result);
      setError(null);
    } catch (e) {
      setError(String(e));
    }
    setLoading(false);
  }, [state, css]);

  useEffect(() => {
    if (mode !== "pandoc") return;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(doPandocRender, 800);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [doPandocRender, mode]);

  const toggleMode = useCallback(() => {
    setMode((m) => (m === "live" ? "pandoc" : "live"));
  }, []);

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "4px 8px",
          borderBottom: "1px solid var(--border-default)",
          fontSize: "11px",
          color: "var(--text-secondary)",
          flexShrink: 0,
          background: "var(--bg-surface-muted)",
        }}
      >
        <span>{loading ? "转换中…" : mode === "live" ? "实时预览" : "pandoc预览"}</span>
        <div style={{ display: "flex", gap: "4px", alignItems: "center" }}>
          {mode === "pandoc" && (
            <button
              onClick={doPandocRender}
              disabled={loading}
              title="刷新 pandoc 预览"
              style={{
                border: "1px solid var(--border-default)",
                background: "var(--bg-surface)",
                borderRadius: "4px",
                padding: "2px 6px",
                cursor: "pointer",
                fontSize: "11px",
                lineHeight: 1,
              }}
            >
              ↻
            </button>
          )}
          <button
            onClick={() => {
              if (mode === "live") {
                setMode("pandoc");
                doPandocRender();
              } else {
                toggleMode();
              }
            }}
            disabled={loading}
            style={{
              border: "1px solid var(--border-default)",
              background: "var(--bg-surface)",
              borderRadius: "4px",
              padding: "2px 10px",
              cursor: "pointer",
              fontSize: "11px",
            }}
          >
            {mode === "live" ? "pandoc预览" : "实时预览"}
          </button>
        </div>
      </div>
      <div style={{ flex: 1, overflow: "auto", position: "relative" }}>
        {error ? (
          <div
            style={{
              padding: "16px",
              color: "#D32F2F",
              fontSize: "13px",
              fontFamily: "var(--font-mono)",
              whiteSpace: "pre-wrap",
            }}
          >
            {error}
          </div>
        ) : (
          <iframe
            ref={iframeRef}
            srcDoc={html}
            style={{ width: "100%", height: "100%", border: "none" }}
            sandbox="allow-scripts"
          />
        )}
      </div>
    </div>
  );
}
