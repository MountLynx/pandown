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
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  /** Write HTML to iframe contentDocument without reloading the iframe. */
  const writeIframe = useCallback((html: string) => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    try {
      const doc = iframe.contentDocument || iframe.contentWindow?.document;
      if (doc) {
        doc.open();
        doc.write(html);
        doc.close();
      }
    } catch {
      // fallback: srcdoc (causes flash but better than blank)
      iframe.srcdoc = html;
    }
  }, []);

  // Live mode: debounced render, write directly to iframe DOM
  useEffect(() => {
    if (mode !== "live") return;
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      try {
        writeIframe(renderPreview(state, css));
        setError(null);
      } catch (e) {
        setError(String(e));
      }
    }, 80);
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, [state, css, mode, writeIframe]);

  // Pandoc mode: manual only — invoked by button click
  const doPandocRender = useCallback(async () => {
    setLoading(true);
    try {
      const result = await invoke<string>("pandoc_to_html", {
        markdown: state.doc.toString(),
        css: css ?? null,
      });
      writeIframe(result);
      setError(null);
    } catch (e) {
      setError(String(e));
    }
    setLoading(false);
  }, [state, css, writeIframe]);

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
            style={{ width: "100%", height: "100%", border: "none" }}
            sandbox="allow-scripts"
            title="preview"
          />
        )}
      </div>
    </div>
  );
}
